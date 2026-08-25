// pages/points-history/points-history.js - 积分流水记录
const { checkLogin, requireLogin } = require('../../utils/auth')
const { pointApi } = require('../../services/api')

Page({
  data: {
    transactions: [],
    currentBalance: 0,
    loading: true,
    loadedAt: 0,
    page: 1,
    pageSize: 20,
    hasMore: true
  },

  onLoad() {
    if (!requireLogin(() => {})) { wx.navigateBack(); return }
    this.refreshData(true)
  },

  onShow() {
    if (!requireLogin(() => {})) { wx.navigateBack(); return }
    this.refreshData()
  },

  refreshData(force = false) {
    const now = Date.now()
    const stale = !this.data.loadedAt || now - this.data.loadedAt > 30000
    const empty = this.data.transactions.length === 0
    if (!force && !stale && !empty) return Promise.resolve()

    this.setData({ loading: true, page: 1, hasMore: true })
    return this.loadTransactions(true)
  },

  async loadTransactions(reset = false) {
    try {
      const { currentBalance, transactions } = await pointApi.listTransactions(
        this.data.page,
        this.data.pageSize
      )

      const list = (transactions || []).map(t => ({
        ...t,
        amountText: this.formatAmount(t.amount),
        timeText: this.formatDate(t.createdAt)
      }))
      const hasMore = list.length === this.data.pageSize

      this.setData({
        currentBalance: currentBalance || 0,
        transactions: reset ? list : this.data.transactions.concat(list),
        loading: false,
        loadedAt: Date.now(),
        hasMore
      })
    } catch (err) {
      console.error('[loadTransactions] error:', err)
      this.setData({ loading: false })
      wx.showToast({ title: '加载失败', icon: 'none' })
    }
  },

  onReachBottom() {
    if (!this.data.hasMore || this.data.loading) return
    this.setData({ page: this.data.page + 1 })
    this.loadTransactions()
  },

  onPullDownRefresh() {
    this.refreshData(true).then(() => wx.stopPullDownRefresh())
  },

  formatAmount(amount) {
    return amount > 0 ? `+${amount}` : `${amount}`
  },

  formatDate(isoString) {
    if (!isoString) return '—'
    const d = new Date(isoString)
    const pad = n => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
})
