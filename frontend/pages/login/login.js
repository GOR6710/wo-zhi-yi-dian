const { login, updateRole } = require('../../utils/auth')
const { requestSubscribeMessage } = require('../../utils/cloud')
const { TEMPLATE_CLAIMED, TEMPLATE_SUBMITTED, TEMPLATE_REJECTED, TEMPLATE_CERTIFIED, TEMPLATE_DEADLINE } = require('../../config/notification')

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
    // 登录后首次进入询问是否开启任务提醒
    this.promptNotification()
  },

  promptNotification() {
    const tmplIds = [TEMPLATE_CLAIMED, TEMPLATE_SUBMITTED, TEMPLATE_REJECTED, TEMPLATE_CERTIFIED, TEMPLATE_DEADLINE].filter(Boolean)
    if (tmplIds.length === 0) return

    const app = getApp()
    if (app && app.globalData && app.globalData.notificationPrompted) return
    if (app && app.globalData) app.globalData.notificationPrompted = true

    wx.showModal({
      title: '开启任务提醒',
      content: '是否开启任务状态变更、截止提醒等订阅消息？',
      confirmText: '开启',
      cancelText: '暂不需要',
      success: (res) => {
        if (res.confirm) {
          requestSubscribeMessage(tmplIds)
        }
      }
    })
  }
})
