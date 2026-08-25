// pages/enterprise/overview/overview.js
const { enterpriseApi } = require('../../../utils/api')
const { guardEnterprise } = require('../../../utils/auth')

function formatNum(n) {
  return Number(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

// 计算 7 天趋势（首末日对比），用于 KPI 趋势文案
function calcTrend(trend) {
  if (!trend || trend.length < 2) return ''
  const first = trend[0].value || 0
  const last = trend[trend.length - 1].value || 0
  if (!first) return '+0%'
  const pct = Math.round((last - first) / first * 100)
  return (pct >= 0 ? '+' : '') + pct + '%'
}

// 为柱状图计算相对高度百分比（避免 WXML 中硬编码分母）
function withPct(list) {
  const max = (list || []).reduce((m, it) => Math.max(m, it.value || 0), 0)
  return (list || []).map(it => ({ ...it, pct: max > 0 ? Math.round((it.value || 0) / max * 100) : 0 }))
}

Page({
  data: {
    kpiData: [],
    taskTrend: [],
    growthTrend: [],
    activeTab: 'overview',
    loading: true
  },

  onLoad(options) {
    if (!guardEnterprise()) return
    this.loadData()
    this._loaded = true
  },

  onShow() {
    if (this._loaded) this.loadData()
  },

  async loadData() {
    try {
      const d = await enterpriseApi.dashboardStats()
      const kpiData = [
        {
          value: formatNum(d.completedTasks),
          label: '任务完成数',
          trend: calcTrend(d.taskTrend),
          trendType: 'up',
          color: 'orange'
        },
        {
          value: `${d.activeUsers}/${d.totalUsers}`,
          label: '打卡伙伴',
          color: 'purple'
        },
        {
          value: `¥${formatNum(d.bonusPool)}`,
          label: '奖金池',
          color: 'green',
          subLabel: '预计发放奖金池'
        },
        {
          value: `${Math.round((d.dailyActiveRate || 0) * 100)}%`,
          label: '日活率',
          color: 'blue',
          subLabel: '核心指标'
        }
      ]
      this.setData({
        kpiData,
        taskTrend: withPct(d.taskTrend),
        growthTrend: withPct(d.growthTrend).map(it => ({
          ...it,
          displayValue: it.value >= 1000 ? Math.floor(it.value / 1000) + 'k' : String(it.value)
        })),
        loading: false
      })
    } catch (e) {
      this.setData({ loading: false })
      wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
    }
  },

  onTabChange(e) {
    const tab = e.currentTarget.dataset.tab
    this.setData({ activeTab: tab })
    const map = {
      overview: '/pkg-ent/enterprise/overview/overview',
      tasks: '/pkg-ent/enterprise/tasks/tasks',
      approval: '/pkg-ent/enterprise/approval/approval',
      ranking: '/pkg-ent/enterprise/ranking/ranking'
    }
    if (map[tab] && tab !== 'overview') {
      wx.redirectTo({ url: map[tab] })
    }
  },

  onShowAIAdvice() {
    wx.navigateTo({ url: '/pkg-ent/enterprise/ai/ai' })
  },

  async onExportReport() {
    wx.showLoading({ title: '生成报表...' })
    try {
      const res = await enterpriseApi.exportReport({ type: 'overview' })
      const csv = (res && res.csv) || ''
      if (csv) wx.setClipboardData({ data: csv })
      wx.hideLoading()
      wx.showModal({
        title: '报表已生成',
        content: (res && res.note) || '报表数据已复制到剪贴板',
        showCancel: false
      })
    } catch (e) {
      wx.hideLoading()
      wx.showToast({ title: (e && e.message) || '导出失败', icon: 'none' })
    }
  },

  onPullDownRefresh() {
    this.loadData().then(() => wx.stopPullDownRefresh())
  }
})
