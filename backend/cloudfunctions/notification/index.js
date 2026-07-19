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
      // ===== V0.1.0 消息中心 =====
      case 'notify':
        return await notify(event)
      case 'listMine':
        return await listMine(event)
      case 'unreadCount':
        return await unreadCount(event)
      case 'markRead':
        return await markRead(event)
      case 'markAllRead':
        return await markAllRead(event)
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

// ========== V0.1.0 消息中心 ==========
// 业务通知与订阅消息解耦：消息中心记录必写；订阅消息仅在配置模板后发送

const MESSAGE_TYPE = {
  task_approved: { icon: '✅', title: '任务审批通过' },
  task_rejected: { icon: '❌', title: '任务被驳回' },
  task_certified: { icon: '🏆', title: '任务认证通过' },
  task_sub_rejected: { icon: '⚠️', title: '提交被驳回' },
  system: { icon: '📢', title: '系统通知' }
}

/**
 * 发送应用内消息（供其他云函数调用）
 * 1. 写消息中心记录（必做）
 * 2. 若配置了订阅消息模板，顺带发微信服务通知（尽力而为）
 */
async function notify(event) {
  const { type, userId, taskId, content, extra = {} } = event

  if (!MESSAGE_TYPE[type]) {
    return { code: -1, message: `未知消息类型: ${type}` }
  }
  if (!userId) {
    return { code: -1, message: '缺少 userId' }
  }

  const recipient = await getUserById(userId)
  if (!recipient) {
    return { code: -1, message: '接收人不存在' }
  }

  const meta = MESSAGE_TYPE[type]
  const record = {
    user_id: userId,
    openid: recipient.openid || '',
    kind: 'in_app',           // in_app=消息中心 / subscribe=订阅消息发送日志
    type,
    icon: meta.icon,
    title: meta.title,
    content: content || '',
    task_id: taskId || '',
    read: false,
    extra,
    created_at: db.serverDate()
  }

  const { _id } = await db.collection('notification_records').add({ data: record })

  // 尝试发订阅消息（模板未配置则静默跳过）
  trySendSubscribe(type, recipient, taskId, extra)

  return { code: 0, message: '消息已送达', data: { messageId: _id } }
}

// 消息类型 → 订阅消息场景与数据映射（模板配置后生效）
function trySendSubscribe(type, recipient, taskId, extra) {
  const sceneMap = {
    task_approved: 'task_certified',  // 复用认证通过模板（任务名称/获得积分/认证时间）
    task_rejected: 'task_rejected'    // 任务名称/驳回原因/驳回时间
  }
  const scene = sceneMap[type]
  if (!scene || !TEMPLATE_IDS[scene] || !recipient.openid) return

  const now = formatTime(new Date())
  const dataMap = {
    task_certified: { thing1: extra.taskTitle || '任务', number2: String(extra.points || 0), time3: now },
    task_rejected: { thing1: extra.taskTitle || '任务', thing2: (extra.reason || '不符合要求').slice(0, 20), time3: now }
  }

  safeSend({
    scene,
    taskId,
    touser: recipient.openid,
    page: taskId ? `/pages/task-detail/task-detail?id=${taskId}` : '',
    data: buildTemplateData(scene, dataMap[scene] || {}),
    userId: recipient._id
  }).catch(err => console.error('[trySendSubscribe] error:', err))
}

/**
 * 我的消息列表
 */
async function listMine(event) {
  const { OPENID } = cloud.getWXContext()
  const { page = 1, pageSize = 20 } = event

  const user = await getUserByOpenid(OPENID)
  if (!user) return { code: -1, message: '用户不存在，请先登录' }

  const where = { user_id: user._id, kind: 'in_app' }
  const { total } = await db.collection('notification_records').where(where).count()
  const { data: list } = await db.collection('notification_records')
    .where(where)
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()

  return {
    code: 0,
    data: {
      list: list.map(m => ({
        id: m._id,
        type: m.type,
        icon: m.icon || '📢',
        title: m.title,
        content: m.content || '',
        taskId: m.task_id || '',
        read: !!m.read,
        createdAt: m.created_at
      })),
      total,
      hasMore: page * pageSize < total
    }
  }
}

/**
 * 未读消息数（个人中心红点）
 */
async function unreadCount(event) {
  const { OPENID } = cloud.getWXContext()
  const user = await getUserByOpenid(OPENID)
  if (!user) return { code: -1, message: '用户不存在，请先登录' }

  const { total } = await db.collection('notification_records')
    .where({ user_id: user._id, kind: 'in_app', read: false })
    .count()

  return { code: 0, data: { count: total } }
}

/**
 * 标记单条已读
 */
async function markRead(event) {
  const { OPENID } = cloud.getWXContext()
  const { messageId } = event
  if (!messageId) return { code: -1, message: '缺少 messageId' }

  const user = await getUserByOpenid(OPENID)
  if (!user) return { code: -1, message: '用户不存在，请先登录' }

  await db.collection('notification_records')
    .where({ _id: messageId, user_id: user._id })
    .update({ data: { read: true, read_at: db.serverDate() } })

  return { code: 0, message: '已读' }
}

/**
 * 全部标记已读
 */
async function markAllRead(event) {
  const { OPENID } = cloud.getWXContext()
  const user = await getUserByOpenid(OPENID)
  if (!user) return { code: -1, message: '用户不存在，请先登录' }

  await db.collection('notification_records')
    .where({ user_id: user._id, kind: 'in_app', read: false })
    .update({ data: { read: true, read_at: db.serverDate() } })

  return { code: 0, message: '全部已读' }
}

async function getUserByOpenid(openid) {
  if (!openid) return null
  const { data: users } = await db.collection('users').where({ openid }).get()
  return users.length > 0 ? users[0] : null
}

// 导出工具供其他云函数调用（注意：不能整体替换 module.exports，会覆盖 exports.main）
Object.assign(module.exports, {
  TEMPLATE_IDS,
  SCENE_FIELDS,
  buildTemplateData,
  safeSend,
  formatTime
})
