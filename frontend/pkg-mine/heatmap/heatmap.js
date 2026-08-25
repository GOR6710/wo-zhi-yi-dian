// pages/heatmap/heatmap.js
const { checkLogin } = require('../../utils/auth')
const { expApi } = require('../../services/api')

// 热力图颜色等级
const HEAT_COLORS = [
  '#Ebedf0', // 0 - 无活动
  '#9be9a8', // 1 - 少量
  '#40c463', // 2 - 中等
  '#30a14e', // 3 - 较多
  '#216e39'  // 4 - 大量
]

// 月份标签
const MONTH_LABELS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']

Page({
  data: {
    year: new Date().getFullYear(),
    // 热力图数据
    heatmapData: [],      // 53周 x 7天 的二维数组
    monthLabels: [],      // 月份标签位置
    // 年度统计
    activeDays: 0,
    totalActivities: 0,
    maxStreak: 0,
    // 活动类型分布
    activityTypes: [],
    // 月度趋势
    monthlyTrend: [],
    monthlyMax: 1,
    // 视图模式
    isLeader: false,
    teamHeatmap: null,
    loading: true
  },

  onLoad() {
    if (!checkLogin({ redirect: true })) return
    const user = getApp().globalData.userInfo
    this.setData({ isLeader: user?.role === 'leader' })
    this.loadHeatmap()
  },

  onShow() {
    if (checkLogin()) {
      this.loadHeatmap()
    }
  },

  async loadHeatmap() {
    this.setData({ loading: true })
    try {
      const res = await expApi.getHeatmap(this.data.year)
      if (res) {
        // days 格式：{ date, count, value, level, types: { sign_in:1, ... } }
        const days = res.days || res.heatmap || []
        this.buildHeatmapGrid(days)
        this.setData({
          activeDays: res.activeDays || 0,
          totalActivities: res.totalActivities || 0,
          maxStreak: res.maxStreak || 0,
          activityTypes: res.activityTypes || this.formatActivityTypes((res.summary && res.summary.typeBreakdown) || {}),
          monthlyTrend: this.formatMonthlyTrend(res.monthlyTrend || res.months || []),
          monthlyMax: res.monthlyMax || 1
        })
      }
    } catch (err) {
      console.error('[loadHeatmap] error:', err)
      // 使用空数据构建空网格
      this.buildEmptyGrid()
    } finally {
      this.setData({ loading: false })
    }
  },

  buildHeatmapGrid(days) {
    // days: [{ date: '2026-01-01', count: 3, types: {...} }]
    const year = this.data.year
    const jan1 = new Date(year, 0, 1)
    const startDay = jan1.getDay() // 0=周日
    const startDate = new Date(jan1)
    startDate.setDate(jan1.getDate() - startDay)

    // 构建日期映射
    const dayMap = {}
    for (const d of days) {
      dayMap[d.date] = d
    }

    // 构建 53 周 x 7 天的网格
    const grid = []
    const monthLabels = []
    let currentMonth = -1

    for (let week = 0; week < 53; week++) {
      const weekData = []
      for (let day = 0; day < 7; day++) {
        const date = new Date(startDate)
        date.setDate(startDate.getDate() + week * 7 + day)
        const dateStr = this.formatDate(date)
        const dayInfo = dayMap[dateStr]

        if (date.getFullYear() === year) {
          const month = date.getMonth()
          if (month !== currentMonth && day === 0) {
            monthLabels.push({ week, label: MONTH_LABELS[month] })
            currentMonth = month
          }

          weekData.push({
            date: dateStr,
            count: dayInfo?.count || 0,
            level: this.getHeatLevel(dayInfo?.count || 0),
            types: dayInfo?.types || null
          })
        } else {
          weekData.push({ date: dateStr, count: 0, level: 0, empty: true })
        }
      }
      grid.push(weekData)
    }

    this.setData({ heatmapData: grid, monthLabels })
  },

  buildEmptyGrid() {
    const grid = []
    for (let week = 0; week < 53; week++) {
      const weekData = []
      for (let day = 0; day < 7; day++) {
        weekData.push({ date: '', count: 0, level: 0, empty: true })
      }
      grid.push(weekData)
    }
    this.setData({ heatmapData: grid, monthLabels: [] })
  },

  getHeatLevel(count) {
    if (count === 0) return 0
    if (count <= 2) return 1
    if (count <= 5) return 2
    if (count <= 10) return 3
    return 4
  },

  formatDate(date) {
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  },

  formatActivityTypes(types) {
    const typeLabels = {
      task_create: '发布任务',
      task_claim: '认领任务',
      task_submit: '提交任务',
      task_certify: '认证通过',
      sign_in: '签到',
      achievement: '成就解锁'
    }
    const result = []
    let total = 0
    for (const [key, count] of Object.entries(types)) {
      total += count
    }
    for (const [key, count] of Object.entries(types)) {
      result.push({
        label: typeLabels[key] || key,
        count,
        percent: total > 0 ? Math.round((count / total) * 100) : 0
      })
    }
    return result.sort((a, b) => b.count - a.count)
  },

  formatMonthlyTrend(months) {
    let trend
    if (!Array.isArray(months) || months.length === 0) {
      trend = MONTH_LABELS.map((label, i) => ({ label, count: 0 }))
    } else {
      trend = months.map((m, i) => ({
        label: MONTH_LABELS[i] || `${i + 1}月`,
        count: typeof m === 'number' ? m : (m.count || 0)
      }))
    }
    const maxCount = Math.max(...trend.map(t => t.count), 1)
    this.setData({ monthlyMax: maxCount })
    return trend
  },

  switchYear(e) {
    const delta = e.currentTarget.dataset.delta === 'prev' ? -1 : 1
    const newYear = this.data.year + delta
    if (newYear < 2024 || newYear > new Date().getFullYear()) return
    this.setData({ year: newYear })
    this.loadHeatmap()
  },

  onTapDay(e) {
    const item = e.currentTarget.dataset.item
    if (!item || item.empty || item.count === 0) return

    const TYPE_LABELS = {
      sign_in: '签到',
      task_create: '发布任务',
      task_claim: '认领任务',
      task_submit: '提交任务',
      checkin: '打卡',
      certify: '认证通过',
      note: '写笔记',
      achievement: '成就解锁'
    }

    const typeText = item.types
      ? Object.entries(item.types)
          .map(([k, v]) => `${TYPE_LABELS[k] || k}: ${v} 次`)
          .join('\n')
      : ''

    wx.showModal({
      title: item.date,
      content: `活跃值: ${item.value || item.count}\n活动次数: ${item.count}${typeText ? '\n\n' + typeText : ''}`,
      showCancel: false,
      confirmText: '知道了'
    })
  },

  async loadTeamHeatmap() {
    try {
      const res = await expApi.getTeamHeatmap('month')
      this.setData({ teamHeatmap: res })
    } catch (err) {
      console.error('[loadTeamHeatmap] error:', err)
    }
  },

  onShareAppMessage() {
    return {
      title: `我在「我值一点」${this.data.year}年活跃了${this.data.activeDays}天！`,
      path: '/pkg-mine/heatmap/heatmap'
    }
  }
})