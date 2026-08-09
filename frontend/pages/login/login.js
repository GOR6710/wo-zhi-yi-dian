const { login, checkInviteGate } = require('../../utils/auth')
const { requestSubscribeMessage, isNotificationGranted } = require('../../utils/cloud')
const { TEMPLATE_CLAIMED, TEMPLATE_SUBMITTED, TEMPLATE_REJECTED, TEMPLATE_CERTIFIED, TEMPLATE_DEADLINE } = require('../../config/notification')

Page({
  data: {
    loading: false,
    agreed: false,  // 是否同意隐私协议
    showNotifyPopup: false,  // 订阅消息授权弹窗
    debugMode: false  // 调试模式：true 时显示“重置为首次登录”按钮
  },

  onLoad() {
    // 已登录用户（含 orgId）直接进入首页，避免重复点登录
    const app = getApp()
    if (app.globalData.isLogin && !app.isLoginExpired()) {
      wx.reLaunch({ url: '/pages/task-square/task-square' })
    }
    // 调试模式：开启调试开关后显示重置入口
    if (app.globalData.debug && app.globalData.debug.showLog) {
      this.setData({ debugMode: true })
    }
  },

  // 调试：一键重置为首次登录状态（方法 1：清空登录态）
  resetForOnboardingTest() {
    const app = getApp()
    if (app && app.resetForOnboardingTest) {
      app.resetForOnboardingTest()
    }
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
      const app = getApp()
      let userInfo = await login()

      // 调试：仅当点过「重置为首次登录」按钮（或 forceNewUser 常开）时才强制走新用户流程。
      // 正常登录不会进这个分支，orgId 得以保留 → 登录态可跨冷启动保持 7 天。
      if (typeof app.consumeForceNewUser === 'function' && app.consumeForceNewUser()) {
        console.log('[login] 检测到「重置为首次登录」标记，本次强制视为新用户')
        userInfo.isNewUser = true
        // 同时清除 orgId，确保一定会进入 onboarding 引导页
        if (userInfo.orgId) {
          delete userInfo.orgId
          app.setLogin(userInfo)
        }
      }

      // ===== V1.1.0 内测邀请码门禁 =====
      // 登录成功 ≠ 可进入系统，必须先通过邀请码校验。
      // checkInviteGate 内部已做容错：云函数未部署/网络异常时自动放行，不阻断 1.0 用户。
      const gate = await checkInviteGate()
      if (!gate.verified) {
        this.setData({ loading: false })
        // redirectTo：销毁登录页，用户无法用返回键绕过门禁
        wx.redirectTo({
          url: `/pages/invite-gate/invite-gate?next=${userInfo.isNewUser ? 'onboarding' : 'home'}`
        })
        return
      }
      // 通过后打标记，App.onShow 的守卫不再重复请求
      app.globalData.inviteVerified = true

      if (userInfo.isNewUser) {
        // 新用户：先进入小值欢迎与功能引导流程，再设置企业与身份
        this.setData({ loading: false })
        wx.navigateTo({ url: '/pages/onboarding-welcome/onboarding-welcome' })
      } else {
        // 老用户：直接进入
        this.navigateToHome()
      }
    } catch (err) {
      console.error('[login] error:', err)
      this.setData({ loading: false })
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
    // 登录后首次进入询问是否开启任务提醒
    // 先弹订阅弹窗（用户操作后再跳转首页），避免跳转后登录页销毁、setData 失败
    this.promptNotification()
  },

  jumpToHome() {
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
  },

  promptNotification() {
    // 已授权过（跨登录周期持久化）→ 不再提醒
    if (isNotificationGranted()) {
      this.jumpToHome()
      return
    }

    const app = getApp()
    // 本次会话已弹过 → 避免重复（同一登录周期只弹一次）
    if (app && app.globalData && app.globalData.notificationPrompted) {
      this.jumpToHome()
      return
    }
    if (app && app.globalData) app.globalData.notificationPrompted = true

    // 用自定义弹窗（不能 wx.showModal，因为 success 是异步回调，
    // 在里面调 requestSubscribeMessage 不满足「用户手势同步触发」的微信要求）
    this.setData({ showNotifyPopup: true })
  },

  // 暂不需要：不标记 granted → 下次重新登录会再次提醒（除非用户在其它场景已授权）
  onNotifyCancel() {
    this.setData({ showNotifyPopup: false })
    this.jumpToHome()
  },

  // 立即开启：在 bindtap 同步栈里直接调 requestSubscribeMessage（符合微信要求）
  onNotifyConfirm() {
    // 微信单次最多 3 个模板，且必须在用户手势同步栈里调用。
    // 选最贴合「任务提醒」的 3 个：任务被认领 / 他人提交凭证 / 截止提醒。
    // REJECTED / 打卡类 留给任务驳回、打卡等具体场景单独申请（避免一次堆 5 个）。
    const tmplIds = [TEMPLATE_CLAIMED, TEMPLATE_SUBMITTED, TEMPLATE_DEADLINE].filter(Boolean)
    // 关键：必须在用户点击手势的同步链路里直接调，下面 setData 是同步的，符合要求
    this.setData({ showNotifyPopup: false })
    this.jumpToHome()
    if (tmplIds.length > 0) {
      requestSubscribeMessage(tmplIds).then(({ granted }) => {
        // 只有真正授权成功才提示，并持久化标记（下次登录不再提醒）
        if (granted) wx.showToast({ title: '已开启任务提醒', icon: 'success' })
      }).catch((err) => {
        console.warn('[login] 订阅授权失败:', err)
      })
    }
  }
})
