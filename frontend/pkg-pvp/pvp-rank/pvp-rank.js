// pages/pvp-rank/pvp-rank.js - 段位与战绩走势
const { checkLogin } = require('../../utils/auth')
const { pvpApi } = require('../../services/api')

Page({
  data: {
    isGuest: true,
    rankInfo: null,
    trend: [],
    ranks: [],
    currentTierKey: '',
    maxTrend: 1,
    loading: true
  },

  onShow() {
    if (!checkLogin()) {
      this.setData({ isGuest: true })
      return
    }
    this.setData({ isGuest: false })
    this.loadData()
  },

  async loadData() {
    this.setData({ loading: true })
    try {
      const [info, trend, config] = await Promise.all([
        pvpApi.getRankInfo(),
        pvpApi.getTrend(14),
        pvpApi.getConfig()
      ])
      const ranks = (config && config.ranks) || []
      const maxTrend = Math.max(1, ...(trend || []).map(t => Math.max(t.win, t.lose)))
      this.setData({
        rankInfo: info,
        trend: trend || [],
        ranks,
        currentTierKey: info.tier.key,
        maxTrend
      })
    } catch (err) {
      console.error('[pvp-rank] loadData error:', err)
      wx.showToast({ title: '加载失败', icon: 'none' })
    } finally {
      this.setData({ loading: false })
    }
  }
})
