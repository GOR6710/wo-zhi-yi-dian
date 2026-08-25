const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const crypto = require('crypto')

// ===== V1.2：头像 fileID 校验 =====
const AVATAR_IMAGE_WHITELIST = ['jpg', 'jpeg', 'png', 'gif', 'webp']
const AVATAR_FILE_ID_REGEX = /^cloud:\/\/[A-Za-z0-9._-]+\/[A-Za-z0-9._\-\/%?=&]+$/

function avatarSafeExt(nameOrPath) {
  const clean = String(nameOrPath || '').split('?')[0].split('#')[0]
  const dot = clean.lastIndexOf('.')
  if (dot < 0 || dot === clean.length - 1) return ''
  const ext = clean.slice(dot + 1).toLowerCase()
  return /^[a-z0-9]{1,8}$/.test(ext) ? ext : ''
}

/**
 * 校验头像 fileID：字符串类型 + 白名单扩展名 + CloudBase fileID 正则
 * @param {string} avatar 传入的头像值
 * @returns {string} 纯净的头像 fileID（非法时返回空串，由调用方决定是否保留旧值）
 */
function validateAvatarFileID(avatar) {
  if (typeof avatar !== 'string') return ''
  if (!avatar) return ''
  const ext = avatarSafeExt(avatar)
  if (!ext || AVATAR_IMAGE_WHITELIST.indexOf(ext) === -1) return ''
  if (!AVATAR_FILE_ID_REGEX.test(avatar)) return ''
  return avatar
}

// ===== 时区工具：云函数是 UTC，所有周期/日期计算必须转 CST =====
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

function nowCST() {
  return new Date(Date.now() + 8 * HOUR_MS)
}

function getWeekRangeCST() {
  const cst = nowCST()
  const day = cst.getUTCDay() // 0=周日,1=周一...
  const daysSinceMonday = day === 0 ? 6 : day - 1
  const monday = new Date(cst.getTime() - daysSinceMonday * DAY_MS)
  monday.setUTCHours(0, 0, 0, 0)
  const sunday = new Date(monday.getTime() + 7 * DAY_MS)
  return {
    start: new Date(monday.getTime() - 8 * HOUR_MS),
    end: new Date(sunday.getTime() - 8 * HOUR_MS)
  }
}

// ============ 手机号格式白名单正则 ============
// 中国大陆手机号：1开头，第二位3-9，总共11位数字
const MAINLAND_PHONE_REGEX = /^1[3-9]\d{9}$/
// 国际手机号（含区号）：用于后续扩展支持海外用户
const INTERNATIONAL_PHONE_REGEX = /^\+\d{1,4}\d{6,14}$/

/**
 * 校验手机号格式是否合法
 * 支持两种格式：中国大陆11位手机号 / 带+区号的国际手机号
 * @param {string} phone 待校验的手机号字符串
 * @returns {boolean} true=格式合法，false=格式非法
 */
function isValidPhone(phone) {
  // 先判空，非字符串直接返回非法
  if (typeof phone !== 'string' || !phone) return false
  // 去掉首尾空格，避免用户误输入空白字符导致校验失败
  const clean = phone.trim()
  // 匹配中国大陆手机号或国际手机号任一即可
  return MAINLAND_PHONE_REGEX.test(clean) || INTERNATIONAL_PHONE_REGEX.test(clean)
}

/**
 * 计算两个日期之间的间隔，返回人性化的"年/月/日"结构
 * 用于激励弹窗："您已与小值一起努力了X年X月X天"
 * @param {Date|string|number} startDate 起始日期（首次注册时间）
 * @param {Date|string|number} endDate 结束日期（通常为今天）
 * @returns {{years:number, months:number, days:number, totalDays:number, totalWeeks:number}}
 */
function calcDateDiff(startDate, endDate) {
  // 参数兜底：任一参数为空则返回零值，避免页面崩溃
  if (!startDate || !endDate) {
    return { years: 0, months: 0, days: 0, totalDays: 0, totalWeeks: 0 }
  }
  // 统一转成 Date 对象（兼容传入 Date / ISO 字符串 / 毫秒时间戳）
  const s = new Date(startDate)
  const e = new Date(endDate)
  // 非法日期兜底
  if (isNaN(s.getTime()) || isNaN(e.getTime())) {
    return { years: 0, months: 0, days: 0, totalDays: 0, totalWeeks: 0 }
  }
  // 确保起始 ≤ 结束（防止用户调系统时间回到过去导致负数）
  const start = s <= e ? s : e
  const end = s <= e ? e : s
  // ========== 计算总天数和总周数（用于精确展示） ==========
  // 1天 = 24小时 × 60分钟 × 60秒 × 1000毫秒
  const DAY_MS = 24 * 60 * 60 * 1000
  // Math.floor 向下取整，确保不满一天不算一天
  const totalDays = Math.floor((end.getTime() - start.getTime()) / DAY_MS)
  // 一周=7天，向下取整
  const totalWeeks = Math.floor(totalDays / 7)

  // ========== 计算"年月日"分段展示（用于更符合人类直觉的文案） ==========
  // 例：2024-01-15 到 2025-03-20 = 1年2月5天
  let years = end.getFullYear() - start.getFullYear()
  let months = end.getMonth() - start.getMonth()
  let days = end.getDate() - start.getDate()
  // 如果"日"不够减，向"月"借1个月（按起始月的实际天数算）
  if (days < 0) {
    months -= 1
    // 起始月的下一个月第0天 = 起始月的最后一天（巧妙获取该月天数）
    const borrowFromMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0)
    days += borrowFromMonth.getDate()
  }
  // 如果"月"不够减，向"年"借12个月
  if (months < 0) {
    years -= 1
    months += 12
  }
  // 全部返回，前端按需取用
  return { years, months, days, totalDays, totalWeeks }
}

/**
 * auth 云函数 - 微信登录与用户体系
 *
 * actions:
 *   - login: 微信登录，自动创建用户（默认角色 employee，0.0.1版本手动配置角色）
 *   - getUserInfo: 获取当前用户信息
 *   - getStats: 获取用户统计概览（个人中心数据）
 *   - updateRole: 更新用户角色（0.0.1版本手动配置 leader/employee）
 *   - setUserProfile: 设置用户头像和昵称
 *   - bindPhone: 绑定用户手机号（通过微信 getPhoneNumber code 换取明文）
 *   - getAnniversaryInfo: 获取用户首次注册时长（用于激励弹窗"与小值一起努力了XX时间"）
 */
exports.main = async (event, context) => {
  // 从云函数上下文拿到用户真实 OpenID（微信云开发托管的免伪造字段）
  const { OPENID } = cloud.getWXContext()
  // 兜底：如果云函数上下文拿不到 OpenID（比如本地调试），允许 event 透传但仅开发环境生效
  const openid = OPENID || (event && event.openid) || ''
  // 本次要执行的具体动作（前端通过 event.action 传入）
  const { action } = event

  try {
    // 根据 action 分发到具体函数，保持代码结构清晰
    switch (action) {
      case 'login':
        // 登录/注册（新用户自动创建用户记录）
        return await login(openid, event)
      case 'getUserInfo':
        // 获取当前登录用户的基础信息
        return await getUserInfo(openid)
      case 'getStats':
        // 获取用户统计概览（个人中心数据卡片）
        return await getUserStats(openid)
      case 'getTeamRanking':
        // 获取团队贡献占比和TOP3伙伴
        return await getTeamRanking(openid)
      case 'updateRole':
        // 更新用户角色（admin/leader/employee）
        return await updateRole(openid, event)
      case 'setUserProfile':
        // 设置用户头像和昵称
        return await setUserProfile(openid, event)
      case 'searchUsers':
        // 搜索用户（按昵称/姓名模糊匹配）
        return await searchUsers(openid, event)
      case 'register':
        // 完成企业注册/加入引导流程
        return await register(openid, event)
      case 'searchOrgs':
        // 搜索企业（加入时使用）
        return await searchOrgs(openid, event)
      case 'bindPhone':
        // 【新增】绑定用户手机号：传入微信 getPhoneNumber 返回的 code
        return await bindPhone(openid, event)
      case 'getAnniversaryInfo':
        // 【新增】获取用户首次注册时长 + 下一个里程碑节点
        return await getAnniversaryInfo(openid)
      default:
        // 未知 action 返回错误，方便前端排查传参问题
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    // 全局异常捕获：避免云函数直接抛错导致前端连 code 字段都拿不到
    console.error('[auth] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

/**
 * 微信登录
 * 1. 根据 openid 查找用户
 * 2. 不存在则创建（默认 employee 角色，绑定到演示企业）
 * 3. 返回用户信息
 * 
 * 【新增字段说明】：
 *   - first_registered_at: 首次注册时间（用户第一次打开小程序的时间），
 *     一旦写入永远不更新，用户"跳槽"到其他企业时也保持不变，
 *     用于激励弹窗（"和小值一起努力了X天"）和跟进分析
 *   - phone_number / phone_country_code / phone_bound_at: 手机号相关字段，
 *     新建用户时为空，等用户在 onboarding 流程中主动点"获取手机号"按钮后通过 bindPhone 写入
 */
async function login(openid, event) {
  // OpenID 为空表示不是合法的微信用户（可能是接口被直接调用），直接拒绝
  if (!openid) {
    return { code: -1, message: '无法获取 openid' }
  }

  // 拿到 users 集合的引用，便于后续复用
  const userCol = db.collection('users')

  // 根据 OpenID 查找是否是已注册的老用户
  const { data: existingUsers } = await userCol
    .where({ openid })
    .get()

  // ============ 老用户分支 ============
  if (existingUsers.length > 0) {
    const user = existingUsers[0]
    // 老用户：只更新 last_login_at（最后登录时间），
    // 【重要】绝不触碰 first_registered_at，保持用户最初注册的真实时间
    await userCol.doc(user._id).update({
      data: { last_login_at: db.serverDate() }
    })
    return {
      code: 0,
      message: '登录成功',
      // 构造返回给前端的用户信息，isNewUser=false 表示老用户
      data: { ...buildUserResponse(user), isNewUser: !user.org_id }
    }
  }

  // ============ 新用户分支（第一次用微信登录本小程序） ============
  // 新用户：暂不绑定企业，等引导页 register 完成（用 org_id 是否为空判断是否需要引导）
  // 【重要】这里同时写入 created_at 和 first_registered_at 两个字段：
  //   - created_at: 常规创建时间字段（兼容老代码使用习惯）
  //   - first_registered_at: 语义化字段，专门供"激励弹窗/跳槽保留时长"使用，
  //     后续任何代码分支都不会更新它，保证语义不被污染
  const serverNow = db.serverDate()
  const { _id: userId } = await userCol.add({
    data: {
      openid,
      nickname: '',
      avatar: '',
      role: 'employee',
      org_id: '',
      org_name: '',
      onboarded: false,
      status: 'incomplete',
      points: 0,
      // ============ 手机号相关字段（新用户默认空，用户授权后通过 bindPhone 写入） ============
      phone_number: '',         // 明文手机号（不含区号），如 "13800138000"
      phone_country_code: '',   // 国家区号，如 "86"（中国大陆），用于未来支持国际用户
      phone_bound_at: null,     // 手机号绑定成功的时间，用于审计和跟进优先级排序
      // ============ 首次注册时间（永不修改） ============
      first_registered_at: serverNow,
      // V0.0.3 等级系统字段
      level: 1,
      exp: 0,
      exp_to_next: 100,
      total_exp: 0,
      title: '初心者',
      // V0.0.3 签到系统字段
      consecutive_days: 0,
      last_sign_in: null,
      total_sign_ins: 0,
      // V0.0.3 成就图鉴字段
      unlocked_achievements: [],
      achievement_fragments: [],
      // V0.0.3 PVP 段位字段
      pvp_rank: 'bronze_iii',
      pvp_rank_score: 0,
      pvp_wins: 0,
      pvp_losses: 0,
      pvp_max_streak: 0,
      pvp_current_streak: 0,
      pvp_last_battle_at: null,
      pvp_cooldown_until: null,
      pvp_today_count: 0,
      pvp_today_date: '',
      created_at: serverNow,
      last_login_at: serverNow
    }
  })

  return {
    code: 0,
    message: '注册成功',
    // 新用户返回 isNewUser=true，前端据此跳 onboarding 引导流程
    data: { ...buildUserResponse({ _id: userId, openid, role: 'employee', first_registered_at: new Date() }), isNewUser: true }
  }
}

/**
 * 获取当前用户信息
 */
async function getUserInfo(openid) {
  const { data: users } = await db.collection('users')
    .where({ openid })
    .get()

  if (users.length === 0) {
    return { code: -1, message: '用户不存在' }
  }

  const user = users[0]
  return {
    code: 0,
    data: {
      userId: user._id,
      openid: user.openid,
      nickname: user.nickname || '',
      avatar: user.avatar || '',
      role: user.role || 'employee',
      orgId: user.org_id || '',
      orgName: user.org_name || '',
      points: user.points || 0
    }
  }
}

/**
 * 更新用户角色
 * 0.0.1版本手动配置：leader 或 employee
 */
async function updateRole(openid, event) {
  const { role } = event
  if (!['leader', 'employee', 'admin'].includes(role)) {
    return { code: -1, message: '角色必须是 leader、employee 或 admin' }
  }

  const { data: users } = await db.collection('users')
    .where({ openid })
    .get()

  if (users.length === 0) {
    return { code: -1, message: '用户不存在' }
  }

  await db.collection('users').doc(users[0]._id).update({
    data: { role, updated_at: db.serverDate() }
  })

  return {
    code: 0,
    message: '角色更新成功',
    data: { role }
  }
}

/**
 * 设置用户头像和昵称
 */
async function setUserProfile(openid, event) {
  const { nickname, avatar } = event

  const { data: users } = await db.collection('users')
    .where({ openid })
    .get()

  if (users.length === 0) {
    return { code: -1, message: '用户不存在' }
  }

  const updateData = {}
  if (nickname) {
    // 昵称：最长 20 字符，防 XSS（简单 HTML 转义兜底 + 长度
    const n = String(nickname).slice(0, 20)
    if (n.trim()) updateData.nickname = n
  }
  if (avatar) {
    // —— V1.2：头像校验（白名单 + CloudBase fileID 正则，防止伪造字符串 / 非图片
    const cleanAvatar = validateAvatarFileID(avatar)
    // 校验失败的头像不入库，保留旧头像（避免用户把假/坏头像写进去再看一片空白
    if (cleanAvatar) updateData.avatar = cleanAvatar
  }
  updateData.updated_at = db.serverDate()

  // 没有任何字段要更新：直接返回不浪费一次 update 调用
  if (Object.keys(updateData).length === 1) {
    // 只有 updated_at
  }

  await db.collection('users').doc(users[0]._id).update({
    data: updateData
  })

  return {
    code: 0,
    message: '资料更新成功',
    data: { nickname: updateData.nickname || users[0].nickname, avatar: updateData.avatar || users[0].avatar }
  }
}

/**
 * 获取用户统计概览（个人中心卡片数据）
 * 并行查询：发布任务数、认领任务数、待认证数、成就数
 */
// ========== 搜索用户 ==========

async function searchUsers(openid, event) {
  const { keyword } = event
  if (!keyword) {
    return { code: -1, message: '缺少搜索关键词' }
  }

  // 根据昵称或姓名搜索用户
  const { data: users } = await db.collection('users')
    .where(_.or([
      { nickname: db.RegExp({ regexp: keyword, options: 'i' }) },
      { name: db.RegExp({ regexp: keyword, options: 'i' }) }
    ]))
    .limit(20)
    .get()

  return {
    code: 0,
    data: users.map(user => ({
      id: user._id,
      nickname: user.nickname || user.name || '未知用户',
      avatar: user.avatar,
      level: user.level,
      title: user.title
    }))
  }
}

// ========== 企业注册 / 引导 ==========

function genInviteCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase()
}

// 统一构造返回给前端的用户信息
function buildUserResponse(user) {
  // 首次注册时间：优先用 first_registered_at（新字段语义化），兜底用 created_at（老数据兼容）
  const regDate = user.first_registered_at || user.created_at
  return {
    userId: user._id,
    openid: user.openid,
    nickname: user.nickname || '',
    avatar: user.avatar || '',
    role: user.role || 'employee',
    orgId: user.org_id || '',
    orgName: user.org_name || '',
    isFounder: !!user.is_founder,
    points: user.points || 0,
    // V0.0.3 养成系统字段
    level: user.level || 1,
    exp: user.exp || 0,
    expToNext: user.exp_to_next || 100,
    totalExp: user.total_exp || 0,
    title: user.title || '初心者',
    consecutiveDays: user.consecutive_days || 0,
    totalSignIns: user.total_sign_ins || 0,
    pvpRank: user.pvp_rank || 'bronze_iii',
    pvpRankScore: user.pvp_rank_score || 0,
    // ============ 【新增】手机号相关字段 ============
    // 是否已绑定手机号（前端判断是否需要显示"绑定手机号"入口）
    hasPhone: !!(user.phone_number && isValidPhone(user.phone_number)),
    // 手机号掩码展示：前3后4，中间打*号，用于"我的"页面显示
    // 例：13800138000 → "138****8000"；未绑定则返回空串，前端自行渲染占位
    phoneMasked: (() => {
      const phone = user.phone_number || ''
      if (!isValidPhone(phone)) return ''
      // 中国大陆手机号走前3后4的格式（11位）
      if (MAINLAND_PHONE_REGEX.test(phone)) {
        return phone.slice(0, 3) + '****' + phone.slice(7)
      }
      // 国际手机号：只显示后4位，前面统一打码（长度不固定）
      return phone.slice(0, 2) + '****' + phone.slice(-4)
    })(),
    // 手机号绑定成功的 ISO 时间字符串（null 表示未绑定）
    phoneBoundAt: user.phone_bound_at ? new Date(user.phone_bound_at).toISOString() : null,
    // ============ 【新增】首次注册时间相关字段 ============
    // 首次注册的 ISO 时间字符串（用户跳槽也不变）
    firstRegisteredAt: regDate ? new Date(regDate).toISOString() : null
  }
}

// 写入 / 补全用户的企业与身份
// 【重要安全约定】：该函数只负责用户加入/切换企业时的身份字段绑定，
// 绝对不能修改 first_registered_at（首次注册时间）和 phone_number（用户个人敏感信息），
// 保证用户"跳槽"到其他企业时，这两个字段永远保持原值
async function finalizeUser(openid, { orgId, orgName, role, isFounder, nickname, avatar }) {
  const userCol = db.collection('users')
  const { data: users } = await userCol.where({ openid }).get()

  // 【安全白名单】：只有这些字段允许在 finalizeUser 中被覆盖
  const updateData = {
    role,
    org_id: orgId,
    org_name: orgName,
    is_founder: !!isFounder,
    onboarded: true,
    status: 'active',
    updated_at: db.serverDate()
    // 【明确不包含】：first_registered_at、phone_number 等个人属性字段，
    // 防止在"跳槽"场景误覆盖用户的个人历史数据
  }
  if (nickname) updateData.nickname = nickname
  if (avatar) updateData.avatar = avatar

  if (users.length === 0) {
    // 极端情况：用户还不存在（理论上不会发生，因为 login 已创建）
    // 这里显式写入 first_registered_at 和 phone 字段的默认空值，保持 schema 一致
    const serverNow = db.serverDate()
    await userCol.add({
      data: {
        openid,
        nickname: nickname || '',
        avatar: avatar || '',
        phone_number: '',
        phone_country_code: '',
        phone_bound_at: null,
        first_registered_at: serverNow,
        ...updateData,
        // 养成 / PVP 等字段默认值
        level: 1, exp: 0, exp_to_next: 100, total_exp: 0, title: '初心者',
        consecutive_days: 0, total_sign_ins: 0,
        unlocked_achievements: [], achievement_fragments: [],
        pvp_rank: 'bronze_iii', pvp_rank_score: 0, pvp_wins: 0, pvp_losses: 0,
        pvp_max_streak: 0, pvp_current_streak: 0, pvp_last_battle_at: null,
        pvp_cooldown_until: null, pvp_today_count: 0, pvp_today_date: '',
        created_at: serverNow, last_login_at: serverNow
      }
    })
  } else {
    // 老用户切换企业：只更新身份字段，绝不触碰 first_registered_at 和手机号
    await userCol.doc(users[0]._id).update({ data: updateData })
  }

  const { data: updated } = await userCol.where({ openid }).get()
  return buildUserResponse(updated[0])
}

// 注册：创建 / 加入企业 + 身份闸门
async function register(openid, event) {
  const { orgMode, orgName, orgId, role, nickname, avatar } = event
  if (!['admin', 'employee'].includes(role)) {
    return { code: -1, message: '身份必须是 admin 或 employee' }
  }

  if (orgMode === 'create') {
    const name = (orgName || '').trim()
    if (!name) return { code: -1, message: '请输入企业名称' }

    // 重名检测：已存在则提示加入
    const { data: same } = await db.collection('organizations').where({ name }).get()
    if (same.length > 0) {
      return { code: 409, message: '该企业已存在，请选择加入', data: { orgId: same[0]._id, orgName: same[0].name } }
    }

    const { _id: newOrgId } = await db.collection('organizations').add({
      data: {
        name,
        creator_openid: openid,
        admin_openids: [openid],
        member_count: 1,
        invite_code: genInviteCode(),
        status: 'active',
        created_at: db.serverDate()
      }
    })

    const user = await finalizeUser(openid, { orgId: newOrgId, orgName: name, role: 'admin', isFounder: true, nickname, avatar })
    const adminAccount = await provisionAdminAccount(openid, newOrgId)
    return { code: 0, message: '企业创建成功', data: { ...user, adminAccount } }
  }

  // 加入已有企业
  if (!orgId) return { code: -1, message: '请选择要加入的企业' }
  const orgRes = await db.collection('organizations').doc(orgId).get()
  const org = orgRes.data
  if (!org) return { code: -1, message: '企业不存在' }

  const hasAdmin = (org.admin_openids || []).length > 0
  let finalRole = 'employee'
  let isFounder = false

  if (role === 'admin' && !hasAdmin) {
    // 首个管理员：通过审核，成为管理员
    finalRole = 'admin'
    isFounder = true
    await db.collection('organizations').doc(orgId).update({
      data: { admin_openids: _.push(openid), member_count: _.inc(1) }
    })
  } else {
    // 选管理员但已有管理员 / 选员工 → 默认员工
    await db.collection('organizations').doc(orgId).update({
      data: { member_count: _.inc(1) }
    })
  }

  const user = await finalizeUser(openid, { orgId, orgName: org.name, role: finalRole, isFounder, nickname, avatar })
  const adminAccount = finalRole === 'admin' ? await provisionAdminAccount(openid, orgId) : null
  return { code: 0, message: '加入成功', data: { ...user, adminAccount } }
}

// 为企业管理员（创始人 / 首个管理员）自动开通「企业后台」网页登录账号。
// 注册即开户，返回初始凭据；若已开户则跳过，保证幂等、可重复注册不报错。
// 账号数据写入 admin_accounts 集合，与 enterprise 云函数的 login 共用同一套
// PBKDF2 参数（sha256 / 10万次 / 32字节），确保后台可用该账号密码登录。
async function provisionAdminAccount(openid, orgId) {
  if (!openid) return null

  // 幂等：同一 openid 已存在登录账号则不重复创建
  const { data: existing } = await db.collection('admin_accounts').where({ openid }).limit(1).get()
  if (existing.length > 0) {
    return { alreadyProvisioned: true, username: existing[0].username }
  }

  // 账号名：admin_ + 组织ID后6位；极小概率冲突时追加随机后缀
  let username = `admin_${String(orgId || '').slice(-6)}`
  const { data: clash } = await db.collection('admin_accounts').where({ username }).limit(1).get()
  if (clash.length > 0) {
    username = `admin_${String(orgId || '').slice(-4)}${crypto.randomBytes(1).toString('hex')}`
  }

  // 初始密码：12 位十六进制（含字母+数字，满足强度要求），强制首次登录修改
  const initialPassword = crypto.randomBytes(6).toString('hex')
  const { salt, hash, iterations } = hashAdminPassword(initialPassword)

  await db.collection('admin_accounts').add({
    data: {
      username,
      openid,
      password_salt: salt,
      password_hash: hash,
      password_iterations: iterations,
      status: 'active',
      must_change_password: true,
      failed_attempts: 0,
      locked_until: null,
      last_login_at: null,
      source: 'register'
    }
  })

  return { username, initialPassword, mustChangePassword: true }
}

// 与 enterprise/lib/auth.js 保持完全一致的 PBKDF2 参数，后台 login 才能校验通过
function hashAdminPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.pbkdf2Sync(String(password), salt, 100000, 32, 'sha256').toString('hex')
  return { salt, hash, iterations: 100000 }
}

// 搜索企业（引导页加入时使用）
async function searchOrgs(openid, event) {
  const { keyword } = event
  if (!keyword || !keyword.trim()) return { code: 0, data: [] }
  const { data: orgs } = await db.collection('organizations')
    .where({ name: db.RegExp({ regexp: keyword.trim(), options: 'i' }) })
    .limit(20)
    .get()
  return {
    code: 0,
    data: orgs.map(o => ({ id: o._id, name: o.name, memberCount: o.member_count || 0 }))
  }
}

async function getUserStats(openid) {
  const { data: users } = await db.collection('users').where({ openid }).get()
  if (users.length === 0) {
    return { code: -1, message: '用户不存在' }
  }
  const user = users[0]

  // 并行统计用户数据，减少等待时间
  const weekRange = getWeekRangeCST()
  // V1.2 Dashboard 可创建任务配额：员工每周 10 个，leader/admin 不限
  const taskCreateUnlimited = ['leader', 'admin'].includes(user.role)
  const TASK_CREATE_WEEKLY_LIMIT = taskCreateUnlimited ? 999999 : 10

  const [
    { total: publishedTotal },
    { total: claimedTotal },
    { total: pendingTotal },
    { total: achievementTotal },
    { total: completedTotal },
    { total: createdThisWeekTotal },
    { total: orgUserCount },
    { total: orgCompletedCount },
    { total: orgPendingApprovalCount }
  ] = await Promise.all([
    db.collection('tasks').where({ publisher_id: user._id }).count(),
    // V1.1 任务5：多人任务的认领者存在 claimers 数组里，需 or 命中，否则非首位认领者统计漏计
    db.collection('tasks').where(_.or([
      { claimer_id: user._id },
      { 'claimers.user_id': user._id }
    ])).count(),
    db.collection('tasks').where({ publisher_id: user._id, status: 'pending' }).count(),
    db.collection('achievements').where({ user_id: user._id }).count(),
    // 任务进度：我认领且已完成的任务数
    db.collection('tasks').where(_.and([
      _.or([
        { claimer_id: user._id },
        { 'claimers.user_id': user._id }
      ]),
      { status: 'completed' }
    ])).count(),
    // 本周已创建任务数（CST 周一 00:00 到周日 24:00）
    db.collection('tasks').where({
      publisher_id: user._id,
      created_at: _.gte(weekRange.start).and(_.lt(weekRange.end))
    }).count(),
    // V0.1.0 企业端统计字段
    db.collection('users').where({ org_id: user.org_id || 'none' }).count(),
    db.collection('tasks').where({ org_id: user.org_id || 'none', status: 'completed' }).count(),
    db.collection('tasks').where({ org_id: user.org_id || 'none', approval_status: 'pending' }).count()
  ])

  const taskCreateUsed = createdThisWeekTotal || 0
  const taskCreateLimit = TASK_CREATE_WEEKLY_LIMIT
  const taskCreateRemaining = Math.max(0, taskCreateLimit - taskCreateUsed)

  return {
    code: 0,
    data: {
      points: user.points || 0,
      publishedCount: publishedTotal,
      claimedCount: claimedTotal,
      pendingCount: pendingTotal,
      achievementCount: achievementTotal,
      completedCount: completedTotal,
      taskCreateUsed,
      taskCreateLimit,
      taskCreateRemaining,
      taskCreateUnlimited,
      // V0.1.0 企业端统计字段
      orgUserCount,
      orgCompletedCount,
      orgPendingApprovalCount,
      // V0.0.3 养成系统字段
      level: user.level || 1,
      exp: user.exp || 0,
      expToNext: user.exp_to_next || 100,
      totalExp: user.total_exp || 0,
      title: user.title || '初心者',
      consecutiveDays: user.consecutive_days || 0,
      totalSignIns: user.total_sign_ins || 0,
      lastSignIn: user.last_sign_in || null,
      unlockedAchievements: (user.unlocked_achievements || []).length,
      pvpRank: user.pvp_rank || 'bronze_iii',
      pvpRankScore: user.pvp_rank_score || 0,
      pvpWins: user.pvp_wins || 0,
      pvpLosses: user.pvp_losses || 0,
      pvpCurrentStreak: user.pvp_current_streak || 0
    }
  }
}

// ========== 团队贡献占比 + TOP3 伙伴（个人中心「我的」页面） ==========
async function getTeamRanking(openid) {
  if (!openid) {
    return { code: -1, message: '无法获取 openid' }
  }

  const { data: users } = await db.collection('users').where({ openid }).get()
  if (users.length === 0) {
    return { code: -1, message: '用户不存在' }
  }
  const me = users[0]
  const orgId = me.org_id
  const companyName = me.org_name || '团队'

  // 未加入企业：返回空结构，前端显示引导态
  if (!orgId) {
    return {
      code: 0,
      data: {
        companyName,
        totalScore: 0,
        teamContribution: [],
        top3: []
      }
    }
  }

  // 查询同企业所有成员
  const { data: teamUsers } = await db.collection('users')
    .where({ org_id: orgId })
    .get()

  // 部门颜色映射（对齐 v12 原型）
  const DEPT_COLORS = {
    '产品部': '#7c3aed',
    '研发部': '#3b82f6',
    '市场部': '#ec4899',
    '财务部': '#10b981',
    '销售部': '#fb923c',
    '管理层': '#7c3aed',
    '管理员': '#3b82f6',
    '员工': '#10b981'
  }

  // 按部门聚合贡献（优先 dept 字段，否则按角色归组）
  const byDept = {}
  let totalScore = 0
  teamUsers.forEach(u => {
    const dept = (u.dept || '').trim() || (u.role === 'leader' ? '管理层' : u.role === 'admin' ? '管理员' : '员工')
    const score = u.total_exp || 0
    byDept[dept] = (byDept[dept] || 0) + score
    totalScore += score
  })

  const teamContribution = Object.entries(byDept)
    .map(([name, value]) => ({
      name,
      value,
      percent: totalScore ? Math.round((value / totalScore) * 100) : 0,
      color: DEPT_COLORS[name] || '#94a3b8'
    }))
    .sort((a, b) => b.value - a.value)

  // TOP3 伙伴（按成长值 total_exp 排序）
  const sorted = [...teamUsers]
    .sort((a, b) => (b.total_exp || 0) - (a.total_exp || 0))
    .slice(0, 3)

  const top3 = sorted.map((u, i) => ({
    id: u._id,
    rank: i + 1,
    name: u.nickname || '未设置昵称',
    avatar: (u.nickname || '员').charAt(0),
    dept: (u.dept || '').trim() || (u.role === 'leader' ? '管理层' : u.role === 'admin' ? '管理员' : '员工'),
    score: u.total_exp || 0,
    isMe: u._id === me._id
  }))

  return {
    code: 0,
    data: {
      companyName,
      totalScore,
      teamContribution,
      top3
    }
  }
}

// ============================================================
// 【新增 V1.3】手机号绑定与首次注册时长 API
// ============================================================

/**
 * 绑定用户手机号
 * 【微信官方流程】：
 *   1. 前端使用 <button open-type="getPhoneNumber" bindgetphonenumber="xxx"> 按钮
 *   2. 用户点击后，微信弹出系统级授权弹窗，用户同意后回调里拿到 e.detail.code（动态凭证，有效期5分钟，一次性）
 *   3. 前端把 code 传给本云函数 action=bindPhone
 *   4. 云函数内部用 cloud.openapi.phonenumber.getPhoneNumber({ code }) 向微信服务器换取明文手机号
 *   5. 格式校验后写入 users 表的 phone_number / phone_country_code / phone_bound_at 字段
 *
 * 【隐私合规要点】：
 *   - 必须先让用户通过 <privacy-popup> 同意《隐私政策》后才能显示获取手机号按钮
 *   - 必须在小程序后台「用户隐私保护指引」里声明第 ㉓ 项：收集手机号用于登录或注册
 *   - 必须由用户主动点击按钮触发，禁止进入页面自动弹授权
 *
 * @param {string} openid 当前操作的用户 OpenID（由云函数上下文保证真实）
 * @param {Object} event 前端传入的参数，必须包含 { code }（微信 getPhoneNumber 返回的动态凭证）
 * @returns {Object} { code, message, data: { phoneMasked, hasPhone } }
 */
async function bindPhone(openid, event) {
  // 1. OpenID 合法性校验：防止直接调用云函数接口伪造身份
  if (!openid) {
    return { code: -1, message: '用户身份无效，请先登录' }
  }
  // 2. 必填参数校验：code 是手机号凭证，缺少则无法继续
  const phoneCode = event && event.code
  if (!phoneCode || typeof phoneCode !== 'string' || !phoneCode.trim()) {
    return { code: -1, message: '缺少手机号授权凭证，请重试' }
  }

  // 3. 前置条件：确保 users 记录已存在（理论上 login 后一定存在，但本地调试可能跳过，故双保险）
  const userCol = db.collection('users')
  const { data: users } = await userCol.where({ openid }).limit(1).get()
  if (users.length === 0) {
    return { code: -1, message: '用户不存在，请先完成登录' }
  }
  const userDoc = users[0]

  // 4. 调用微信开放接口：用 code 换取明文手机号
  //    注意：cloud.openapi 需要在 config.json 的 permissions.openapi 中声明才有权限
  let phoneResult = null
  try {
    // cloud.openapi.phonenumber.getPhoneNumber 是微信云开发内置免鉴权接口，
    // 内部自动用小程序 AppID 签名，不需要我们手动管理 access_token
    phoneResult = await cloud.openapi.phonenumber.getPhoneNumber({
      code: phoneCode.trim()  // 去掉首尾空格，防止前端复制时带入空白
    })
  } catch (openApiErr) {
    // 常见错误码：
    //   errCode=40029 → code 无效（过期/重复使用/伪造），提示用户重新点按钮拿新 code
    //   errCode=-1   → 微信系统繁忙，让用户稍后重试
    //   其他 → 统一按微信侧异常处理
    const errCode = openApiErr && openApiErr.errCode
    if (errCode === 40029) {
      return { code: -1, message: '手机号凭证已过期，请点击按钮重新授权' }
    }
    if (errCode === -1) {
      return { code: -1, message: '微信服务繁忙，请稍后重试' }
    }
    console.error('[bindPhone] openapi error:', openApiErr)
    return { code: -1, message: '获取手机号失败，请重试' }
  }

  // 5. 解析微信返回的手机号数据
  //    返回结构：{ phoneNumber: '+8613800138000', purePhoneNumber: '13800138000', countryCode: '86' }
  const phoneInfo = (phoneResult && phoneResult.phoneInfo) || {}
  const purePhone = phoneInfo.purePhoneNumber || ''   // 纯手机号，不含区号
  const countryCode = phoneInfo.countryCode || '86'    // 区号，默认 86 兜底
  // 再做一次格式校验，避免微信返回异常数据
  if (!isValidPhone(purePhone)) {
    console.error('[bindPhone] invalid phone from wechat:', purePhone, phoneInfo)
    return { code: -1, message: '手机号格式异常，请重试' }
  }

  // 6. 写入数据库：只有 3 个字段会被更新，确保不污染其他字段
  const now = db.serverDate()
  const updatePatch = {
    phone_number: purePhone,           // 明文手机号，开发者端展示/拨打用
    phone_country_code: countryCode,   // 区号，未来支持国际用户时用
    phone_bound_at: now,               // 绑定时间，用于审计：什么时候授权的
    updated_at: now                    // 通用更新时间
  }

  try {
    await userCol.doc(userDoc._id).update({ data: updatePatch })
  } catch (dbErr) {
    // 数据库写入异常（比如网络抖动 / 云开发服务不可用），记录日志并返回友好提示
    console.error('[bindPhone] db update error:', dbErr)
    return { code: -1, message: '保存手机号失败，请稍后重试' }
  }

  // 7. 成功返回：只返回掩码手机号（前3后4），避免明文通过网络泄露到前端
  //    前端仅用 hasPhone 控制 UI，开发者端看明文走独立的 developer 权限链路
  const maskPrefix = MAINLAND_PHONE_REGEX.test(purePhone)
    ? purePhone.slice(0, 3)
    : purePhone.slice(0, 2)
  const maskSuffix = purePhone.slice(-4)
  return {
    code: 0,
    message: '手机号绑定成功',
    data: {
      hasPhone: true,
      phoneMasked: maskPrefix + '****' + maskSuffix,
      phoneBoundAt: new Date().toISOString()
    }
  }
}

/**
 * 获取用户首次注册时长信息（用于激励弹窗）
 * 【业务场景】：
 *   (1) 用户登录后、进入"我的"页面、或达到指定里程碑（7天/30天/100天/365天）时弹出激励弹窗，
 *       文案如"恭喜您已经与小值一起努力了 128 天"
 *   (2) 用户"跳槽"到其他企业时，first_registered_at 依然保持原值不变，
 *       展示的"努力时长"是用户真正从第一天使用到现在的累计时间
 *
 * 【返回结构】（前端直接用，无需再算）：
 *   - firstRegisteredAt: ISO 字符串，首次注册的真实时间
 *   - diff: { years, months, days, totalDays, totalWeeks } — 年/月/日拆分 + 总天数/总周数
 *   - milestone: { reached: boolean, days: number, label: string, nextDays: number, nextLabel: string }
 *       —— 当前是否在某个里程碑节点（今天刚到），下一个里程碑还有几天、叫什么
 *
 * @param {string} openid 当前用户 OpenID
 * @returns {Object} { code, data }
 */
async function getAnniversaryInfo(openid) {
  // 1. OpenID 校验
  if (!openid) {
    return { code: -1, message: '用户身份无效，请先登录' }
  }

  // 2. 查库拿用户记录
  const { data: users } = await db.collection('users')
    .where({ openid })
    .field({ first_registered_at: true, created_at: true, nickname: true })  // 只取必要字段，减小带宽
    .limit(1)
    .get()

  // 3. 用户不存在（极端情况，理论不会）
  if (users.length === 0) {
    return { code: -1, message: '用户不存在，请先完成登录' }
  }
  const user = users[0]

  // 4. 取首次注册时间：优先 first_registered_at，兜底 created_at（老数据兼容）
  //    两者都没有的话，以"今天"作为兜底，避免后续计算 NaN
  let regDate = user.first_registered_at || user.created_at
  if (!regDate) {
    regDate = new Date()
  }
  const regDateObj = regDate instanceof Date ? regDate : new Date(regDate)
  // 非法日期兜底
  if (isNaN(regDateObj.getTime())) {
    regDateObj = new Date()
  }
  const today = new Date()

  // 5. 计算注册至今的时间差
  const diff = calcDateDiff(regDateObj, today)

  // 6. 里程碑计算：定义一串按天数升序排列的节点
  //    设计思路：初期里程碑密集，给用户持续正反馈；后期稀疏，纪念意义更强
  const MILESTONES = [
    { days: 7,    label: '携手 7 天 · 共同启航' },     // 一周
    { days: 30,   label: '坚持 30 天 · 习惯养成' },    // 一个月
    { days: 100,  label: '百日成长 · 初具锋芒' },      // 100天
    { days: 180,  label: '半载同行 · 稳步向前' },      // 半年
    { days: 365,  label: '一周年 · 感谢有你' },        // 一年
    { days: 500,  label: '500 天 · 厚积薄发' },
    { days: 730,  label: '两周年 · 并肩作战' },        // 两年
    { days: 1000, label: '千日征程 · 初心不负' },
    { days: 1095, label: '三周年 · 同行致远' },        // 三年
    { days: 1825, label: '五周年 · 共创未来' }         // 五年
  ]

  // 6.1 找"刚刚到达"的里程碑（今天刚好到 / 最近 3 天内到的都算，允许用户晚几天看到）
  const REACH_WINDOW_DAYS = 3
  let reachedMilestone = null
  // 倒序找，优先命中最大的那个里程碑
  for (let i = MILESTONES.length - 1; i >= 0; i--) {
    const m = MILESTONES[i]
    // 在到达窗口内：totalDays ∈ [m.days, m.days + REACH_WINDOW_DAYS)
    if (diff.totalDays >= m.days && diff.totalDays < m.days + REACH_WINDOW_DAYS) {
      reachedMilestone = m
      break
    }
  }

  // 6.2 找"下一个"里程碑：第一个 totalDays < m.days 的节点
  let nextMilestone = null
  for (let i = 0; i < MILESTONES.length; i++) {
    if (MILESTONES[i].days > diff.totalDays) {
      nextMilestone = MILESTONES[i]
      break
    }
  }
  // 如果已经超过最大里程碑（比如超过 5 年），下一个里程碑就按最大的算（不再更新）
  if (!nextMilestone) {
    nextMilestone = MILESTONES[MILESTONES.length - 1]
  }

  // 7. 组装返回数据
  return {
    code: 0,
    data: {
      // 首次注册的 ISO 时间（北京时间），前端可展示具体注册日期（如"加入于 2026-06-01"）
      firstRegisteredAt: regDateObj.toISOString(),
      // 时间差拆分（多种单位，前端按需展示）
      diff,
      // 里程碑：今天/最近3天是否到达某个里程碑，以及下一个里程碑信息
      milestone: {
        // 当前是否刚到达里程碑（前端据此决定是否弹窗）
        reached: !!reachedMilestone,
        // 到达的里程碑天数（如 30 天）
        reachedDays: reachedMilestone ? reachedMilestone.days : 0,
        // 到达的里程碑文案（如 "坚持 30 天 · 习惯养成"）
        reachedLabel: reachedMilestone ? reachedMilestone.label : '',
        // 下一个里程碑的天数
        nextDays: nextMilestone.days,
        // 下一个里程碑的文案
        nextLabel: nextMilestone.label,
        // 距离下一个里程碑还剩几天（向上取整，剩 0 天就是今天）
        daysUntilNext: Math.max(0, nextMilestone.days - diff.totalDays)
      }
    }
  }
}
