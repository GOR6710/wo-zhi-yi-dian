// pages/shop/shop.js - V0.1.0 成就点商城（展示 + 积分扣减记录）
// 双通道：mock 模式或 shop 云函数上线（backend-status.js 置 true）→ 完整兑换流程；
// 否则展示「即将上线」占位（接口契约见 V0.1.0前端接口契约.md）。
const { checkLogin, requireLogin } = require('../../utils/auth')
const { shopApi } = require('../../services/api')
const { timeAgo } = require('../../utils/format')
const BACKEND_STATUS = require('../../config/backend-status')

function useShopApi() {
  const app = getApp()
  return (app && app.globalData && app.globalData.mockMode) || BACKEND_STATUS.shop
}

Page({
  data: {
    isGuest: true,
    available: false,     // 商城接口是否可用
    loading: true,
    points: 0,
    products: [],
    orders: [],
    exchanging: false
  },

  onLoad() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn, available: useShopApi() })
    if (loggedIn) this.loadData()
    else this.setData({ loading: false })
  },

  onShow() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn, available: useShopApi() })
    if (loggedIn) this.loadData()
  },

  async loadData() {
    if (!useShopApi()) {
      this.setData({ loading: false })
      return
    }
    this.setData({ loading: true })
    try {
      const [prodRes, orderRes] = await Promise.all([
        shopApi.listProducts(),
        shopApi.listOrders().catch(err => { console.warn('[shop] listOrders:', err.message || err); return { list: [] } })
      ])
      this.setData({
        products: (prodRes && prodRes.list) || [],
        points: (prodRes && prodRes.points) || 0,
        orders: ((orderRes && orderRes.list) || []).map(o => ({ ...o, timeText: timeAgo(o.createdAt) })),
        loading: false
      })
    } catch (err) {
      console.error('[shop loadData] error:', err)
      this.setData({ loading: false })
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' })
    }
  },

  onExchange(e) {
    if (!requireLogin()) return
    if (this.data.exchanging) return
    const { item } = e.currentTarget.dataset
    if (!item || !item.id) return

    if (item.stock <= 0) {
      wx.showToast({ title: '已兑完，补货中', icon: 'none' })
      return
    }
    if (this.data.points < item.pointsPrice) {
      wx.showModal({
        title: '积分不足',
        content: `兑换「${item.name}」需要 ${item.pointsPrice} 积分，您当前有 ${this.data.points} 积分。去完成任务赚取更多积分吧！`,
        showCancel: false,
        confirmText: '知道了'
      })
      return
    }

    wx.showModal({
      title: '确认兑换',
      content: `用 ${item.pointsPrice} 积分兑换「${item.name}」？`,
      confirmText: '确认兑换',
      cancelText: '取消',
      success: (res) => {
        if (!res.confirm) return
        this.setData({ exchanging: true })
        shopApi.exchangeProduct(item.id).then(r => {
          wx.showModal({
            title: '🎉 兑换成功',
            content: `已兑换「${item.name}」，消耗 ${r.pointsCost} 积分。可在下方兑换记录中查看。`,
            showCancel: false
          })
          this.loadData()
        }).catch(err => {
          wx.showToast({ title: (err && err.message) || '兑换失败', icon: 'none' })
        }).finally(() => {
          this.setData({ exchanging: false })
        })
      }
    })
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  onPullDownRefresh() {
    if (this.data.isGuest) {
      wx.stopPullDownRefresh()
      return
    }
    this.loadData().then(() => wx.stopPullDownRefresh())
  }
})
