// pages/growth-report/growth-report.js - V0.1.0 成长报告
// 双通道：mock 模式或 report 云函数上线（backend-status.js 置 true）→ 走 reportApi；
// 否则用现有接口本地聚合（auth.getStats + achievements + heatmap + ranking），接口零依赖。
const { checkLogin } = require('../../utils/auth')
const { authApi, achievementApi, expApi, pointApi, reportApi } = require('../../services/api')
const { getStageByScore } = require('../../config/growth')
const BACKEND_STATUS = require('../../config/backend-status')

// report 接口是否可用（mock 模式恒可用）
function useReportApi() {
  const app = getApp()
  return (app && app.globalData && app.globalData.mockMode) || BACKEND_STATUS.report
}

// 计算周期起点（week=本周一 / month=本月 1 号）
function getPeriodRange(period) {
  const now = new Date()
  const start = new Date(now)
  if (period === 'week') {
    const day = now.getDay() || 7
    start.setDate(now.getDate() - (day - 1))
  } else {
    start.setDate(1)
  }
  start.setHours(0, 0, 0, 0)
  return { start: start.getTime(), end: now.getTime() }
}

function getDateStr(ts) {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

Page({
  data: {
    isGuest: true,
    loading: true,
    period: 'week',           // week / month
    periodText: '',
    // 成长数据
    consecutiveDays: 0,
    doneCount: 0,
    periodPoints: 0,
    beatPercent: 0,
    hasBeatData: false,
    totalExp: 0,
    activeDays: 0,
    totalDaysInPeriod: 7,
    stageName: '种子',
    // 激励数据
    points: 0,
    inProgressCount: 0,
    level: 1,
    title: '',
    // AI 分析
    aiSummary: '',
    aiTips: []
  },

  onLoad() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn, loading: false })
    if (loggedIn) this.loadReport()
  },

  onShow() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn })
    if (loggedIn && !this.data.loading && !this._loadedOnce) {
      this.loadReport()
    }
  },

  switchPeriod(e) {
    const period = e.currentTarget.dataset.period
    if (period === this.data.period) return
    this.setData({ period })
    this.loadReport()
  },

  async loadReport() {
    this.setData({ loading: true })
    const { period } = this.data

    // 通道一：report 云函数（mock 或已上线）
    if (useReportApi()) {
      try {
        const res = await reportApi.get(period)
        const d = (res && res.data) || {}
        this._loadedOnce = true
        this.setData({
          loading: false,
          periodText: res.startDate === res.endDate || !res.startDate ? (res.endDate || '') : `${res.startDate} ~ ${res.endDate}`,
          consecutiveDays: d.consecutiveDays || 0,
          doneCount: d.doneCount || 0,
          periodPoints: d.periodPoints || 0,
          beatPercent: d.beatPercent || 0,
          hasBeatData: (d.beatPercent || 0) > 0,
          totalExp: d.totalExp || 0,
          activeDays: d.activeDays || 0,
          totalDaysInPeriod: d.totalDaysInPeriod || (period === 'week' ? 7 : 30),
          stageName: d.stageName || '启程',
          points: d.points || 0,
          inProgressCount: d.inProgressCount || 0,
          level: d.level || 1,
          title: d.title || '',
          aiSummary: res.aiSummary || '',
          aiTips: res.aiTips || []
        })
        return
      } catch (err) {
        console.warn('[report] reportApi 失败，回退本地聚合:', err.message || err)
        // 失败回退到本地聚合
      }
    }

    // 通道二：本地聚合（report 云函数未上线时）
    await this.loadReportLocal()
  },

  async loadReportLocal() {
    const { period } = this.data
    const { start, end } = getPeriodRange(period)

    const [statsRes, achRes, heatmapRes, rankRes] = await Promise.all([
      authApi.getStats().catch(err => { console.error('[report] getStats:', err); return null }),
      achievementApi.listMine(1, 100).catch(err => { console.warn('[report] listMine:', err.message || err); return [] }),
      expApi.getHeatmap(new Date().getFullYear()).catch(err => { console.warn('[report] heatmap:', err.message || err); return null }),
      pointApi.getRanking('points', period, 1, 50).catch(err => { console.warn('[report] ranking:', err.message || err); return null })
    ])

    const update = { loading: false }

    // ---- 周期内成就 ----
    const achievements = Array.isArray(achRes) ? achRes : []
    const inPeriod = achievements.filter(a => {
      const t = new Date(a.certifiedAt || a.createdAt || 0).getTime()
      return t >= start && t <= end
    })
    update.doneCount = inPeriod.length
    update.periodPoints = inPeriod.reduce((s, a) => s + (a.pointsReward || 0), 0)
    update.periodText = period === 'week'
      ? `${getDateStr(start)} ~ ${getDateStr(end)}`
      : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`

    // ---- 周期内活跃天数（热力图）----
    const startStr = getDateStr(start)
    const endStr = getDateStr(end)
    const heatDays = (heatmapRes && Array.isArray(heatmapRes.days)) ? heatmapRes.days : []
    update.activeDays = heatDays.filter(d => {
      if (d.date < startStr || d.date > endStr) return false
      // 兼容新格式（d.count）与旧格式（d.activities 数组）
      const count = d.count !== undefined
        ? d.count
        : (d.activities || []).reduce((s, a) => s + (a.count || 0), 0)
      return count > 0
    }).length
    update.totalDaysInPeriod = period === 'week'
      ? (new Date().getDay() || 7)
      : new Date().getDate()

    // ---- 统计 ----
    let aiCtx = { doneCount: update.doneCount, activeDays: update.activeDays, totalDaysInPeriod: update.totalDaysInPeriod, period }
    if (statsRes) {
      const totalExp = statsRes.totalExp || 0
      update.consecutiveDays = statsRes.consecutiveDays || 0
      update.totalExp = totalExp
      update.points = statsRes.points || 0
      update.level = statsRes.level || 1
      update.title = statsRes.title || ''
      update.stageName = getStageByScore(totalExp).name
      update.inProgressCount = Math.max(0, (statsRes.claimedCount || 0) - (statsRes.achievementCount || 0))
      aiCtx.consecutiveDays = update.consecutiveDays
      aiCtx.totalExp = totalExp
      aiCtx.stageName = update.stageName
      aiCtx.inProgressCount = update.inProgressCount
    }

    // ---- 超越同事（周期积分排名 ÷ 组织人数）----
    if (rankRes && rankRes.myRank && rankRes.myRank.rank > 0) {
      const totalUsers = (statsRes && statsRes.orgUserCount) || Math.max((rankRes.list || []).length, rankRes.myRank.rank)
      if (totalUsers > 1) {
        update.beatPercent = Math.min(99, Math.max(1, Math.round((totalUsers - rankRes.myRank.rank) / totalUsers * 100)))
        update.hasBeatData = true
        aiCtx.beatPercent = update.beatPercent
      }
    }

    // ---- 规则引擎 AI 分析 ----
    const ai = buildAIAnalysis(aiCtx)
    update.aiSummary = ai.summary
    update.aiTips = ai.tips

    this._loadedOnce = true
    this.setData(update)
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  goTaskSquare() {
    wx.switchTab({ url: '/pages/task-square/task-square' })
  },

  onShareAppMessage() {
    return {
      title: `我本周完成了 ${this.data.doneCount} 个任务，连续打卡 ${this.data.consecutiveDays} 天，一起加油吧！`,
      path: '/pkg-mine/growth-report/growth-report'
    }
  },

  onPullDownRefresh() {
    if (this.data.isGuest) {
      wx.stopPullDownRefresh()
      return
    }
    this.loadReport().then(() => wx.stopPullDownRefresh())
  }
})

// ========== 规则引擎 AI 分析（后端 report/ai 上线前的本地实现） ==========
function buildAIAnalysis(ctx) {
  const periodText = ctx.period === 'week' ? '本周' : '本月'
  const parts = []

  if ((ctx.consecutiveDays || 0) >= 7) {
    parts.push(`您已连续打卡学习 ${ctx.consecutiveDays} 天，自律已经成为您的习惯`)
  } else if ((ctx.consecutiveDays || 0) > 0) {
    parts.push(`您已连续打卡 ${ctx.consecutiveDays} 天，继续坚持，7 天是一个重要的里程碑`)
  } else {
    parts.push('今天还没有开始打卡，从一次签到开启新的连续记录')
  }

  if ((ctx.doneCount || 0) > 0) {
    parts.push(`${periodText}完成 ${ctx.doneCount} 个任务，活跃 ${ctx.activeDays}/${ctx.totalDaysInPeriod} 天`)
  } else {
    parts.push(`${periodText}还没有完成任务认证，认领一个任务并提交成果，就能点亮这份报告`)
  }

  if (ctx.beatPercent) {
    parts.push(`周期积分超越了 ${ctx.beatPercent}% 的同事`)
  }

  parts.push(`当前处于「${ctx.stageName || '种子'}」阶段，累计经验 ${ctx.totalExp || 0}`)

  const tips = []
  if ((ctx.consecutiveDays || 0) < 3) tips.push('连续签到 3 天起就有额外积分奖励，先定一个小目标')
  if ((ctx.inProgressCount || 0) > 0) tips.push(`您有 ${ctx.inProgressCount} 个进行中的任务，优先提交接近完成的那个`)
  if ((ctx.doneCount || 0) === 0) tips.push('任务广场每日更新，挑一个星级合适的任务认领吧')
  if (tips.length === 0) tips.push('保持当前节奏，可以尝试挑战更高星级的任务')

  return { summary: parts.join('，') + '。', tips }
}
