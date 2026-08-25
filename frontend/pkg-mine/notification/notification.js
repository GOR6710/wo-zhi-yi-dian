// pages/notification/notification.js - 消息中心
const { notificationApi } = require('../../services/api')
const { checkLogin } = require('../../utils/auth')

function formatTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const now = new Date()
  const p = (n) => String(n).padStart(2, '0')
  const sameDay = d.toDateString() === now.toDateString()
  if (sameDay) return `${p(d.getHours())}:${p(d.getMinutes())}`
  const yesterday = new Date(now.getTime() - 86400000)
  if (d.toDateString() === yesterday.toDateString()) return '昨天'
  return `${d.getMonth() + 1}/${d.getDate()}`
}

Page({
  data: {
    isGuest: true,
    loading: true,
    list: [],
    total: 0,
    hasMore: false,
    page: 1,
    loadingMore: false
  },

  onLoad() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn })
    if (loggedIn) this.loadData()
    else this.setData({ loading: false })
  },

  onShow() {
    if (checkLogin()) this.refresh()
  },

  async loadData(page = 1) {
    try {
      const res = await notificationApi.listMine(page, 20)
      const list = (res.list || []).map(m => ({ ...m, timeText: formatTime(m.createdAt) }))
      this.setData({
        list: page === 1 ? list : [...this.data.list, ...list],
        total: res.total || 0,
        hasMore: !!res.hasMore,
        page,
        loading: false,
        loadingMore: false
      })
    } catch (err) {
      this.setData({ loading: false, loadingMore: false })
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' })
    }
  },

  refresh() {
    this.setData({ loading: true })
    return this.loadData(1)
  },

  onLoadMore() {
    if (this.data.loadingMore || !this.data.hasMore) return
    this.setData({ loadingMore: true })
    this.loadData(this.data.page + 1)
  },

  /**
   * 点击消息：标记已读 + 有关联任务则跳详情
   */
  async onMessageTap(e) {
    const { id, taskId, read } = e.currentTarget.dataset
    if (!read) {
      notificationApi.markRead(id).catch(() => {})
      this.setData({
        list: this.data.list.map(m => m.id === id ? { ...m, read: true } : m)
      })
    }
    if (taskId) {
      wx.navigateTo({ url: `/pkg-task/task-detail/task-detail?id=${taskId}` })
    }
  },

  onMarkAllRead() {
    if (!this.data.list.some(m => !m.read)) return
    wx.showModal({
      title: '全部已读',
      content: '确定将所有消息标记为已读吗？',
      success: async (res) => {
        if (!res.confirm) return
        try {
          await notificationApi.markAllRead()
          this.setData({ list: this.data.list.map(m => ({ ...m, read: true })) })
          wx.showToast({ title: '已全部已读', icon: 'success' })
        } catch (err) {
          wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' })
        }
      }
    })
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  onPullDownRefresh() {
    this.refresh().then(() => wx.stopPullDownRefresh())
  },

  onReachBottom() {
    this.onLoadMore()
  }
})
