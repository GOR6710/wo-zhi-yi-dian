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
  // 截止窗口：24小时内到期的任务（给用户充足的最后处理时间）
  const deadlineBefore = new Date(now.getTime() + 24 * 60 * 60 * 1000)

  // 查询符合条件的任务：状态为开放/进行中，且截止时间落在「现在 ~ 24h 后」窗口内
  // 排除梦想规划任务（source='dream_plan'）：一年之约属自承诺，到期前 24h 无订阅额度可推，避免误触发/占用截止提醒额度
  const { data: tasks } = await db.collection('tasks')
    .where({
      status: _.in(['open', 'in_progress']),
      deadline: _.gte(now).lte(deadlineBefore),
      source: _.neq('dream_plan')
    })
    .limit(100)
    .get()

  let sent = 0
  let failed = 0

  for (const task of tasks) {
    // 计算剩余小时数（向上取整，避免显示 0 小时造成困惑）
    const remainHours = Math.ceil((task.deadline - now) / (60 * 60 * 1000))
    // 构造截止提醒的模板数据（与 SCENE_FIELDS.deadline_reminder 字段顺序一致）
    const data = buildTemplateData('deadline_reminder', {
      thing4: task.title,                                             // 处理任务 = 任务标题
      time1: formatTime(task.deadline),                               // 时间 = 截止时间（东八区格式化）
      phrase5: `还剩约 ${remainHours} 小时`,                          // 当前状态 = 剩余时长文案
      time6: formatTime(now)                                          // 完成时间 = 本次提醒发送时间
    })

    // 构造「该任务需要接收提醒的所有用户列表」
    // —— 修复【High·截止提醒多人漏发 + 去重粒度太粗】——
    // 旧问题 1：只取 task.claimer_id（首位认领者），多人任务 claimers 数组的第 2..N 位永远收不到提醒。
    // 旧问题 2：checkAlreadySent 只按 taskId + scene 去重，任意一位用户收到后，
    //           其他用户被判定「已提醒过」，永远漏掉。
    // 新逻辑：
    //   1. 聚合「发布者 + 所有认领者」完整名单（按 user_id 去重，避免一人同时是发布者又是认领者时重复发送）；
    //   2. 按 [taskId + scene + userId] 三元组独立去重，每人独立判定是否发过提醒。
    const recipients = []
    // —— 加入发布者（若存在）——
    if (task.publisher_id) {
      recipients.push({ user_id: task.publisher_id, role: 'publisher' })
    }
    // —— 加入认领者列表（兼容单人任务：仅有 claimer_id，无 claimers 数组的老数据）——
    if (Array.isArray(task.claimers) && task.claimers.length > 0) {
      // 多人模式：遍历 claimers 数组中每一位
      for (const c of task.claimers) {
        if (c && c.user_id) recipients.push({ user_id: c.user_id, role: 'claimer', name: c.name || '' })
      }
    } else if (task.claimer_id) {
      // 单人兼容：claimer_id 作为唯一认领者
      recipients.push({ user_id: task.claimer_id, role: 'claimer', name: task.claimer_name || '' })
    }
    // 按 user_id 去重（发布者同时认领自己发的任务时不重复发）
    const seen = new Set()
    const uniqueRecipients = recipients.filter(r => {
      if (seen.has(r.user_id)) return false
      seen.add(r.user_id)
      return true
    })

    // 遍历每个接收人，独立查询是否已发过提醒，独立发送
    for (const recipient of uniqueRecipients) {
      // 修复：使用 [taskId + scene + userId] 三元组独立去重，每人独立判定
      const alreadySent = await checkAlreadySent(task._id, 'deadline_reminder', recipient.user_id)
      if (alreadySent) continue

      // 查询接收人详情（拿 openid 供订阅消息发送）
      const user = await getUserById(recipient.user_id)
      if (!user || !user.openid) continue

      // 安全发送（自动记录日志，失败不阻塞）
      const result = await safeSend({
        scene: 'deadline_reminder',
        taskId: task._id,
        touser: user.openid,
        page: `/pkg-task/task-detail/task-detail?id=${task._id}`,
        data,
        userId: recipient.user_id
      })
      result.success ? sent++ : failed++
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
 * 窗口内、任务进行中的，给「今天该打卡但还没打」的认领者发「打卡提醒」订阅消息。
 *
 * 设计要点：
 *  - 定时触发器最小粒度 1 分钟，且微信不保证整分准点（可能延迟几十秒），
 *    故用 10 分钟窗口 + notification_records 按天去重：宁可多查，不漏发、不重发；
 *  - 时区：云函数容器是 UTC，remindTime / checkin_date 都是北京时间口径，
 *    与 tasks 云函数的打卡日期算法保持一致（Date.now() + 8h）；
 *  - 提醒节奏对齐打卡频率（daily=每1天 / weekly=每7天 / custom=每N天）：
 *    订阅消息一次授权只能发一条，用户每次打卡时前端会补充一条额度，
 *    只有提醒消耗 ≤ 打卡补充，额度才能长期自给自足，用户无需专门打开小程序「养」提醒；
 *  - 已达到总打卡次数要求（requiredCheckins）的认领者不再提醒；
 *  - 订阅消息由微信以「服务通知」下发，小程序关闭也能收到。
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

    // 打卡节奏：daily=每1天，weekly=每7天，custom=每N天（间隔与前端表单 1~30 天一致）
    const cfg = task.checkin_config || {}
    const intervalDays = cfg.frequency === 'weekly' ? 7
      : cfg.frequency === 'custom' ? Math.min(Math.max(parseInt(cfg.customFrequency, 10) || 1, 1), 30)
      : 1
    const requiredCheckins = Math.max(parseInt(cfg.requiredCheckins, 10) || 0, 0) // 0/缺省 = 不限次数

    // 每个任务各查一次：本任务全部打卡记录（算今天是否已打/上次打卡日/累计次数）、
    // 今天已提醒过的人（含发送失败，避免窗口内反复打扰）
    const [{ data: allCheckins }, { data: todayReminders }] = await Promise.all([
      db.collection('checkin_records')
        .where({ task_id: task._id })
        .limit(1000)
        .get(),
      db.collection('notification_records')
        .where({ scene: 'checkin_reminder', task_id: task._id, remind_date: today })
        .limit(100)
        .get()
    ])
    const checkedInTodayIds = new Set()
    // 累计「已通过」打卡次数（V2.0 起与完成门槛 approved 口径一致：
    // 被驳回的打卡不计入达标数，用户未真正达标前不应停止提醒）
    const totalCountMap = new Map()   // user_id -> 累计 approved 打卡次数
    const lastDateMap = new Map()     // user_id -> 最近一次打卡日期（YYYY-MM-DD 字符串可直接比大小）
    for (const r of allCheckins) {
      if (r.checkin_date === today) checkedInTodayIds.add(r.user_id)
      if (r.status === 'approved') {
        totalCountMap.set(r.user_id, (totalCountMap.get(r.user_id) || 0) + 1)
      }
      const prev = lastDateMap.get(r.user_id)
      if (!prev || r.checkin_date > prev) lastDateMap.set(r.user_id, r.checkin_date)
    }
    const remindedIds = new Set(todayReminders.map(r => r.user_id))

    // 两个日期串（YYYY-MM-DD）相差的整天数
    const daysBetween = (fromDate, toDate) => Math.round((Date.parse(toDate) - Date.parse(fromDate)) / (24 * 3600 * 1000))

    // 今天是否是该认领者的打卡日：间隔 <=1 天则每天都是；否则距上次打卡满 N 天才到期
    // 从未打卡过的视为立即到期（催首次打卡）
    const isDueToday = (userId) => {
      if (intervalDays <= 1) return true
      const lastDate = lastDateMap.get(userId)
      if (!lastDate) return true
      return daysBetween(lastDate, today) >= intervalDays
    }

    // thing14（打卡地点字段）不允许为空，复用打卡方式文案
    const methodText = { photo: '拍照打卡', location: '定位打卡', note: '文字记录' }[cfg.checkinMethod] || '每日打卡'

    for (const claimer of claimers) {
      if (!claimer.user_id) continue
      if (checkedInTodayIds.has(claimer.user_id)) continue                    // 今天已打卡
      if (remindedIds.has(claimer.user_id)) continue                          // 今天已提醒过
      if (requiredCheckins > 0 && (totalCountMap.get(claimer.user_id) || 0) >= requiredCheckins) continue // 已达总次数
      if (!isDueToday(claimer.user_id)) continue                              // 还没到下一个打卡日

      const recipient = await getUserById(claimer.user_id)
      if (!recipient || !recipient.openid) continue

      const doneCount = totalCountMap.get(claimer.user_id) || 0
      const result = await safeSend({
        scene: 'checkin_reminder',
        taskId: task._id,
        touser: recipient.openid,
        page: `/pkg-task/task-detail/task-detail?id=${task._id}`,
        data: buildTemplateData('checkin_reminder', {
          thing9: (task.title || '打卡任务').slice(0, 20),          // thing 类型最长 20 字符
          thing11: (claimer.name || recipient.nickname || '用户').slice(0, 20),
          time7: `${today} ${nowHHMM}`,
          thing14: methodText,
          thing5: requiredCheckins > 0 ? `已通过${doneCount}/${requiredCheckins}次` : `已通过${doneCount}次`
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

async function checkAlreadySent(taskId, scene, userId) {
  // 构造查询条件：taskId + scene 为必选，userId 为可选（多人任务场景需按用户独立去重）
  const where = { task_id: taskId, scene }
  // —— 修复【截止提醒去重粒度太粗】——
  // 旧逻辑：仅按 (task_id, scene) 二元组去重，只要任务发过任意一人提醒，
  //         其他用户都不再发，导致多人任务第 2..N 位永远收不到。
  // 新逻辑：传入 userId 时追加 user_id 条件，按 (task_id, scene, user_id) 三元组独立去重；
  //         未传 userId 时保持向后兼容（适用于全局只需要一次的场景，如每日独立打卡提醒已另有去重字段）。
  if (userId) where.user_id = userId
  const { total } = await db.collection('notification_records')
    .where(where)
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
  task_submitted: { icon: '📤', title: '有新的完成凭证' },
  milestone_submitted: { icon: '📋', title: '有新的节点凭证' },
  milestone_approved: { icon: '✅', title: '节点审核通过' },
  milestone_rejected: { icon: '❌', title: '节点被驳回' },
  checkin_submitted: { icon: '📝', title: '有新的打卡记录' },
  checkin_approved: { icon: '✅', title: '打卡审批通过' },
  checkin_rejected: { icon: '❌', title: '打卡被驳回' },
  // ===== V1.3 梦想规划图 =====
  dream_witness: { icon: '🤝', title: '成为梦想见证人' },   // 被邀请作为梦想见证人
  dream_completed: { icon: '🌈', title: '见证的梦想达成了' }, // 我见证的某人点亮了一道彩虹
  system: { icon: '📢', title: '系统通知' }
}

/**
 * 发送应用内消息（供其他云函数调用）
 * 1. 写消息中心记录（必做）
 * 2. 若配置了订阅消息模板，顺带发微信服务通知（尽力而为）
 *    —— skipSubscribe=true 时跳过第 2 步：调用方已自行发订阅消息时避免双发
 */
async function notify(event) {
  const { type, userId, taskId, content, extra = {}, skipSubscribe = false } = event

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

  // 尝试发订阅消息（模板未配置则静默跳过；调用方要求时整体跳过，避免双发）
  if (!skipSubscribe) {
    trySendSubscribe(type, recipient, taskId, extra)
  }

  return { code: 0, message: '消息已送达', data: { messageId: _id } }
}

// 消息类型 → 订阅消息场景与数据映射（模板配置后生效）
// ⚠️ 字段键必须与 SCENE_FIELDS 中对应场景的微信字段字母完全一致
function trySendSubscribe(type, recipient, taskId, extra) {
  const sceneMap = {
    task_approved: 'achievement',       // 用成就模板：成就名称/时间/奖励
    task_rejected: 'task_rejected',     // 任务名称/驳回原因/驳回时间（待申请模板）
    task_sub_rejected: 'task_rejected', // 提交驳回复用任务驳回模板
    task_submitted: 'task_submitted',   // 有新的完成凭证（复用提交模板）
    milestone_submitted: 'task_submitted', // 节点凭证复用提交模板
    milestone_approved: 'checkin_submitted', // 复用打卡模板（暂无独立节点通过模板）
    milestone_rejected: 'checkin_rejected',  // 节点驳回复用打卡驳回模板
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
    },
    // ── 完成凭证/节点凭证提交（任务提交模板：thing1=任务名, name2=提交人, time3=时间）──
    task_submitted: {
      thing1: (extra.taskTitle || '任务').slice(0, 20),
      name2: (extra.userName || '用户').slice(0, 20),
      time3: now
    }
  }

  safeSend({
    scene,
    taskId,
    touser: recipient.openid,
    page: taskId ? `/pkg-task/task-detail/task-detail?id=${taskId}` : '',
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
        // 【V1.6.1】extra.action 供通知中心渲染跳转入口（如 org_cert → 拉起营业执照上传）
        extra: m.extra || {},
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
