// pages/pvp-home/pvp-home.js - PVP 对战首页
const { checkLogin } = require('../../utils/auth')
const { pvpApi } = require('../../services/api')

const TABS = [
  { key: 'ongoing', label: '进行中' },
  { key: 'invited', label: '待应战' },
  { key: 'inviting', label: '我发起' },
  { key: 'history', label: '历史' }
]

const STATUS_MAP = {
  created: '待接受',
  ongoing: '进行中',
  finished: '已结束',
  cancelled: '已取消',
  declined: '已拒绝'
}

Page({
  data: {
    isGuest: true,
    rankInfo: null,
    activeTab: 'ongoing',
    tabs: TABS,
    battles: [],
    loading: true
  },

  onShow() {
    if (!checkLogin()) {
      this.setData({ isGuest: true })
      return
    }
    this.setData({ isGuest: false })
    this.loadRank()
    this.loadBattles()
  },

  async loadRank() {
    try {
      const info = await pvpApi.getRankInfo()
      this.setData({ rankInfo: info })
    } catch (err) {
      console.error('[pvp-home] loadRank error:', err)
    }
  },

  async loadBattles() {
    this.setData({ loading: true })
    try {
      const list = await pvpApi.getBattleList(this.data.activeTab)
      const battles = (list || []).map(b => {
        const peer = b.mySide === 'challenger' ? b.opponent : b.challenger
        return {
          ...b,
          peer,
          statusLabel: STATUS_MAP[b.status] || b.status,
          actionHint: b.canAccept ? '去应战' : (b.canCancel ? '等待对方' : (b.canSubmit ? '去提交' : (b.canCertify ? '去判定' : '')))
        }
      })
      this.setData({ battles })
    } catch (err) {
      console.error('[pvp-home] loadBattles error:', err)
      this.setData({ battles: [] })
      wx.showToast({ title: '加载失败', icon: 'none' })
    } finally {
      this.setData({ loading: false })
    }
  },

  switchTab(e) {
    const key = e.currentTarget.dataset.key
    if (key === this.data.activeTab) return
    this.setData({ activeTab: key }, () => this.loadBattles())
  },

  goCreate() {
    wx.navigateTo({ url: '/pkg-pvp/pvp-create/pvp-create' })
  },

  goRank() {
    wx.navigateTo({ url: '/pkg-pvp/pvp-rank/pvp-rank' })
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: `/pkg-pvp/pvp-detail/pvp-detail?id=${id}` })
  },

  onShareAppMessage() {
    return {
      title: '来「我值一点」跟我来一场任务竞速对战！',
      path: '/pkg-pvp/pvp-home/pvp-home'
    }
  }
})
