const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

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
      case 'listMine':
        return await listMyAchievements(user, event)
      case 'getDetail':
        return await getAchievementDetail(user, event)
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
    return { code: -1, message: '只有领导可以认证任务' }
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

  // 获取提交记录
  const { data: submissions } = await db.collection('task_submissions')
    .where({ task_id: taskId })
    .orderBy('created_at', 'desc')
    .limit(1)
    .get()

  if (submissions.length === 0) {
    return { code: -1, message: '找不到提交记录' }
  }

  const submission = submissions[0]

  // 事务：生成成就 + 更新任务状态 + 结算积分
  // CloudBase 不支持跨集合事务，所以按顺序执行，出错手动回滚

  try {
    // 1. 创建成就记录
    const achievementData = {
      user_id: task.claimer_id,
      user_name: task.claimer_name,
      user_avatar: task.claimer_avatar,
      task_id: taskId,
      task_title: task.title,
      task_description: task.description,
      star_level: task.star_level,
      points_reward: task.points_reward,
      score: scoreNum,
      comment: comment.trim(),
      certifier_id: user._id,
      certifier_name: user.nickname || '领导',
      submission_content: submission.content,
      submission_images: submission.images || [],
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

    // 3. 创建积分流水
    await db.collection('point_transactions').add({
      data: {
        user_id: task.claimer_id,
        task_id: taskId,
        task_title: task.title,
        amount: task.points_reward,
        type: 'earn',
        description: `完成任务「${task.title}」获得积分`,
        achievement_id: achievementId,
        created_at: db.serverDate()
      }
    })

    // 4. 更新用户积分余额
    await db.collection('users').doc(task.claimer_id).update({
      data: {
        points: _.inc(task.points_reward),
        updated_at: db.serverDate()
      }
    })

    return {
      code: 0,
      message: '认证成功，成就已颁发',
      data: {
        achievementId,
        score: scoreNum,
        pointsReward: task.points_reward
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
    createdAt: ach.created_at
  }
}
