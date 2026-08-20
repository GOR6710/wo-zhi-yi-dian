const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const growth = require('./growth-rules') // 与 tasks/exp/achievements/notes 同源（见 sync-growth-rules.js）

/**
 * zhiScore 云函数 - 值分周引擎 + 积分季度过期
 *
 * actions:
 *   - weeklyUpdate:    每周一 09:00 定时触发，按五维周计数重算全员值分（§2.4）
 *   - getZhiScore:     前端成长页读取当前用户值分与等级（需 openid）
 *   - manualUpdate:    手动/单用户触发周引擎（event.openid 指定单人，否则全员）
 *   - quarterlyExpire: 每季度 1 号 09:00 定时触发，过期 >180 天积分的 30%（§3.3 防通胀）
 *
 * 约定：定时触发器无登录态，weeklyUpdate/quarterlyExpire 遍历全员；
 *      单用户查询类（getZhiScore）依赖 openid（event.openid 兜底）。
 */

const EXPIRE_AGE_MS = 180 * 24 * 3600 * 1000  // 积分过期阈值：180 天
const EXPIRE_RATIO = 0.30                     // 过期比例：30%

exports.main = async (event, context) => {
  const { action } = event
  try {
    switch (action) {
      case 'weeklyUpdate':
        return await weeklyUpdate(event)
      case 'manualUpdate':
        return await weeklyUpdate(event)
      case 'quarterlyExpire':
        return await quarterlyExpire(event)
      case 'getZhiScore':
        return await getZhiScore(event)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[zhiScore] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

// ========== 时间工具 ==========

// 以「北京时区周一 00:00」为周起点，返回 [weekStart, weekEnd) 两个 UTC 瞬间
function getWeekRange(now) {
  const t = now instanceof Date ? now.getTime() : Date.now()
  const bj = new Date(t + 8 * 3600 * 1000)
  const dow = bj.getUTCDay() // 0=周日
  const diff = dow === 0 ? 6 : dow - 1 // 距本周一的天数
  const mondayUTC = Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate() - diff, 0, 0, 0, 0)
  const weekStart = new Date(mondayUTC - 8 * 3600 * 1000) // 真实 UTC 瞬间（=北京周一 00:00）
  const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 3600 * 1000)
  return { weekStart, weekEnd }
}

// 北京日期字符串 YYYY-MM-DD（用于 sign_in_date 字符串字段比较）
function ymdBJ(date) {
  const d = new Date(date.getTime() + 8 * 3600 * 1000)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// ========== 五维周计数采集 ==========

async function collectWeekDim(user, weekStart, weekEnd) {
  const uid = user._id
  const startStr = ymdBJ(weekStart)
  const endStr = ymdBJ(new Date(weekEnd.getTime() - 1))
  const [signRes, taskRes, shareRes, chalRes] = await Promise.all([
    db.collection('sign_in_records').where({
      user_id: uid,
      sign_in_date: _.gte(startStr).and(_.lte(endStr))
    }).count(),
    db.collection('achievements').where({
      user_id: uid,
      certified_at: _.gte(weekStart).and(_.lte(weekEnd))
    }).count(),
    db.collection('notes').where({
      user_id: uid,
      created_at: _.gte(weekStart).and(_.lte(weekEnd)),
      visibility: 'org'   // 公开到值圈 = 分享行为
    }).count(),
    db.collection('pvp_records').where({
      user_id: uid,
      created_at: _.gte(weekStart).and(_.lte(weekEnd))
    }).count()
  ])
  return {
    signins: signRes.total || 0,
    streak: Number(user.consecutive_days) || 0,
    tasks: taskRes.total || 0,
    shares: shareRes.total || 0,
    challenges: chalRes.total || 0
  }
}

// ========== 值分周引擎 ==========

async function weeklyUpdate(event) {
  const { weekStart, weekEnd } = getWeekRange(new Date())
  const openid = cloud.getWXContext().OPENID || event.openid || ''
  const single = event.openid ? event.openid : null

  let updated = 0
  let skipped = 0
  const BATCH = 50
  let lastId = null

  while (true) {
    let q = db.collection('users')
    if (single) q = q.where({ openid: single })
    else if (lastId) q = q.where({ _id: _.gt(lastId) })
    q = q.orderBy('_id', 'asc').limit(BATCH)
    const { data: users } = await q.get()
    if (!users || !users.length) break
    lastId = users[users.length - 1]._id

    for (const u of users) {
      try {
        const weekDim = await collectWeekDim(u, weekStart, weekEnd)
        // ⚠️ 不能用 `Number(u.zhiScore) || INITIAL`：新种期 0 是合法值，
        // 否则 zhiScore=0 的用户每周都会被重置回初始值。
        const prevZhi = (u.zhiScore === undefined || u.zhiScore === null)
          ? growth.ZHI_SCORE_INITIAL
          : (Number(u.zhiScore) || 0)
        const zeroWeeks = (u.zhiScoreMeta && u.zhiScoreMeta.consecutiveZeroWeeks) || 0
        const res = growth.calcWeeklyZhiScore(weekDim, prevZhi, zeroWeeks)
        const newZhi = prevZhi + res.delta
        const newMeta = {
          consecutiveZeroWeeks: res.delta === 0 ? zeroWeeks + 1 : 0,
          lastUpdate: new Date().toISOString(),
          weekDim,
          lastScore: res.score,
          lastDelta: res.delta,
          seedPhase: !!res.seedPhase   // 本周是否走新种期加速通道
        }
        await db.collection('users').doc(u._id).update({
          data: { zhiScore: newZhi, zhiScoreMeta: newMeta }
        })
        updated++
      } catch (e) {
        console.error('[zhiScore] user', u._id, 'weekly error:', e)
        skipped++
      }
    }
    if (single) break
  }

  return {
    code: 0,
    message: '值分周引擎执行完成',
    data: { updated, skipped, weekStart: weekStart.toISOString(), weekEnd: weekEnd.toISOString() }
  }
}

// ========== 积分季度过期（防通胀） ==========

async function quarterlyExpire(event) {
  const now = Date.now()
  let updated = 0
  let expiredTotal = 0
  const BATCH = 50
  let lastId = null

  while (true) {
    let q = db.collection('users')
    if (lastId) q = q.where({ _id: _.gt(lastId) })
    q = q.orderBy('_id', 'asc').limit(BATCH)
    const { data: users } = await q.get()
    if (!users || !users.length) break
    lastId = users[users.length - 1]._id

    for (const u of users) {
      const pbo = u.pointsByOrg || {}
      const orgIds = Object.keys(pbo)
      if (!orgIds.length) continue

      let changed = false
      let userExpired = 0
      const newPbo = {}

      for (const orgId of orgIds) {
        const entry = pbo[orgId] || { balance: 0, history: [] }
        const history = (entry.history || []).map(h => Object.assign({}, h))
        let bal = entry.balance || 0
        for (const h of history) {
          if (!h.earnedAt) continue // 迁移数据无 earnedAt，跳过（不误过期）
          const age = now - new Date(h.earnedAt).getTime()
          if (age > EXPIRE_AGE_MS) {
            const remaining = (h.amount || 0) - (h.spent || 0) - (h.expiredAmt || 0)
            if (remaining > 0) {
              const expAmt = Math.round(remaining * EXPIRE_RATIO)
              if (expAmt > 0) {
                h.expiredAmt = (h.expiredAmt || 0) + expAmt
                bal -= expAmt
                userExpired += expAmt
                changed = true
              }
            }
          }
        }
        newPbo[orgId] = { balance: Math.max(0, bal), history }
      }

      if (changed) {
        const upd = { pointsByOrg: newPbo }
        if (userExpired > 0) upd.points = _.inc(-userExpired) // 同步全局镜像
        await db.collection('users').doc(u._id).update({ data: upd })
        updated++
        expiredTotal += userExpired
      }
    }
  }

  return {
    code: 0,
    message: '积分季度过期执行完成',
    data: { updated, expiredTotal }
  }
}

// ========== 单用户值分读取 ==========

async function getZhiScore(event) {
  const openid = cloud.getWXContext().OPENID || event.openid || ''
  if (!openid) return { code: -1, message: '缺少 openid' }
  const { data: users } = await db.collection('users').where({ openid }).limit(1).get()
  const u = users[0]
  if (!u) return { code: -1, message: '用户不存在' }
  // ⚠️ 不能用 `Number(u.zhiScore) || INITIAL`：新种期 0 是合法值，会被误判成初始值。
  const zhi = (u.zhiScore === undefined || u.zhiScore === null)
    ? growth.ZHI_SCORE_INITIAL
    : (Number(u.zhiScore) || 0)
  const lvl = growth.getZhiScoreLevel(zhi)
  const stage = growth.getZhiStageProgress(zhi)
  return {
    code: 0,
    data: {
      zhiScore: zhi,
      level: lvl.index,
      levelName: lvl.name,
      key: lvl.key,
      ldm: lvl.ldm,
      pointsBonus: lvl.pointsBonus,
      // ---- 成长轨迹 6 段位轨道渲染所需 ----
      stage,                              // 当前段位进度详情（form/eta/progress/toNext/nextName）
      stages: growth.ZHI_SCORE_STAGES,    // 6 段位完整定义（轨道节点）
      seedPhase: zhi < growth.ZHI_SCORE_SEED_MAX,  // 是否处于新种孵化期（加速成长）
      meta: u.zhiScoreMeta || {}
    }
  }
}
