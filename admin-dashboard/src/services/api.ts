import axios from 'axios'

// 创建 axios 实例
const api = axios.create({
  baseURL: '/api', // 根据实际情况配置
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json'
  }
})

// 请求拦截器 - 添加认证 token
api.interceptors.request.use(
  (config) => {
    // 从 localStorage 中获取 token
    const token = localStorage.getItem('admin_token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// 响应拦截器 - 处理错误状态
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // 处理认证失败
      localStorage.removeItem('admin_token')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

// 认证相关 API
export const authApi = {
  login: (data: { username: string; password: string }) =>
    api.post('/auth/login', data),

  logout: () =>
    api.post('/auth/logout'),

  refreshToken: () =>
    api.post('/auth/refresh-token'),

  getCurrentUser: () =>
    api.get('/auth/me')
}

// 数据统计相关 API
export const statsApi = {
  getDashboardStats: () =>
    api.get('/stats/dashboard'),

  getUserGrowth: (period: string) =>
    api.get(`/stats/user-growth?period=${period}`),

  getTaskCompletion: (period: string) =>
    api.get(`/stats/task-completion?period=${period}`),

  getPointConsumption: (period: string) =>
    api.get(`/stats/point-consumption?period=${period}`),

  getUserStats: () =>
    api.get('/stats/users'),

  getTaskStats: () =>
    api.get('/stats/tasks'),

  getPointStats: () =>
    api.get('/stats/points')
}

// 用户管理相关 API
export const userApi = {
  getUsers: (params: any) =>
    api.get('/users', { params }),

  getUser: (userId: string) =>
    api.get(`/users/${userId}`),

  createUser: (data: any) =>
    api.post('/users', data),

  updateUser: (userId: string, data: any) =>
    api.put(`/users/${userId}`, data),

  deleteUser: (userId: string) =>
    api.delete(`/users/${userId}`),

  disableUser: (userId: string) =>
    api.put(`/users/${userId}/disable`),

  enableUser: (userId: string) =>
    api.put(`/users/${userId}/enable`)
}

// 企业管理相关 API
export const enterpriseApi = {
  getEnterprises: (params: any) =>
    api.get('/enterprises', { params }),

  getEnterprise: (enterpriseId: string) =>
    api.get(`/enterprises/${enterpriseId}`),

  createEnterprise: (data: any) =>
    api.post('/enterprises', data),

  updateEnterprise: (enterpriseId: string, data: any) =>
    api.put(`/enterprises/${enterpriseId}`, data),

  deleteEnterprise: (enterpriseId: string) =>
    api.delete(`/enterprises/${enterpriseId}`),

  approveEnterprise: (enterpriseId: string) =>
    api.put(`/enterprises/${enterpriseId}/approve`),

  rejectEnterprise: (enterpriseId: string, data: any) =>
    api.put(`/enterprises/${enterpriseId}/reject`, data),

  disableEnterprise: (enterpriseId: string) =>
    api.put(`/enterprises/${enterpriseId}/disable`),

  enableEnterprise: (enterpriseId: string) =>
    api.put(`/enterprises/${enterpriseId}/enable`)
}

// 任务管理相关 API
export const taskApi = {
  getTasks: (params: any) =>
    api.get('/tasks', { params }),

  getTask: (taskId: string) =>
    api.get(`/tasks/${taskId}`),

  createTask: (data: any) =>
    api.post('/tasks', data),

  updateTask: (taskId: string, data: any) =>
    api.put(`/tasks/${taskId}`, data),

  deleteTask: (taskId: string) =>
    api.delete(`/tasks/${taskId}`),

  completeTask: (taskId: string) =>
    api.put(`/tasks/${taskId}/complete`),

  cancelTask: (taskId: string) =>
    api.put(`/tasks/${taskId}/cancel`)
}

// 积分管理相关 API
export const pointApi = {
  getTransactions: (params: any) =>
    api.get('/points/transactions', { params }),

  getTransaction: (transactionId: string) =>
    api.get(`/points/transactions/${transactionId}`),

  adjustPoints: (userId: string, data: any) =>
    api.post(`/points/users/${userId}/adjust`, data),

  freezePoints: (userId: string) =>
    api.put(`/points/users/${userId}/freeze`),

  unfreezePoints: (userId: string) =>
    api.put(`/points/users/${userId}/unfreeze`),

  getPointStats: () =>
    api.get('/points/stats')
}

// 系统配置相关 API
export const configApi = {
  getConfig: () =>
    api.get('/config'),

  updateConfig: (data: any) =>
    api.put('/config', data),

  getAppConfig: () =>
    api.get('/config/app'),

  updateAppConfig: (data: any) =>
    api.put('/config/app', data)
}

// 权限管理相关 API
export const permissionApi = {
  getRoles: (params: any) =>
    api.get('/roles', { params }),

  getRole: (roleId: string) =>
    api.get(`/roles/${roleId}`),

  createRole: (data: any) =>
    api.post('/roles', data),

  updateRole: (roleId: string, data: any) =>
    api.put(`/roles/${roleId}`, data),

  deleteRole: (roleId: string) =>
    api.delete(`/roles/${roleId}`),

  assignRole: (userId: string, roleId: string) =>
    api.post(`/users/${userId}/roles`, { roleId }),

  removeRole: (userId: string, roleId: string) =>
    api.delete(`/users/${userId}/roles/${roleId}`)
}

// 操作日志相关 API
export const logApi = {
  getLogs: (params: any) =>
    api.get('/logs', { params }),

  getLog: (logId: string) =>
    api.get(`/logs/${logId}`),

  createLog: (data: any) =>
    api.post('/logs', data),

  deleteLog: (logId: string) =>
    api.delete(`/logs/${logId}`),

  exportLogs: (params: any) =>
    api.get('/logs/export', { params, responseType: 'blob' })
}

export default api
