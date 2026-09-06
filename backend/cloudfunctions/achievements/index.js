const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const growth = require('./growth-rules') // 成长值计算规则（可配置，见 growth-rules.js）
const { computeCompletion } = require('./completion') // 三段叠加完成条件判定引擎（与 tasks/completion.js 保持同步）

/**
 * achievements 云函数 - 成就认证与评分
 *
 * actions:
 *   - certify:      认证任务（leader 评分通过，生成成就 + 结算积分）
 *   - listMine:     获取我的成就列表
 *   - getDetail:    获取成就详情
 */

const TASK_STATUS = {
  OPEN: 'open',
  IN_PROGRESS: 'in_progress',
  PENDING: 'pending',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled'
}

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { action } = event

  try {
    const user = await getUserByOpenid(OPENID)
    if (!user) {
      return { code: -1, message: '用户不存在，请先登录' }
    }

    switch (action) {
      case 'certify':
        return await certifyTask(user, event)
      case 'reject':
        return await rejectTask(user, event)
      case 'listMine':
        return await listMyAchievements(user, event)
      case 'listByUser':
        return await listByUser(user, event)
      case 'getDetail':
        return await getAchievementDetail(user, event)
      case 'getShareCard':
        return await getShareCard(user, event)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[achievements] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

// ========== 工具函数 ==========

async function getUserByOpenid(openid) {
  const { data: users } = await db.collection('users')
    .where({ openid })
    .get()
  return users.length > 0 ? users[0] : null
}

// ========== 认证任务（评分通过，生成成就 + 结算积分） ==========

async function certifyTask(user, event) {
  if (user.role !== 'leader') {
    return { code: -1, message: '只有管理者可以认证任务' }
  }

  const { taskId, score, comment } = event

  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }

  const scoreNum = parseInt(score)
  if (isNaN(scoreNum) || scoreNum < 1 || scoreNum > 5) {
    return { code: -1, message: '评分必须是1-5的整数' }
  }

  if (!comment || !comment.trim()) {
    return { code: -1, message: '评语必填' }
  }

  // 获取任务
  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  if (task.publisher_id !== user._id) {
    return { code: -1, message: '只能认证自己发布的任务' }
  }

  if (task.status !== TASK_STATUS.PENDING) {
    return { code: -1, message: '任务当前状态不可认证' }
  }

  // 获取提交记录（优先使用 current_submission_id，兼容老数据）
  let submissionQuery = db.collection('task_submissions').where({ task_id: taskId })
  if (task.current_submission_id) {
    submissionQuery = db.collection('task_submissions').doc(task.current_submission_id)
  }

  const submissionResult = await submissionQuery.get().catch(() => ({ data: null }))
  const submission = submissionResult.data
    ? (Array.isArray(submissionResult.data) ? submissionResult.data[0] : submissionResult.data)
    : null

  if (!submission) {
    return { code: -1, message: '找不到提交记录' }
  }

  // 事务：生成成就 + 更新任务状态 + 结算积分 + 标记提交已接受
  // CloudBase 不支持跨集合事务，所以按顺序执行，出错手动回滚

  try {
    // ===== 队长机制（MVP）：多人任务且已确立队长 → 统一提交、遍历全队发分、队长 ×1.5 =====
    // 队长统一提交一份最终凭证，发布者审核一次，系统遍历全队成员逐个结算：
    //   普通成员 = 节点公式基础分；队长 = 基础分 ×1.5（多拿 50%）。
    // 被踢出 claimers 的成员不在 payList 中，自然不拿积分（已发的积分不往回扣）。
    // 单人任务 / 老多人任务（无 captain_id，沿用各自提交各自认证）走下方旧逻辑，保持向后兼容。
    const _maxClaimants = Number(task.max_claimants) || 1
    if (_maxClaimants > 1 && task.captain_id) {
      // 必须是队长本人统一提交
      if (!submission.submitter_id || submission.submitter_id !== task.captain_id) {
        return { code: -1, message: '多人任务须由队长统一提交成果' }
      }
      const captainId = task.captain_id

      // 队长须是合法认领者
      const validClaimerIds = new Set([
        ...(Array.isArray(task.claimers) ? task.claimers.map(c => c.user_id).filter(Boolean) : []),
        task.claimer_id
      ])
      if (!validClaimerIds.has(captainId)) {
        return { code: -1, message: '队长不是该任务的合法认领者，无法认证' }
      }

      // 提交门槛：队长本人须通过里程碑 / 打卡（与单人逻辑一致）
      const completion = await computeCompletion(db, task, captainId)
      if (!completion.milestonesMet) {
        const pendingNames = completion.milestones
          .filter(m => m.status !== 'approved').map(m => m.title).slice(0, 3).join('、')
        return { code: -1, message: `队长尚有里程碑节点未通过审核（${pendingNames}），暂不能认证` }
      }
      if (task.task_type === 'checkin' && !completion.checkinMet) {
        return {
          code: -1,
          message: `队长打卡未达标（已通过 ${completion.checkinApprovedCount}/${completion.checkinRequired} 次），暂不能认证`
        }
      }

      // 共享结算参数（与单人逻辑同源）
      const starLevel = task.star_level || 1
      const diffKey = growth.getDifficultyKey(task.difficulty)
      const timeKey = growth.getTimeliness(task.claimed_at, new Date())
      const nodeCount = (Array.isArray(task.milestones) && task.milestones.length > 0)
        ? task.milestones.length
        : 1
      const nodeExp = growth.calcNodeExp(starLevel)
      const completionBonusExp = growth.calcCompletionBonusExp(starLevel)
      const totalExp = nodeExp * nodeCount + completionBonusExp
      const orgId = (task.org_id || '').trim()

      // 全队成员（按 claimers 数组；老数据兜底 claimer_id）
      const payList = (Array.isArray(task.claimers) && task.claimers.length > 0)
        ? task.claimers.slice()
        : (task.claimer_id ? [{ user_id: task.claimer_id }] : [])

      const createdAchIds = []
      let totalCredited = 0
      for (const m of payList) {
        const memberId = m.user_id
        const { data: member } = await db.collection('users').doc(memberId).get().catch(() => ({ data: null }))
        if (!member) continue // 成员不存在则跳过，不阻断其他成员结算
        const isCap = memberId === captainId
        const zhiScore = member.zhiScore || 100
        const nodePoints = growth.calcNodePoints(starLevel, diffKey, timeKey, zhiScore)
        const totalPoints = nodePoints * nodeCount
        const pbo = member.pointsByOrg || {}
        const orgEntry0 = (orgId && pbo[orgId]) || { balance: 0, history: [] }
        const curBal = orgEntry0.balance || 0
        const creditedPoints = growth.applyPointsCap(totalPoints, curBal)
        // 队长多拿 50%
        const finalCredit = isCap ? Math.round(creditedPoints * 1.5) : creditedPoints
        totalCredited += finalCredit

        const userUpdate = { points: _.inc(finalCredit), updated_at: db.serverDate() }
        if (orgId) {
          userUpdate.pointsByOrg = Object.assign({}, pbo, {
            [orgId]: {
              balance: curBal + finalCredit,
              history: (orgEntry0.history || []).concat([{
                amount: finalCredit,
                earnedAt: new Date().toISOString(),
                spent: 0,
                source: 'task_certify',
                taskId,
                isCaptain: isCap
              }])
            }
          })
        }

        const achievementData = {
          user_id: memberId,
          user_name: member.nickname || task.claimer_name || '',
          user_avatar: member.avatar || task.claimer_avatar || '',
          task_id: taskId,
          task_title: task.title,
          task_description: task.description,
          star_level: starLevel,
          score: scoreNum,
          comment: comment.trim(),
          certifier_id: user._id,
          certifier_name: user.nickname || '管理者',
          submission_content: submission.content,
          submission_images: submission.images || [],
          points_reward: finalCredit,
          node_count: nodeCount,
          node_points: nodePoints,
          node_exp: nodeExp,
          completion_bonus_exp: completionBonusExp,
          total_exp_reward: totalExp,
          difficulty_key: diffKey,
          timeliness_key: timeKey,
          zhi_score_bonus: growth.getZhiScorePointsBonus(zhiScore),
          is_captain: isCap,
          captain_bonus: isCap,
          certified_at: db.serverDate(),
          created_at: db.serverDate()
        }
        const { _id: achievementId } = await db.collection('achievements').add({ data: achievementData })
        createdAchIds.push(achievementId)

        await db.collection('point_transactions').add({
          data: {
            user_id: memberId,
            task_id: taskId,
            task_title: task.title,
            amount: finalCredit,
            type: 'earn',
            description: `任务「${task.title}」认证通过（${isCap ? '队长 +50%' : '队员'}）：${nodeCount}节点×${nodePoints}=${totalPoints}积分（实际入账${finalCredit}）`,
            achievement_id: achievementId,
            created_at: db.serverDate()
          }
        })
        await db.collection('users').doc(memberId).update({ data: userUpdate })

        // 经验 + 成就解锁（逐成员，与单人逻辑一致）
        try {
          await cloud.callFunction({
            name: 'exp',
            data: {
              action: 'addExp',
              openid: member.openid,
              amount: totalExp,
              type: 'task_certified',
              reason: `任务「${task.title}」认证通过（${starLevel}星·${nodeCount}节点）`,
              relatedId: taskId
            }
          })
        } catch (e) {
          console.error('[certify] addExp error:', e)
        }
        try {
          const { total: completedCount } = await db.collection('achievements')
            .where({ user_id: memberId }).count()
          await cloud.callFunction({
            name: 'catalog',
            data: { action: 'checkUnlock', openid: member.openid, conditionType: 'task_completed', currentValue: completedCount }
          })
          if (scoreNum === 5) {
            const { total: fiveStarCount } = await db.collection('achievements')
              .where({ user_id: memberId, score: 5 }).count()
            await cloud.callFunction({
              name: 'catalog',
              data: { action: 'checkUnlock', openid: member.openid, conditionType: 'five_star_count', currentValue: fiveStarCount }
            })
          }
          const { data: memberUser } = await db.collection('users').doc(memberId).get().catch(() => ({ data: null }))
          if (memberUser) {
            await cloud.callFunction({
              name: 'catalog',
              data: { action: 'checkUnlock', openid: member.openid, conditionType: 'level', currentValue: memberUser.level || 1 }
            })
          }
        } catch (e) {
          console.error('[certify] checkUnlock error:', e)
        }

        sendNotificationAsync('task_certified', task, memberId, {
          thing1: task.title, number2: finalCredit, time3: formatTime(new Date())
        })
        notifyAsync('task_certified', task, memberId,
          `你完成的「${task.title}」已认证通过（${scoreNum} 星），获得 ${finalCredit} 积分${isCap ? '（队长 +50%）' : ''}`,
          { points: finalCredit, score: scoreNum })
      }

      // 全队同一份提交统一结算 → 任务一次性完成
      await db.collection('tasks').doc(taskId).update({
        data: { status: TASK_STATUS.COMPLETED, completed_at: db.serverDate(), updated_at: db.serverDate() }
      })
      await db.collection('task_submissions').doc(submission._id).update({
        data: { status: 'accepted', updated_at: db.serverDate() }
      })

      return {
        code: 0,
        message: '认证成功，全队成就已颁发',
        data: {
          achievementIds: createdAchIds,
          paidMembers: payList.length,
          captainBonusApplied: true,
          totalCredited,
          taskStatus: TASK_STATUS.COMPLETED
        }
      }
    }

    // —— 修复【Critical·多人任务奖励错发】——
    // 旧逻辑：固定读取 task.claimer_id（任务的首位认领者）作为奖励结算对象，
    //         导致多人任务（maxClaimants>1）的第 2..N 位认领者各自提交后，
    //         认证奖励会被错误地打入首位用户账户，本人无任何收益。
    // 新逻辑：优先使用「本次认证对应的 submission.submitter_id」作为真实受益人，
    //         同时校验 submitter_id 确实在任务 claimers 列表中，防止越权伪造提交后骗奖励。
    const actualBeneficiaryId = submission.submitter_id || task.claimer_id
    // —— 校验：受益人必须在任务的认领者列表中（兼容单人任务仅有 claimer_id 的老数据）——
    // 构造合法认领者 ID 集合：claimers 数组中的 user_id + 历史兼容字段 claimer_id
    const validClaimerIds = new Set([
      ...(Array.isArray(task.claimers) ? task.claimers.map(c => c.user_id).filter(Boolean) : []),
      task.claimer_id
    ])
    // 如果提交者不在合法认领者集合内，则直接拒绝认证（防越权）
    if (!validClaimerIds.has(actualBeneficiaryId)) {
      return { code: -1, message: '提交者不是该任务的合法认领者，无法认证' }
    }

    // —— 三段叠加完成条件门槛（V2.0）——
    // 受益人须「打卡达标 + 里程碑全部通过」才允许认证；
    // 存量已 pending 的老任务由 completion 的 legacyMilestones 规则自动放行，不会被锁死
    const completion = await computeCompletion(db, task, actualBeneficiaryId)
    if (!completion.milestonesMet) {
      const pendingNames = completion.milestones
        .filter(m => m.status !== 'approved')
        .map(m => m.title)
        .slice(0, 3)
        .join('、')
      return { code: -1, message: `该认领者尚有里程碑节点未通过审核（${pendingNames}），暂不能认证` }
    }
    if (task.task_type === 'checkin' && !completion.checkinMet) {
      return {
        code: -1,
        message: `该认领者打卡未达标（已通过 ${completion.checkinApprovedCount}/${completion.checkinRequired} 次），暂不能认证`
      }
    }

    // 根据真实受益人 ID 读取用户对象（用于后续值分加成、企业归属、经验等级等结算）
    const { data: claimer } = await db.collection('users')
      .doc(actualBeneficiaryId).get().catch(() => ({ data: null }))
    if (!claimer) {
      return { code: -1, message: '认领者不存在' }
    }

    // ===== v2.0 三体系结算：积分(节点公式) + 经验(节点累计) =====
    // 星级：从任务字段读取，缺省默认 1 星，避免脏数据导致 NaN
    const starLevel = task.star_level || 1
    // 难度系数枚举：调用 growth-rules 工具转换为 difficulty key（easy/normal/hard/extreme）
    const diffKey = growth.getDifficultyKey(task.difficulty)
    // 及时性系数：基于任务被认领的时间戳 vs 本次认证时间，判定 fast/normal/overdue
    const timeKey = growth.getTimeliness(task.claimed_at, new Date())
    // 值分加成系数：使用「真实受益人」的当前 zhiScore（而非首位认领者）做值分倍率
    const zhiScore = claimer.zhiScore || 100
    // 阶段里程碑节点数：有 milestones 数组则取长度，否则默认 1（与前端预估显示口径一致）
    const nodeCount = (Array.isArray(task.milestones) && task.milestones.length > 0)
      ? task.milestones.length
      : 1

    // 节点积分公式：星级 × 10 × 难度系数 × 及时性系数 × 值分加成倍率
    // 与文档§3.2、附录A.2 awardTaskNodePoints 伪代码完全一致
    const nodePoints = growth.calcNodePoints(starLevel, diffKey, timeKey, zhiScore)
    // 总积分 = 单节点积分 × 阶段里程碑节点总数
    const totalPoints = nodePoints * nodeCount
    // 单节点经验：星级 × 20（growth-rules 中常量，保证与前端预估一致）
    const nodeExp = growth.calcNodeExp(starLevel)
    // 全部节点完成的一次性加成经验：星级 × 30（用户完成所有里程碑的额外激励）
    const completionBonusExp = growth.calcCompletionBonusExp(starLevel)
    // 总经验 = 节点累计 + 全完成加成
    const totalExp = nodeExp * nodeCount + completionBonusExp

    // 企业锁定积分：按「受益人所属企业」入账，并应用 8000 上限（超出部分折半，防通胀）
    // 优先取任务所属 org_id（保证跨企业流转时不会串账），其次取用户自身 org_id
    const orgId = (task.org_id || claimer.org_id || '').trim()
    // 用户 pointsByOrg 分企业余额表（缺失默认空对象）
    const pbo = claimer.pointsByOrg || {}
    // 当前 orgId 对应的历史分桶（缺失默认 0 余额 + 空历史）
    const orgEntry0 = (orgId && pbo[orgId]) || { balance: 0, history: [] }
    // 当前余额：用于计算是否超出企业 8000 上限
    const curBal = orgEntry0.balance || 0
    // 应用积分上限：返回「实际应该入账」的积分数（超出 8000 的部分按 50% 折半计入）
    const creditedPoints = growth.applyPointsCap(totalPoints, curBal)
    // 构造 users 表更新对象：全局 points 镜像字段 + 分企业 pointsByOrg 双写保证一致性
    const userUpdate = { points: _.inc(creditedPoints), updated_at: db.serverDate() }
    // 仅当存在有效 orgId 时才写入分企业余额桶（避免产生空字符串 key 的脏桶）
    if (orgId) {
      userUpdate.pointsByOrg = Object.assign({}, pbo, {
        [orgId]: {
          // 新余额 = 旧余额 + 实际入账积分
          balance: curBal + creditedPoints,
          // 流水 history 追加一条来源记录（用于季度过期 >180 天 30% 核销）
          history: (orgEntry0.history || []).concat([{
            amount: creditedPoints,
            earnedAt: new Date().toISOString(),
            spent: 0,
            source: 'task_certify',
            taskId
          }])
        }
      })
    }

    // 1. 创建成就记录（保留旧字段兼容，新增 v2.0 节点结算明细）
    // —— 修复：user_id 固定改为 actualBeneficiaryId，确保受益人正确 ——
    const achievementData = {
      user_id: actualBeneficiaryId,
      user_name: claimer.nickname || task.claimer_name || '',
      user_avatar: claimer.avatar || task.claimer_avatar || '',
      task_id: taskId,
      task_title: task.title,
      task_description: task.description,
      star_level: starLevel,
      score: scoreNum,
      comment: comment.trim(),
      certifier_id: user._id,
      certifier_name: user.nickname || '管理者',
      submission_content: submission.content,
      submission_images: submission.images || [],
      // v2.0 节点结算明细（便于成就详情页展示与对账）
      points_reward: creditedPoints,
      node_count: nodeCount,
      node_points: nodePoints,
      node_exp: nodeExp,
      completion_bonus_exp: completionBonusExp,
      total_exp_reward: totalExp,
      difficulty_key: diffKey,
      timeliness_key: timeKey,
      zhi_score_bonus: growth.getZhiScorePointsBonus(zhiScore),
      certified_at: db.serverDate(),
      created_at: db.serverDate()
    }

    // 写入 achievements 集合，拿到记录 ID 供后续积分流水与通知关联
    const { _id: achievementId } = await db.collection('achievements')
      .add({ data: achievementData })

    // 2. 更新任务状态 —— 修复【多人任务完成判定】
    // 单人任务（max_claimants=1 或缺省）：本次认证通过即整个任务 COMPLETED
    // 多人任务（max_claimants>1）：需统计所有 claimers 是否都已有「已认证通过的 achievements 记录」，
    //   全部完成后才把 tasks.status 改为 COMPLETED；否则仍保持 IN_PROGRESS，供剩余认领者继续提交。
    const maxClaimants = Number(task.max_claimants) || 1
    let nextTaskStatus = TASK_STATUS.COMPLETED  // 单人默认直接完成
    if (maxClaimants > 1) {
      // 多人模式：列出所有合法认领者 ID（去重后的 Set）
      const allClaimerIds = Array.isArray(task.claimers)
        ? task.claimers.map(c => c.user_id).filter(Boolean)
        : (task.claimer_id ? [task.claimer_id] : [])
      // 统计该任务下「已获得成就」的认领者人数（去重后的 count）
      const { data: existingAchs } = await db.collection('achievements')
        .where({ task_id: taskId })
        .field({ user_id: true })
        .limit(100)
        .get()
      const certifiedSet = new Set(existingAchs.map(a => a.user_id))
      // 所有认领者都被认证过了？
      const allCertified = allClaimerIds.length > 0 && allClaimerIds.every(id => certifiedSet.has(id))
      nextTaskStatus = allCertified ? TASK_STATUS.COMPLETED : TASK_STATUS.IN_PROGRESS
    }
    // 执行 tasks 表更新
    await db.collection('tasks').doc(taskId).update({
      data: {
        status: nextTaskStatus,
        // 仅当最终状态是 COMPLETED 时才写 completed_at（多人任务仅最后一人触发）
        completed_at: nextTaskStatus === TASK_STATUS.COMPLETED ? db.serverDate() : task.completed_at,
        updated_at: db.serverDate()
      }
    })

    // 3. 标记当前提交为已接受（task_submissions 记录独立于任务状态，保证每次提交可追溯）
    await db.collection('task_submissions').doc(submission._id).update({
      data: { status: 'accepted', updated_at: db.serverDate() }
    })

    // 4. 创建积分流水（point_transactions）—— 修复：user_id 改为真实受益人
    await db.collection('point_transactions').add({
      data: {
        user_id: actualBeneficiaryId,
        task_id: taskId,
        task_title: task.title,
        amount: creditedPoints,
        type: 'earn',
        description: `任务「${task.title}」认证通过：${nodeCount}节点×${nodePoints}=${totalPoints}积分（实际入账${creditedPoints}，含企业上限折算）`,
        achievement_id: achievementId,
        created_at: db.serverDate()
      }
    })

    // 5. 更新用户积分（企业锁定 pointsByOrg + 镜像全局 points 供企业/开发者端过渡读取）
    // —— 修复：doc() 内改为真实受益人 ID
    await db.collection('users').doc(actualBeneficiaryId).update({ data: userUpdate })

    // 6. v2.0: 增加经验值（节点累计经验，走 exp 云函数统一 50 级体系）
    try {
      await cloud.callFunction({
        name: 'exp',
        data: {
          action: 'addExp',
          // —— 修复：exp 云函数内部也会按 userId 写入，必须是受益人本人 ——
          openid: claimer.openid,  // 传递 openid 供 exp 云函数 getUserByOpenid 定位用户（兼容内部调用）
          amount: totalExp,
          type: 'task_certified',
          reason: `任务「${task.title}」认证通过（${starLevel}星·${nodeCount}节点）`,
          relatedId: taskId
        }
      })
    } catch (e) {
      console.error('[certify] addExp error:', e)
    }

    // 7. V0.0.3: 检查成就解锁 —— 修复：所有统计口径改为 actualBeneficiaryId
    try {
      // 获取用户已完成的任务数（= 该用户的 achievements 记录总数）
      const { total: completedCount } = await db.collection('achievements')
        .where({ user_id: actualBeneficiaryId })
        .count()

      await cloud.callFunction({
        name: 'catalog',
        data: {
          action: 'checkUnlock',
          openid: claimer.openid,  // 显式传递受益人 openid，供 catalog 内部 getUserByOpenid
          conditionType: 'task_completed',
          currentValue: completedCount
        }
      })

      // 检查五星认证成就：本次评分 == 5 时统计历史累计五星认证数
      if (scoreNum === 5) {
        const { total: fiveStarCount } = await db.collection('achievements')
          .where({ user_id: actualBeneficiaryId, score: 5 })
          .count()
        await cloud.callFunction({
          name: 'catalog',
          data: {
            action: 'checkUnlock',
            openid: claimer.openid,
            conditionType: 'five_star_count',
            currentValue: fiveStarCount
          }
        })
      }

      // 检查等级成就（exp 已通过 addExp 更新了 level 字段，需重新读取最新值）
      const { data: claimerUser } = await db.collection('users').doc(actualBeneficiaryId).get().catch(() => ({ data: null }))
      if (claimerUser) {
        await cloud.callFunction({
          name: 'catalog',
          data: {
            action: 'checkUnlock',
            openid: claimer.openid,
            conditionType: 'level',
            currentValue: claimerUser.level || 1
          }
        })
      }
    } catch (e) {
      console.error('[certify] checkUnlock error:', e)
    }

    // 8. 异步通知认领者 —— 修复：改为通知本次认证的提交者（而非首位认领者）
    sendNotificationAsync('task_certified', task, actualBeneficiaryId, {
      thing1: task.title,
      number2: creditedPoints,
      time3: formatTime(new Date())
    })
    // 应用内消息（消息中心）：做任务的人收到「任务认证通过」
    notifyAsync('task_certified', task, actualBeneficiaryId,
      `你完成的「${task.title}」已认证通过（${scoreNum} 星），获得 ${creditedPoints} 积分`,
      { points: creditedPoints, score: scoreNum })

    return {
      code: 0,
      message: '认证成功，成就已颁发',
      data: {
        achievementId,
        score: scoreNum,
        nodeCount,
        nodePoints,
        totalPoints,
        creditedPoints,
        totalExp,
        beneficiaryId: actualBeneficiaryId,
        taskStatus: nextTaskStatus
      }
    }
  } catch (err) {
    // 手动回滚：删除本次流程已创建的成就记录（跨集合事务缺失时的防御性补偿）
    // 队长模型下一份提交会创建多条（每位成员一条），均带 task_id，故按 task_id 整组回滚；
    // 任务处于 pending 时该 task_id 下的成就均来自本次认证，certified_at 兜底避免误删历史数据。
    console.error('[certify] rollback needed:', err)
    try {
      const { data: achs } = await db.collection('achievements')
        .where({ task_id: taskId })
        .get()
      for (const ach of achs) {
        if (ach.certified_at) {
          await db.collection('achievements').doc(ach._id).remove()
        }
      }
    } catch (e) {
      // ignore：回滚失败不影响外层错误抛出，由运维根据日志补偿
    }
    throw err
  }
}

// ========== 驳回任务 ==========

async function rejectTask(user, event) {
  if (user.role !== 'leader') {
    return { code: -1, message: '只有管理者可以驳回任务' }
  }

  const { taskId, reason } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }

  if (!reason || !reason.trim()) {
    return { code: -1, message: '请填写驳回原因' }
  }

  const reasonText = reason.trim()
  if (reasonText.length < 10 || reasonText.length > 200) {
    return { code: -1, message: '驳回原因需在 10-200 字之间' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  if (task.publisher_id !== user._id) {
    return { code: -1, message: '只能驳回自己发布的任务' }
  }

  if (task.status !== TASK_STATUS.PENDING) {
    return { code: -1, message: '任务当前状态不可驳回' }
  }

  // 获取当前提交
  let submissionQuery = db.collection('task_submissions').where({ task_id: taskId })
  if (task.current_submission_id) {
    submissionQuery = db.collection('task_submissions').doc(task.current_submission_id)
  }

  const submissionResult = await submissionQuery.get().catch(() => ({ data: null }))
  const submission = submissionResult.data
    ? (Array.isArray(submissionResult.data) ? submissionResult.data[0] : submissionResult.data)
    : null

  if (!submission) {
    return { code: -1, message: '找不到提交记录' }
  }

  await db.collection('task_submissions').doc(submission._id).update({
    data: {
      status: 'rejected',
      reject_reason: reasonText,
      rejected_at: db.serverDate(),
      rejected_by: user._id,
      rejected_by_name: user.nickname || '管理者',
      updated_at: db.serverDate()
    }
  })

  await db.collection('tasks').doc(taskId).update({
    data: {
      status: TASK_STATUS.IN_PROGRESS,
      rejected_count: _.inc(1),
      updated_at: db.serverDate()
    }
  })

  // 异步通知认领者 —— 修复【多人任务驳回通知错发】：
  // 旧逻辑：固定通知 task.claimer_id（首位认领者），多人任务中被驳回的 submitter 本人收不到通知。
  // 新逻辑：优先通知本次被驳回的提交者 submission.submitter_id，兼容老数据兜底到 claimer_id。
  const actualNotifyUserId = submission.submitter_id || task.claimer_id
  sendNotificationAsync('task_rejected', task, actualNotifyUserId, {
    thing1: task.title,
    thing2: reasonText,
    time3: formatTime(new Date())
  })
  // 应用内消息（消息中心）：做任务的人收到「提交被驳回」（含驳回原因）
  notifyAsync('task_sub_rejected', task, actualNotifyUserId,
    `你在「${task.title}」的提交被驳回：${reasonText}`,
    { reason: reasonText })

  return {
    code: 0,
    message: '驳回成功',
    data: {
      taskId,
      status: TASK_STATUS.IN_PROGRESS,
      rejectedCount: (task.rejected_count || 0) + 1
    }
  }
}

// ========== 获取成就分享卡片数据 ==========

async function getShareCard(user, event) {
  const { achievementId } = event
  if (!achievementId) {
    return { code: -1, message: '缺少 achievementId' }
  }

  const { data: ach } = await db.collection('achievements').doc(achievementId).get()
    .catch(() => ({ data: null }))

  if (!ach) {
    return { code: -1, message: '成就不存在' }
  }

  // 生成小程序码（getUnlimited 每次调用都返回新 buffer，先查缓存）
  let qrcodeFileId = ach.qrcode_file_id || ''
  if (!qrcodeFileId) {
    try {
      // 调用 openapi 生成小程序码
      const scene = `id=${achievementId}`
      const page = 'pages/achievement-detail/achievement-detail'
      const result = await cloud.openapi.wxacode.getUnlimited({
        scene,
        page,
        checkPath: false,
        envVersion: 'release',
        width: 280
      })

      if (result && result.buffer) {
        // 上传到云存储
        const cloudPath = `qrcodes/achievement_${achievementId}_${Date.now()}.png`
        const uploadResult = await cloud.uploadFile({
          cloudPath,
          fileContent: result.buffer
        })
        qrcodeFileId = uploadResult.fileID

        // 缓存 fileID 到成就记录
        await db.collection('achievements').doc(achievementId).update({
          data: { qrcode_file_id: qrcodeFileId }
        })
      }
    } catch (err) {
      console.error('[getShareCard] qrcode generation failed:', err)
      // 小程序码生成失败不影响主流程，前端会用占位图
    }
  }

  return {
    code: 0,
    data: {
      achievementId: ach._id,
      taskTitle: ach.task_title,
      pointsReward: ach.points_reward,
      score: ach.score,
      certifierName: ach.certifier_name,
      certifiedAt: ach.certified_at,
      userName: ach.user_name,
      sharePath: `/pages/achievement-detail/achievement-detail?id=${achievementId}`,
      qrcodeFileId
    }
  }
}

// ========== 获取我的成就列表 ==========

async function listMyAchievements(user, event) {
  const page = event.page || 1
  const pageSize = event.pageSize || 20

  const { data: achievements } = await db.collection('achievements')
    .where({ user_id: user._id })
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()

  return {
    code: 0,
    data: achievements.map(formatAchievement)
  }
}

// ========== 获取指定用户的成就列表 ==========

async function listByUser(user, event) {
  const { userId } = event
  const page = event.page || 1
  const pageSize = event.pageSize || 20

  if (!userId) {
    return { code: -1, message: '缺少 userId' }
  }

  const { data: achievements } = await db.collection('achievements')
    .where({ user_id: userId })
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()

  return {
    code: 0,
    data: achievements.map(formatAchievement)
  }
}

// ========== 获取成就详情 ==========

async function getAchievementDetail(user, event) {
  const { achievementId } = event
  if (!achievementId) {
    return { code: -1, message: '缺少 achievementId' }
  }

  const { data: ach } = await db.collection('achievements').doc(achievementId).get()
    .catch(() => ({ data: null }))

  if (!ach) {
    return { code: -1, message: '成就不存在' }
  }

  return {
    code: 0,
    data: formatAchievement(ach)
  }
}

// ========== 格式化成就 ==========

function formatAchievement(ach) {
  return {
    id: ach._id,
    userId: ach.user_id,
    userName: ach.user_name,
    userAvatar: ach.user_avatar,
    taskId: ach.task_id,
    taskTitle: ach.task_title,
    taskDescription: ach.task_description,
    starLevel: ach.star_level,
    pointsReward: ach.points_reward,
    score: ach.score,
    comment: ach.comment,
    certifierId: ach.certifier_id,
    certifierName: ach.certifier_name,
    submissionContent: ach.submission_content,
    submissionImages: ach.submission_images || [],
    certifiedAt: ach.certified_at,
    completedAt: ach.certified_at,
    createdAt: ach.created_at
  }
}

// ========== 通知辅助 ==========

async function sendNotificationAsync(scene, task, recipientUserId, data) {
  if (!recipientUserId) return
  try {
    const { data: recipient } = await db.collection('users').doc(recipientUserId).get().catch(() => ({ data: null }))
    if (!recipient || !recipient.openid) return

    cloud.callFunction({
      name: 'notification',
      data: {
        action: 'sendSubscribeMessage',
        scene,
        taskId: task._id,
        touser: recipient.openid,
        page: `/pkg-task/task-detail/task-detail?id=${task._id}`,
        data,
        userId: recipientUserId
      }
    }).catch(err => console.error('[sendNotificationAsync] error:', err))
  } catch (err) {
    console.error('[sendNotificationAsync] error:', err)
  }
}

// ========== 应用内消息辅助（消息中心记录） ==========
// 与 sendNotificationAsync 互补：sendSubscribeMessage 只写订阅发送日志（不进消息中心），
// 这里统一走 notification.notify 并 skipSubscribe，避免与 sendNotificationAsync 双发微信服务通知。
function notifyAsync(type, task, recipientUserId, content, extra = {}) {
  if (!recipientUserId) return
  try {
    cloud.callFunction({
      name: 'notification',
      data: {
        action: 'notify',
        type,
        userId: recipientUserId,
        taskId: task._id,
        content,
        extra: { taskTitle: task.title, ...extra },
        skipSubscribe: true
      }
    }).catch(err => console.error('[notifyAsync] error:', err))
  } catch (err) {
    console.error('[notifyAsync] error:', err)
  }
}

function formatTime(date) {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  if (isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
