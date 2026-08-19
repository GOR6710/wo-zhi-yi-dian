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

// ==================== 邀请码管理 API ====================
// 后端：CloudBase invite 云函数（backend/cloudfunctions/invite/index.js）
// 提供两种实现，通过 .env.local 中的 VITE_USE_INVITE_MOCK 环境变量切换：
//   VITE_USE_INVITE_MOCK=true   → 走 inviteMock.ts（纯前端 localStorage 模拟，无后端依赖，
//                                 适合本地预览 UI / 无 CloudBase 环境时做演示；缺点：不校验管理员权限）
//   VITE_USE_INVITE_MOCK=false  → 走真实 CloudBase JS SDK 调用 invite 云函数（生产发布必须用这个，
//                                 requireAdmin 会校验 SUPER_ADMIN_OPENIDS / ADMIN_ROLES）
// 页面代码零改动：两种实现的方法签名、参数、返回值类型 100% 一致。
import * as inviteMock from './inviteMock'
import type { GenerateParams, ListParams, ListResult, InviteStats, RevokeParams, InviteCodeItem } from './inviteMock'
// 导入真实 CloudBase 实现：callInvite 封装了 ensureLogin + callFunction + 错误码解包
import { callInvite } from './cloud/cloudbase'

// ============================================================
// 公共类型定义
// ============================================================
/** 生成结果类型：批量生成后返回的新码列表（和 mock.generate 返回对齐） */
export interface GenerateResult {
  list: InviteCodeItem[]
}

/** 禁用/启用结果类型（和后端 setCodeStatus 返回的 data 对齐） */
export interface ToggleStatusResult {
  id: string
  code: string
  status: 'unused' | 'used' | 'disabled'
}

/** 回收结果类型（和后端 revokeCode 返回的 data 对齐） */
export interface RevokeResult {
  code: string
  releasedUser: string
}

// ============================================================
// 开关：读取环境变量判断是否走 mock
// ============================================================
// import.meta.env.VITE_USE_INVITE_MOCK 在 build 时会被 Vite 静态替换成字符串字面量，
// 转成 boolean 时注意 'false' 也是真值，必须显式 !== 'false'
const USE_MOCK = import.meta.env.VITE_USE_INVITE_MOCK !== 'false'

// ============================================================
// 常量（UI 展示用：BETA_TOTAL_QUOTA / MAX_BATCH_SIZE 等）
// ============================================================
// 真实后端版硬编码和 invite/config.js 保持一致（避免多一次云函数调用）。
// 如果未来后端把 BETA_TOTAL_QUOTA 从 20 改大，这里也要同步改（或改成从 stats 接口读）。
const REAL_CONSTANTS = {
  // 内测总名额：和 backend/cloudfunctions/invite/config.js BETA_TOTAL_QUOTA 对齐
  BETA_TOTAL_QUOTA: 20,
  // 每批最大生成数：和 invite/config.js MAX_BATCH_SIZE 对齐
  MAX_BATCH_SIZE: 10,
  // 邀请码长度：和 invite/config.js CODE_LENGTH 对齐
  CODE_LENGTH: 6,
  // 默认有效期天数：和 invite/config.js DEFAULT_EXPIRE_DAYS 对齐
  DEFAULT_EXPIRE_DAYS: 90,
}

// ============================================================
// 工具：把后端 list 返回的条目（字段是 snake_case + 半对象）做一次兼容处理
// ============================================================
// 说明：后端 formatCode 返回的就是我们要的字段（camelCase，id/maxUses/usedCount/usedBy 等），
// 但为了防未来版本差异，这里做一层兜底兼容，确保返回类型严格等于 InviteCodeItem
function normalizeCodeItem(raw: any): InviteCodeItem {
  // 先直接把 raw 当 InviteCodeItem 返回，缺什么补默认值
  const c = (raw || {}) as Partial<InviteCodeItem>
  return {
    // 文档主键 id（后端 list 返回直接用 id 字段）
    id: c.id || '',
    // 6 位邀请码字符串
    code: c.code || '',
    // 状态 unused / used / disabled
    status: (c.status as any) || 'unused',
    // 单码最大可用次数，默认 1
    maxUses: typeof c.maxUses === 'number' ? c.maxUses : 1,
    // 已用次数，默认 0
    usedCount: typeof c.usedCount === 'number' ? c.usedCount : 0,
    // 使用者列表，默认空
    usedBy: Array.isArray(c.usedBy) ? c.usedBy : [],
    // 批次号，默认空串
    batch: c.batch || '',
    // 备注，默认空串
    note: c.note || '',
    // 绑定企业 ID，默认空串
    orgId: c.orgId || '',
    // 绑定企业名称，默认空串
    orgName: c.orgName || '',
    // 绑定角色，空串/ admin / leader / employee
    bindRole: (c.bindRole as any) || '',
    // 过期时间 ISO 字符串，null 表示永不过期
    expireAt: c.expireAt === undefined ? null : c.expireAt,
    // 是否已过期：后端 list 返回会带 expired 字段，没带就按 expireAt 算
    expired: typeof c.expired === 'boolean'
      ? c.expired
      : !!(c.expireAt && new Date(c.expireAt).getTime() < Date.now()),
    // 创建人 openid
    createdBy: c.createdBy || '',
    // 创建人姓名
    createdByName: c.createdByName || '',
    // 创建时间 ISO 字符串
    createdAt: c.createdAt || '',
    // 最近更新时间 ISO 字符串
    updatedAt: c.updatedAt || '',
  }
}

// ============================================================
// 真实 CloudBase 实现的各个方法（和 mock 方法签名、返回值一致）
// ============================================================

/** 真实后端：getStats（action=stats）→ 返回 InviteStats */
async function realGetStats(): Promise<InviteStats> {
  // 调用 invite 云函数，action=stats，后端 requireAdmin 会鉴权
  const r = await callInvite<InviteStats>({ action: 'stats' })
  // 后端返回的字段和 InviteStats 完全一致，直接返回即可
  return r
}

/**
 * 真实后端：getList（action=list）→ 返回 ListResult
 *
 * 说明：后端 list action 原生支持 status / batch 两个过滤条件，但
 *       「关键字搜索 keyword（命中 code/batch/note）」是前端 mock 才有的功能。
 *       为了保证 UI 上搜索框 100% 可用，这里在拿到后端 list 后：
 *         1. 如果传了 keyword，在前端对 list 再做一次 includes 过滤
 *         2. 分页也在 keyword 有值时改成在前端过滤后分页（避免搜不到库里已有数据）
 */
async function realGetList(params: ListParams = {}): Promise<ListResult> {
  // 解构参数，keyword 单独拎出来处理（后端不传 keyword，前端本地过滤）
  const { keyword, ...serverParams } = params
  // 前端需要关键字搜索时，直接拉取后端较大的一页（最多 500 条，足够内测期使用），
  // 然后在本地做 keyword 过滤 + 前端分页
  const needFrontFilter = typeof keyword === 'string' && keyword.trim().length > 0
  const reqPage = needFrontFilter ? 1 : (serverParams.page || 1)
  const reqPageSize = needFrontFilter ? 500 : Math.min(serverParams.pageSize || 20, 100)

  // 步骤 1：调用后端 list action（只传 status / batch / page / pageSize）
  const raw = await callInvite<ListResult>({
    action: 'list',
    status: serverParams.status || undefined,
    batch: serverParams.batch || undefined,
    page: reqPage,
    pageSize: reqPageSize,
  })

  // 步骤 2：所有条目做 normalize（字段兼容 + 类型安全）
  let list: InviteCodeItem[] = (raw.list || []).map(normalizeCodeItem)

  // 步骤 3：前端关键字过滤（code / batch / note 任一包含关键字即命中）
  if (needFrontFilter) {
    const kw = keyword.trim().toLowerCase()
    list = list.filter(c =>
      c.code.toLowerCase().includes(kw) ||
      c.batch.toLowerCase().includes(kw) ||
      c.note.toLowerCase().includes(kw),
    )
    // 步骤 4：关键字过滤后，再按用户传入的 page / pageSize 做前端分页
    const page = serverParams.page || 1
    const pageSize = serverParams.pageSize || 20
    const total = list.length
    const start = (page - 1) * pageSize
    const end = start + pageSize
    return {
      // 过滤后真实 total（不是后端的，是过滤后的）
      total,
      page,
      pageSize,
      // 按分页切片
      list: list.slice(start, end),
    }
  }

  // 步骤 5：没有关键字 → 直接用后端的分页结果（total 也是后端真实总数）
  return {
    total: typeof raw.total === 'number' ? raw.total : list.length,
    page: typeof raw.page === 'number' ? raw.page : reqPage,
    pageSize: typeof raw.pageSize === 'number' ? raw.pageSize : reqPageSize,
    list,
  }
}

/**
 * 真实后端：generate（action=generate）
 *
 * 自动拆包策略：和 mock 版一致，MAX_BATCH_SIZE=10，
 * count=20 自动拆 10+10 两批串行调用，最后合并 list 返回
 */
async function realGenerate(params: GenerateParams): Promise<GenerateResult> {
  // 目标数量：取正整数，最小 1
  const total = Math.max(1, parseInt(String(params.count), 10) || 1)
  // 单批上限（和后端一致）
  const batchSize = REAL_CONSTANTS.MAX_BATCH_SIZE
  // 需要拆几包
  const batches = Math.ceil(total / batchSize)
  // 所有新码收集
  const all: InviteCodeItem[] = []
  for (let i = 0; i < batches; i++) {
    // 本包数量：前 N-1 包 = batchSize，最后一包 = 剩余
    const thisCount = i < batches - 1 ? batchSize : total - i * batchSize
    // 调用真实 invite 云函数：action=generate
    const r = await callInvite<{ list: InviteCodeItem[] }>({
      action: 'generate',
      // 生成数量（一包 ≤ 10）
      count: thisCount,
      // 单码可用次数，不传后端用 DEFAULT_MAX_USES
      maxUses: params.maxUses,
      // 批次号，不传后端自动 beta-YYYY-MM-DD
      batch: params.batch,
      // 备注
      note: params.note,
      // 绑定企业 ID（高级选项）
      orgId: params.orgId,
      // 绑定企业名称（高级选项）
      orgName: params.orgName,
      // 绑定角色：admin / leader / employee（高级选项）
      bindRole: params.bindRole,
      // 有效期天数，null = 永不过期，不传后端用 DEFAULT_EXPIRE_DAYS
      expireDays: params.expireDays,
    })
    // 列表 normalize 后合并（generate 返回的每个 code 可能字段和 list 一致，保险起见兼容下）
    const normalized = (r.list || []).map(normalizeCodeItem)
    all.push(...normalized)
  }
  return { list: all }
}

/** 真实后端：disable（action=disable） */
async function realDisable(codeId: string): Promise<ToggleStatusResult> {
  return callInvite<ToggleStatusResult>({
    action: 'disable',
    // 传 codeId，后端按 _id 找邀请码
    codeId,
  })
}

/** 真实后端：enable（action=enable） */
async function realEnable(codeId: string): Promise<ToggleStatusResult> {
  return callInvite<ToggleStatusResult>({
    action: 'enable',
    codeId,
  })
}

/** 真实后端：revoke（action=revoke） */
async function realRevoke(params: RevokeParams): Promise<RevokeResult> {
  return callInvite<RevokeResult>({
    action: 'revoke',
    // 邀请码 id 或邀请码字符串，后端二选一读取
    codeId: params.codeId,
    code: params.code,
    // 要回收的目标用户 userId，不传后端默认回收最近一个使用者
    targetUserId: params.targetUserId,
    // 是否同时把用户踢回未激活（下次登录重新输码）
    kickUser: !!params.kickUser,
  })
}

// ============================================================
// 导出 inviteApi（根据 USE_MOCK 选择 mock 或 真实实现）
// ============================================================
export const inviteApi = {
  /** 获取名额统计概览（USE_MOCK=true 走 localStorage，否则走 CloudBase action=stats） */
  getStats: (): Promise<InviteStats> => USE_MOCK ? inviteMock.getStats() : realGetStats(),

  /**
   * 查询邀请码列表（支持分页、状态筛选、批次筛选、关键字搜索）
   * USE_MOCK=true  ：mock 本地搜索
   * USE_MOCK=false ：真实云函数 list action，keyword 额外前端过滤 + 前端分页
   */
  getList: (params: ListParams = {}): Promise<ListResult> => USE_MOCK ? inviteMock.list(params) : realGetList(params),

  /**
   * 批量生成邀请码（自动拆包 20 → 10+10，与后端 MAX_BATCH_SIZE 对齐）
   */
  generate: async (params: GenerateParams): Promise<GenerateResult> => {
    if (USE_MOCK) {
      // --- Mock 版拆包 ---
      const total = Math.max(1, parseInt(String(params.count), 10) || 1)
      const batchSize = inviteMock.INVITE_CONSTANTS.MAX_BATCH_SIZE
      const batches = Math.ceil(total / batchSize)
      const all: InviteCodeItem[] = []
      for (let i = 0; i < batches; i++) {
        const thisCount = i < batches - 1 ? batchSize : total - i * batchSize
        const r = await inviteMock.generate({ ...params, count: thisCount })
        all.push(...r.list)
      }
      return { list: all }
    }
    // --- 真实 CloudBase 版拆包 ---
    return realGenerate(params)
  },

  /** 禁用邀请码（action=disable） */
  disable: (codeId: string): Promise<ToggleStatusResult> => USE_MOCK ? inviteMock.disable(codeId) : realDisable(codeId),

  /** 启用邀请码（action=enable） */
  enable: (codeId: string): Promise<ToggleStatusResult> => USE_MOCK ? inviteMock.enable(codeId) : realEnable(codeId),

  /** 回收名额（action=revoke） */
  revoke: (params: RevokeParams): Promise<RevokeResult> => USE_MOCK ? inviteMock.revoke(params) : realRevoke(params),

  // ================ 纯前端工具（不需要云函数）================
  /**
   * 工具：导出 CSV（UTF-8 BOM，Excel 可直接打开）
   * 无论 USE_MOCK 是 true 还是 false，toCSV 都走同一个前端实现（inviteMock.toCSV），
   * 因为 CSV 导出只需要在浏览器里根据传入的 InviteCodeItem[] 拼字符串，不需要后端数据。
   */
  toCSV: (codes: InviteCodeItem[]): string => inviteMock.toCSV(codes),

  /**
   * 常量：BETA_TOTAL_QUOTA / MAX_BATCH_SIZE / CODE_LENGTH / DEFAULT_EXPIRE_DAYS
   * USE_MOCK=true  → 用 inviteMock.INVITE_CONSTANTS（和 mock 规则一致）
   * USE_MOCK=false → 用 REAL_CONSTANTS（和 invite/config.js 硬编码对齐）
   */
  CONSTANTS: USE_MOCK ? inviteMock.INVITE_CONSTANTS : REAL_CONSTANTS,

  // ================ 额外暴露的调试字段（UI 可选展示）================
  /** 当前是否在使用 mock，供页面右上角小提示显示用（非必须） */
  USE_MOCK,
}

export default api
