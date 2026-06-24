const { login, updateRole } = require('../../utils/auth')

Page({
  data: {
    loading: false,
    showRoleSelect: false,
    selectedRole: ''
  },

  async handleLogin() {
    if (this.data.loading) return
    this.setData({ loading: true })

    try {
      const userInfo = await login()

      if (userInfo.isNewUser) {
        // 新用户：展示角色选择
        this.setData({ showRoleSelect: true, loading: false })
      } else {
        // 老用户：直接进入
        this.navigateToHome()
      }
    } catch (err) {
      console.error('[login] error:', err)
      this.setData({ loading: false })
    }
  },

  selectRole(e) {
    this.setData({ selectedRole: e.currentTarget.dataset.role })
  },

  async confirmRole() {
    const { selectedRole } = this.data
    if (!selectedRole) return

    try {
      wx.showLoading({ title: '设置中...' })
      await updateRole(selectedRole)
      wx.hideLoading()
      this.navigateToHome()
    } catch (err) {
      wx.hideLoading()
      console.error('[confirmRole] error:', err)
    }
  },

  navigateToHome() {
    wx.switchTab({
      url: '/pages/task-square/task-square'
    })
  }
})
