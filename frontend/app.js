// app.js - 我值一点 小程序入口
// ⚠️ track.js 必须在首行注入：它 patch 全局 Page 构造器，必须先于 App() 与所有页面文件执行
require('./utils/track')

// 「重置为首次登录」一次性标记：仅由登录页调试按钮写入，消费一次后立即清除。
// 不用 globalData 是因为按钮会 reLaunch 重启应用，内存态会丢。
const FORCE_ONBOARDING_KEY = 'debug_force_onboarding_once'

App({
  globalData: {
    userInfo: null,
    cloudEnv: 'cloud1-d9g1vi6iq988ea801', // 微信云开发环境（所属小程序：我值一点）
    isLogin: false,
    inviteVerified: false,   // V1.1.0 内测邀请码门禁是否已通过（每次冷启动重新校验）
    inviteBoundOrg: null,    // V1.1.0 邀请码预绑定的企业 { orgId, orgName }
    mockMode: false,  // ← Mock 模式开关：true=无云开发调试，false=连正式后端
    mockDelay: 50,   // ← Mock 延迟（ms），仅 mockMode=true 时生效；设为 0 可接近零延迟
    // === 性能优化：全局数据缓存层（V1.x 优化新增）===
    // 挂在 globalData 上供所有页面通过 getApp().globalData.cache 访问
    // 解决 4 个 Tab 页重复调用 getStats / getSignInCalendar / listClaimed 等接口问题
    cache: null,
    // === 调试用开关（发布前务必全部设为 false）===
    debug: {
      // ⚠️ 常开开关，默认必须为 false。
      // 置为 true 时「每一次」登录都会抹掉 orgId 强制走引导流程，
      // 而 checkLoginStatus 检测到无 orgId 又会清空登录态 → 形成「永远是首次登录」的死循环。
      // 需要重测欢迎页/引导页时，请点登录页的「重置为首次登录」按钮（一次性生效，用完自动恢复）。
      forceNewUser: false,
      showLog: true        // true=在控制台输出调试日志
    }
  },

  onLaunch() {
    // ===== 【性能优化】初始化全局数据缓存层（必须最前面，guardInviteGate 里也要用）=====
    // 把 dataCache 模块挂到 globalData.cache，所有页面都能拿到同一个缓存实例
    // 缓存键约定：'云函数名:action'，如 'auth:getStats'、'tasks:listClaimed'
    this.globalData.cache = require('./utils/dataCache')

    // 注册隐私授权处理：当用户调用隐私接口（相册、保存图片等）时弹出同意框
    this.registerPrivacyHandler()

    // 检查运行模式是否切换（mock ↔ real），切换时强制清缓存
    const lastMode = wx.getStorageSync('appRunMode')
    const currentMode = this.globalData.mockMode ? 'mock' : 'real'
    if (lastMode && lastMode !== currentMode) {
      console.log(`[app] 检测到模式切换 ${lastMode} → ${currentMode}，强制清理所有缓存`)
      wx.clearStorageSync()
    }
    wx.setStorageSync('appRunMode', currentMode)

    // 启动时清除旧 Mock 缓存（避免干扰正式模式）
    this.clearMockCaches()

    if (this.globalData.mockMode) {
      // Mock 模式：跳过云开发初始化
      console.log('[app] Mock 模式已开启，使用本地模拟数据')
    } else {
      // 正式模式：初始化云开发
      if (wx.cloud) {
        wx.cloud.init({
          env: this.globalData.cloudEnv,
          traceUser: true
        })
      }
    }

    // 检查登录状态（静默恢复，不强制跳转）
    this.checkLoginStatus()

    // V1.1.0 内测门禁：冷启动时校验一次（含分享卡片直达内页的场景）
    // 放在 checkLoginStatus 之后，只对已登录用户生效
    this.guardInviteGate()

    // 调试模式提示
    if (this.globalData.debug.showLog) {
      console.log('[app] 当前调试开关：', this.globalData.debug)
      if (this.globalData.debug.forceNewUser) {
        console.warn('[app] ⚠️ forceNewUser 常开中：每次登录都会被重置为首次登录，日常调试请关掉它')
      }
      console.log('[app] 登录态：', this.globalData.isLogin ? '已恢复' : '未登录')
    }
  },

  /**
   * 清除旧 Mock 缓存（防止切换到正式模式后脏数据干扰）
   */
  clearMockCaches() {
    try {
      wx.removeStorageSync('mock_openid')
      wx.removeStorageSync('mock_role_assigned')
      wx.removeStorageSync('mock_db')
      wx.removeStorageSync('mock_userInfo')
      // 只在 mock 模式下才清理登录缓存，正式模式保留用户登录态
      if (this.globalData.mockMode) {
        wx.removeStorageSync('userInfo')
        wx.removeStorageSync('loginTime')
        console.log('[app] Mock 缓存及旧登录态已清理')
      }
    } catch (e) {
      // 键不存在时静默跳过
    }
  },

  /**
   * 检查本地登录状态
   * 只有未过期且有 userId 的缓存才视为已登录
   */
  checkLoginStatus() {
    // 登出态时间已过期，直接清掉
    if (this.isLoginExpired()) {
      this.clearLogin()
      return
    }

    const userInfo = wx.getStorageSync('userInfo')
    if (userInfo && userInfo.userId) {
      // 新用户未完成企业引导（orgId 为空）则视为未登录，强制重新引导。
      // 注意：这条只应命中「引导流程中途退出」的用户。若正常老用户被它清掉，
      // 说明有地方在登录后抹掉了 orgId（历史上是 debug.forceNewUser 干的），需优先排查那里。
      if (!userInfo.orgId) {
        this.clearLogin()
        return
      }
      this.globalData.userInfo = userInfo
      this.globalData.isLogin = true
    }
  },

  /**
   * 设置登录状态
   */
  setLogin(userInfo) {
    this.globalData.userInfo = userInfo
    this.globalData.isLogin = true
    wx.setStorageSync('userInfo', userInfo)
    wx.setStorageSync('loginTime', Date.now())
  },

  /**
   * 清除登录状态
   * 【性能优化】登出时同步清空全局缓存，避免不同用户的数据混在同一个缓存里
   *   例：用户 A 登录后 getStats 缓存了 A 的等级 → A 登出 → 用户 B 登录
   *   → 若不清缓存，B 会先看到 A 的等级数据（虽然 30 秒后会过期，但仍有脏读窗口）
   */
  clearLogin() {
    this.globalData.userInfo = null
    this.globalData.isLogin = false
    this.globalData.inviteVerified = false  // V1.1.0 重置门禁标记
    wx.removeStorageSync('userInfo')
    wx.removeStorageSync('loginTime')
    wx.removeStorageSync('inviteVerified')
    // ===== 【性能优化】登出时同步清空全局缓存 =====
    // cache.clearAll() 是 Map.clear()，零成本
    if (this.globalData.cache) {
      this.globalData.cache.clearAll()
    }
  },

  /**
   * V1.1.0 内测邀请码门禁守卫
   * 在 onShow 调用，防止用户通过「分享卡片 / 小程序码」直达内页绕过门禁。
   * 容错：云函数异常一律放行，不阻断正常使用。
   */
  async guardInviteGate() {
    if (!this.globalData.isLogin) return true
    // 本地缓存已通过 → 不重复请求（每次冷启动会重新校验一次）
    if (this.globalData.inviteVerified) return true

    // 门禁页 / 登录页本身不拦截，避免死循环
    const pages = getCurrentPages()
    const cur = pages.length ? pages[pages.length - 1].route : ''
    if (cur.indexOf('invite-gate') > -1 || cur.indexOf('login') > -1) return true

    try {
      const { call } = require('./utils/cloud')
      const res = await call('invite', { action: 'checkStatus' }, { retry: 1 })
      if (res && res.verified === false) {
        wx.reLaunch({ url: '/pages/invite-gate/invite-gate?next=home' })
        return false
      }
      this.globalData.inviteVerified = true
      wx.setStorageSync('inviteVerified', true)
      return true
    } catch (err) {
      // 云函数未部署 / 网络异常 → 放行（1.0 向后兼容）
      console.warn('[app] 邀请码门禁检查失败，降级放行:', err)
      this.globalData.inviteVerified = true
      return true
    }
  },

  /**
   * 一键重置为“首次登录”状态（开发者工具测试专用）
   * 调用后会清空本地登录态并刷新应用，模拟新用户首次进入小程序
   */
  resetForOnboardingTest() {
    console.log('[app] 执行 resetForOnboardingTest，清空登录态并重启')
    this.clearLogin()
    wx.removeStorageSync('visitorMode')
    wx.removeStorageSync('notificationGranted')
    // 打一次性标记：只有「下一次」登录走新用户引导，之后自动恢复正常登录态
    try {
      wx.setStorageSync(FORCE_ONBOARDING_KEY, true)
    } catch (e) { /* 静默 */ }
    wx.reLaunch({ url: '/pages/login/login' })
  },

  /**
   * 消费「强制走新用户引导」标记（登录时调用一次）
   * 触发源只有两个：
   *   1. 登录页「重置为首次登录」按钮写入的一次性标记 —— 读取后立即清除
   *   2. debug.forceNewUser 常开 —— 仅供连续重测引导流程时手动开启
   * 没点按钮就返回 false，登录态正常保持，不会被重置。
   * @returns {boolean} 本次登录是否强制走新用户流程
   */
  consumeForceNewUser() {
    if (this.globalData.debug && this.globalData.debug.forceNewUser) return true
    let once = false
    try {
      once = !!wx.getStorageSync(FORCE_ONBOARDING_KEY)
      // 一次性语义：先清标记再返回，保证无论后续流程成败都不会卡在「每次都是首次登录」
      if (once) wx.removeStorageSync(FORCE_ONBOARDING_KEY)
    } catch (e) { /* 静默 */ }
    return once
  },

  /**
   * 检查登录是否过期（7天）
   */
  isLoginExpired() {
    const loginTime = wx.getStorageSync('loginTime')
    if (!loginTime) return true
    const sevenDays = 7 * 24 * 60 * 60 * 1000
    return Date.now() - loginTime > sevenDays
  },

  /**
   * 注册微信隐私授权处理
   * 当用户触发隐私接口（chooseMedia、saveImageToPhotosAlbum 等）时，
   * 微信会回调此函数，我们在当前页面弹出隐私同意弹窗
   */
  registerPrivacyHandler() {
    const handler = (resolve) => {
      const pages = getCurrentPages()
      const currentPage = pages[pages.length - 1]
      if (currentPage) {
        const popup = currentPage.selectComponent('#privacy-popup')
        if (popup && popup.show) {
          popup.show(resolve)
          return
        }
      }
      // 当前页面没有隐私弹窗组件，直接同意（兜底）
      resolve({ event: 'agree', buttonId: 'agree-btn' })
    }
    // 兼容新旧基础库：旧版 onNeedPrivacyAuthorization / 新版 onNeedPrivacyAuthorize
    if (typeof wx.onNeedPrivacyAuthorize === 'function') {
      wx.onNeedPrivacyAuthorize(handler)
    }
    if (typeof wx.onNeedPrivacyAuthorization === 'function') {
      wx.onNeedPrivacyAuthorization(handler)
    }
  }
})
