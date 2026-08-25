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
  // 本周起止日期字符串（东八区口径，与 sign_in_records.sign_in_date 字段完全一致）
  const startStr = ymdBJ(weekStart)
  const endStr = ymdBJ(new Date(weekEnd.getTime() - 1))
  // —— 修复【High·值分「持续性」维度口径偏差】——
  // 旧逻辑：streak = user.consecutive_days（历史总连续天数，可能几十上百天），
  //         与文档 §2.3 要求的「本周连续天数 × 3」完全不符，
  //         导致本周断签的用户因前几周历史连续值高而持续性得分异常偏高。
  // 新逻辑：
  //   1. 查询「本周实际签到的日期集合」（从 sign_in_records 拿所有本周的签到日）；
  //   2. 从「本周第一天（周一）」开始逐日往后判断是否签，取最长「连续前缀」作为本周连续天数；
  //   3. signins 维度 = 本周签到总次数（与文档 §2.3 完成任务数口径一致，上限 20 次×5分 = 100），
  //      streak 维度  = 本周连续天数（下方 calcWeeklyZhiScore 会再 × 3，上限 33 天≈100，
  //                      一周最多 7 天，所以本周内的合理得分就是 7×3=21 分，完全符合周维度语义）。
  // 复用一次 sign_in_records 查询同时拿到「签到日期列表」，避免 DB 二次查询。
  const [signListRes, taskRes, shareRes, chalRes] = await Promise.all([
    // 查询本周所有签到记录（只取 sign_in_date 字段，减少传输量）
    db.collection('sign_in_records')
      .where({
        user_id: uid,
        sign_in_date: _.gte(startStr).and(_.lte(endStr))
      })
      .field({ sign_in_date: true })
      .limit(100)
      .get(),
    // 本周认证通过的成就数 = 本周完成任务数
    db.collection('achievements').where({
      user_id: uid,
      certified_at: _.gte(weekStart).and(_.lte(weekEnd))
    }).count(),
    // 本周公开到值圈的笔记 = 分享行为
    db.collection('notes').where({
      user_id: uid,
      created_at: _.gte(weekStart).and(_.lte(weekEnd)),
      visibility: 'org'
    }).count(),
    // 本周 PVP 挑战记录数
    db.collection('pvp_records').where({
      user_id: uid,
      created_at: _.gte(weekStart).and(_.lte(weekEnd))
    }).count()
  ])

  // ===== 本周连续天数（streak）计算：从周一到周日逐天判断，取连续前缀 =====
  // 1. 把本周签到的 sign_in_date 收集到 Set 中（O(1) 判重）
  const signedSet = new Set(
    (signListRes.data || []).map(r => r.sign_in_date).filter(Boolean)
  )
  // 2. 生成本周 7 天的日期字符串（weekStart 是周一 00:00 CST）
  const WEEK_DAYS = 7
  let weekStreak = 0
  for (let i = 0; i < WEEK_DAYS; i++) {
    // 逐天加 i 天，得到本周第 i 天的日期（东八区字符串）
    const dayDate = new Date(weekStart.getTime() + i * 24 * 3600 * 1000)
    const dayStr = ymdBJ(dayDate)
    // Set 中存在 = 当天已签
    if (signedSet.has(dayStr)) {
      weekStreak++
    } else {
      // 遇到第一个未签到的日期即中断（取「连续前缀」，与文档 §2.3「本周连续」语义一致）
      break
    }
  }

  return {
    // 本周签到总次数（= Set 大小，防止同一天重复写多条记录导致计数虚高）
    signins: signedSet.size || 0,
    // 本周连续签到天数（从周一开始的最长连续前缀，范围 0~7）
    streak: weekStreak,
    // 本周完成任务数（= 本周认证通过的 achievements 数）
    tasks: taskRes.total || 0,
    // 本周分享笔记数（公开到值圈）
    shares: shareRes.total || 0,
    // 本周挑战创新数（PVP 记录）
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
