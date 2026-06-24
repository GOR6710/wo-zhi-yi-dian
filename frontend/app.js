// app.js - 我值一点 小程序入口
App({
  globalData: {
    userInfo: null,
    cloudEnv: '', // CloudBase 环境ID，部署后填写
    isLogin: false
  },

  onLaunch() {
    // 初始化云开发
    if (wx.cloud) {
      wx.cloud.init({
        env: this.globalData.cloudEnv || 'your-env-id', // 部署时替换为实际环境ID
        traceUser: true
      })
    }

    // 检查登录状态
    this.checkLoginStatus()
  },

  /**
   * 检查本地登录状态
   */
  checkLoginStatus() {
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
    // 记录登录时间，7天过期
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
  }
})
