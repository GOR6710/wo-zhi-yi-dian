const cloud = require('wx-server-sdk')
const {
  issueToken,
  verifyToken,
  hashPassword,
  verifyPassword,
  validatePasswordStrength
} = require('./lib/auth')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

// 任务状态枚举
const TASK_STATUS = {
  OPEN: 'open',
  IN_PROGRESS: 'in_progress',
  PENDING: 'pending',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled'
}

// 企业端允许的角色
const ENTERPRISE_ROLES = ['leader', 'admin']

// 统一响应码
const CODE = {
  OK: 0,
  ERROR: -1,
  UNAUTHORIZED: 401, // 未登录 / 登录态失效 —— 前端应清除本地 token 并跳转登录页
  FORBIDDEN: 403 // 已登录但无企业端权限
}

// 无需登录即可访问的 action
const PUBLIC_ACTIONS = ['login']

// 登录失败锁定策略
const MAX_LOGIN_FAILS = 5
const LOCK_DURATION_MS = 15 * 60 * 1000

// V1.1 任务5：单个任务认领上限硬顶，防止误填导致名额失控
const MAX_CLAIMANTS_LIMIT = 50

/**
 * 读取任务的认领上限（历史数据无该字段时按单人任务处理）
 * @param {object} task 任务原始数据库对象
 * @returns {number} >=1 的整数，单人任务返回 1
 */
function getMaxClaimants(task) {
  // 解析 max_claimants 字段为整数
  const n = parseInt(task && task.max_claimants)
  // 解析失败或小于1 则降级为单人任务
  if (isNaN(n) || n < 1) return 1
  // 不超过系统硬顶上限
  return Math.min(n, MAX_CLAIMANTS_LIMIT)
}

/**
 * 归一化任务的认领者列表
 * 兼容历史数据：老任务只有 claimer_id，没有 claimers 数组 → 用 claimer_id 合成一条
 * @param {object} task 任务原始数据库对象
 * @returns {Array<{user_id:string, name:string, avatar:string, claimed_at:Date|string|null}>}
 */
function normalizeClaimers(task) {
  // 新格式：claimers 数组有数据则直接使用
  if (Array.isArray(task.claimers) && task.claimers.length > 0) {
    return task.claimers
  }
  // 老格式：仅有 claimer_id（单人任务），合成一条认领记录
  if (task.claimer_id) {
    return [{
      user_id: task.claimer_id,
      name: task.claimer_name || '',
      avatar: task.claimer_avatar || '',
      claimed_at: task.claimed_at || null
    }]
  }
  // 无任何认领记录返回空数组
  return []
}

// ============================================================
// 入口
// ============================================================

exports.main = async (event, context) => {
  const isHttp = !!event.httpMethod

  if (!isHttp) {
    // 小程序 / 云函数互调：直接返回 JSON
    return await dispatch(event)
  }

  // HTTP 触发器：处理 CORS 预检 + 包装 HTTP 响应
  const origin = pickAllowedOrigin(event)

  if (String(event.httpMethod).toUpperCase() === 'OPTIONS') {
    return httpResponse(204, '', origin)
  }

  let body
  try {
    body = typeof event.body === 'string' ? JSON.parse(event.body || '{}') : (event.body || {})
  } catch (e) {
    return httpResponse(400, { code: CODE.ERROR, message: '请求体格式错误' }, origin)
  }

  // Authorization: Bearer xxx 也可作为 token 来源
  const headers = event.headers || {}
  const authHeader = headers.authorization || headers.Authorization || ''
  if (!body.token && authHeader.startsWith('Bearer ')) {
    body.token = authHeader.slice(7).trim()
  }

  const result = await dispatch(body)
  const statusCode = result.code === CODE.UNAUTHORIZED ? 401
    : result.code === CODE.FORBIDDEN ? 403
      : result.code === CODE.OK ? 200 : 400
  return httpResponse(statusCode, result, origin)
}

/**
 * CORS 白名单。
 * 通过环境变量 ALLOWED_ORIGINS 配置，逗号分隔，例如：
 *   https://cloud1-xxx.tcloudbaseapp.com,https://admin.yourdomain.com
 * 未配置时不下发 CORS 头（网页端走 CloudBase SDK callFunction，不依赖 HTTP 触发器，
 * 因此默认收紧不会影响正常使用）。改造前这里是 '*'，任意站点都能构造请求。
 */
function pickAllowedOrigin (event) {
  const raw = process.env.ALLOWED_ORIGINS || ''
  const list = raw.split(',').map(s => s.trim()).filter(Boolean)
  if (list.length === 0) return ''
  const headers = event.headers || {}
  const origin = headers.origin || headers.Origin || ''
  return list.includes(origin) ? origin : ''
}

function httpResponse (statusCode, payload, origin) {
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  }
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin
    headers['Access-Control-Allow-Methods'] = 'POST,OPTIONS'
    headers['Access-Control-Allow-Headers'] = 'content-type,authorization'
    headers['Access-Control-Max-Age'] = '86400'
    headers.Vary = 'Origin'
  }
  return {
    isBase64Encoded: false,
    statusCode,
    headers,
    body: typeof payload === 'string' ? payload : JSON.stringify(payload)
  }
}

/** 业务分发：鉴权 + 路由 */
async function dispatch (input) {
  const { action } = input || {}
  if (!action) return { code: CODE.ERROR, message: '缺少 action 参数' }

  try {
    if (PUBLIC_ACTIONS.includes(action)) {
      if (action === 'login') return await login(input)
    }

    const auth = await resolveUser(input)
    if (auth.error) return auth.error
    const user = auth.user

    switch (action) {
      case 'getProfile':
        return await getProfile(user, input)
      case 'changePassword':
        return await changePassword(user, input)
      case 'getCategories':
        return await getCategories(user, input)
      case 'dashboardStats':
        return await dashboardStats(user, input)
      case 'getTaskList':
        return await getTaskList(user, input)
      case 'getTaskDetail':
        return await getTaskDetail(user, input)
      case 'getApprovalList':
        return await getApprovalList(user, input)
      case 'approveTask':
        return await approveTask(user, input)
      case 'rejectTask':
        return await rejectTask(user, input)
      case 'getRanking':
        return await getRanking(user, input)
      case 'getAIAdvice':
        return await getAIAdvice(user, input)
      case 'exportReport':
        return await exportReport(user, input)
      // ===== V1.8 企业端网页：消息中心 =====
      case 'listMessages':
        return await listMessages(user, input)
      case 'markMessageRead':
        return await markMessageRead(user, input)
      case 'markAllMessagesRead':
        return await markAllMessagesRead(user)
      case 'unreadMessageCount':
        return await unreadMessageCount(user)
      // ===== V1.8 企业端网页：成员审批（复用 auth 云函数的审批与清退逻辑）=====
      case 'listOrgRequests':
        return await proxyAuthAction(user, { action: 'listOrgRequests' })
      case 'reviewOrgJoin':
        return await proxyAuthAction(user, {
          action: 'reviewOrgJoin',
          targetOpenid: input.targetOpenid,
          decision: input.decision,
          reason: input.reason
        })
      case 'reviewAdminRequest':
        return await proxyAuthAction(user, {
          action: 'reviewAdminRequest',
          targetOpenid: input.targetOpenid,
          decision: input.decision,
          reason: input.reason
        })
      default:
        return { code: CODE.ERROR, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[enterprise] error:', action, err)
    return { code: CODE.ERROR, message: err.message || '服务器错误' }
  }
}

// ============================================================
// 身份解析
// ============================================================

/**
 * 解析调用者身份，支持两条链路：
 *
 * 1. 网页端（企业后台）：必须携带服务端签发的 token。token 无法被前端伪造。
 * 2. 小程序端：不带 token，使用微信上下文中的真实 OPENID（向后兼容，
 *    frontend/pages/enterprise/* 五个页面依赖这条链路）。
 *
 * 已移除原先 `event.openid` 无条件兜底的后门。仅当显式设置环境变量
 * ALLOW_DEV_OPENID=true 时才允许透传 openid，用于 MCP 联调，生产环境请勿开启。
 */
async function resolveUser (input) {
  let openid = ''
  let via = ''

  if (input.token) {
    const v = verifyToken(input.token)
    if (!v.ok) {
      const message = v.reason === 'EXPIRED' ? '登录已过期，请重新登录' : '登录凭证无效，请重新登录'
      return { error: { code: CODE.UNAUTHORIZED, message, reason: v.reason } }
    }
    openid = v.payload.sub
    via = 'token'
  } else {
    const ctx = cloud.getWXContext() || {}
    openid = ctx.OPENID || ''
    via = 'wxcontext'

    // 开发联调后门：默认关闭
    if (process.env.ALLOW_DEV_OPENID === 'true' && input.openid) {
      openid = input.openid
      via = 'dev-openid'
      console.warn('[enterprise] ALLOW_DEV_OPENID 已开启，正在使用透传 openid，生产环境请关闭')
    }
  }

  if (!openid) {
    return { error: { code: CODE.UNAUTHORIZED, message: '未登录，请先登录' } }
  }

  const user = await getUserByOpenid(openid)
  if (!user) {
    return { error: { code: CODE.UNAUTHORIZED, message: '账号不存在或已被移除，请重新登录' } }
  }
  if (!ENTERPRISE_ROLES.includes(user.role)) {
    return { error: { code: CODE.FORBIDDEN, message: '无企业端访问权限' } }
  }

  user.__via = via
  return { user }
}

async function getUserByOpenid (openid) {
  if (!openid) return null
  const { data: users } = await db.collection('users').where({ openid }).limit(1).get()
  return users.length > 0 ? users[0] : null
}

// ============================================================
// 登录 / 账号
// ============================================================

/**
 * 账号密码登录。
 * 账号数据存放在 admin_accounts 集合：
 *   { username, password_hash, password_salt, password_iterations,
 *     openid, status, failed_attempts, locked_until, last_login_at }
 * openid 字段关联 users 集合中角色为 leader/admin 的记录。
 */
async function login (input) {
  const username = String(input.username || '').trim().toLowerCase()
  const password = String(input.password || '')

  if (!username || !password) {
    return { code: CODE.ERROR, message: '请输入账号和密码' }
  }

  const { data: accounts } = await db.collection('admin_accounts')
    .where({ username })
    .limit(1)
    .get()

  // 统一错误文案，避免通过响应差异枚举出有效账号
  const GENERIC_FAIL = { code: CODE.ERROR, message: '账号或密码错误' }
  if (accounts.length === 0) return GENERIC_FAIL

  const account = accounts[0]

  if (account.status && account.status !== 'active') {
    return { code: CODE.FORBIDDEN, message: '该账号已被禁用，请联系管理员' }
  }

  const lockedUntil = account.locked_until ? new Date(account.locked_until).getTime() : 0
  if (lockedUntil && Date.now() < lockedUntil) {
    const mins = Math.ceil((lockedUntil - Date.now()) / 60000)
    return { code: CODE.FORBIDDEN, message: `密码错误次数过多，请 ${mins} 分钟后再试` }
  }

  const passOk = verifyPassword(
    password,
    account.password_salt,
    account.password_hash,
    account.password_iterations
  )

  if (!passOk) {
    const fails = (Number(account.failed_attempts) || 0) + 1
    const patch = { failed_attempts: fails, updated_at: db.serverDate() }
    if (fails >= MAX_LOGIN_FAILS) {
      patch.locked_until = new Date(Date.now() + LOCK_DURATION_MS)
      patch.failed_attempts = 0
    }
    await db.collection('admin_accounts').doc(account._id).update({ data: patch }).catch(() => {})
    if (patch.locked_until) {
      return { code: CODE.FORBIDDEN, message: '密码错误次数过多，账号已锁定 15 分钟' }
    }
    return GENERIC_FAIL
  }

  // 密码正确：再校验关联的业务账号与角色
  const user = await getUserByOpenid(account.openid)
  if (!user) {
    return { code: CODE.ERROR, message: '账号未关联有效用户，请联系管理员' }
  }
  if (!ENTERPRISE_ROLES.includes(user.role)) {
    return { code: CODE.FORBIDDEN, message: '该账号无企业端访问权限' }
  }

  const { token, expiresAt } = issueToken({
    openid: account.openid,
    uid: user._id,
    role: user.role
  })

  await db.collection('admin_accounts').doc(account._id).update({
    data: {
      failed_attempts: 0,
      locked_until: null,
      last_login_at: db.serverDate(),
      updated_at: db.serverDate()
    }
  }).catch(() => {})

  return {
    code: CODE.OK,
    data: {
      token,
      expiresAt,
      mustChangePassword: !!account.must_change_password,
      user: formatProfile(user, account)
    }
  }
}

function formatProfile (user, account) {
  const name = user.nickname || (account && account.display_name) || '管理员'
  return {
    id: user._id,
    name,
    avatar: name.charAt(0),
    department: user.dept || user.org_name || '—',
    role: user.role,
    roleName: user.role === 'admin' ? '超级管理员' : '部门主管',
    orgId: user.org_id || '',
    orgName: user.org_name || ''
  }
}

/** 返回当前登录者信息 + 侧边栏待办角标 */
async function getProfile (user) {
  const orgId = user.org_id || 'none'
  let pendingApproval = 0
  try {
    const res = await db.collection('tasks')
      .where({ org_id: orgId, approval_status: 'pending' })
      .count()
    pendingApproval = res.total
  } catch (err) {
    console.error('[getProfile] pending count error:', err)
  }

  let account = null
  try {
    const { data } = await db.collection('admin_accounts')
      .where({ openid: user.openid })
      .limit(1)
      .get()
    account = data[0] || null
  } catch (err) {
    console.error('[getProfile] account error:', err)
  }

  return {
    code: CODE.OK,
    data: {
      user: formatProfile(user, account),
      pendingApproval
    }
  }
}

async function changePassword (user, input) {
  const oldPassword = String(input.oldPassword || '')
  const newPassword = String(input.newPassword || '')

  if (!oldPassword || !newPassword) {
    return { code: CODE.ERROR, message: '请填写原密码和新密码' }
  }
  if (oldPassword === newPassword) {
    return { code: CODE.ERROR, message: '新密码不能与原密码相同' }
  }
  const strength = validatePasswordStrength(newPassword)
  if (!strength.ok) return { code: CODE.ERROR, message: strength.message }

  const { data: accounts } = await db.collection('admin_accounts')
    .where({ openid: user.openid })
    .limit(1)
    .get()
  if (accounts.length === 0) {
    return { code: CODE.ERROR, message: '未找到关联的登录账号' }
  }
  const account = accounts[0]

  const ok = verifyPassword(
    oldPassword,
    account.password_salt,
    account.password_hash,
    account.password_iterations
  )
  if (!ok) return { code: CODE.ERROR, message: '原密码错误' }

  const { salt, hash, iterations } = hashPassword(newPassword)
  await db.collection('admin_accounts').doc(account._id).update({
    data: {
      password_hash: hash,
      password_salt: salt,
      password_iterations: iterations,
      must_change_password: false,
      password_updated_at: db.serverDate(),
      updated_at: db.serverDate()
    }
  })

  return { code: CODE.OK, message: '密码修改成功，请使用新密码重新登录' }
}

/** 任务分类字典：从 categories 集合动态读取，避免前后端枚举写死后不一致 */
async function getCategories () {
  try {
    const { data } = await db.collection('categories')
      .where({ is_active: true })
      .orderBy('sort_order', 'asc')
      .limit(50)
      .get()
    if (data.length > 0) {
      return {
        code: CODE.OK,
        data: {
          list: data.map(c => ({ code: c.code, name: c.name, icon: c.icon || '' }))
        }
      }
    }
  } catch (err) {
    console.error('[getCategories] error:', err)
  }
  // 集合为空或异常时回退到内置字典
  return {
    code: CODE.OK,
    data: {
      list: Object.keys(CATEGORY_NAME).map(code => ({ code, name: CATEGORY_NAME[code], icon: '' }))
    }
  }
}

// ============================================================
// 数据总览
// ============================================================

async function dashboardStats (user) {
  const orgId = user.org_id || 'none'
  const now = new Date()
  const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000)

  const [
    { total: totalUsers },
    { total: completedTasks },
    { total: activeUsers },
    { total: pendingApproval }
  ] = await Promise.all([
    db.collection('users').where({ org_id: orgId }).count(),
    db.collection('tasks').where({ org_id: orgId, status: TASK_STATUS.COMPLETED }).count(),
    db.collection('users').where({ org_id: orgId, last_sign_in: _.gte(sevenDaysAgo) }).count(),
    db.collection('tasks').where({ org_id: orgId, approval_status: 'pending' }).count()
  ])

  // 奖金池：进行中/待认证且已审批通过的任务悬赏金额之和
  let bonusPool = 0
  try {
    const { data: openTasks } = await db.collection('tasks')
      .where({
        org_id: orgId,
        status: _.in([TASK_STATUS.OPEN, TASK_STATUS.IN_PROGRESS, TASK_STATUS.PENDING]),
        approval_status: 'approved'
      })
      .limit(1000)
      .get()
    bonusPool = openTasks.reduce((s, t) => s + (Number(t.reward_amount) || 0), 0)
  } catch (err) {
    console.error('[dashboardStats] bonusPool error:', err)
  }

  const taskTrend = await getDailyCompletedTrend(orgId, 7)
  const growthTrend = await getMonthlyExpTrend(6)

  // 注意：dailyActiveRate 是 0~1 的比率（小程序端 overview.js 依赖此语义做 ×100），
  // 这里保持不变；新增 dailyActiveRatePct 供网页端直接展示，避免两端各自换算出错。
  const dailyActiveRate = totalUsers > 0 ? +(activeUsers / totalUsers).toFixed(2) : 0
  const dailyActiveRatePct = totalUsers > 0 ? Math.round((activeUsers / totalUsers) * 100) : 0

  return {
    code: CODE.OK,
    data: {
      completedTasks,
      activeUsers,
      totalUsers,
      bonusPool,
      dailyActiveRate,
      dailyActiveRatePct,
      pendingApproval,
      taskTrend,
      growthTrend
    }
  }
}

// 最近 N 天每日完成任务数
async function getDailyCompletedTrend (orgId, days) {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - (days - 1))
  const buckets = {}
  for (let i = 0; i < days; i++) {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    buckets[`${d.getMonth() + 1}/${d.getDate()}`] = 0
  }
  try {
    const { data: tasks } = await db.collection('tasks')
      .where({ org_id: orgId, status: TASK_STATUS.COMPLETED, completed_at: _.gte(start) })
      .limit(1000)
      .get()
    tasks.forEach(t => {
      if (!t.completed_at) return
      const d = new Date(t.completed_at)
      const key = `${d.getMonth() + 1}/${d.getDate()}`
      if (key in buckets) buckets[key]++
    })
  } catch (err) {
    console.error('[getDailyCompletedTrend] error:', err)
  }
  return Object.keys(buckets).map(label => ({ label, value: buckets[label] }))
}

// 最近 N 月成长值发放总量
async function getMonthlyExpTrend (months) {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1)
  const buckets = {}
  for (let i = 0; i < months; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - (months - 1) + i, 1)
    buckets[`${d.getMonth() + 1}月`] = 0
  }
  try {
    const { data: logs } = await db.collection('exp_logs')
      .where({ created_at: _.gte(start) })
      .limit(2000)
      .get()
    logs.forEach(l => {
      if (!l.created_at) return
      const d = new Date(l.created_at)
      const key = `${d.getMonth() + 1}月`
      if (key in buckets) buckets[key] += (Number(l.amount) || 0)
    })
  } catch (err) {
    console.error('[getMonthlyExpTrend] error:', err)
  }
  return Object.keys(buckets).map(label => ({ label, value: buckets[label] }))
}

// ============================================================
// 任务管理列表
// ============================================================

async function getTaskList (user, event) {
  const { status, category, keyword, page = 1, pageSize = 20 } = event
  const orgId = user.org_id || 'none'
  const size = Math.min(Math.max(Number(pageSize) || 20, 1), 100)
  const current = Math.max(Number(page) || 1, 1)

  const where = { org_id: orgId }
  if (status && status !== 'all') where.status = status
  if (category && category !== 'all') where.category = category

  // 关键词搜索：对任务标题做正则匹配（不区分大小写）
  const kw = String(keyword || '').trim()
  if (kw) {
    where.title = db.RegExp({ regexp: escapeRegExp(kw), options: 'i' })
  }

  const { total } = await db.collection('tasks').where(where).count()
  const { data: tasks } = await db.collection('tasks')
    .where(where)
    .orderBy('created_at', 'desc')
    .skip((current - 1) * size)
    .limit(size)
    .get()

  return {
    code: CODE.OK,
    data: { list: tasks.map(formatEntTask), total, page: current, pageSize: size }
  }
}

function escapeRegExp (str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

async function getTaskDetail (user, event) {
  const { taskId } = event
  if (!taskId) return { code: CODE.ERROR, message: '缺少 taskId' }

  const { data: task } = await db.collection('tasks').doc(taskId).get().catch(() => ({ data: null }))
  if (!task) return { code: CODE.ERROR, message: '任务不存在' }
  // 越权防护：只能查看本组织的任务
  if ((task.org_id || 'none') !== (user.org_id || 'none')) {
    return { code: CODE.FORBIDDEN, message: '无权查看该任务' }
  }

  let approvals = []
  try {
    const res = await db.collection('approvals').where({ task_id: taskId }).limit(20).get()
    approvals = res.data.map(a => ({
      status: a.status,
      reason: a.reason || '',
      createdAt: toISO(a.created_at),
      updatedAt: toISO(a.updated_at)
    }))
  } catch (err) {
    console.error('[getTaskDetail] approvals error:', err)
  }

  return {
    code: CODE.OK,
    data: {
      ...formatEntTask(task),
      description: task.description || '',
      deadline: toISO(task.deadline),
      milestones: Array.isArray(task.milestones) ? task.milestones : [],
      approvalReason: task.approval_reason || '',
      approvals
    }
  }
}

// 将 Date / 时间戳 / 日期字符串统一转为 ISO 字符串（或 null）
// ⚠️ 关键：浏览器端 app.callFunction 走 WebSocket，直接返回 Date 对象会导致
// 响应反序列化失败、整条调用抛错（MCP/timer 调用序列化为字符串所以看不出）。
// 所有经 getTaskList / getApprovalList 返回的任务都经此函数，必须显式序列化。
function toISO (v) {
  if (!v) return null
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'string') return v
  if (typeof v === 'number') {
    const d = new Date(v)
    return isNaN(d.getTime()) ? null : d.toISOString()
  }
  // 部分 SDK 返回带 {$date: ms} 结构的对象
  if (typeof v === 'object' && typeof v.$date === 'number') {
    return new Date(v.$date).toISOString()
  }
  return null
}

function formatEntTask (task) {
  // V1.1 任务5：派生认领名额相关字段（与小程序端 formatTask 输出保持一致）
  const maxClaimants = getMaxClaimants(task)               // 认领上限，1=单人任务
  const claimerList = normalizeClaimers(task)              // 归一化后的认领者列表
  // 已认领人数：优先用 claimed_count 字段，老数据无则用 claimerList 长度兜底
  const claimedCount = typeof task.claimed_count === 'number'
    ? task.claimed_count
    : claimerList.length

  return {
    id: task._id,
    title: task.title,
    description: task.description || '',
    category: task.category || 'basic',
    starLevel: task.star_level || 1,
    difficulty: task.difficulty || 1,
    status: task.status,
    approvalStatus: task.approval_status || 'approved',
    publisherName: task.publisher_name || '',
    publisherDept: task.publisher_dept || '',
    rewardAmount: Number(task.reward_amount) || 0,
    rewardPoints: Number(task.reward_points || task.points_reward) || 0,
    rewardExp: Number(task.reward_exp) || 0,
    claimerId: task.claimer_id || '',
    claimerName: task.claimer_name || '',
    createdAt: toISO(task.created_at),
    completedAt: toISO(task.completed_at),
    // V1.1 任务5：多人认领协作字段
    maxClaimants,                                          // 认领人数上限
    isMultiClaim: maxClaimants > 1,                        // 是否为多人协作任务
    claimedCount,                                          // 已认领人数
    remainingSlots: Math.max(0, maxClaimants - claimedCount), // 剩余可认领名额
    isFull: claimedCount >= maxClaimants,                  // 是否满员（满员后不可再认领）
    // 认领者列表（用于头像组渲染），统一序列化为 ISO 时间字符串
    claimers: claimerList.map(c => ({
      userId: c.user_id,
      name: c.name || '',
      avatar: c.avatar || '',
      claimedAt: toISO(c.claimed_at)
    }))
  }
}

// ============================================================
// 审批中心
// ============================================================

async function getApprovalList (user, event) {
  const { page = 1, pageSize = 20 } = event
  const orgId = user.org_id || 'none'
  const size = Math.min(Math.max(Number(pageSize) || 20, 1), 100)
  const current = Math.max(Number(page) || 1, 1)
  const where = { org_id: orgId, approval_status: 'pending' }

  const { total } = await db.collection('tasks').where(where).count()
  const { data: tasks } = await db.collection('tasks')
    .where(where)
    .orderBy('created_at', 'desc')
    .skip((current - 1) * size)
    .limit(size)
    .get()

  return {
    code: CODE.OK,
    data: { list: tasks.map(formatEntTask), total, page: current, pageSize: size }
  }
}

async function approveTask (user, event) {
  const { taskId } = event
  if (!taskId) return { code: CODE.ERROR, message: '缺少 taskId' }

  const { data: task } = await db.collection('tasks').doc(taskId).get().catch(() => ({ data: null }))
  if (!task) return { code: CODE.ERROR, message: '任务不存在' }
  if ((task.org_id || 'none') !== (user.org_id || 'none')) {
    return { code: CODE.FORBIDDEN, message: '无权审批该任务' }
  }
  if (task.approval_status === 'approved') return { code: CODE.ERROR, message: '该任务已审批通过' }

  await db.collection('tasks').doc(taskId).update({
    data: {
      approval_status: 'approved',
      approval_at: db.serverDate(),
      approver_id: user._id,
      approval_reason: '',
      updated_at: db.serverDate()
    }
  })
  await upsertApprovalRecord(taskId, 'approved', user._id, '')

  // 通知发布者：审批通过
  notifyPublisher(task, 'task_approved', `您发布的「${task.title}」已通过审批，现已上架任务广场，全员可认领。`, {
    taskTitle: task.title,
    points: task.points_reward || task.reward_points || 0
  })

  return { code: CODE.OK, message: '审批通过，任务已发布到任务广场' }
}

async function rejectTask (user, event) {
  const { taskId, reason } = event
  if (!taskId) return { code: CODE.ERROR, message: '缺少 taskId' }
  if (!reason || !String(reason).trim()) return { code: CODE.ERROR, message: '请填写驳回原因' }

  const { data: task } = await db.collection('tasks').doc(taskId).get().catch(() => ({ data: null }))
  if (!task) return { code: CODE.ERROR, message: '任务不存在' }
  if ((task.org_id || 'none') !== (user.org_id || 'none')) {
    return { code: CODE.FORBIDDEN, message: '无权审批该任务' }
  }
  if (task.approval_status === 'rejected') return { code: CODE.ERROR, message: '该任务已被驳回' }

  const trimmed = String(reason).trim().slice(0, 200)

  await db.collection('tasks').doc(taskId).update({
    data: {
      approval_status: 'rejected',
      approval_at: db.serverDate(),
      approver_id: user._id,
      approval_reason: trimmed,
      updated_at: db.serverDate()
    }
  })
  await upsertApprovalRecord(taskId, 'rejected', user._id, trimmed)

  // 通知发布者：任务被驳回（附原因）
  notifyPublisher(task, 'task_rejected', `您发布的「${task.title}」被驳回。原因：${trimmed}。修改后可在「我的发布」中重新提交审批。`, {
    taskTitle: task.title,
    reason: trimmed
  })

  return { code: CODE.OK, message: '已驳回任务' }
}

// 通知任务发布者（异步，不阻塞审批响应）
function notifyPublisher (task, type, content, extra = {}) {
  if (!task || !task.publisher_id) return
  cloud.callFunction({
    name: 'notification',
    data: {
      action: 'notify',
      type,
      userId: task.publisher_id,
      taskId: task._id,
      content,
      extra
    }
  }).catch(err => console.error('[notifyPublisher] error:', err))
}

async function upsertApprovalRecord (taskId, status, approverId, reason) {
  try {
    const { data: existing } = await db.collection('approvals').where({ task_id: taskId }).limit(1).get()
    if (existing.length > 0) {
      await db.collection('approvals').doc(existing[0]._id).update({
        data: { status, approver_id: approverId, reason, updated_at: db.serverDate() }
      })
    } else {
      await db.collection('approvals').add({
        data: {
          task_id: taskId,
          publisher_id: '',
          approver_id: approverId,
          status,
          reason,
          created_at: db.serverDate(),
          updated_at: db.serverDate()
        }
      })
    }
  } catch (err) {
    console.error('[upsertApprovalRecord] error:', err)
  }
}

// ============================================================
// 排行榜
// ============================================================

async function getRanking (user, event) {
  const { type = 'points', page = 1, pageSize = 50 } = event
  const orgId = user.org_id || 'none'
  const size = Math.min(Math.max(Number(pageSize) || 50, 1), 100)
  const current = Math.max(Number(page) || 1, 1)
  const orderField = type === 'exp' ? 'total_exp' : type === 'pvp' ? 'pvp_rank_score' : 'points'

  const { total } = await db.collection('users').where({ org_id: orgId }).count()

  const { data: users } = await db.collection('users')
    .where({ org_id: orgId })
    .orderBy(orderField, 'desc')
    .skip((current - 1) * size)
    .limit(size)
    .get()

  const offset = (current - 1) * size
  const rankingData = users.map((u, i) => {
    const rank = offset + i + 1
    const rankType = rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'normal'
    const name = u.nickname || '未设置昵称'
    return {
      id: u._id,
      rank,
      name,
      avatar: name.charAt(0),
      score: Number(u[orderField]) || 0,
      department: u.dept || u.org_name || '—',
      rankType
    }
  })

  const myRank = rankingData.find(r => r.id === user._id)?.rank || 0

  return {
    code: CODE.OK,
    data: { rankingData, myRank, total, page: current, pageSize: size }
  }
}

// ============================================================
// AI 建议（规则引擎 + 模板）
// ============================================================

async function getAIAdvice (user, event) {
  const orgId = user.org_id || 'none'

  const [
    { total: totalTasks },
    { total: completedTasks },
    { total: pendingApproval },
    { total: totalUsers },
    { total: activeUsers }
  ] = await Promise.all([
    db.collection('tasks').where({ org_id: orgId }).count(),
    db.collection('tasks').where({ org_id: orgId, status: TASK_STATUS.COMPLETED }).count(),
    db.collection('tasks').where({ org_id: orgId, approval_status: 'pending' }).count(),
    db.collection('users').where({ org_id: orgId }).count(),
    db.collection('users').where({ org_id: orgId, last_sign_in: _.gte(new Date(Date.now() - 7 * 86400000)) }).count()
  ])

  const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0
  const activeRate = totalUsers > 0 ? Math.round((activeUsers / totalUsers) * 100) : 0

  // 分类分布
  let catText = '暂无任务数据'
  try {
    const { data: tasks } = await db.collection('tasks').where({ org_id: orgId }).limit(1000).get()
    const catCount = {}
    tasks.forEach(t => {
      const c = t.category || 'basic'
      catCount[c] = (catCount[c] || 0) + 1
    })
    const entries = Object.entries(catCount).sort((a, b) => b[1] - a[1])
    if (entries.length > 0) {
      catText = entries.map(([c, n]) => `${CATEGORY_NAME[c] || c} ${n} 个`).join('，')
    }
  } catch (err) {
    console.error('[getAIAdvice] cat error:', err)
  }

  const adviceList = [
    {
      id: 1,
      type: 'analysis',
      title: '任务完成情况分析',
      content: `本组织共发布 ${totalTasks} 个任务，已完成 ${completedTasks} 个，整体完成率 ${completionRate}%。任务分布：${catText}。`
    },
    {
      id: 2,
      type: 'analysis',
      title: '团队活跃度分析',
      content: `组织共 ${totalUsers} 人，近 7 天活跃 ${activeUsers} 人，日活率 ${activeRate}%。${activeRate < 50 ? '活跃度偏低，建议通过签到和团队任务提升参与度。' : '活跃度良好，保持当前激励节奏。'}`
    },
    {
      id: 3,
      type: 'suggestion',
      title: '审批效率建议',
      content: pendingApproval > 0
        ? `当前有 ${pendingApproval} 个任务待审批，建议尽快处理，避免阻塞员工任务推进与积分结算。`
        : '当前无待审批任务，审批流程运转良好。'
    },
    {
      id: 4,
      type: 'suggestion',
      title: '任务分布优化建议',
      content: completionRate < 60
        ? '整体完成率偏低，建议将大目标拆分为更小的里程碑任务，并适当提高悬赏金与成长值以提升积极性。'
        : '完成率表现不错，可尝试引入更多跨团队协作任务，进一步扩大参与规模。'
    }
  ]

  if (event.refresh) {
    try {
      await db.collection('ai_logs').add({
        data: {
          org_id: orgId,
          type: 'dashboard',
          input_data: { totalTasks, completedTasks, pendingApproval, totalUsers, activeUsers },
          output_advice: JSON.stringify(adviceList),
          created_at: db.serverDate()
        }
      })
    } catch (err) {
      console.error('[getAIAdvice] cache error:', err)
    }
  }

  return { code: CODE.OK, data: { adviceList, generatedAt: new Date().toISOString() } }
}

const CATEGORY_NAME = {
  flash: '限时任务',
  life: '生活任务',
  basic: '基础任务',
  biz: '商业任务',
  sale: '销售任务',
  project: '项目任务',
  learn: '学习任务'
}

// ============================================================
// 导出报表
// ============================================================

async function exportReport (user, event) {
  const { type = 'overview' } = event
  const statsRes = await dashboardStats(user, event)
  const stats = statsRes.data || {}

  const rows = [
    ['指标', '数值'],
    ['完成任务数', stats.completedTasks],
    ['活跃用户', stats.activeUsers],
    ['总用户', stats.totalUsers],
    ['奖金池(元)', stats.bonusPool],
    ['日活率', `${stats.dailyActiveRatePct}%`],
    ['待审批任务', stats.pendingApproval]
  ]

  // 追加最近 7 天任务完成趋势明细
  if (Array.isArray(stats.taskTrend) && stats.taskTrend.length > 0) {
    rows.push([])
    rows.push(['日期', '完成任务数'])
    stats.taskTrend.forEach(t => rows.push([t.label, t.value]))
  }

  const csv = rows.map(r => r.map(cell => csvCell(cell)).join(',')).join('\r\n')
  const fileName = `enterprise-${type}-${new Date().toISOString().slice(0, 10)}.csv`

  return {
    code: CODE.OK,
    data: { type, stats, csv, fileName }
  }
}

/** CSV 单元格转义：包含逗号/引号/换行时用双引号包裹 */
function csvCell (v) {
  if (v === null || v === undefined) return ''
  const s = String(v)
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}
// ============================================================
// V1.8 企业端网页 · 消息中心
// ============================================================
//
// 与小程序共用 notification_records 集合，但身份解析走 enterprise 自己的
// HMAC token（网页端没有微信 OPENID 上下文），因此这里不能用 notification
// 云函数的 listMine（它只认 cloud.getWXContext().OPENID）。
//
// 记录字段（与 notification / auth 写入端保持一致）：
//   { user_id, openid, kind: 'in_app', type, icon, title, content,
//     task_id, read, extra, created_at, read_at }

const MSG_PAGE_SIZE_MAX = 50

/** extra.action 分类：review=需要管理员处理 / cert=企业认证 / 其余归 system */
const MSG_CATEGORY_ACTIONS = {
  review: ['org_join_review', 'admin_request_review'],
  cert: ['org_cert', 'org_rejoin']
}
const MSG_ALL_SPECIAL_ACTIONS = [].concat(MSG_CATEGORY_ACTIONS.review, MSG_CATEGORY_ACTIONS.cert)

/** 消息列表：支持分类与未读筛选，顺带返回未读总数（供侧边栏角标） */
async function listMessages (user, input) {
  const page = Math.max(1, parseInt(input.page) || 1)
  const pageSize = Math.min(MSG_PAGE_SIZE_MAX, Math.max(1, parseInt(input.pageSize) || 20))
  const unreadOnly = input.unreadOnly === true || input.unreadOnly === 'true'
  const category = String(input.category || 'all')

  const base = { user_id: user._id, kind: 'in_app' }
  const where = Object.assign({}, base)
  if (unreadOnly) where.read = false
  if (category === 'review' || category === 'cert') {
    where['extra.action'] = _.in(MSG_CATEGORY_ACTIONS[category])
  } else if (category === 'system') {
    // $nin 同时会命中「没有 extra.action 字段」的普通业务消息
    where['extra.action'] = _.nin(MSG_ALL_SPECIAL_ACTIONS)
  }

  let total = 0
  let list = []
  try {
    const counted = await db.collection('notification_records').where(where).count()
    total = counted.total
    const res = await db.collection('notification_records')
      .where(where)
      .orderBy('created_at', 'desc')
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .get()
    list = res.data || []
  } catch (err) {
    console.error('[listMessages] query error:', err && err.message)
    return { code: CODE.ERROR, message: '消息列表读取失败，请稍后重试' }
  }

  const unreadCount = await countUnread(user._id)

  return {
    code: CODE.OK,
    data: {
      list: list.map(formatMessage),
      total,
      page,
      pageSize,
      unreadCount,
      hasMore: page * pageSize < total
    }
  }
}

/** 未读消息数 */
async function unreadMessageCount (user) {
  const count = await countUnread(user._id)
  return { code: CODE.OK, data: { count } }
}

async function countUnread (userId) {
  try {
    const res = await db.collection('notification_records')
      .where({ user_id: userId, kind: 'in_app', read: false })
      .count()
    return res.total || 0
  } catch (err) {
    console.warn('[countUnread] error:', err && err.message)
    return 0
  }
}

/** 标记单条已读（带 user_id 校验，防止越权改别人的消息） */
async function markMessageRead (user, input) {
  const messageId = String(input.messageId || '')
  if (!messageId) return { code: CODE.ERROR, message: '缺少 messageId' }

  try {
    await db.collection('notification_records')
      .where({ _id: messageId, user_id: user._id })
      .update({ data: { read: true, read_at: db.serverDate() } })
  } catch (err) {
    console.error('[markMessageRead] error:', err && err.message)
    return { code: CODE.ERROR, message: '标记已读失败，请稍后重试' }
  }

  return { code: CODE.OK, data: { message: '已读', unreadCount: await countUnread(user._id) } }
}

/** 全部标记已读 */
async function markAllMessagesRead (user) {
  try {
    await db.collection('notification_records')
      .where({ user_id: user._id, kind: 'in_app', read: false })
      .update({ data: { read: true, read_at: db.serverDate() } })
  } catch (err) {
    console.error('[markAllMessagesRead] error:', err && err.message)
    return { code: CODE.ERROR, message: '操作失败，请稍后重试' }
  }

  return { code: CODE.OK, data: { message: '全部已读', unreadCount: 0 } }
}

/** 消息对象 → 前端展示结构（时间统一按 CST 输出，云函数运行在 UTC） */
function formatMessage (m) {
  const extra = m.extra || {}
  const action = extra.action || ''
  let category = 'system'
  if (MSG_CATEGORY_ACTIONS.review.indexOf(action) >= 0) category = 'review'
  else if (MSG_CATEGORY_ACTIONS.cert.indexOf(action) >= 0) category = 'cert'

  return {
    id: m._id,
    type: m.type || 'system',
    icon: m.icon || '📢',
    title: m.title || '',
    content: m.content || '',
    taskId: m.task_id || '',
    read: !!m.read,
    action,
    category,
    extra,
    createdAt: m.created_at || null,
    createdAtText: formatCST(m.created_at)
  }
}

/** Date / ISO 字符串 → 'YYYY-MM-DD HH:mm'（CST，UTC+8） */
function formatCST (v) {
  if (!v) return ''
  const d = v instanceof Date ? v : new Date(v)
  if (isNaN(d.getTime())) return ''
  const cst = new Date(d.getTime() + 8 * 60 * 60 * 1000)
  const p = (n) => String(n).padStart(2, '0')
  return `${cst.getUTCFullYear()}-${p(cst.getUTCMonth() + 1)}-${p(cst.getUTCDate())} ` +
    `${p(cst.getUTCHours())}:${p(cst.getUTCMinutes())}`
}

// ============================================================
// V1.8 企业端网页 · 成员审批（代理到 auth 云函数）
// ============================================================
//
// 加入申请 / 管理员申请的审批涉及「一人拒绝即清退 + 清空该企业期间全部数据 +
// 扣回积分净收益」这套高危逻辑，已完整实现在 auth 云函数中（purgeMemberFromOrg）。
// 这里不复制一份，而是用服务端互调代理过去，保证小程序端与网页端行为完全一致。
//
// auth 的身份解析为 `OPENID || event.openid`，云函数互调时网页端没有 OPENID，
// 因此显式带上 token 解出的 openid。

async function proxyAuthAction (user, payload) {
  let res
  try {
    res = await cloud.callFunction({
      name: 'auth',
      data: Object.assign({ openid: user.openid }, payload)
    })
  } catch (err) {
    console.error('[proxyAuthAction] call auth failed:', payload.action, err && err.message)
    return { code: CODE.ERROR, message: '审批服务调用失败，请稍后重试' }
  }

  const r = res && res.result
  if (!r) return { code: CODE.ERROR, message: '审批服务未返回结果，请稍后重试' }
  if (r.code !== 0) {
    const code = r.code === 403 ? CODE.FORBIDDEN : (r.code === 401 ? CODE.UNAUTHORIZED : CODE.ERROR)
    return { code, message: r.message || '操作失败' }
  }

  // 前端只解包 data，所以把后端提示语一并塞进 data，方便页面直接回显
  const isPlainObject = r.data !== null && typeof r.data === 'object' && !Array.isArray(r.data)
  const data = isPlainObject
    ? Object.assign({}, r.data, { message: r.message || '' })
    : { value: r.data, message: r.message || '' }

  return { code: CODE.OK, data, message: r.message || '' }
}

