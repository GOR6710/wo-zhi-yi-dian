// 引入认证相关工具方法：login() 执行微信登录，checkInviteGate() 校验邀请码门禁是否通过
const { login, checkInviteGate } = require('../../utils/auth')
// 引入云函数工具方法：requestSubscribeMessage() 请求订阅消息授权，isNotificationGranted() 查询是否已授权
const { requestSubscribeMessage, isNotificationGranted } = require('../../utils/cloud')
// 引入 5 种订阅消息模板 ID（来自配置文件，集中管理便于替换）
const { TEMPLATE_CLAIMED, TEMPLATE_SUBMITTED, TEMPLATE_REJECTED, TEMPLATE_CERTIFIED, TEMPLATE_DEADLINE } = require('../../config/notification')
// 引入集中式功能开关配置（所有「发布前要一键隐藏」的按钮/功能都在这里统一管理）
const FEATURES = require('../../config/features')

Page({
  data: {
    loading: false,             // 登录按钮的 loading 状态：true=登录中禁用按钮
    agreed: false,              // 用户是否勾选同意隐私协议：false 时禁止点击登录
    showNotifyPopup: false,     // 订阅消息授权自定义弹窗是否显示：true=弹出遮罩+对话框
    debugMode: false,           // （兼容旧代码，已不再直接用于绑定 WXML）
    showResetBtn: false         // 【核心开关】登录页底部「重置为首次登录」按钮是否可见
                                // 同时需要满足 2 个条件：① FEATURES.SHOW_RESET_LOGIN_BTN = true
                                // ② app.globalData.debug.showLog = true（双保险避免误开）
  },

  onLoad() {
    // 取全局 App 实例，后续读取 globalData / 调用全局方法都通过它
    const app = getApp()

    // 已登录用户（且登录态未过期）不再硬跳任务页，优先恢复用户上次访问的页面
    // 避免用户从签到页跳登录再回不去签到页的尴尬体验
    if (app.globalData.isLogin && !app.isLoginExpired()) {
      // 调用全局 restoreLastRoute：内部会读取上次 saveCurrentRoute 记录的合法页
      //   - 有历史记录：恢复到上次的 Tab（成长/成就/我的/任务）或值圈
      //   - 无历史记录或失败：兜底 switchTab 到任务页（fallbackToTask 默认 true）
      //   - 跳转失败自动兜底，不会卡死
      if (typeof app.restoreLastRoute === 'function') {
        app.restoreLastRoute({ silent: false, fallbackToTask: true })
      } else {
        // 极端兜底：如果全局方法不存在（理论不会发生），保持原来逻辑回任务页
        wx.reLaunch({ url: '/pages/task-square/task-square' })
      }
    }

    // 【双保险机制】「重置为首次登录」按钮显示条件：
    // 条件①：features.js 里 SHOW_RESET_LOGIN_BTN 必须显式 = true（发布版默认 false，一键就关）
    // 条件②：app.globalData.debug.showLog = true（运行时调试开关，旧逻辑保留）
    // 只有两个条件同时满足时才显示按钮 → 正式发布时只要 FEATURES 关掉就 100% 不会露出来
    if (
      FEATURES.SHOW_RESET_LOGIN_BTN === true &&
      app.globalData.debug &&
      app.globalData.debug.showLog === true
    ) {
      this.setData({ showResetBtn: true })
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
    wx.navigateTo({ url: '/pkg-mine/privacy/privacy?type=privacy' })
  },

  // 跳转服务协议
  goAgreement() {
    wx.navigateTo({ url: '/pkg-mine/privacy/privacy?type=agreement' })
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
