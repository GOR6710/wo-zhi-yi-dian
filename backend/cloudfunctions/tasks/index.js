const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

/**
 * tasks 云函数 - 任务管理
 *
 * actions:
 *   - create:       发布任务（leader）
 *   - listOpen:     获取开放认领的任务列表（employee）
 *   - listMine:     获取我发布的任务（leader）
 *   - listClaimed:  获取我认领的任务（employee）
 *   - getDetail:    获取任务详情
 *   - claim:        认领任务
 *   - unclaim:      取消认领
 *   - submit:       提交完成凭证
 *   - listPending:  获取待认证任务（leader）
 */

// 任务状态枚举
const TASK_STATUS = {
  OPEN: 'open',           // 开放认领
  IN_PROGRESS: 'in_progress', // 进行中（已认领）
  PENDING: 'pending',     // 待认证（已提交）
  COMPLETED: 'completed',  // 已完成
  CANCELLED: 'cancelled'   // 已取消
}

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { action } = event

  try {
    // 获取当前用户
    const user = await getUserByOpenid(OPENID)
    if (!user) {
      return { code: -1, message: '用户不存在，请先登录' }
    }

    switch (action) {
      case 'create':
        return await createTask(user, event)
      case 'listOpen':
        return await listOpenTasks(user, event)
      case 'listMine':
        return await listMyTasks(user, event)
      case 'listClaimed':
        return await listClaimedTasks(user, event)
      case 'getDetail':
        return await getTaskDetail(user, event)
      case 'claim':
        return await claimTask(user, event)
      case 'unclaim':
        return await unclaimTask(user, event)
      case 'submit':
        return await submitTask(user, event)
      case 'listPending':
        return await listPendingTasks(user, event)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[tasks] error:', err)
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

// ========== 发布任务 ==========

async function createTask(user, event) {
  if (user.role !== 'leader') {
    return { code: -1, message: '只有领导可以发布任务' }
  }

  const { title, description, starLevel, deadline, pointsReward } = event

  // 参数校验
  if (!title || !title.trim()) {
    return { code: -1, message: '任务标题不能为空' }
  }
  if (!description || !description.trim()) {
    return { code: -1, message: '任务描述不能为空' }
  }
  const star = parseInt(starLevel)
  if (isNaN(star) || star < 1 || star > 5) {
    return { code: -1, message: '星级必须是1-5的整数' }
  }
  const reward = parseInt(pointsReward)
  if (isNaN(reward) || reward <= 0) {
    return { code: -1, message: '积分奖励必须大于0' }
  }

  // 0.0.1版本限制：每人最多同时发布1个3星及以下任务
  if (star <= 3) {
    const { total } = await db.collection('tasks')
      .where({
        publisher_id: user._id,
        star_level: _.lte(3),
        status: _.in([TASK_STATUS.OPEN, TASK_STATUS.IN_PROGRESS, TASK_STATUS.PENDING])
      })
      .count()
    if (total >= 1) {
      return { code: -1, message: '0.0.1版本限制：每人最多同时发布1个3星及以下任务' }
    }
  }

  const taskData = {
    title: title.trim(),
    description: description.trim(),
    star_level: star,
    deadline: deadline ? new Date(deadline) : null,
    points_reward: reward,
    status: TASK_STATUS.OPEN,
    publisher_id: user._id,
    publisher_name: user.nickname || '领导',
    publisher_avatar: user.avatar || '',
    claimer_id: '',
    claimer_name: '',
    claimer_avatar: '',
    org_id: user.org_id || '',
    org_name: user.org_name || '',
    created_at: db.serverDate(),
    updated_at: db.serverDate(),
    claimed_at: null,
    submitted_at: null,
    completed_at: null
  }

  const { _id } = await db.collection('tasks').add({ data: taskData })

  return {
    code: 0,
    message: '任务发布成功',
    data: { taskId: _id, ...taskData }
  }
}

// ========== 获取开放认领的任务列表 ==========

async function listOpenTasks(user, event) {
  const page = event.page || 1
  const pageSize = event.pageSize || 20

  const { data: tasks } = await db.collection('tasks')
    .where({
      org_id: user.org_id || _.exists(true),
      status: TASK_STATUS.OPEN
    })
    .orderBy('star_level', 'desc')
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()

  return {
    code: 0,
    data: tasks.map(formatTask)
  }
}

// ========== 获取我发布的任务 ==========

async function listMyTasks(user, event) {
  const { data: tasks } = await db.collection('tasks')
    .where({ publisher_id: user._id })
    .orderBy('created_at', 'desc')
    .get()

  return {
    code: 0,
    data: tasks.map(formatTask)
  }
}

// ========== 获取我认领的任务 ==========

async function listClaimedTasks(user, event) {
  const { data: tasks } = await db.collection('tasks')
    .where({ claimer_id: user._id })
    .orderBy('created_at', 'desc')
    .get()

  return {
    code: 0,
    data: tasks.map(formatTask)
  }
}

// ========== 获取任务详情 ==========

async function getTaskDetail(user, event) {
  const { taskId } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  // 如果任务已提交，获取提交记录
  let submission = null
  if (task.status === TASK_STATUS.PENDING || task.status === TASK_STATUS.COMPLETED) {
    const { data: subs } = await db.collection('task_submissions')
      .where({ task_id: taskId })
      .orderBy('created_at', 'desc')
      .limit(1)
      .get()
    if (subs.length > 0) {
      submission = subs[0]
    }
  }

  // 如果已完成，获取成就记录
  let achievement = null
  if (task.status === TASK_STATUS.COMPLETED) {
    const { data: achs } = await db.collection('achievements')
      .where({ task_id: taskId })
      .limit(1)
      .get()
    if (achs.length > 0) {
      achievement = achs[0]
    }
  }

  return {
    code: 0,
    data: {
      ...formatTask(task),
      submission: submission ? {
        id: submission._id,
        content: submission.content,
        images: submission.images || [],
        submittedAt: submission.created_at
      } : null,
      achievement: achievement ? {
        id: achievement._id,
        score: achievement.score,
        comment: achievement.comment,
        certifiedAt: achievement.certified_at
      } : null
    }
  }
}

// ========== 认领任务 ==========

async function claimTask(user, event) {
  const { taskId } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  if (task.status !== TASK_STATUS.OPEN) {
    return { code: -1, message: '任务当前状态不可认领' }
  }

  if (task.publisher_id === user._id) {
    return { code: -1, message: '不能认领自己发布的任务' }
  }

  await db.collection('tasks').doc(taskId).update({
    data: {
      status: TASK_STATUS.IN_PROGRESS,
      claimer_id: user._id,
      claimer_name: user.nickname || '员工',
      claimer_avatar: user.avatar || '',
      claimed_at: db.serverDate(),
      updated_at: db.serverDate()
    }
  })

  return {
    code: 0,
    message: '认领成功'
  }
}

// ========== 取消认领 ==========

async function unclaimTask(user, event) {
  const { taskId } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  if (task.claimer_id !== user._id) {
    return { code: -1, message: '只能取消自己认领的任务' }
  }

  if (task.status !== TASK_STATUS.IN_PROGRESS) {
    return { code: -1, message: '任务当前状态不可取消认领' }
  }

  await db.collection('tasks').doc(taskId).update({
    data: {
      status: TASK_STATUS.OPEN,
      claimer_id: '',
      claimer_name: '',
      claimer_avatar: '',
      claimed_at: null,
      updated_at: db.serverDate()
    }
  })

  return {
    code: 0,
    message: '已取消认领'
  }
}

// ========== 提交完成凭证 ==========

async function submitTask(user, event) {
  const { taskId, content, images } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }
  if (!content || !content.trim()) {
    return { code: -1, message: '提交说明不能为空' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  if (task.claimer_id !== user._id) {
    return { code: -1, message: '只能提交自己认领的任务' }
  }

  if (task.status !== TASK_STATUS.IN_PROGRESS) {
    return { code: -1, message: '任务当前状态不可提交' }
  }

  // 0.0.1版本：一次提交即进入认证流程
  const imgList = Array.isArray(images) ? images.slice(0, 3) : []

  // 创建提交记录
  const { _id: submissionId } = await db.collection('task_submissions').add({
    data: {
      task_id: taskId,
      task_title: task.title,
      submitter_id: user._id,
      submitter_name: user.nickname || '员工',
      submitter_avatar: user.avatar || '',
      content: content.trim(),
      images: imgList,
      created_at: db.serverDate()
    }
  })

  // 更新任务状态
  await db.collection('tasks').doc(taskId).update({
    data: {
      status: TASK_STATUS.PENDING,
      submitted_at: db.serverDate(),
      updated_at: db.serverDate()
    }
  })

  return {
    code: 0,
    message: '提交成功，等待认证',
    data: { submissionId }
  }
}

// ========== 获取待认证任务列表 ==========

async function listPendingTasks(user, event) {
  if (user.role !== 'leader') {
    return { code: -1, message: '只有领导可以查看待认证任务' }
  }

  const { data: tasks } = await db.collection('tasks')
    .where({
      publisher_id: user._id,
      status: TASK_STATUS.PENDING
    })
    .orderBy('submitted_at', 'asc')
    .get()

  return {
    code: 0,
    data: tasks.map(formatTask)
  }
}

// ========== 格式化任务 ==========

function formatTask(task) {
  return {
    id: task._id,
    title: task.title,
    description: task.description,
    starLevel: task.star_level,
    deadline: task.deadline,
    pointsReward: task.points_reward,
    status: task.status,
    publisherId: task.publisher_id,
    publisherName: task.publisher_name,
    publisherAvatar: task.publisher_avatar,
    claimerId: task.claimer_id,
    claimerName: task.claimer_name,
    claimerAvatar: task.claimer_avatar,
    orgId: task.org_id,
    orgName: task.org_name,
    createdAt: task.created_at,
    claimedAt: task.claimed_at,
    submittedAt: task.submitted_at,
    completedAt: task.completed_at
  }
}
