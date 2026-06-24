const { checkLogin, getCurrentUser, logout, updateRole } = require('../../utils/auth')
const { taskApi, achievementApi, pointApi } = require('../../services/api')

Page({
  data: {
    user: {},
    roleText: '',
    achievementCount: 0,
    pendingCount: 0
  },

  onLoad() {
    if (!checkLogin()) return
  },

  onShow() {
    if (!checkLogin()) return
    this.loadUserInfo()
  },

  loadUserInfo() {
    const user = getCurrentUser()
    this.setData({
      user,
      roleText: user.role === 'leader' ? '领导' : '员工'
    })
    this.loadStats()
  },

  async loadStats() {
    try {
      const [achievements, pointsData] = await Promise.all([
        achievementApi.listMine(1, 100),
        pointApi.getBalance()
      ])
      
      let pendingCount = 0
      if (this.data.user.role === 'leader') {
        const pending = await taskApi.listPending()
        pendingCount = pending.length
      }

      this.setData({
        achievementCount: achievements.length,
        pendingCount,
        'user.points': pointsData.points || 0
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
    wx.showToast({ title: '积分流水功能开发中', icon: 'none' })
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
          this.loadUserInfo()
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
      const { fileID } = await wx.cloud.uploadFile({ cloudPath, filePath })

      const { setProfile } = require('../../utils/auth')
      await setProfile(null, fileID)
      wx.hideLoading()
      wx.showToast({ title: '头像更新成功', icon: 'success' })
      this.loadUserInfo()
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
