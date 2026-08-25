/**
 * developer 云函数 · 开发者端（客户成功看板）API
 *
 * 数据范围：跨企业全量只读。调用者必须是 users.role === 'developer'。
 * 鉴权：HMAC token（lib/auth.js，密钥 DEV_TOKEN_SECRET），与 enterprise 端不互通。
 * 仅支持 callFunction 通道（v1 不开放 HTTP，减小攻击面）。
 *
 * 指标口径与常量定义见 docs/developer-console/development.md 第 7 章，
 * 修改常量前请先同步修改 spec。
 *
 * ⚠️ 所有出参中的日期必须经 toISO() 序列化：浏览器 callFunction 走 WebSocket，
 *    直接返回 Date 对象会导致响应反序列化失败、整条调用抛错。
 * ⚠️ users.last_sign_in 是字符串 'YYYY-MM-DD'，与 Date 直接比较在 BSON 类型序下
 *    恒不匹配，必须先转 Date 再归一化（enterprise 云函数在此有现存 bug）。
 */

const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const $ = db.command.aggregate

const {
  issueToken,
  verifyToken,
  verifyPassword
} = require('./lib/auth')

// ============================================================
// 指标口径常量（spec 第 7 章，一一对应，勿单独修改）
// ============================================================
const ACTIVE_WINDOW_DAYS = 7
const HEALTH_WEIGHTS = { active: 50, completion: 30, growth: 20 }
const GROWTH_FULL_MARK_PER_CAPITA = 200
const COMPLETION_WINDOW_DAYS = 30
const FOLLOW_UP_THRESHOLD_DAYS = 3
const RENEWAL_WARNING_DAYS = 30
const FUNNEL_WINDOW_DAYS = 7

const MAX_LOGIN_FAILS = 5
const LOCK_DURATION_MS = 15 * 60 * 1000

const CODE = { OK: 0, ERROR: -1, UNAUTHORIZED: 401, FORBIDDEN: 403 }
const PUBLIC_ACTIONS = ['login']

/** 行业字典（spec 7.5） */
const INDUSTRY_NAMES = {
  internet: '互联网',
  mfg: '制造业',
  trade: '商贸',
  edu: '教育',
  fin: '金融',
  med: '医疗',
  other: '其他'
}

/** 板块展示固定顺序（spec 7.8） */
const MODULE_ORDER = [
  { module: 'task', name: '任务市场' },
  { module: 'growth', name: '成长中心' },
  { module: 'signin', name: '签到' },
  { module: 'achievements', name: '成就' },
  { module: 'profile', name: '我的' },
  { module: 'taskCreate', name: '发布任务' },
  { module: 'share', name: '分享' }
]

const HOME_PAGE = 'pages/task-square/task-square'
const TASK_DETAIL_PAGE = 'pages/task-detail/task-detail'
const DETAIL_DWELL_THRESHOLD_MS = 10000

// ============================================================
// 入口
// ============================================================

exports.main = async (event) => {
  const input = event || {}
  const { action } = input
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
        return await getProfile(user)
      case 'changePassword':
        return await changePassword(user, input)
      case 'getOverview':
        return await getOverview(user)
      case 'getOrgList':
        return await getOrgList(user)
      case 'getOrgDetail':
        return await getOrgDetail(user, input)
      case 'getFollowUpList':
        return await getFollowUpList(user, input)
      case 'getModuleAnalytics':
        return await getModuleAnalytics(user, input)
      default:
        return { code: CODE.ERROR, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[developer] error:', action, err)
    return { code: CODE.ERROR, message: err.message || '服务器错误' }
  }
}

// ============================================================
// 身份解析（token / 小程序 wxcontext / 联调后门，同 enterprise 模式）
// ============================================================

async function resolveUser (input) {
  let openid = ''

  if (input.token) {
    const v = verifyToken(input.token)
    if (!v.ok) {
      const message = v.reason === 'EXPIRED' ? '登录已过期，请重新登录' : '登录凭证无效，请重新登录'
      return { error: { code: CODE.UNAUTHORIZED, message, reason: v.reason } }
    }
    openid = v.payload.sub
  } else {
    const ctx = cloud.getWXContext() || {}
    openid = ctx.OPENID || ''

    // 开发联调后门：默认关闭
    if (process.env.ALLOW_DEV_OPENID === 'true' && input.openid) {
      openid = input.openid
      console.warn('[developer] ALLOW_DEV_OPENID 已开启，正在使用透传 openid，生产环境请关闭')
    }
  }

  if (!openid) {
    return { error: { code: CODE.UNAUTHORIZED, message: '未登录，请先登录' } }
  }

  const user = await getUserByOpenid(openid)
  if (!user) {
    return { error: { code: CODE.UNAUTHORIZED, message: '账号不存在或已被移除，请重新登录' } }
  }
  if (user.role !== 'developer') {
    return { error: { code: CODE.FORBIDDEN, message: '无开发者端访问权限' } }
  }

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
 * 账号密码登录。账号存 developer_accounts 集合：
 *   { username, password_hash, password_salt, password_iterations,
 *     openid, status, failed_attempts, locked_until, last_login_at }
 * openid 关联 users 集合中 role='developer' 的记录。
 */
async function login (input) {
  const username = String(input.username || '').trim().toLowerCase()
  const password = String(input.password || '')

  if (!username || !password) {
    return { code: CODE.ERROR, message: '请输入账号和密码' }
  }

  const { data: accounts } = await db.collection('developer_accounts')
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
    await db.collection('developer_accounts').doc(account._id).update({ data: patch }).catch(() => {})
    if (patch.locked_until) {
      return { code: CODE.FORBIDDEN, message: '密码错误次数过多，账号已锁定 15 分钟' }
    }
    return GENERIC_FAIL
  }

  const user = await getUserByOpenid(account.openid)
  if (!user) {
    return { code: CODE.ERROR, message: '账号未关联有效用户，请联系管理员' }
  }
  if (user.role !== 'developer') {
    return { code: CODE.FORBIDDEN, message: '该账号无开发者端访问权限' }
  }

  const { token, expiresAt } = issueToken({
    openid: account.openid,
    uid: user._id,
    role: user.role
  })

  await db.collection('developer_accounts').doc(account._id).update({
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
  const name = user.nickname || (account && account.display_name) || '开发者'
  return {
    id: user._id,
    name,
    avatar: name.charAt(0),
    role: user.role,
    roleName: '平台开发者'
  }
}

/** 当前登录者信息 + 跟进角标 */
async function getProfile (user) {
  const { total } = await queryFollowUps(FOLLOW_UP_THRESHOLD_DAYS, 1, 1)
  return {
    code: CODE.OK,
    data: { user: formatProfile(user), followUpCount: total }
  }
}

/** 修改密码（网页端 token 链路才能拿到账号记录） */
async function changePassword (user, input) {
  const oldPassword = String(input.oldPassword || '')
  const newPassword = String(input.newPassword || '')
  if (!oldPassword || !newPassword) {
    return { code: CODE.ERROR, message: '请输入原密码和新密码' }
  }

  const { data: accounts } = await db.collection('developer_accounts')
    .where({ openid: user.openid })
    .limit(1)
    .get()
  if (accounts.length === 0) {
    return { code: CODE.ERROR, message: '未找到登录账号，请重新登录' }
  }
  const account = accounts[0]

  const passOk = verifyPassword(
    oldPassword,
    account.password_salt,
    account.password_hash,
    account.password_iterations
  )
  if (!passOk) return { code: CODE.ERROR, message: '原密码错误' }

  const { validatePasswordStrength, hashPassword } = require('./lib/auth')
  const strength = validatePasswordStrength(newPassword)
  if (!strength.ok) return { code: CODE.ERROR, message: strength.message }

  const { salt, hash, iterations } = hashPassword(newPassword)
  await db.collection('developer_accounts').doc(account._id).update({
    data: {
      password_salt: salt,
      password_hash: hash,
      password_iterations: iterations,
      must_change_password: false,
      updated_at: db.serverDate()
    }
  })
  return { code: CODE.OK, message: '密码修改成功' }
}

// ============================================================
// 通用工具
// ============================================================

/** Date / 时间戳 / 日期字符串 → ISO 字符串（浏览器 callFunction 安全） */
function toISO (v) {
  if (!v) return null
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'string') {
    const d = new Date(v)
    return isNaN(d.getTime()) ? null : d.toISOString()
  }
  if (typeof v === 'number') {
    const d = new Date(v)
    return isNaN(d.getTime()) ? null : d.toISOString()
  }
  if (typeof v === 'object' && typeof v.$date === 'number') {
    return new Date(v.$date).toISOString()
  }
  return null
}

/** 任意日期表示 → Date 对象（last_sign_in 字符串 / Date / 时间戳通吃） */
function toDate (v) {
  if (!v) return null
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v
  if (typeof v === 'string' || typeof v === 'number') {
    const d = new Date(v)
    return isNaN(d.getTime()) ? null : d
  }
  if (typeof v === 'object' && typeof v.$date === 'number') return new Date(v.$date)
  return null
}

/** 今日零点（本地时区） */
function todayStart () {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

/** YYYY-MM-DD（本地时区），page_visits.date 与 last_sign_in 同款格式 */
function dateStr (d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** 用户的最近活跃时间：max(last_active_at, last_login_at, last_sign_in) */
function lastActiveOf (u) {
  const cands = [toDate(u.last_active_at), toDate(u.last_login_at), toDate(u.last_sign_in)]
    .filter(Boolean)
  if (cands.length === 0) return toDate(u.created_at)
  return new Date(Math.max(...cands.map(d => d.getTime())))
}

/** 休眠天数（spec 7.7）：今日零点 - 最近活跃，按日历日取整；无任何时间字段记 999 */
function dormantDaysOf (u) {
  const last = lastActiveOf(u)
  if (!last) return 999
  const lastDay = new Date(last)
  lastDay.setHours(0, 0, 0, 0)
  return Math.max(0, Math.round((todayStart().getTime() - lastDay.getTime()) / 86400000))
}

/**
 * 【新增】计算用户首次注册至今的天数（用于跟进时判断用户生命周期阶段）
 * 与 auth 云函数中的 calcDateDiff 逻辑保持一致，但简化为只返回总天数 + 年月日
 * 用于 developer 端：跟进列表 / 企业详情员工行显示"已使用 X 天"
 * @param {Object} u users 集合中的单条记录（需包含 first_registered_at 或 created_at）
 * @returns {{totalDays:number, years:number, months:number, days:number, registeredISO:string|null}}
 */
function daysSinceRegisteredOf (u) {
  // 取首次注册时间，优先 first_registered_at（新字段），兜底 created_at（老数据）
  const regField = u && (u.first_registered_at || u.created_at)
  if (!regField) {
    return { totalDays: 0, years: 0, months: 0, days: 0, registeredISO: null }
  }
  // 转 Date 对象（兼容 Date / ISO 字符串 / 毫秒时间戳 / CloudBase BSON {$date:...}）
  const s = regField instanceof Date ? regField
    : (typeof regField === 'object' && typeof regField.$date === 'number') ? new Date(regField.$date)
    : new Date(regField)
  if (isNaN(s.getTime())) {
    return { totalDays: 0, years: 0, months: 0, days: 0, registeredISO: null }
  }
  const e = new Date()  // 现在
  // 保证起止顺序合法，防止用户系统时间倒流导致负数
  const start = s <= e ? s : e
  const end = s <= e ? e : s
  const DAY_MS = 24 * 60 * 60 * 1000
  const totalDays = Math.floor((end.getTime() - start.getTime()) / DAY_MS)
  // 年月日拆分（与 auth 云函数同款算法）
  let years = end.getFullYear() - start.getFullYear()
  let months = end.getMonth() - start.getMonth()
  let days = end.getDate() - start.getDate()
  if (days < 0) {
    months -= 1
    const borrowFromMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0)
    days += borrowFromMonth.getDate()
  }
  if (months < 0) {
    years -= 1
    months += 12
  }
  return {
    totalDays,
    years,
    months,
    days,
    registeredISO: start.toISOString()
  }
}

/** 等级徽章（spec 7.6） */
function levelBadgeOf (level) {
  const lv = Number(level) || 1
  if (lv >= 10) return 'S'
  if (lv >= 7) return 'A'
  if (lv >= 4) return 'B'
  return 'C'
}

// ============================================================
// 企业指标计算（spec 7.1 - 7.4）
// ============================================================

/** 拉取某 org 全部成员的活跃相关字段（一次投影查询，替代多次 count） */
async function getOrgMembers (orgId, fields) {
  // 【默认追加字段】手机号、绑定时间、首次注册时间 —— 这些是 developer 端展示/跟进的高频字段
  // 调用方可通过 fields 参数传自定义字段，这里会合并，避免漏字段导致白屏
  const extraFields = {
    phone_number: true,       // 用户个人手机号（明文，仅 developer 端可见）
    phone_bound_at: true,     // 手机号绑定时间（空 = 未授权，跟进优先级低）
    first_registered_at: true // 首次注册时间（跳槽不变，用于判断用户生命周期）
  }
  const projection = Object.assign({ org_id: true }, fields || {}, extraFields)
  const { data } = await db.collection('users')
    .where({ org_id: orgId })
    .field(projection)
    .limit(1000)
    .get()
  // 数据量 >1000 需迭代翻页 —— 当前规模（单企业 ≤ 数百人）无碍，spec R3 已记录
  return data.filter(u => u.role !== 'developer')
}

/** 近 7 天活跃率（spec 7.2），返回 { activeRatePct, activeCount, memberCount } */
function calcActiveRate (members) {
  const memberCount = members.length
  if (memberCount === 0) return { activeRatePct: null, activeCount: 0, memberCount: 0 }
  const threshold = todayStart().getTime() - ACTIVE_WINDOW_DAYS * 86400000
  const activeCount = members.filter(u => {
    const last = lastActiveOf(u)
    return last && last.getTime() >= threshold
  }).length
  return {
    activeRatePct: Math.round((activeCount / memberCount) * 100),
    activeCount,
    memberCount
  }
}

/** 近 30 天任务完成率：completed / 创建总数 */
async function calcCompletionRate (orgId) {
  const since = new Date(Date.now() - COMPLETION_WINDOW_DAYS * 86400000)
  const base = { org_id: orgId, created_at: _.gte(since) }
  const [{ total }, { total: completed }] = await Promise.all([
    db.collection('tasks').where(base).count(),
    db.collection('tasks').where(Object.assign({ status: 'completed' }, base)).count()
  ])
  if (!total) return null
  return completed / total
}

/** 本月成长值：该 org 成员 exp_logs.amount 之和（spec 7.3） */
async function calcMonthGrowth (memberIds) {
  if (!memberIds.length) return 0
  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  let sum = 0
  // _.in 数组每批 ≤100
  for (let i = 0; i < memberIds.length; i += 100) {
    const batch = memberIds.slice(i, i + 100)
    try {
      const { data: logs } = await db.collection('exp_logs')
        .where({ user_id: _.in(batch), created_at: _.gte(monthStart) })
        .field({ user_id: true, amount: true, created_at: true })
        .limit(1000)
        .get()
      sum += logs.reduce((s, l) => s + (Number(l.amount) || 0), 0)
    } catch (err) {
      console.error('[calcMonthGrowth] error:', err)
    }
  }
  return Math.round(sum)
}

/** 本月成长值按 user_id 分桶（企业详情页员工行用） */
async function calcMonthGrowthByUser (memberIds) {
  const map = {}
  if (!memberIds.length) return map
  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  for (let i = 0; i < memberIds.length; i += 100) {
    const batch = memberIds.slice(i, i + 100)
    try {
      const { data: logs } = await db.collection('exp_logs')
        .where({ user_id: _.in(batch), created_at: _.gte(monthStart) })
        .field({ user_id: true, amount: true, created_at: true })
        .limit(1000)
        .get()
      logs.forEach(l => {
        map[l.user_id] = (map[l.user_id] || 0) + (Number(l.amount) || 0)
      })
    } catch (err) {
      console.error('[calcMonthGrowthByUser] error:', err)
    }
  }
  return map
}

/** 续约信息（spec 7.4） */
function calcRenewal (org) {
  const renewalDate = typeof org.renewal_date === 'string' && org.renewal_date ? org.renewal_date : null
  if (!renewalDate) return { renewalDate: null, renewalDaysLeft: null, renewalWarning: false }
  const d = toDate(renewalDate + 'T00:00:00')
  if (!d) return { renewalDate, renewalDaysLeft: null, renewalWarning: false }
  const daysLeft = Math.ceil((d.getTime() - todayStart().getTime()) / 86400000)
  return {
    renewalDate,
    renewalDaysLeft: daysLeft,
    renewalWarning: daysLeft <= RENEWAL_WARNING_DAYS
  }
}

/** 单个企业的完整指标包 */
async function calcOrgMetrics (org, currentOpenid) {
  const members = await getOrgMembers(org._id, {
    role: true, last_active_at: true, last_login_at: true, last_sign_in: true, created_at: true
  })
  const { activeRatePct, memberCount } = calcActiveRate(members)
  const [completionRate, monthGrowth] = await Promise.all([
    calcCompletionRate(org._id),
    calcMonthGrowth(members.map(m => m._id))
  ])

  let healthScore = null
  if (memberCount > 0) {
    const activePart = HEALTH_WEIGHTS.active * (activeRatePct / 100)
    const completionPart = HEALTH_WEIGHTS.completion * (completionRate || 0)
    const perCapitaGrowth = monthGrowth / memberCount
    const growthPart = HEALTH_WEIGHTS.growth * Math.min(1, perCapitaGrowth / GROWTH_FULL_MARK_PER_CAPITA)
    healthScore = Math.round(activePart + completionPart + growthPart)
  }

  return Object.assign({
    id: org._id,
    name: org.name,
    logoText: (org.name || '?').charAt(0),
    industry: org.industry || 'other',
    industryName: INDUSTRY_NAMES[org.industry] || INDUSTRY_NAMES.other,
    tier: org.tier || 'normal',
    isMine: !!org.developer_openid && org.developer_openid === currentOpenid,
    memberCount,
    healthScore,
    activeRatePct,
    monthGrowth,
    contactName: org.contact_name || '',
    contactPhone: org.contact_phone || ''
  }, calcRenewal(org))
}

// ============================================================
// 业务 action
// ============================================================

/** 头部三个大数字 + 跟进角标 */
async function getOverview (user) {
  const [{ total: orgCount }, { data: orgs }] = await Promise.all([
    db.collection('organizations').where({ status: _.neq('deleted') }).count(),
    db.collection('organizations').where({ status: _.neq('deleted') }).limit(100).get()
  ])

  const metricsList = await Promise.all(orgs.map(o => calcOrgMetrics(o, user.openid)))
  const scored = metricsList.filter(m => m.healthScore !== null)
  const avgHealthScore = scored.length
    ? Math.round(scored.reduce((s, m) => s + m.healthScore, 0) / scored.length)
    : null
  const employeeCount = metricsList.reduce((s, m) => s + m.memberCount, 0)

  const { total: followUpCount } = await queryFollowUps(FOLLOW_UP_THRESHOLD_DAYS, 1, 1)

  return {
    code: CODE.OK,
    data: { orgCount, employeeCount, avgHealthScore, followUpCount }
  }
}

/** Tab1 客户列表 */
async function getOrgList (user) {
  const where = { status: _.neq('deleted') }
  const [{ total }, { data: orgs }] = await Promise.all([
    db.collection('organizations').where(where).count(),
    db.collection('organizations').where(where).limit(100).get()
  ])

  const list = await Promise.all(orgs.map(o => calcOrgMetrics(o, user.openid)))

  // 排序：我的 > 重点 > 核心 > 普通；同级按健康分降序
  const tierRank = { key: 0, core: 1, normal: 2 }
  list.sort((a, b) => {
    if (a.isMine !== b.isMine) return a.isMine ? -1 : 1
    const tr = (tierRank[a.tier] ?? 3) - (tierRank[b.tier] ?? 3)
    if (tr !== 0) return tr
    return (b.healthScore ?? -1) - (a.healthScore ?? -1)
  })

  return { code: CODE.OK, data: { list, total } }
}

/** Tab1 下钻：企业详情（信息 + 指标 + 员工明细） */
async function getOrgDetail (user, input) {
  const orgId = String(input.orgId || '')
  if (!orgId) return { code: CODE.ERROR, message: '缺少 orgId' }

  let org
  try {
    const res = await db.collection('organizations').doc(orgId).get()
    org = res.data
  } catch (e) {
    org = null
  }
  if (!org) return { code: CODE.ERROR, message: '企业不存在' }

  const metrics = await calcOrgMetrics(org, user.openid)

  const members = await getOrgMembers(orgId, {
    nickname: true, avatar_url: true, level: true, title: true, dept: true,
    points: true, total_exp: true, role: true,
    last_active_at: true, last_login_at: true, last_sign_in: true, created_at: true
  })
  const growthMap = await calcMonthGrowthByUser(members.map(m => m._id))

  const employees = members.map(u => {
    // 计算该员工使用时长（跳槽后仍保持原值）
    const tenure = daysSinceRegisteredOf(u)
    // 手机号：users.phone_number（仅 developer 端展示，已做鉴权过，可以返回明文
    const userPhone = u.phone_number || ''
    return {
      id: u._id,
      name: u.nickname || '未命名',
      avatar: (u.nickname || '?').charAt(0),
      level: u.level || 1,
      levelBadge: levelBadgeOf(u.level),
      title: u.title || '',
      dept: u.dept || '',
      role: u.role || 'employee',
      points: u.points || 0,
      totalExp: u.total_exp || 0,
      monthExp: Math.round(growthMap[u._id] || 0),
      dormantDays: dormantDaysOf(u),
      lastActiveAt: toISO(lastActiveOf(u)),
      // ============ 【新增】用户个人联系方式 ============
      // 用户个人手机号（明文）：用于跟进时直接拨打/复制
      // 空串表示该用户尚未授权手机号，前端显示"未绑定"标签
      phone: userPhone,
      // 手机号是否已绑定（前端判断是否显示"催绑"角标）
      hasPhone: !!userPhone,
      // 手机号绑定时间（ISO），null 表示未绑定
      phoneBoundAt: u.phone_bound_at ? toISO(u.phone_bound_at) : null,
      // ============ 【新增】用户使用时长（跳槽不变） ============
      // 使用天数：totalDays（显示在表格列，如"已使用 128 天"）
      tenureDays: tenure.totalDays,
      // 年/月/日拆分（前端展示"1 年 2 个月"）
      tenureYears: tenure.years,
      tenureMonths: tenure.months,
      tenureDaysPart: tenure.days,
      // 首次注册 ISO 时间（详情页 hover 提示"加入于 2026-06-01"）
      firstRegisteredAt: tenure.registeredISO
    }
  })
  employees.sort((a, b) => b.dormantDays - a.dormantDays)

  return { code: CODE.OK, data: { org: metrics, employees } }
}

/** 待跟进员工查询（getFollowUpList / getProfile 角标共用） */
async function queryFollowUps (thresholdDays, page, pageSize) {
  const threshold = Number(thresholdDays) || FOLLOW_UP_THRESHOLD_DAYS

  // 【字段投影扩展】加上手机号、绑定时间、首次注册时间，用于跟进列表展示
  const { data: users } = await db.collection('users')
    .field({
      nickname: true, avatar_url: true, level: true, title: true, dept: true,
      org_id: true, role: true,
      last_active_at: true, last_login_at: true, last_sign_in: true, created_at: true,
      phone_number: true,    // 用户个人手机号（仅 developer 角色可见，已做权限校验）
      phone_bound_at: true,  // 绑定时间（用于跟进优先级，先追没绑手机号的）
      first_registered_at: true // 首次注册时间（跳槽不变，用于新老用户分层跟进）
    })
    .limit(1000)
    .get()

  const dormant = users
    .filter(u => u.role !== 'developer')
    .map(u => ({ u, dormantDays: dormantDaysOf(u) }))
    .filter(x => x.dormantDays >= threshold)
    .sort((a, b) => b.dormantDays - a.dormantDays)

  const total = dormant.length
  const start = (page - 1) * pageSize
  const pageItems = dormant.slice(start, start + pageSize)

  // 关联企业名与联系人电话（批量查 orgs 后 join）
  const orgIds = [...new Set(pageItems.map(x => x.u.org_id).filter(Boolean))]
  const orgMap = {}
  if (orgIds.length) {
    const { data: orgs } = await db.collection('organizations')
      .where({ _id: _.in(orgIds) })
      .field({ name: true, contact_phone: true })
      .limit(100)
      .get()
    orgs.forEach(o => { orgMap[o._id] = o })
  }

  const list = pageItems.map(({ u, dormantDays }) => {
    const org = orgMap[u.org_id] || {}
    // 【计算使用时长】跳槽后仍保持原值
    const tenure = daysSinceRegisteredOf(u)
    // 用户个人手机号（可能为空，=未授权）
    const userPhone = u.phone_number || ''
    return {
      userId: u._id,
      name: u.nickname || '未命名',
      avatar: (u.nickname || '?').charAt(0),
      level: u.level || 1,
      levelBadge: levelBadgeOf(u.level),
      title: u.title || '',
      dept: u.dept || '',
      orgId: u.org_id || '',
      orgName: org.name || '未加入企业',
      // 企业联系人电话（原来的字段，保留兼容前端已有逻辑）
      contactPhone: org.contact_phone || '',
      // ============ 【新增】用户个人联系方式 ============
      // 用户自己的手机号（明文）：比企业联系人电话更直接、更准
      // 空串 = 未授权，前端提示"未绑定手机号"
      userPhone: userPhone,
      // 是否绑定个人手机号（用于前端展示图标/按钮禁用状态）
      hasUserPhone: !!userPhone,
      // 绑定时间（ISO），null = 未绑定
      userPhoneBoundAt: u.phone_bound_at ? toISO(u.phone_bound_at) : null,
      dormantDays,
      lastActiveAt: toISO(lastActiveOf(u)),
      // ============ 【新增】使用时长（跳槽不变） ============
      // 已使用天数（展示在卡片，如"已使用 92 天"）
      tenureDays: tenure.totalDays,
      // 年/月/日拆分（用于 tooltip 或详情）
      tenureYears: tenure.years,
      tenureMonths: tenure.months,
      tenureDaysPart: tenure.days,
      // 首次注册时间（ISO）
      firstRegisteredAt: tenure.registeredISO
    }
  })

  return { list, total }
}

/** Tab2 跟进管理 */
async function getFollowUpList (user, input) {
  const page = Math.max(1, Number(input.page) || 1)
  const pageSize = Math.min(100, Math.max(1, Number(input.pageSize) || 50))
  const thresholdDays = Number(input.thresholdDays) || FOLLOW_UP_THRESHOLD_DAYS

  const { list, total } = await queryFollowUps(thresholdDays, page, pageSize)
  return { code: CODE.OK, data: { list, total, page, pageSize } }
}

/** Tab3 板块分析 */
async function getModuleAnalytics (user, input) {
  const days = Math.min(30, Math.max(1, Number(input.days) || ACTIVE_WINDOW_DAYS))
  const startDate = new Date(todayStart().getTime() - (days - 1) * 86400000)
  const startStr = dateStr(startDate)

  const [moduleVisits, funnel, industryDist] = await Promise.all([
    calcModuleVisits(startStr, days),
    calcFunnel(startStr),
    calcIndustryDist()
  ])

  return { code: CODE.OK, data: { moduleVisits, funnel, industryDist, days } }
}

/** 板块日均访问量：aggregate 按 module×date 分组，函数内拼矩阵补零 */
async function calcModuleVisits (startStr, days) {
  let rows = []
  try {
    const res = await db.collection('page_visits')
      .aggregate()
      .match({ date: _.gte(startStr) })
      .group({ _id: { module: '$module', date: '$date' }, count: $.sum(1) })
      .end()
    rows = res.list || []
  } catch (err) {
    console.error('[calcModuleVisits] aggregate error:', err)
    return []
  }

  const byModule = {}
  rows.forEach(r => {
    const m = (r._id && r._id.module) || 'other'
    const d = (r._id && r._id.date) || ''
    if (!byModule[m]) byModule[m] = {}
    byModule[m][d] = (byModule[m][d] || 0) + (Number(r.count) || 0)
  })

  // 日期桶（补零）
  const dateBuckets = []
  for (let i = 0; i < days; i++) {
    dateBuckets.push(dateStr(new Date(todayStart().getTime() - (days - 1 - i) * 86400000)))
  }

  const result = []
  for (const { module, name } of MODULE_ORDER) {
    const perDay = byModule[module]
    if (!perDay) continue // 无数据的板块不返回，前端按固定顺序兜底
    const daily = dateBuckets.map(date => ({ date, count: perDay[date] || 0 }))
    const total = daily.reduce((s, x) => s + x.count, 0)
    result.push({ module, name, total, dailyAvg: Math.round(total / days), daily })
  }
  return result
}

/** 留存漏斗六阶段（spec 7.8）：窗口内 distinct user 数 */
async function calcFunnel (startStr) {
  const countDistinctUsers = async (match) => {
    try {
      const res = await db.collection('page_visits')
        .aggregate()
        .match(match)
        .group({ _id: '$user_id' })
        .end()
      // 排除未识别用户（user_id 为空串）
      return (res.list || []).filter(r => r._id).length
    } catch (err) {
      console.error('[calcFunnel] stage error:', err)
      return 0
    }
  }

  const [
    appOpen,
    homeView,
    taskEnter,
    detailView,
    revisit7d,
    taskClaim
  ] = await Promise.all([
    countDistinctUsers({ date: _.gte(startStr) }),
    countDistinctUsers({ date: _.gte(startStr), page: HOME_PAGE }),
    countDistinctUsers({ date: _.gte(startStr), page: TASK_DETAIL_PAGE }),
    countDistinctUsers({
      date: _.gte(startStr),
      page: TASK_DETAIL_PAGE,
      event: 'dwell',
      dwell_ms: _.gte(DETAIL_DWELL_THRESHOLD_MS)
    }),
    // 7日回访：窗口内访问日期数 ≥ 2，先按 user 聚合出日期集合再过滤
    (async () => {
      try {
        const res = await db.collection('page_visits')
          .aggregate()
          .match({ date: _.gte(startStr) })
          .group({ _id: { user: '$user_id', date: '$date' } })
          .end()
        const daysByUser = {}
        ;(res.list || []).forEach(r => {
          const u = r._id && r._id.user
          if (!u) return
          daysByUser[u] = (daysByUser[u] || 0) + 1
        })
        return Object.values(daysByUser).filter(n => n >= 2).length
      } catch (err) {
        console.error('[calcFunnel] revisit error:', err)
        return 0
      }
    })(),
    // 认领任务：tasks.claimed_at ∈ 窗口 的 distinct claimer_id
    (async () => {
      try {
        const { data: tasks } = await db.collection('tasks')
          .where({ claimed_at: _.gte(new Date(startStr + 'T00:00:00')) })
          .field({ claimer_id: true })
          .limit(1000)
          .get()
        return new Set(tasks.map(t => t.claimer_id).filter(Boolean)).size
      } catch (err) {
        console.error('[calcFunnel] claim error:', err)
        return 0
      }
    })()
  ])

  const stages = [
    { key: 'app_open', name: '打开 App', count: appOpen },
    { key: 'home_view', name: '浏览首页', count: homeView },
    { key: 'task_enter', name: '进入任务', count: taskEnter },
    { key: 'detail_view', name: '查看详情', count: detailView },
    { key: 'task_claim', name: '认领任务', count: taskClaim },
    { key: 'revisit_7d', name: '7日回访', count: revisit7d }
  ]
  const base = appOpen || 0
  return stages.map(s => ({
    ...s,
    rate: base > 0 ? +(s.count / base).toFixed(2) : 0
  }))
}

/** 行业分布 */
async function calcIndustryDist () {
  const { data: orgs } = await db.collection('organizations')
    .where({ status: _.neq('deleted') })
    .field({ industry: true })
    .limit(100)
    .get()
  const counter = {}
  orgs.forEach(o => {
    const k = o.industry || 'other'
    counter[k] = (counter[k] || 0) + 1
  })
  return Object.keys(INDUSTRY_NAMES)
    .filter(k => counter[k])
    .map(k => ({ industry: k, name: INDUSTRY_NAMES[k], count: counter[k] }))
}
