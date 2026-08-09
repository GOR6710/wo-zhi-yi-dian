const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

/**
 * report 云函数 - 个人成长报告（V0.1.0 P1）
 *
 * actions:
 *   - generate:  生成指定周期报告（week/month），聚合成就/签到/成长值/排名，写入 reports 集合
 *   - get:       获取本周期报告（无则自动生成）
 *   - list:      历史报告列表
 *
 * 返回结构与前端 mock-data.js buildMockReport 完全对齐（同一契约），
 * 前端将 config/backend-status.js 的 report 置 true 即可无缝切换。
 */

// 成长阶段（与前端 config/growth.js GROWTH_STAGES 对齐）
const GROWTH_STAGES = [
  { min: 0, name: '启程' },
  { min: 350, name: '进阶' },
  { min: 500, name: '优秀' },
  { min: 700, name: '卓越' },
  { min: 800, name: '顶尖' }
]

function getStageByScore(score) {
  let stage = GROWTH_STAGES[0]
  for (const s of GROWTH_STAGES) {
    if ((score || 0) >= s.min) stage = s
  }
  return stage
}

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const openid = OPENID || event.openid || '' // 联调钩子：MCP 直调无登录态时回退到 event.openid；生产环境 OPENID 必有值
  const { action } = event

  try {
    const user = await getUserByOpenid(openid)
    if (!user) {
      return { code: -1, message: '用户不存在，请先登录' }
    }

    switch (action) {
      case 'generate':
        return await generateReport(user, event)
      case 'get':
        return await getReport(user, event)
      case 'list':
        return await listReports(user, event)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[report] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

// ========== 工具函数 ==========

async function getUserByOpenid(openid) {
  if (!openid) return null
  const { data: users } = await db.collection('users').where({ openid }).get()
  return users.length > 0 ? users[0] : null
}

function dateStrOf(d) {
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// 东八区（中国标准时间）当前时间：屏蔽云函数 UTC 环境与本地时区差异，
// 否则 new Date().getDay()/getDate() 在跨日时区偏移下会算错周期与「/天数」
function nowCST() {
  const local = new Date()
  const utcMs = local.getTime() + local.getTimezoneOffset() * 60000
  return new Date(utcMs + 8 * 3600000)
}

// 周期起止（week：本周一至今；month：本月 1 号至今）
function getPeriodRange(period) {
  const now = nowCST()
  const start = new Date(now)
  if (period === 'month') {
    start.setDate(1)
  } else {
    const day = now.getDay() === 0 ? 7 : now.getDay()
    start.setDate(now.getDate() - day + 1)
  }
  start.setHours(0, 0, 0, 0)
  return { start, end: now }
}

// ========== 生成报告 ==========

async function generateReport(user, event) {
  const period = event.period === 'month' ? 'month' : 'week'
  const { start, end } = getPeriodRange(period)

  // 并行聚合
  const [
    achRes,
    signInRes,
    inProgressRes,
    usersRes,
    pointTxRes
  ] = await Promise.all([
    // 周期内获得的成就（认证通过）
    db.collection('achievements')
      .where({ user_id: user._id, certified_at: _.gte(start) })
      .limit(200).get().catch(() => ({ data: [] })),
    // 周期内签到天数
    db.collection('sign_in_records')
      .where({ user_id: user._id, sign_in_date: _.gte(dateStrOf(start)) })
      .count().catch(() => ({ total: 0 })),
    // 进行中任务数（V1.1 任务5：多人任务认领者在 claimers 数组，需 or 命中避免漏计）
    db.collection('tasks')
      .where(_.and([
        _.or([
          { claimer_id: user._id },
          { 'claimers.user_id': user._id }
        ]),
        { status: _.in(['in_progress', 'pending']) }
      ]))
      .count().catch(() => ({ total: 0 })),
    // 组织用户（算排名）
    db.collection('users')
      .where({ org_id: user.org_id || 'none' })
      .field({ points: 1 })
      .limit(500).get().catch(() => ({ data: [] })),
    // 周期内积分流水（算周期积分与超越百分比）
    db.collection('point_transactions')
      .where({ created_at: _.gte(start) })
      .limit(2000).get().catch(() => ({ data: [] }))
  ])

  const inPeriodAch = achRes.data || []
  const doneCount = inPeriodAch.length
  const periodPoints = inPeriodAch.reduce((s, a) => s + (Number(a.points_reward) || 0), 0)

  const totalDaysInPeriod = period === 'week'
    ? (nowCST().getDay() === 0 ? 7 : nowCST().getDay())
    : nowCST().getDate()
  const activeDays = Math.min(signInRes.total || 0, totalDaysInPeriod)

  // 周期积分超越百分比（按周期内积分增量排名）
  const periodScores = {}
  ;(pointTxRes.data || []).forEach(t => {
    if ((Number(t.amount) || 0) > 0) {
      periodScores[t.user_id] = (periodScores[t.user_id] || 0) + Number(t.amount)
    }
  })
  const sorted = Object.entries(periodScores).sort((a, b) => b[1] - a[1])
  const myIdx = sorted.findIndex(([uid]) => uid === user._id)
  const totalUsers = Math.max((usersRes.data || []).length, sorted.length)
  const beatPercent = myIdx >= 0 && totalUsers > 1
    ? Math.min(99, Math.max(1, Math.round((totalUsers - myIdx - 1) / totalUsers * 100)))
    : 0

  const totalExp = user.total_exp || 0
  const stageName = getStageByScore(totalExp).name
  const inProgressCount = inProgressRes.total || 0
  const consecutiveDays = user.consecutive_days || 0

  const reportData = {
    consecutiveDays,
    doneCount,
    periodPoints,
    beatPercent,
    activeDays,
    totalDaysInPeriod,
    totalExp,
    points: user.points || 0,
    inProgressCount,
    level: user.level || 1,
    title: user.title || '初心者',
    stageName
  }

  const { aiSummary, aiTips } = buildAI(reportData, period)

  const doc = {
    user_id: user._id,
    org_id: user.org_id || '',
    period,
    start_date: start,
    end_date: end,
    data: reportData,
    ai_summary: aiSummary,
    ai_tips: aiTips,
    created_at: db.serverDate()
  }

  // 同周期去重：存在则更新
  const { data: existing } = await db.collection('reports')
    .where({ user_id: user._id, period, start_date: _.gte(start) })
    .limit(1).get().catch(() => ({ data: [] }))

  let reportId
  if (existing.length > 0) {
    reportId = existing[0]._id
    await db.collection('reports').doc(reportId).update({
      data: { data: reportData, ai_summary: aiSummary, ai_tips: aiTips, end_date: end, updated_at: db.serverDate() }
    })
  } else {
    const res = await db.collection('reports').add({ data: doc })
    reportId = res._id
  }

  return {
    code: 0,
    message: '报告已生成',
    data: {
      id: reportId,
      period,
      startDate: dateStrOf(start),
      endDate: dateStrOf(end),
      data: reportData,
      aiSummary,
      aiTips,
      createdAt: Date.now()
    }
  }
}

// ========== 获取本周期报告 ==========

async function getReport(user, event) {
  const period = event.period === 'month' ? 'month' : 'week'
  const { start } = getPeriodRange(period)

  const { data: reports } = await db.collection('reports')
    .where({ user_id: user._id, period, start_date: _.gte(start) })
    .orderBy('created_at', 'desc')
    .limit(1).get().catch(() => ({ data: [] }))

  if (reports.length > 0) {
    const r = reports[0]
    return {
      code: 0,
      data: {
        id: r._id,
        period: r.period,
        startDate: dateStrOf(new Date(r.start_date)),
        endDate: dateStrOf(new Date(r.end_date)),
        data: r.data,
        aiSummary: r.ai_summary || '',
        aiTips: r.ai_tips || [],
        createdAt: r.created_at
      }
    }
  }

  // 无则自动生成
  return await generateReport(user, event)
}

// ========== 历史报告列表 ==========

async function listReports(user, event) {
  const { page = 1, pageSize = 20 } = event

  const { total } = await db.collection('reports')
    .where({ user_id: user._id })
    .count().catch(() => ({ total: 0 }))

  const { data: reports } = await db.collection('reports')
    .where({ user_id: user._id })
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get().catch(() => ({ data: [] }))

  return {
    code: 0,
    data: {
      list: reports.map(r => ({
        id: r._id,
        period: r.period,
        startDate: r.start_date ? dateStrOf(new Date(r.start_date)) : '',
        endDate: r.end_date ? dateStrOf(new Date(r.end_date)) : '',
        createdAt: r.created_at
      })),
      total,
      hasMore: page * pageSize < total
    }
  }
}

// ========== AI 分析（规则引擎 + 模板，预留 LLM 接入点） ==========

function buildAI(d, period) {
  const periodText = period === 'week' ? '本周' : '本月'
  const parts = []

  if (d.consecutiveDays >= 7) {
    parts.push(`您已连续打卡学习 ${d.consecutiveDays} 天，自律已经成为您的习惯`)
  } else if (d.consecutiveDays > 0) {
    parts.push(`您已连续打卡 ${d.consecutiveDays} 天，继续坚持，7 天是一个重要的里程碑`)
  } else {
    parts.push('今天还没有开始打卡，从一次签到开启新的连续记录')
  }

  if (d.doneCount > 0) {
    parts.push(`${periodText}完成 ${d.doneCount} 个任务，活跃 ${d.activeDays}/${d.totalDaysInPeriod} 天`)
  } else {
    parts.push(`${periodText}还没有完成任务认证，认领一个任务并提交成果，就能点亮这份报告`)
  }

  if (d.beatPercent) {
    parts.push(`周期积分超越了 ${d.beatPercent}% 的同事`)
  }
  parts.push(`当前处于「${d.stageName}」阶段，累计成长值 ${d.totalExp}`)

  const aiTips = []
  if (d.consecutiveDays < 3) aiTips.push('连续签到 3 天起就有额外积分奖励，先定一个小目标')
  if (d.inProgressCount > 0) aiTips.push(`您有 ${d.inProgressCount} 个进行中的任务，优先提交接近完成的那个`)
  if (d.doneCount === 0) aiTips.push('任务广场每日更新，挑一个星级合适的任务认领吧')
  if (aiTips.length === 0) aiTips.push('保持当前节奏，可以尝试挑战更高星级的任务')

  return { aiSummary: parts.join('，') + '。', aiTips }
}
