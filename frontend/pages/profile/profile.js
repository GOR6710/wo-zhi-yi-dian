const { checkLogin, getCurrentUser, logout, updateRole, setProfile } = require('../../utils/auth')
const { authApi, taskApi, achievementApi, pointApi } = require('../../services/api')
const { uploadFile } = require('../../utils/cloud')

Page({
  data: {
    user: {},
    roleText: '',
    publishedCount: 0,
    claimedCount: 0,
    achievementCount: 0,
    pendingCount: 0,
    statsLoadedAt: 0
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
    const user = getCurrentUser()
    this.setData({
      user,
      roleText: user.role === 'leader' ? '领导' : '员工'
    })

    const now = Date.now()
    const stale = !this.data.statsLoadedAt || now - this.data.statsLoadedAt > 30000
    if (!force && !stale) return Promise.resolve()

    return this.loadStats()
  },

  async loadStats() {
    try {
      const stats = await authApi.getStats()
      this.setData({
        'user.points': stats.points || 0,
        publishedCount: stats.publishedCount || 0,
        claimedCount: stats.claimedCount || 0,
        achievementCount: stats.achievementCount || 0,
        pendingCount: stats.pendingCount || 0,
        statsLoadedAt: Date.now()
      })
    } catch (err) {
      console.error('[loadStats] error:', err)
    }
  },

  goMyTasks() {
    // 0.0.1版本暂在任务广场展示，这里可扩展独立页面
    wx.switchTab({ url: '/pages/task-square/task-square' })
  },

  goClaimedTasks() {
    wx.switchTab({ url: '/pages/task-square/task-square' })
  },

  goPending() {
    wx.navigateTo({ url: '/pages/task-certify/task-certify?mode=list' })
  },

  goPointsHistory() {
    wx.navigateTo({ url: '/pages/points-history/points-history' })
  },

  goRanking() {
    wx.navigateTo({ url: '/pages/ranking/ranking' })
  },

  goHelp() {
    wx.showToast({ title: '帮助与反馈功能开发中', icon: 'none' })
  },

  goAchievements() {
    wx.switchTab({ url: '/pages/achievements/achievements' })
  },

  switchRole() {
    const newRole = this.data.user.role === 'leader' ? 'employee' : 'leader'
    wx.showModal({
      title: '切换角色',
      content: `确定切换为${newRole === 'leader' ? '领导' : '员工'}角色？`,
      success: async (res) => {
        if (!res.confirm) return
        try {
          await updateRole(newRole)
          wx.showToast({ title: '切换成功', icon: 'success' })
          this.refreshData(true)
        } catch (err) {
          console.error('[switchRole] error:', err)
        }
      }
    })
  },

  editProfile() {
    // 0.0.1版本通过微信获取头像昵称
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album'],
      success: (res) => {
        const tempPath = res.tempFiles[0].tempFilePath
        this.uploadAvatar(tempPath)
      }
    })
  },

  async uploadAvatar(filePath) {
    try {
      wx.showLoading({ title: '上传中...' })
      const ext = filePath.split('.').pop() || 'png'
      const cloudPath = `avatars/${this.data.user.userId}/${Date.now()}.${ext}`
      const { fileID } = await uploadFile(cloudPath, filePath)

      await setProfile(null, fileID)
      wx.hideLoading()
      wx.showToast({ title: '头像更新成功', icon: 'success' })
      this.refreshData(true)
    } catch (err) {
      wx.hideLoading()
      console.error('[uploadAvatar] error:', err)
    }
  },

  handleLogout() {
    wx.showModal({
      title: '退出登录',
      content: '确定要退出登录吗？',
      success: (res) => {
        if (res.confirm) {
          logout()
        }
      }
    })
  }
})
