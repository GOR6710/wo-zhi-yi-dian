// services/api.js - 业务 API 封装
// 统一管理所有云函数调用，页面只调 api.xxx() 不直接碰 cloud.call
const { call } = require('../utils/cloud')

// ========== Auth ==========
const authApi = {
  login: () => call('auth', { action: 'login' }),
  getUserInfo: () => call('auth', { action: 'getUserInfo' }),
  getStats: () => call('auth', { action: 'getStats' }),
  updateRole: (role) => call('auth', { action: 'updateRole', role }),
  setProfile: (nickname, avatar) => call('auth', { action: 'setUserProfile', nickname, avatar })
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
  submit: (taskId, content, images) => call('tasks', { action: 'submit', taskId, content, images }),
  listPending: () => call('tasks', { action: 'listPending' }),
  update: (data) => call('tasks', { action: 'update', ...data }),
  cancel: (taskId, reason) => call('tasks', { action: 'cancel', taskId, reason }),
  getSubmissionHistory: (taskId) => call('tasks', { action: 'getSubmissionHistory', taskId })
}

// ========== Achievements ==========
const achievementApi = {
  certify: (taskId, score, comment) => call('achievements', { action: 'certify', taskId, score, comment }),
  reject: (taskId, reason) => call('achievements', { action: 'reject', taskId, reason }),
  listMine: (page = 1, pageSize = 20) => call('achievements', { action: 'listMine', page, pageSize }),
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

module.exports = { authApi, taskApi, achievementApi, pointApi }
