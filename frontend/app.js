// app.js - 我值一点 小程序入口
App({
  globalData: {
    userInfo: null,
    cloudEnv: 'cloud1-d9g1vi6iq988ea801', // 微信云开发环境（所属小程序：我值一点）
    isLogin: false,
    mockMode: false,  // ← Mock 模式开关：true=无云开发调试，false=连正式后端
    mockDelay: 50   // ← Mock 延迟（ms），仅 mockMode=true 时生效；设为 0 可接近零延迟
  },

  onLaunch() {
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
   */
  clearLogin() {
    this.globalData.userInfo = null
    this.globalData.isLogin = false
    wx.removeStorageSync('userInfo')
    wx.removeStorageSync('loginTime')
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
    if (wx.onNeedPrivacyAuthorization) {
      wx.onNeedPrivacyAuthorization((resolve) => {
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
      })
    }
  }
})
