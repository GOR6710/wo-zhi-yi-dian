// utils/auth.js - 登录与用户状态管理
const { call } = require('./cloud')

/**
 * V1.1.0 内测邀请码门禁检查
 *
 * 返回 { gateEnabled, verified, reason }
 * 容错原则：任何异常（云函数未部署 / 网络失败）一律「放行」，
 * 避免因门禁服务挂掉导致所有用户无法登录（向后兼容 1.0）。
 */
const checkInviteGate = async () => {
  try {
    const res = await call('invite', { action: 'checkStatus' }, { retry: 1 })
    return {
      gateEnabled: !!(res && res.gateEnabled),
      verified: !res || res.verified !== false,
      reason: (res && res.reason) || ''
    }
  } catch (err) {
    console.warn('[auth] 邀请码门禁检查失败，降级放行:', err)
    return { gateEnabled: false, verified: true, reason: 'check_failed' }
  }
}

/**
 * 门禁守卫：未通过邀请码校验则跳转门禁页
 * 用于 App.onShow / 首页 onShow，防止用户通过分享卡片直达内页绕过门禁
 * @returns {Promise<boolean>} true = 放行
 */
const guardInviteGate = async () => {
  const app = getApp()
  // 未登录不管（登录页自己会走门禁）
  if (!app || !app.globalData || !app.globalData.isLogin) return true
  // 本地已记录通过 → 不再重复请求云函数
  if (app.globalData.inviteVerified) return true

  const gate = await checkInviteGate()
  if (gate.verified) {
    app.globalData.inviteVerified = true
    return true
  }

  wx.reLaunch({ url: '/pages/invite-gate/invite-gate?next=home' })
  return false
}

/**
 * 微信登录流程
 * 1. 调用 wx.login 获取 code
 * 2. 调用 auth 云函数 login action，换取用户信息
 * 3. 缓存登录状态
 */
const login = async () => {
  const app = getApp()
  const userInfo = await call('auth', { action: 'login' })
  app.setLogin(userInfo)
  return userInfo
}

/**
 * 检查登录状态，未登录则跳转登录页
 * @param {Object} options
 * @param {boolean} options.redirect - 是否强制跳转（默认 false，仅返回状态）
 * @returns {boolean} 是否已登录
 */
const checkLogin = (options = {}) => {
  const app = getApp()
  if (app.globalData.isLogin && !app.isLoginExpired()) {
    return true
  }

  if (app.isLoginExpired()) {
    app.clearLogin()
  }

  if (options.redirect) {
    wx.navigateTo({ url: '/pages/login/login' })
  }

  return false
}

/**
 * 需要登录才能执行的操作 —— 弹窗引导登录
 * 已登录：执行 callback
 * 未登录：弹窗提示 → 用户确认 → 跳转登录页 → 登录成功后自动返回
 * @param {Function} callback - 登录后要执行的回调（可选）
 */
const requireLogin = (callback) => {
  const app = getApp()
  if (app.globalData.isLogin && !app.isLoginExpired()) {
    if (callback) callback()
    return true
  }

  wx.showModal({
    title: '需要登录',
    content: '登录后即可使用完整功能',
    confirmText: '去登录',
    cancelText: '再看看',
    success: (res) => {
      if (res.confirm) {
        wx.navigateTo({ url: '/pages/login/login' })
        // 登录成功后自动返回，通过 onShow 刷新数据
      }
    }
  })
  return false
}

/**
 * 获取当前用户信息（从缓存）
 */
const getCurrentUser = () => {
  const app = getApp()
  return app.globalData.userInfo
}

/**
 * 更新用户角色
 */
const updateRole = async (role) => {
  const app = getApp()
  await call('auth', { action: 'updateRole', role })
  const userInfo = app.globalData.userInfo
  userInfo.role = role
  app.setLogin(userInfo)
}

/**
 * 注册：创建 / 加入企业 + 设置身份
 * @param {Object} payload { orgMode:'create'|'join', orgName, orgId, role:'admin'|'employee', nickname, avatar }
 * @returns {Object} 完整用户信息（已写入缓存）
 */
const register = async (payload) => {
  const app = getApp()
  const res = await call('auth', { action: 'register', ...payload })
  app.setLogin(res)
  return res
}

/**
 * 搜索企业（引导页加入时使用）
 * @param {string} keyword
 * @returns {Array} [{ id, name, memberCount }]
 */
const searchOrgs = async (keyword) => {
  return await call('auth', { action: 'searchOrgs', keyword })
}

/**
 * 设置用户资料（头像+昵称）
 */
const setProfile = async (nickname, avatar) => {
  const app = getApp()
  await call('auth', { action: 'setUserProfile', nickname, avatar })
  const userInfo = app.globalData.userInfo
  if (nickname) userInfo.nickname = nickname
  if (avatar) userInfo.avatar = avatar
  app.setLogin(userInfo)
}

// ============================================================
// 【V1.3 新增】手机号绑定 & 首次注册时长 & 激励弹窗
// ============================================================

/**
 * 绑定用户手机号（通过微信 <button open-type="getPhoneNumber"> 拿到的 code）
 * 绑定成功后会自动同步更新 globalData.userInfo 中的 hasPhone / phoneMasked 字段
 *
 * 【合规要求调用前必满足】：
 *   1. 小程序后台「用户隐私保护指引」已声明第 ㉓ 项手机号收集
 *   2. 页面上已通过 <privacy-popup> 组件让用户同意《隐私政策》
 *   3. 必须是用户主动点击按钮触发（禁止进入页面就弹授权）
 *
 * @param {string} code - 从 getphonenumber 回调的 e.detail.code 取，5分钟有效，一次性
 * @returns {Promise<{hasPhone:boolean, phoneMasked:string, phoneBoundAt:string}>}
 *          绑定成功返回 hasPhone=true + 掩码手机号，失败会抛异常（调用方 try/catch 弹 Toast）
 */
const bindPhone = async (code) => {
  const app = getApp()
  // 调云函数 action=bindPhone 完成绑定
  const res = await call('auth', { action: 'bindPhone', code })
  // 绑定成功：同步更新登录态缓存（用户不需要退出重登就能看到"已绑定"状态）
  const userInfo = app.globalData.userInfo || {}
  userInfo.hasPhone = !!(res && res.hasPhone)
  userInfo.phoneMasked = (res && res.phoneMasked) || ''
  userInfo.phoneBoundAt = (res && res.phoneBoundAt) || null
  app.setLogin(userInfo)
  return res
}

/**
 * 获取用户首次注册时长信息（激励弹窗专用）
 * 返回结构：{ firstRegisteredAt, diff:{years,months,days,totalDays,totalWeeks},
 *              milestone:{reached,reachedDays,reachedLabel,nextDays,nextLabel,daysUntilNext} }
 *   - milestone.reached=true：最近 3 天内刚到达里程碑，前端建议弹窗
 *   - 弹窗后请在本地写入 wx.setStorageSync('milestone_shown_' + reachedDays, '1') 做幂等，
 *     避免用户每次进来都重复弹同一个里程碑
 *
 * @returns {Promise<Object>} 见 auth 云函数 getAnniversaryInfo action 注释
 */
const getAnniversaryInfo = async () => {
  return await call('auth', { action: 'getAnniversaryInfo' })
}

/**
 * 【激励弹窗幂等判断】：某个里程碑天数是否已弹窗过
 * 已弹过返回 true（不要再弹），未弹过返回 false
 * @param {number|string} milestoneDays - 里程碑天数，如 30 / 100 / 365
 */
const isMilestoneAlreadyShown = (milestoneDays) => {
  try {
    return !!wx.getStorageSync('milestone_shown_' + String(milestoneDays))
  } catch (e) {
    return false
  }
}

/**
 * 【激励弹窗幂等】：标记某个里程碑天数为"已弹过"，之后不再弹
 * @param {number|string} milestoneDays - 里程碑天数
 */
const markMilestoneShown = (milestoneDays) => {
  try {
    wx.setStorageSync('milestone_shown_' + String(milestoneDays), '1')
  } catch (e) { /* 静默 */ }
}

/**
 * 退出登录
 */
const logout = () => {
  const app = getApp()
  app.clearLogin()
  wx.switchTab({ url: '/pages/task-square/task-square' })
}

/**
 * 判断角色是否可访问企业端（leader / admin）
 */
const isEnterpriseRole = (role) => ['leader', 'admin'].includes(role)

/**
 * 企业端门禁：未登录或非企业管理员角色时弹窗并跳走
 * @returns {boolean} 是否放行
 */
const guardEnterprise = () => {
  const app = getApp()
  const user = app && app.globalData && app.globalData.userInfo
  if (user && isEnterpriseRole(user.role)) return true

  wx.showModal({
    title: '无访问权限',
    content: '企业端仅对企业管理员 / 管理者开放',
    showCancel: false,
    success: () => {
      wx.reLaunch({ url: '/pages/task-square/task-square' })
    }
  })
  return false
}

module.exports = {
  login, checkLogin, requireLogin, getCurrentUser, updateRole, register, searchOrgs,
  setProfile, logout, isEnterpriseRole, guardEnterprise,
  // V1.1.0 内测邀请码门禁
  checkInviteGate, guardInviteGate,
  // ========== 【V1.3 新增】手机号 & 注册时长 & 激励弹窗 ==========
  bindPhone,                   // 绑定用户手机号（前端 <button open-type="getPhoneNumber"> 触发）
  getAnniversaryInfo,          // 获取用户注册时长 + 里程碑到达状态
  isMilestoneAlreadyShown,     // 判断某个里程碑天数是否已弹窗（幂等用）
  markMilestoneShown           // 标记某个里程碑天数为已弹窗（幂等用）
}
