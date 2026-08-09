/**
 * track 云函数 · 小程序页面访问埋点接收端
 *
 * 唯一 action：report。fire-and-forget 语义，调用方不依赖返回内容。
 *
 * 安全模型：
 * - 不做调用方鉴权（任何小程序用户可上报），但 openid 由 WX context 决定，
 *   客户端无法伪造他人身份；
 * - 字段白名单 + 字符串截断，防垃圾数据灌库；
 * - 单次最多 50 条事件。
 *
 * 写放大控制：users.last_active_at 每用户每天最多更新一次。
 */

const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const CODE = { OK: 0, ERROR: -1 }

const ALLOWED_EVENTS = ['view', 'dwell', 'share', 'launch']
const ALLOWED_MODULES = ['task', 'growth', 'signin', 'achievements', 'profile', 'taskCreate', 'share', 'other']
const MAX_EVENTS_PER_CALL = 50
const MAX_STR_LEN = 100

/** 字符串截断防垃圾数据 */
function clampStr (v, fallback = '') {
  if (typeof v !== 'string') return fallback
  return v.slice(0, MAX_STR_LEN)
}

/** YYYY-MM-DD（本地时区），与 page_visits.date / users.last_sign_in 同款格式 */
function dateStr (d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

exports.main = async (event) => {
  const input = event || {}
  if (input.action !== 'report') {
    return { code: CODE.ERROR, message: '未知 action' }
  }

  const ctx = cloud.getWXContext() || {}
  const openid = ctx.OPENID || ''

  const rawEvents = Array.isArray(input.events) ? input.events.slice(0, MAX_EVENTS_PER_CALL) : []
  if (!rawEvents.length) return { code: CODE.OK, data: { saved: 0 } }

  // 查用户信息（查不到也允许落库，user_id 记 ''）
  let userId = ''
  let orgId = ''
  let userDocId = ''
  let lastActiveAt = null
  if (openid) {
    try {
      const { data: users } = await db.collection('users')
        .where({ openid })
        .field({ org_id: true, last_active_at: true })
        .limit(1)
        .get()
      if (users.length) {
        userDocId = users[0]._id
        userId = users[0]._id
        orgId = users[0].org_id || ''
        lastActiveAt = users[0].last_active_at || null
      }
    } catch (err) {
      console.error('[track] query user error:', err)
    }
  }

  const now = new Date()
  const today = dateStr(now)
  const todayZero = new Date(now); todayZero.setHours(0, 0, 0, 0)

  // 清洗 + 落库（无批量 add API，循环写入；≤50 条可接受）
  let saved = 0
  for (const e of rawEvents) {
    if (!e || typeof e !== 'object') continue
    const evt = clampStr(e.event)
    if (!ALLOWED_EVENTS.includes(evt)) continue
    const module = ALLOWED_MODULES.includes(e.module) ? e.module : 'other'
    const page = clampStr(e.page)
    const ts = Number(e.ts)
    const eventDate = ts && !isNaN(ts) ? dateStr(new Date(ts)) : today

    const data = {
      user_id: userId,
      openid,
      org_id: orgId,
      module,
      page,
      event: evt,
      date: eventDate,
      created_at: db.serverDate()
    }
    if (evt === 'dwell') {
      const dwell = Number(e.dwell_ms)
      data.dwell_ms = dwell > 0 && dwell < 3600000 ? Math.round(dwell) : 0
    }

    try {
      await db.collection('page_visits').add({ data })
      saved++
    } catch (err) {
      console.error('[track] add visit error:', err)
    }
  }

  // 维护 users.last_active_at：每用户每天最多一次写 users
  if (userDocId) {
    const needUpdate = !lastActiveAt || new Date(lastActiveAt).getTime() < todayZero.getTime()
    if (needUpdate) {
      try {
        await db.collection('users').doc(userDocId).update({
          data: { last_active_at: db.serverDate() }
        })
      } catch (err) {
        console.error('[track] update last_active_at error:', err)
      }
    }
  }

  return { code: CODE.OK, data: { saved } }
}
