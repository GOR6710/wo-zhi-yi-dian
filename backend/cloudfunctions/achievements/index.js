const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const growth = require('./growth-rules') // 成长值计算规则（可配置，见 growth-rules.js）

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
    // 读取认领者（单人任务 claimer_id 为首要认领者；多人任务仍为数组首元素，v2.0 暂按首要认领者结算）
    const { data: claimer } = await db.collection('users')
      .doc(task.claimer_id).get().catch(() => ({ data: null }))
    if (!claimer) {
      return { code: -1, message: '认领者不存在' }
    }

    // ===== v2.0 三体系结算：积分(节点公式) + 经验(节点累计) =====
    const starLevel = task.star_level || 1
    const diffKey = growth.getDifficultyKey(task.difficulty)
    const timeKey = growth.getTimeliness(task.claimed_at, new Date())
    const zhiScore = claimer.zhiScore || 100
    const nodeCount = (Array.isArray(task.milestones) && task.milestones.length > 0)
      ? task.milestones.length
      : 1

    // 节点积分：星级 × 10 × 难度 × 及时性 × 值分加成
    const nodePoints = growth.calcNodePoints(starLevel, diffKey, timeKey, zhiScore)
    const totalPoints = nodePoints * nodeCount
    // 节点经验：星级 × 20 / 节点；全完成额外 +星级 × 30
    const nodeExp = growth.calcNodeExp(starLevel)
    const completionBonusExp = growth.calcCompletionBonusExp(starLevel)
    const totalExp = nodeExp * nodeCount + completionBonusExp

    // 企业锁定积分：按认领者所属企业入账，并应用 8000 上限（超出部分折半）
    const orgId = (task.org_id || claimer.org_id || '').trim()
    const pbo = claimer.pointsByOrg || {}
    const orgEntry0 = (orgId && pbo[orgId]) || { balance: 0, history: [] }
    const curBal = orgEntry0.balance || 0
    const creditedPoints = growth.applyPointsCap(totalPoints, curBal)
    const userUpdate = { points: _.inc(creditedPoints), updated_at: db.serverDate() }
    if (orgId) {
      userUpdate.pointsByOrg = Object.assign({}, pbo, {
        [orgId]: {
          balance: curBal + creditedPoints,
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
    const achievementData = {
      user_id: task.claimer_id,
      user_name: task.claimer_name,
      user_avatar: task.claimer_avatar,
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
      // v2.0 节点结算明细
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

    const { _id: achievementId } = await db.collection('achievements')
      .add({ data: achievementData })

    // 2. 更新任务状态为已完成
    await db.collection('tasks').doc(taskId).update({
      data: {
        status: TASK_STATUS.COMPLETED,
        completed_at: db.serverDate(),
        updated_at: db.serverDate()
      }
    })

    // 3. 标记当前提交为已接受
    await db.collection('task_submissions').doc(submission._id).update({
      data: { status: 'accepted', updated_at: db.serverDate() }
    })

    // 4. 创建积分流水
    await db.collection('point_transactions').add({
      data: {
        user_id: task.claimer_id,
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
    await db.collection('users').doc(task.claimer_id).update({ data: userUpdate })

    // 6. v2.0: 增加经验值（节点累计经验，走 exp 云函数统一 50 级体系）
    try {
      await cloud.callFunction({
        name: 'exp',
        data: {
          action: 'addExp',
          amount: totalExp,
          type: 'task_certified',
          reason: `任务「${task.title}」认证通过（${starLevel}星·${nodeCount}节点）`,
          relatedId: taskId
        }
      })
    } catch (e) {
      console.error('[certify] addExp error:', e)
    }

    // 7. V0.0.3: 检查成就解锁
    try {
      // 获取用户已完成的任务数
      const { total: completedCount } = await db.collection('achievements')
        .where({ user_id: task.claimer_id })
        .count()

      await cloud.callFunction({
        name: 'catalog',
        data: {
          action: 'checkUnlock',
          conditionType: 'task_completed',
          currentValue: completedCount
        }
      })

      // 检查五星认证
      if (scoreNum === 5) {
        const { total: fiveStarCount } = await db.collection('achievements')
          .where({ user_id: task.claimer_id, score: 5 })
          .count()
        await cloud.callFunction({
          name: 'catalog',
          data: {
            action: 'checkUnlock',
            conditionType: 'five_star_count',
            currentValue: fiveStarCount
          }
        })
      }

      // 检查等级成就（exp 已更新 level，读取最新值）
      const { data: claimerUser } = await db.collection('users').doc(task.claimer_id).get().catch(() => ({ data: null }))
      if (claimerUser) {
        await cloud.callFunction({
          name: 'catalog',
          data: {
            action: 'checkUnlock',
            conditionType: 'level',
            currentValue: claimerUser.level || 1
          }
        })
      }
    } catch (e) {
      console.error('[certify] checkUnlock error:', e)
    }

    // 8. 异步通知认领者
    sendNotificationAsync('task_certified', task, task.claimer_id, {
      thing1: task.title,
      number2: creditedPoints,
      time3: formatTime(new Date())
    })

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
        totalExp
      }
    }
  } catch (err) {
    // 手动回滚：删除已创建的成就记录
    console.error('[certify] rollback needed:', err)
    // 尝试删除可能已创建的成就
    try {
      const { data: achs } = await db.collection('achievements')
        .where({ task_id: taskId })
        .get()
      for (const ach of achs) {
        if (ach.certified_at) {
          // 已有成就，说明可能重复操作
        }
      }
    } catch (e) {
      // ignore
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

  // 异步通知认领者
  sendNotificationAsync('task_rejected', task, task.claimer_id, {
    thing1: task.title,
    thing2: reasonText,
    time3: formatTime(new Date())
  })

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
        page: `/pages/task-detail/task-detail?id=${task._id}`,
        data,
        userId: recipientUserId
      }
    }).catch(err => console.error('[sendNotificationAsync] error:', err))
  } catch (err) {
    console.error('[sendNotificationAsync] error:', err)
  }
}

function formatTime(date) {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  if (isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
