// services/api.js - 业务 API 封装
// 统一管理所有云函数调用，页面只调 api.xxx() 不直接碰 cloud.call
const { call } = require('../utils/cloud')

// ========== Auth ==========
const authApi = {
  login: () => call('auth', { action: 'login' }),
  getUserInfo: () => call('auth', { action: 'getUserInfo' }),
  getStats: () => call('auth', { action: 'getStats' }),
  getTeamRanking: () => call('auth', { action: 'getTeamRanking' }),
  updateRole: (role) => call('auth', { action: 'updateRole', role }),
  setProfile: (nickname, avatar) => call('auth', { action: 'setUserProfile', nickname, avatar }),
  searchUsers: (keyword) => call('auth', { action: 'searchUsers', keyword })
}

// ========== Invite (V1.1.0 内测邀请码) ==========
// 用户端：checkStatus / verify
// 管理端：generate / list / disable / enable / revoke / stats（需 admin|leader）
const inviteApi = {
  // 登录后立即调用，判断是否需要拦截到邀请码页
  checkStatus: () => call('invite', { action: 'checkStatus' }),
  // 提交邀请码校验并核销
  verify: (code) => call('invite', { action: 'verify', code }),
  // ---- 管理端 ----
  generate: (params = {}) => call('invite', { action: 'generate', ...params }),
  list: (params = {}) => call('invite', { action: 'list', ...params }),
  disable: (codeId) => call('invite', { action: 'disable', codeId }),
  enable: (codeId) => call('invite', { action: 'enable', codeId }),
  revoke: (params = {}) => call('invite', { action: 'revoke', ...params }),
  stats: () => call('invite', { action: 'stats' })
}

// ========== Tasks ==========
const taskApi = {
  create: (data) => call('tasks', { action: 'create', ...data }),
  listOpen: (page = 1, pageSize = 20) => call('tasks', { action: 'listOpen', page, pageSize }),
  listMine: () => call('tasks', { action: 'listMine' }),
  listClaimed: () => call('tasks', { action: 'listClaimed' }),
  getDetail: (taskId) => call('tasks', { action: 'getDetail', taskId }),
  claim: (taskId) => call('tasks', { action: 'claim', taskId }),
  unclaim: (taskId) => call('tasks', { action: 'unclaim', taskId }),
  // submit：任务提交（V1.2 新增 files 字段，结构 [{name,fileID,size}]，与打卡 createCheckin.files 对齐
  submit: (taskId, content, images, files) => call('tasks', { action: 'submit', taskId, content, images, files }),
  listPending: () => call('tasks', { action: 'listPending' }),
  update: (data) => call('tasks', { action: 'update', ...data }),
  cancel: (taskId, reason) => call('tasks', { action: 'cancel', taskId, reason }),
  getSubmissionHistory: (taskId) => call('tasks', { action: 'getSubmissionHistory', taskId }),
  listByCategory: (category, page = 1, pageSize = 20) => call('tasks', { action: 'listByCategory', category, page, pageSize }),
  resubmit: (data) => call('tasks', { action: 'resubmit', ...data }),
  // 打卡记录相关操作
  // createCheckin payload: { content, images[], location:{latitude,longitude,name,address} | null, files:[{name,fileID,size}] }
  createCheckin: (taskId, payload = {}) => call('tasks', {
    action: 'createCheckin',
    taskId,
    content: payload.content || '',
    images: payload.images || [],
    location: payload.location || null,
    files: payload.files || []
  }),
  listCheckinRecordsByTask: (taskId) => call('tasks', { action: 'listCheckinRecordsByTask', taskId }),
  listCheckinRecordsByUserAndTask: (taskId) => call('tasks', { action: 'listCheckinRecordsByUserAndTask', taskId }),
  approveCheckin: (recordId, comment) => call('tasks', { action: 'approveCheckin', recordId, comment }),
  rejectCheckin: (recordId, comment) => call('tasks', { action: 'rejectCheckin', recordId, comment })
}

// ========== Achievements ==========
const achievementApi = {
  certify: (taskId, score, comment) => call('achievements', { action: 'certify', taskId, score, comment }),
  reject: (taskId, reason) => call('achievements', { action: 'reject', taskId, reason }),
  listMine: (page = 1, pageSize = 20) => call('achievements', { action: 'listMine', page, pageSize }),
  listByUser: (userId, page = 1, pageSize = 20) => call('achievements', { action: 'listByUser', userId, page, pageSize }),
  getDetail: (achievementId) => call('achievements', { action: 'getDetail', achievementId }),
  getShareCard: (achievementId) => call('achievements', { action: 'getShareCard', achievementId })
}

// ========== Points ==========
const pointApi = {
  getBalance: () => call('points', { action: 'getBalance' }),
  listTransactions: (page = 1, pageSize = 20) => call('points', { action: 'listTransactions', page, pageSize }),
  getRanking: function(type = 'points', period = 'week', page = 1, pageSize = 20) {
    return call('points', { action: 'getRanking', type, period, page, pageSize })
  }
}

// ========== Exp (等级/经验/签到/热力图) ==========
const expApi = {
  getExpInfo: () => call('exp', { action: 'getExpInfo' }),
  signIn: () => call('exp', { action: 'signIn' }),
  getSignInCalendar: (month) => call('exp', { action: 'getSignInCalendar', month }),
  getHeatmap: (year) => call('exp', { action: 'getHeatmap', year }),
  getHeatmapMonth: (year, month) => call('exp', { action: 'getHeatmapMonth', year, month }),
  getTeamHeatmap: (period) => call('exp', { action: 'getTeamHeatmap', period })
}

// ========== zhiScore (值分周引擎) ==========
const zhiScoreApi = {
  getZhiScore: () => call('zhiScore', { action: 'getZhiScore' })
}

// ========== Catalog (成就图鉴) ==========
const catalogApi = {
  list: (category) => call('catalog', { action: 'list', category }),
  list: (category) => call('catalog', { action: 'list', category }),
  getProgress: () => call('catalog', { action: 'getProgress' }),
  initSeed: () => call('catalog', { action: 'initSeed' })
}

// ========== PVP (1v1 任务竞速对战) ==========
const pvpApi = {
  getConfig: () => call('pvp', { action: 'getConfig' }),
  getPotentialOpponents: () => call('pvp', { action: 'getPotentialOpponents' }),
  create: (data) => call('pvp', { action: 'createBattle', ...data }),
  accept: (battleId) => call('pvp', { action: 'acceptBattle', battleId }),
  decline: (battleId) => call('pvp', { action: 'declineBattle', battleId }),
  cancel: (battleId) => call('pvp', { action: 'cancelBattle', battleId }),
  submit: (battleId, content, images) => call('pvp', { action: 'submitBattle', battleId, content, images }),
  certify: (battleId, winnerSide) => call('pvp', { action: 'certifyBattle', battleId, winnerSide }),
  getBattle: (battleId) => call('pvp', { action: 'getBattle', battleId }),
  getBattleList: (type, page = 1, pageSize = 20) => call('pvp', { action: 'getBattleList', type, page, pageSize }),
  getRankInfo: () => call('pvp', { action: 'getRankInfo' }),
  getTrend: (days = 14) => call('pvp', { action: 'getTrend', days })
}

// ========== Enterprise (企业端) ==========
const enterpriseApi = {
  dashboardStats: () => call('enterprise', { action: 'dashboardStats' }),
  getTaskList: (params = {}) => call('enterprise', { action: 'getTaskList', ...params }),
  getApprovalList: (params = {}) => call('enterprise', { action: 'getApprovalList', ...params }),
  approveTask: (taskId) => call('enterprise', { action: 'approveTask', taskId }),
  rejectTask: (taskId, reason) => call('enterprise', { action: 'rejectTask', taskId, reason }),
  getRanking: (params = {}) => call('enterprise', { action: 'getRanking', ...params }),
  getAIAdvice: (params = {}) => call('enterprise', { action: 'getAIAdvice', ...params }),
  exportReport: (params = {}) => call('enterprise', { action: 'exportReport', ...params })
}

// ========== Notes (学习笔记) ==========
const notesApi = {
  create: (data) => call('notes', { action: 'create', ...data }),
  getDetail: (noteId) => call('notes', { action: 'getDetail', noteId }),
  update: (noteId, data) => call('notes', { action: 'update', noteId, ...data }),
  listMine: (page = 1, pageSize = 20) => call('notes', { action: 'listMine', page, pageSize }),
  listByTask: (taskId, page = 1, pageSize = 20) => call('notes', { action: 'listByTask', taskId, page, pageSize }),
  // 【V1.1 值圈】动态流：scope = 'inner'(圈内) | 'outer'(圈外，灰度)
  listCircle: (scope = 'inner', page = 1, pageSize = 10) => call('notes', { action: 'listCircle', scope, page, pageSize }),
  // 【V1.1 值圈】修改可见范围：visibility = 'org'(值圈公开) | 'private'(仅自己)
  setVisibility: (noteId, visibility) => call('notes', { action: 'setVisibility', noteId, visibility }),
  delete: (noteId) => call('notes', { action: 'delete', noteId }),
  like: (noteId) => call('notes', { action: 'like', noteId }),
  comment: (noteId, content) => call('notes', { action: 'comment', noteId, content })
}

// ========== Report (成长报告) ==========
// 后端 report 云函数尚未上线（V0.1.0 P1），契约先行定义。
// 当前页面使用本地聚合数据（见 pages/growth-report），后端上线后切换为真实调用。
const reportApi = {
  generate: (period = 'week') => call('report', { action: 'generate', period }),
  get: (period = 'week') => call('report', { action: 'get', period }),
  list: (page = 1, pageSize = 20) => call('report', { action: 'list', page, pageSize })
}

// ========== Medals (勋章与实体奖牌) ==========
// 后端 medals 云函数尚未上线（V0.1.0 P2），契约见 V0.1.0前端接口契约.md。
// 部署后将 config/backend-status.js 的 medals 置 true 即自动切换真实接口。
const medalApi = {
  listMedals: (userId) => call('medals', { action: 'listMedals', userId }),
  listMaterial: () => call('medals', { action: 'listMaterial' }),
  checkUnlock: () => call('medals', { action: 'checkUnlock' }),
  exchangeMedal: (medalId) => call('medals', { action: 'exchangeMedal', medalId })
}

// ========== Shop (成就点商城) ==========
// 后端 shop 云函数尚未上线（V0.1.0 P2），契约见 V0.1.0前端接口契约.md。
const shopApi = {
  listProducts: () => call('shop', { action: 'listProducts' }),
  exchangeProduct: (productId) => call('shop', { action: 'exchangeProduct', productId }),
  listOrders: () => call('shop', { action: 'listOrders' })
}

// ========== Notification (消息中心) ==========
const notificationApi = {
  listMine: (page = 1, pageSize = 20) => call('notification', { action: 'listMine', page, pageSize }),
  unreadCount: () => call('notification', { action: 'unreadCount' }),
  markRead: (messageId) => call('notification', { action: 'markRead', messageId }),
  markAllRead: () => call('notification', { action: 'markAllRead' })
}

module.exports = { authApi, inviteApi, taskApi, achievementApi, pointApi, expApi, zhiScoreApi, catalogApi, pvpApi, enterpriseApi, notesApi, reportApi, medalApi, shopApi, notificationApi }
