const { checkLogin } = require('../../utils/auth')
const { achievementApi, pointApi, taskApi } = require('../../services/api')

Page({
  data: {
    achievements: [],
    points: 0,
    claimedCount: 0,
    completionRate: 0,
    loading: true,
    loadedAt: 0
  },

  onLoad() {
    if (!checkLogin()) return
    this.refreshData(true)
  },

  onShow() {
    if (!checkLogin()) return
    // 30 秒内重复进入复用缓存，超过或首次则刷新
    this.refreshData()
  },

  refreshData(force = false) {
    const now = Date.now()
    const stale = !this.data.loadedAt || now - this.data.loadedAt > 30000
    const empty = this.data.achievements.length === 0
    if (!force && !stale && !empty) return Promise.resolve()

    this.setData({ loading: true })

    return Promise.all([
      achievementApi.listMine(),
      pointApi.getBalance(),
      taskApi.listClaimed()
    ])
      .then(([achievements, pointsData, claimedTasks]) => {
        const claimedCount = (claimedTasks || []).length
        const completionRate = claimedCount > 0
          ? Math.round((achievements || []).length / claimedCount * 100)
          : 0

        this.setData({
          achievements,
          points: pointsData.points || 0,
          claimedCount,
          completionRate,
          loadedAt: now,
          loading: false
        })
      })
      .catch(err => {
        console.error('[refreshData] error:', err)
        this.setData({ loading: false })
      })
  },

  onAchievementTap(e) {
    const { id } = e.detail.achievement
    wx.navigateTo({ url: `/pages/achievement-detail/achievement-detail?id=${id}` })
  },

  goRanking() {
    wx.navigateTo({ url: '/pages/ranking/ranking' })
  },

  onPullDownRefresh() {
    this.refreshData(true).then(() => wx.stopPullDownRefresh())
  }
})
