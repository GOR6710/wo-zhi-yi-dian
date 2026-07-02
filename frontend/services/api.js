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
  listPending: () => call('tasks', { action: 'listPending' })
}

// ========== Achievements ==========
const achievementApi = {
  certify: (taskId, score, comment) => call('achievements', { action: 'certify', taskId, score, comment }),
  listMine: (page = 1, pageSize = 20) => call('achievements', { action: 'listMine', page, pageSize }),
  getDetail: (achievementId) => call('achievements', { action: 'getDetail', achievementId })
}

// ========== Points ==========
const pointApi = {
  getBalance: () => call('points', { action: 'getBalance' }),
  listTransactions: (page = 1, pageSize = 20) => call('points', { action: 'listTransactions', page, pageSize })
}

module.exports = { authApi, taskApi, achievementApi, pointApi }
