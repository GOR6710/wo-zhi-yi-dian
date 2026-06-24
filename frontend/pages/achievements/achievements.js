const { checkLogin, getCurrentUser } = require('../../utils/auth')
const { achievementApi, pointApi } = require('../../services/api')

Page({
  data: {
    achievements: [],
    points: 0,
    loading: true
  },

  onLoad() {
    if (!checkLogin()) return
  },

  onShow() {
    if (!checkLogin()) return
    this.loadData()
  },

  async loadData() {
    this.setData({ loading: true })
    try {
      const [achievements, pointsData] = await Promise.all([
        achievementApi.listMine(),
        pointApi.getBalance()
      ])
      this.setData({
        achievements,
        points: pointsData.points || 0,
        loading: false
      })
    } catch (err) {
      console.error('[loadData] error:', err)
      this.setData({ loading: false })
    }
  },

  onAchievementTap(e) {
    const { id } = e.detail.achievement
    // 0.0.1版本直接跳转到任务详情页查看
    const ach = this.data.achievements.find(a => a.id === id)
    if (ach && ach.taskId) {
      wx.navigateTo({ url: `/pages/task-detail/task-detail?id=${ach.taskId}` })
    }
  },

  onPullDownRefresh() {
    this.loadData().then(() => wx.stopPullDownRefresh())
  }
})
