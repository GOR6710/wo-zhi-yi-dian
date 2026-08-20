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
 *   - sendCheckinReminders: 批量发送每日打卡提醒（定时触发器调用）
 */

// 模板 ID 环境变量（与 frontend/config/notification.js 保持同步）
const TEMPLATE_IDS = {
  task_claimed: process.env.TEMPLATE_CLAIMED || '',
  task_submitted: process.env.TEMPLATE_SUBMITTED || '',
  task_rejected: process.env.TEMPLATE_REJECTED || '',
  task_certified: process.env.TEMPLATE_CERTIFIED || '',
  deadline_reminder: process.env.TEMPLATE_DEADLINE || '',
  checkin_submitted: process.env.TEMPLATE_CHECKIN_SUBMITTED || '',
  checkin_reminder: process.env.TEMPLATE_CHECKIN_REMINDER || '', // 与 checkin_submitted 共用「打卡提醒」模板
  checkin_approved: process.env.TEMPLATE_CHECKIN_APPROVED || '',
  checkin_rejected: process.env.TEMPLATE_CHECKIN_REJECTED || '',
  achievement: process.env.TEMPLATE_ACHIEVEMENT || ''
}

// 场景 -> 模板数据字段映射（⚠️ 必须与微信后台模板详情页的"详细内容"字段字母完全一致！）
//
// 已申请的 4 个模板的实际字段（2026-07-27 从微信后台截图核对）：
//   日程任务提醒：thing1(任务名称) name2(完成人) time3(完成时间) thing4(完成日期)
//   打卡提醒：     thing9(打卡名称) thing11(打卡人) time7(打卡时间) thing14(打卡地点) thing5(完成进度)
//   服务进度提醒： thing4(处理任务) time1(时间) phrase5(当前状态) time6(完成时间)
//   活动奖励提醒： thing1(活动名称) time3(时间) thing2(活动奖励)
const SCENE_FIELDS = {
  // ── 日程任务提醒（CLAIMED + SUBMITTED 共用）──
  task_claimed: ['thing1', 'name2', 'time3'],       // 任务名称、认领人、认领时间
  task_submitted: ['thing1', 'name2', 'time3'],     // 任务名称、提交人、提交时间

  // ── 驳回类（共用「审核结果通知」模板）──
  // 实际字段（2026-07-27 微信后台截图核对）：thing2=店名(任务名) thing3=申请人 phrase4=审批结果 time5=审核时间 thing9=审核意见
  task_rejected: ['thing2', 'thing3', 'phrase4', 'time5', 'thing9'],     // 任务名、被驳回人、驳回结果、驳回时间、驳回原因
  checkin_rejected: ['thing2', 'thing3', 'phrase4', 'time5', 'thing9'],  // 打卡名、打卡人、驳回结果、驳回时间、驳回原因

  // ── 截止/进度提醒（服务进度提醒）──
  deadline_reminder: ['thing4', 'time1', 'phrase5', 'time6'], // 处理任务、时间、当前状态、完成时间

  // ── 认证通过（复用成就模板或独立，暂用旧字段）──
  task_certified: ['thing1', 'thing2', 'time3'],    // 任务名称、奖励/积分、认证时间

  // ── 打卡提醒（CHECKIN_SUBMITTED + CHECKIN_REMINDER 共用）──
  checkin_submitted: ['thing9', 'thing11', 'time7', 'thing14', 'thing5'], // 打卡名称、打卡人、时间、地点、进度
  checkin_reminder: ['thing9', 'thing11', 'time7', 'thing14', 'thing5'],  // 每日到点提醒认领者打卡
  checkin_approved: ['thing9', 'time7', 'thing14'],  // 打卡名称、审批时间、审批意见（暂用打卡字段）

  // ── 成就认证（活动奖励领取提醒）──
  achievement: ['thing1', 'time3', 'thing2']         // 成就名称、时间、奖励
}

exports.main = async (event, context) => {
  const { action } = event

  try {
    switch (action) {
      case 'sendSubscribeMessage':
        return await sendSubscribeMessage(event)
      case 'sendDeadlineReminders':
        return await sendDeadlineReminders()
      case 'sendCheckinReminders':
        return await sendCheckinReminders()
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
      thing4: task.title,
      time1: formatTime(task.deadline),
      phrase5: `还剩约 ${remainHours} 小时`,
      time6: formatTime(now)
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

// ========== 打卡提醒定时任务 ==========

/**
 * 每分钟扫描一次「时间打卡」任务：对 checkin_config.remindTime 落在最近 10 分钟
 * 窗口内、任务进行中、且认领者今天既没打卡也没收到过提醒的，发「打卡提醒」订阅消息。
 *
 * 设计要点：
 *  - 定时触发器最小粒度 1 分钟，且微信不保证整分准点（可能延迟几十秒），
 *    故用 10 分钟窗口 + notification_records 按天去重：宁可多查，不漏发、不重发；
 *  - 时区：云函数容器是 UTC，remindTime / checkin_date 都是北京时间口径，
 *    与 tasks 云函数的打卡日期算法保持一致（Date.now() + 8h）；
 *  - 订阅消息由微信以「服务通知」下发，小程序关闭也能收到；
 *    前提是该模板还有发送额度（一次授权 = 一条），前端在认领/每次打卡时都会请求授权补充额度。
 */
async function sendCheckinReminders() {
  const beijingNow = new Date(Date.now() + 8 * 3600 * 1000)
  const today = beijingNow.toISOString().split('T')[0]       // 北京日期 YYYY-MM-DD
  const nowHHMM = beijingNow.toISOString().slice(11, 16)     // 北京时间 HH:MM
  const windowStart = new Date(beijingNow.getTime() - 10 * 60 * 1000)
  const startHHMM = windowStart.toISOString().slice(11, 16)
  const crossesMidnight = windowStart.toISOString().split('T')[0] !== today

  const inWindow = (rt) => crossesMidnight
    ? (rt >= startHHMM || rt <= nowHHMM)   // 窗口跨零点（如 23:55~00:05）
    : (rt >= startHHMM && rt <= nowHHMM)

  // 进行中的时间打卡任务（open=未满员仍可认领，但可能已有认领者；in_progress=进行中）
  const { data: tasks } = await db.collection('tasks')
    .where({ task_type: 'checkin', status: _.in(['open', 'in_progress']) })
    .limit(100)
    .get()

  let sent = 0
  let failed = 0

  for (const task of tasks) {
    const remindTime = (task.checkin_config || {}).remindTime
    if (!/^\d{2}:\d{2}$/.test(remindTime || '') || !inWindow(remindTime)) continue
    // 已过截止时间的任务不再提醒
    if (task.deadline && new Date(task.deadline).getTime() < Date.now()) continue

    // 认领者列表（兼容 1.0 单人任务：只有 claimer_id，没有 claimers 数组）
    const claimers = Array.isArray(task.claimers) && task.claimers.length > 0
      ? task.claimers
      : (task.claimer_id ? [{ user_id: task.claimer_id, name: task.claimer_name || '' }] : [])
    if (!claimers.length) continue

    // 每个任务各查一次：今天已打卡的人、今天已提醒过的人（含发送失败，避免窗口内反复打扰）
    const [{ data: todayCheckins }, { data: todayReminders }] = await Promise.all([
      db.collection('checkin_records')
        .where({ task_id: task._id, checkin_date: today })
        .limit(100)
        .get(),
      db.collection('notification_records')
        .where({ scene: 'checkin_reminder', task_id: task._id, remind_date: today })
        .limit(100)
        .get()
    ])
    const checkedInIds = new Set(todayCheckins.map(r => r.user_id))
    const remindedIds = new Set(todayReminders.map(r => r.user_id))

    // thing14（打卡地点字段）不允许为空，复用打卡方式文案
    const methodText = { photo: '拍照打卡', location: '定位打卡', note: '文字记录' }[(task.checkin_config || {}).checkinMethod] || '每日打卡'

    for (const claimer of claimers) {
      if (!claimer.user_id || checkedInIds.has(claimer.user_id) || remindedIds.has(claimer.user_id)) continue

      const recipient = await getUserById(claimer.user_id)
      if (!recipient || !recipient.openid) continue

      const result = await safeSend({
        scene: 'checkin_reminder',
        taskId: task._id,
        touser: recipient.openid,
        page: `/pages/task-detail/task-detail?id=${task._id}`,
        data: buildTemplateData('checkin_reminder', {
          thing9: (task.title || '打卡任务').slice(0, 20),          // thing 类型最长 20 字符
          thing11: (claimer.name || recipient.nickname || '用户').slice(0, 20),
          time7: `${today} ${nowHHMM}`,
          thing14: methodText,
          thing5: '今日还未打卡'
        }),
        userId: claimer.user_id,
        extraRecord: { kind: 'subscribe', remind_date: today }      // remind_date 供按天去重
      })
      result.success ? sent++ : failed++
    }
  }

  return {
    code: 0,
    message: `打卡提醒发送完成：成功 ${sent} 条，失败 ${failed} 条`,
    data: { sent, failed, date: today, time: nowHHMM }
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
    created_at: db.serverDate(),
    ...(params.extraRecord || {}) // 附加字段（如打卡提醒的 remind_date，用于按天去重）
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
  checkin_submitted: { icon: '📝', title: '有新的打卡记录' },
  checkin_approved: { icon: '✅', title: '打卡审批通过' },
  checkin_rejected: { icon: '❌', title: '打卡被驳回' },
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
// ⚠️ 字段键必须与 SCENE_FIELDS 中对应场景的微信字段字母完全一致
function trySendSubscribe(type, recipient, taskId, extra) {
  const sceneMap = {
    task_approved: 'achievement',       // 用成就模板：成就名称/时间/奖励
    task_rejected: 'task_rejected',     // 任务名称/驳回原因/驳回时间（待申请模板）
    checkin_submitted: 'checkin_submitted', // 打卡名称/打卡人/时间/地点/进度
    checkin_approved: 'checkin_submitted', // 复用打卡模板（暂无独立审批通过模板）
    checkin_rejected: 'checkin_rejected'   // 打卡名称/驳回原因/驳回时间（待申请模板）
  }
  const scene = sceneMap[type]
  if (!scene || !TEMPLATE_IDS[scene] || !recipient.openid) return

  const now = formatTime(new Date())
  const dataMap = {
    // ── 成就认证（活动奖励提醒模板：thing1=成就名, time3=时间, thing2=奖励）──
    achievement: {
      thing1: extra.taskTitle || extra.achievementName || '成就解锁',
      time3: now,
      thing2: `获得 ${extra.points || 0} 积分`
    },
    // ── 任务驳回（审核结果通知模板：thing2=任务名, thing3=申请人, phrase4=审批结果, time5=时间, thing9=审核意见）──
    task_rejected: {
      thing2: extra.taskTitle || '任务',
      thing3: extra.claimerName || extra.userName || '用户',
      phrase4: '已驳回',
      time5: now,
      thing9: (extra.reason || '不符合要求').slice(0, 20)
    },
    // ── 打卡提交（打卡提醒模板：thing9=名称, thing11=人, time7=时间, thing14=地点, thing5=进度）──
    checkin_submitted: {
      thing9: extra.taskTitle || '打卡任务',
      thing11: extra.userName || '用户',
      time7: now,
      thing14: extra.checkinMethod === 'location' ? '定位打卡' : '',
      thing5: extra.progress || ''
    },
    // ── 打卡驳回（审核结果通知模板，同上字段）──
    checkin_rejected: {
      thing2: extra.taskTitle || '打卡任务',
      thing3: extra.userName || '用户',
      phrase4: '已驳回',
      time5: now,
      thing9: (extra.comment || '打卡内容不符合要求').slice(0, 20)
    }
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
