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

// 【V1.6】企业认证 / 7 天试用
// submitOrgLicense(orgId, licenseFileId)  提交营业执照认证
// checkOrgTrial()                         查询企业认证/试用状态 + 到期/提醒事件

/**
 * 搜索企业（引导页加入时使用）
 * @param {string} keyword
 * @returns {Array} [{ id, name, memberCount }]
 */
const searchOrgs = async (keyword) => {
  // ⚠️ 重要：utils/cloud.js 的 call() 已自动解包 result.data，这里拿到的就是数组本身，
  // 不能再取 res.data（历史 Bug：多解包一层导致列表恒为空 → 搜索无结果、热门公司不显示）
  const res = await call('auth', { action: 'searchOrgs', keyword })
  return Array.isArray(res) ? res : []
}

/**
 * 【V1.6】提交营业执照认证（认证创建 / 试用期内补认证共用）
 * @param {string} orgId 企业 ID
 * @param {string} licenseFileId 营业执照图片云存储 fileID
 * @returns {Object} { code, message, data: { certStatus } }
 */
const submitOrgLicense = async (orgId, licenseFileId) => {
  // call() 已解包，返回值为 { certStatus }（业务错误会直接 reject）
  return await call('auth', { action: 'submitOrgLicense', orgId, licenseFileId })
}

/**
 * 【V1.7】审批成员加入申请（仅企业创始人 / 管理员）
 * @param {string} targetOpenid 申请人 openid
 * @param {'approve'|'reject'} decision 批准 / 拒绝（一人拒绝即生效）
 * @param {string} [reason] 拒绝理由（可选）
 */
const reviewOrgJoin = async (targetOpenid, decision, reason = '') => {
  return await call('auth', { action: 'reviewOrgJoin', targetOpenid, decision, reason })
}

/**
 * 【V1.7】员工申请管理员身份（「我的 → 切换角色」触发）
 * 已是管理员 / 重复申请时后端返回 alreadyAdmin / duplicated 标记，不抛错
 */
const requestAdminRole = async () => {
  return await call('auth', { action: 'requestAdminRole' })
}

/**
 * 【V1.7】审批管理员身份申请（仅企业创始人 / 管理员）
 */
const reviewAdminRequest = async (targetOpenid, decision, reason = '') => {
  return await call('auth', { action: 'reviewAdminRequest', targetOpenid, decision, reason })
}

/** 【V1.7】当前企业的待审批列表（加入申请 + 管理员申请） */
const listOrgRequests = async () => {
  return await call('auth', { action: 'listOrgRequests' })
}

/**
 * 【V1.6】查询当前企业认证/试用状态（首页 onShow 每天调一次）
 * 返回 data：{ hasOrg, certStatus, isTrial, daysUsed, daysLeft, expired,
 *             notice: { type: 5|7|'expired', orgName } | null }
 */
const checkOrgTrial = async () => {
  // call() 已解包 result.data，这里直接返回状态对象（无企业时后端 data.hasOrg=false）
  return await call('auth', { action: 'checkOrgTrial' })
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
// 【V1.4 新增】企业 / 部门 / 岗位 切换
// ============================================================

/**
 * 重新拉取最新用户信息并刷新全局登录态
 * 用于企业/部门切换后，让所有页面 onShow 都能读到新的 org_id / dept
 * @returns {Promise<Object|null>} 最新 userInfo
 */
const refreshUserInfo = async () => {
  const app = getApp()
  try {
    const res = await call('auth', { action: 'getUserInfo' })
    const userInfo = (res && res.user) || res
    if (userInfo && userInfo.userId) {
      app.setLogin(userInfo)
      return userInfo
    }
  } catch (e) {
    console.warn('[auth] refreshUserInfo 失败:', e && e.message)
  }
  return null
}

/**
 * 获取「我的企业 / 团队」面板数据
 * @param {string} keyword - 可选，搜索企业关键词
 * @returns {Promise<{current, departments, dept, position, history, hot}>}
 */
const listMyOrgs = async (keyword) => {
  return await call('auth', { action: 'listMyOrgs', keyword: keyword || '' })
}

/**
 * 切换所属企业
 * @param {Object} payload { orgId, dept?, migrate? }
 * @returns {Promise<{user, migrated:{tasks,notes}}>}
 *          成功后已同步刷新 globalData，调用方只需刷新页面数据
 */
const switchOrg = async ({ orgId, dept, migrate }) => {
  const app = getApp()
  const res = await call('auth', { action: 'switchOrg', orgId, dept, migrate })
  const user = res && res.user
  if (user && user.userId) app.setLogin(user)
  else await refreshUserInfo()
  return res
}

/**
 * 更新所在部门（传空串清除）
 * @param {string} dept
 */
const updateDept = async (dept) => {
  const app = getApp()
  const res = await call('auth', { action: 'updateDept', dept })
  const user = (app.globalData.userInfo || {})
  user.dept = (res && res.dept) || ''
  app.setLogin(user)
  return res
}

/**
 * 更新岗位（传空串清除）
 * @param {string} position
 */
const updatePosition = async (position) => {
  const app = getApp()
  const res = await call('auth', { action: 'updatePosition', position })
  const user = (app.globalData.userInfo || {})
  user.position = (res && res.position) || ''
  app.setLogin(user)
  return res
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
  // ========== 【V1.6 新增】企业认证（营业执照）/ 7 天试用 ==========
  submitOrgLicense,           // 提交营业执照认证
  checkOrgTrial,              // 查询企业认证/试用状态（含试用期每日提醒与到期事件）
  // ========== 【V1.7 新增】加入审批 / 管理员身份申请 ==========
  reviewOrgJoin,              // 审批成员加入申请（approve / reject）
  requestAdminRole,           // 员工申请管理员身份
  reviewAdminRequest,         // 审批管理员身份申请
  listOrgRequests,            // 企业待审批列表
  // V1.1.0 内测邀请码门禁
  checkInviteGate, guardInviteGate,
  // ========== 【V1.3 新增】手机号 & 注册时长 & 激励弹窗 ==========
  bindPhone,                   // 绑定用户手机号（前端 <button open-type="getPhoneNumber"> 触发）
  getAnniversaryInfo,          // 获取用户注册时长 + 里程碑到达状态
  isMilestoneAlreadyShown,     // 判断某个里程碑天数是否已弹窗（幂等用）
  markMilestoneShown,          // 标记某个里程碑天数为已弹窗（幂等用）
  // ========== 【V1.4 新增】企业 / 部门 / 岗位切换 ==========
  refreshUserInfo,             // 重新拉取用户信息并刷新全局登录态
  listMyOrgs,                  // 获取「我的企业」面板数据（当前/历史/热门 + 部门列表）
  switchOrg,                   // 切换所属企业（可选迁移历史任务与笔记）
  updateDept,                  // 更新所在部门
  updatePosition               // 更新岗位
}
