const { login, updateRole } = require('../../utils/auth')
const { requestSubscribeMessage } = require('../../utils/cloud')
const { TEMPLATE_CLAIMED, TEMPLATE_SUBMITTED, TEMPLATE_REJECTED, TEMPLATE_CERTIFIED, TEMPLATE_DEADLINE } = require('../../config/notification')

Page({
  data: {
    loading: false,
    showRoleSelect: false,
    selectedRole: '',
    agreed: false  // 是否同意隐私协议
  },

  // 切换协议勾选状态
  toggleAgree() {
    this.setData({ agreed: !this.data.agreed })
  },

  // 跳转隐私政策
  goPrivacy() {
    wx.navigateTo({ url: '/pages/privacy/privacy?type=privacy' })
  },

  // 跳转服务协议
  goAgreement() {
    wx.navigateTo({ url: '/pages/privacy/privacy?type=agreement' })
  },

  async handleLogin() {
    if (this.data.loading) return

    // 检查是否已同意协议
    if (!this.data.agreed) {
      wx.showToast({ title: '请先阅读并同意隐私政策和服务协议', icon: 'none', duration: 2500 })
      return
    }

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

  // 跳过登录，以游客身份进入
  skipLogin() {
    // 标记为游客模式，便于业务页面做登录拦截
    wx.setStorageSync('visitorMode', true)
    wx.switchTab({
      url: '/pages/task-square/task-square',
      fail: () => {
        // 兼容：如果 tabBar 没配置好，直接 reLaunch
        wx.reLaunch({ url: '/pages/task-square/task-square' })
      }
    })
  },

  navigateToHome() {
    // 如果有上一页（从某个功能页跳过来登录的），直接返回
    const pages = getCurrentPages()
    if (pages.length > 1) {
      wx.navigateBack()
    } else {
      // 直接打开小程序，进入首页
      wx.switchTab({
        url: '/pages/task-square/task-square'
      })
    }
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
