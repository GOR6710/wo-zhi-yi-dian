// pages/enterprise/ranking/ranking.js
const { enterpriseApi } = require('../../../utils/api')
const { guardEnterprise } = require('../../../utils/auth')

Page({
  data: {
    rankingData: [],
    champion: null,
    runnerUp: null,
    third: null,
    restList: [],
    activeTab: 'ranking',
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
      const { rankingData } = await enterpriseApi.getRanking({ type: 'points' })
      const max = (rankingData || []).reduce((m, r) => Math.max(m, r.score || 0), 0)
      const list = (rankingData || []).map(r => {
        const pct = max > 0 ? Math.round((r.score || 0) / max * 100) : 0
        return {
          ...r,
          pct,
          // 领奖台柱高（rpx）：满分 160rpx，避免百分比相对高度塌陷
          barHeight: Math.max(24, Math.round(pct / 100 * 160))
        }
      })
      this.setData({
        rankingData: list,
        champion: list[0] || null,
        runnerUp: list[1] || null,
        third: list[2] || null,
        restList: list.slice(3),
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
    if (map[tab] && tab !== 'ranking') {
      wx.redirectTo({ url: map[tab] })
    }
  },

  onShowAIAdvice() {
    wx.navigateTo({ url: '/pkg-ent/enterprise/ai/ai' })
  },

  async onExportReport() {
    wx.showLoading({ title: '生成报表...' })
    try {
      const res = await enterpriseApi.exportReport({ type: 'ranking' })
      const csv = (res && res.csv) || ''
      if (csv) wx.setClipboardData({ data: csv })
      wx.hideLoading()
      wx.showModal({ title: '报表已生成', content: (res && res.note) || '报表数据已复制到剪贴板', showCancel: false })
    } catch (e) {
      wx.hideLoading()
      wx.showToast({ title: (e && e.message) || '导出失败', icon: 'none' })
    }
  },

  onViewUserDetail(e) {
    const userId = e.currentTarget.dataset.id
    wx.showToast({ title: '用户详情开发中', icon: 'none' })
  },

  onPullDownRefresh() {
    this.loadData().then(() => wx.stopPullDownRefresh())
  }
})
