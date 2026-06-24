// utils/auth.js - 登录与用户状态管理
const { call } = require('./cloud')
const app = getApp()

/**
 * 微信登录流程
 * 1. 调用 wx.login 获取 code
 * 2. 调用 auth 云函数 login action，换取用户信息
 * 3. 缓存登录状态
 */
const login = async () => {
  // 调用云函数登录（CloudBase 自动注入 openid）
  const userInfo = await call('auth', { action: 'login' })

  // 缓存
  app.setLogin(userInfo)

  return userInfo
}

/**
 * 检查登录状态，未登录则跳转登录页
 * @returns {boolean} 是否已登录
 */
const checkLogin = () => {
  if (app.globalData.isLogin && !app.isLoginExpired()) {
    return true
  }

  // 清除过期状态
  if (app.isLoginExpired()) {
    app.clearLogin()
  }

  // 跳转登录页
  wx.redirectTo({ url: '/pages/login/login' })
  return false
}

/**
 * 获取当前用户信息（从缓存）
 */
const getCurrentUser = () => {
  return app.globalData.userInfo
}

/**
 * 更新用户角色
 */
const updateRole = async (role) => {
  await call('auth', { action: 'updateRole', role })
  // 更新缓存
  const userInfo = app.globalData.userInfo
  userInfo.role = role
  app.setLogin(userInfo)
}

/**
 * 设置用户资料（头像+昵称）
 */
const setProfile = async (nickname, avatar) => {
  await call('auth', { action: 'setUserProfile', nickname, avatar })
  const userInfo = app.globalData.userInfo
  if (nickname) userInfo.nickname = nickname
  if (avatar) userInfo.avatar = avatar
  app.setLogin(userInfo)
}

/**
 * 退出登录
 */
const logout = () => {
  app.clearLogin()
  wx.redirectTo({ url: '/pages/login/login' })
}

module.exports = { login, checkLogin, getCurrentUser, updateRole, setProfile, logout }
