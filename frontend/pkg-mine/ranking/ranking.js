const { checkLogin, requireLogin, getCurrentUser } = require('../../utils/auth')
const { pointApi } = require('../../services/api')

Page({
  data: {
    type: 'points',
    period: 'week',
    typeList: [
      { label: '积分榜', value: 'points' },
      { label: '成就榜', value: 'achievements' }
    ],
    periodList: [
      { label: '本周', value: 'week' },
      { label: '本月', value: 'month' },
      { label: '总榜', value: 'all' }
    ],
    list: [],
    myRank: { rank: 0, score: 0 },
    currentUser: {},
    currentUserId: '',
    loading: false,
    listLoading: false,
    page: 1,
    pageSize: 20,
    hasMore: true
  },

  onLoad() {
    if (!requireLogin(() => {})) { wx.navigateBack(); return }
    const user = getCurrentUser() || {}
    this.setData({
      currentUser: user,
      currentUserId: user.userId || ''
    })
    this.loadRank(true)
  },

  onPullDownRefresh() {
    this.loadRank(true).then(() => wx.stopPullDownRefresh())
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.listLoading) {
      this.loadRank(false)
    }
  },

  onTypeChange(e) {
    const type = e.currentTarget.dataset.value
    if (type === this.data.type) return
    this.setData({ type })
    this.loadRank(true)
  },

  onPeriodChange(e) {
    const period = e.currentTarget.dataset.value
    if (period === this.data.period) return
    this.setData({ period })
    this.loadRank(true)
  },

  async loadRank(reset = false) {
    const { type, period, pageSize } = this.data
    const page = reset ? 1 : this.data.page + 1

    if (reset) {
      this.setData({ loading: true, page: 1, list: [], hasMore: true })
    } else {
      this.setData({ listLoading: true, page })
    }

    try {
      const res = await pointApi.getRanking(type, period, page, pageSize)
      const newList = res.list || []
      const list = reset ? newList : [...this.data.list, ...newList]
      const hasMore = newList.length >= pageSize

      this.setData({
        list,
        myRank: res.myRank || { rank: 0, score: 0 },
        hasMore,
        loading: false,
        listLoading: false
      })
    } catch (err) {
      console.error('[loadRank] error:', err)
      this.setData({
        loading: false,
        listLoading: false
      })
    }
  }
})
