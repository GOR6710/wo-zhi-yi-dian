const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

/**
 * notification 云函数 - 订阅消息发送
 *
 * actions:
 *   - sendSubscribeMessage: 发送单条订阅消息
 *   - sendDeadlineReminders: 批量发送截止提醒（定时触发器调用）
 */

// 模板 ID 环境变量
const TEMPLATE_IDS = {
  task_claimed: process.env.TEMPLATE_CLAIMED || '',
  task_submitted: process.env.TEMPLATE_SUBMITTED || '',
  task_rejected: process.env.TEMPLATE_REJECTED || '',
  task_certified: process.env.TEMPLATE_CERTIFIED || '',
  deadline_reminder: process.env.TEMPLATE_DEADLINE || ''
}

// 场景 -> 模板数据字段映射（需与申请的模板关键词对齐）
const SCENE_FIELDS = {
  task_claimed: ['thing1', 'name2', 'time3'],      // 任务名称、认领人、认领时间
  task_submitted: ['thing1', 'name2', 'time3'],    // 任务名称、提交人、提交时间
  task_rejected: ['thing1', 'thing2', 'time3'],    // 任务名称、驳回原因、驳回时间
  task_certified: ['thing1', 'number2', 'time3'],  // 任务名称、获得积分、认证时间
  deadline_reminder: ['thing1', 'time2', 'thing3'] // 任务名称、截止时间、剩余时间
}

exports.main = async (event, context) => {
  const { action } = event

  try {
    switch (action) {
      case 'sendSubscribeMessage':
        return await sendSubscribeMessage(event)
      case 'sendDeadlineReminders':
        return await sendDeadlineReminders()
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[notification] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

// ========== 发送单条订阅消息 ==========

async function sendSubscribeMessage(event) {
  const { scene, taskId, achievementId, touser, page, data } = event

  if (!scene || !SCENE_FIELDS[scene]) {
    return { code: -1, message: '未知消息场景' }
  }

  const templateId = TEMPLATE_IDS[scene]
  if (!templateId) {
    return { code: -1, message: `未配置模板 ID: ${scene}` }
  }

  if (!touser) {
    return { code: -1, message: '缺少接收人 openid' }
  }

  const recordData = {
    user_id: event.userId || '',
    openid: touser,
    template_id: templateId,
    scene,
    task_id: taskId || '',
    achievement_id: achievementId || '',
    status: 'sent',
    result: {},
    created_at: db.serverDate()
  }

  // 用 buildTemplateData 将裸值包装为 { value: xxx } 格式
  const wrappedData = buildTemplateData(scene, data || {})

  try {
    const result = await cloud.openapi.subscribeMessage.send({
      touser,
      templateId,
      page: page || '',
      data: wrappedData
    })

    recordData.result = result
    await db.collection('notification_records').add({ data: recordData })

    return { code: 0, message: '发送成功', data: result }
  } catch (err) {
    recordData.status = 'failed'
    recordData.result = { errCode: err.errCode, errMsg: err.errMsg }
    await db.collection('notification_records').add({ data: recordData })

    console.error('[sendSubscribeMessage] failed:', err)
    return { code: -1, message: err.message || '发送失败' }
  }
}

// ========== 截止提醒定时任务 ==========

async function sendDeadlineReminders() {
  const now = new Date()
  const deadlineBefore = new Date(now.getTime() + 24 * 60 * 60 * 1000)

  const { data: tasks } = await db.collection('tasks')
    .where({
      status: _.in(['open', 'in_progress']),
      deadline: _.gte(now).lte(deadlineBefore)
    })
    .limit(100)
    .get()

  let sent = 0
  let failed = 0

  for (const task of tasks) {
    const alreadySent = await checkAlreadySent(task._id, 'deadline_reminder')
    if (alreadySent) continue

    const remainHours = Math.ceil((task.deadline - now) / (60 * 60 * 1000))
    const data = buildTemplateData('deadline_reminder', {
      thing1: task.title,
      time2: formatTime(task.deadline),
      thing3: `还剩约 ${remainHours} 小时`
    })

    // 发给发布者
    if (task.publisher_id) {
      const publisher = await getUserById(task.publisher_id)
      if (publisher && publisher.openid) {
        const result = await safeSend({
          scene: 'deadline_reminder',
          taskId: task._id,
          touser: publisher.openid,
          page: `/pages/task-detail/task-detail?id=${task._id}`,
          data,
          userId: publisher._id
        })
        result.success ? sent++ : failed++
      }
    }

    // 发给认领者
    if (task.claimer_id) {
      const claimer = await getUserById(task.claimer_id)
      if (claimer && claimer.openid) {
        const result = await safeSend({
          scene: 'deadline_reminder',
          taskId: task._id,
          touser: claimer.openid,
          page: `/pages/task-detail/task-detail?id=${task._id}`,
          data,
          userId: claimer._id
        })
        result.success ? sent++ : failed++
      }
    }
  }

  return {
    code: 0,
    message: `截止提醒发送完成：成功 ${sent} 条，失败 ${failed} 条`,
    data: { sent, failed }
  }
}

// ========== 工具函数 ==========

async function getUserById(userId) {
  if (!userId) return null
  const { data: user } = await db.collection('users').doc(userId).get().catch(() => ({ data: null }))
  return user
}

async function checkAlreadySent(taskId, scene) {
  const { total } = await db.collection('notification_records')
    .where({ task_id: taskId, scene })
    .count()
  return total > 0
}

async function safeSend(params) {
  const templateId = TEMPLATE_IDS[params.scene]
  if (!templateId || !params.touser) {
    return { success: false }
  }

  const recordData = {
    user_id: params.userId || '',
    openid: params.touser,
    template_id: templateId,
    scene: params.scene,
    task_id: params.taskId || '',
    achievement_id: params.achievementId || '',
    status: 'sent',
    result: {},
    created_at: db.serverDate()
  }

  try {
    const result = await cloud.openapi.subscribeMessage.send({
      touser: params.touser,
      templateId,
      page: params.page || '',
      data: params.data || {}
    })
    recordData.result = result
    await db.collection('notification_records').add({ data: recordData })
    return { success: true, result }
  } catch (err) {
    recordData.status = 'failed'
    recordData.result = { errCode: err.errCode, errMsg: err.errMsg }
    await db.collection('notification_records').add({ data: recordData })
    console.error('[safeSend] failed:', err)
    return { success: false }
  }
}

function buildTemplateData(scene, values) {
  const fields = SCENE_FIELDS[scene] || []
  const data = {}
  fields.forEach(field => {
    if (values[field]) {
      data[field] = { value: values[field] }
    }
  })
  return data
}

function formatTime(date) {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  if (isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// 导出工具供其他云函数调用
module.exports = {
  TEMPLATE_IDS,
  SCENE_FIELDS,
  buildTemplateData,
  safeSend,
  formatTime
}
