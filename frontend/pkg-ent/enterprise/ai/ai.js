// pages/enterprise/ai/ai.js
const { enterpriseApi } = require('../../../utils/api')
const { guardEnterprise } = require('../../../utils/auth')

Page({
  data: {
    aiAdvice: [],
    activeTab: 'ai',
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
      const { adviceList } = await enterpriseApi.getAIAdvice({})
      this.setData({ aiAdvice: adviceList || [], loading: false })
    } catch (e) {
      this.setData({ loading: false })
      wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
    }
  },

  onShowDetail(e) {
    const adviceId = e.currentTarget.dataset.id
    const advice = this.data.aiAdvice.find(item => item.id === adviceId)
    if (!advice) return
    wx.showModal({
      title: advice.title + '（AI 生成）',
      content: advice.content,
      showCancel: false,
      confirmText: '知道了'
    })
  },

  async onRefresh() {
    wx.showLoading({ title: '分析中...' })
    try {
      const { adviceList } = await enterpriseApi.getAIAdvice({ refresh: true })
      this.setData({ aiAdvice: adviceList || [] })
      wx.hideLoading()
      wx.showToast({ title: '分析完成', icon: 'success' })
    } catch (e) {
      wx.hideLoading()
      wx.showToast({ title: (e && e.message) || '分析失败', icon: 'none' })
    }
  },

  onPullDownRefresh() {
    this.loadData().then(() => wx.stopPullDownRefresh())
  }
})
