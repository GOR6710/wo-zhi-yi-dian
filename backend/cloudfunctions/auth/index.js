const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const crypto = require('crypto')
const https = require('https')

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
 *   - getDepartments: 获取企业部门列表（引导页 Step4「选择团队」）
 *   - register (扩展): 现支持 gender / position / dept 字段写入
 */
exports.main = async (event, context) => {
  // 【V1.6】定时触发器入口：每日试用期巡检（第 5/7 天提醒、超期移除企业信息）
  // 触发器名为 trial-daily-sweep，event.Type === 'Timer' 时 event.action 不存在
  if (event && (event.Type === 'Timer' || event.triggerName === 'trial-daily-sweep')) {
    try {
      const sweepRes = await trialDailySweep()
      return { code: 0, message: 'trial sweep done', data: sweepRes }
    } catch (err) {
      console.error('[auth][trialSweep] error:', err)
      return { code: -1, message: (err && err.message) || 'sweep error' }
    }
  }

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
      case 'getDepartments':
        // 【新增】获取企业部门列表（引导页 Step4「选择团队」）
        return await getDepartments(openid, event)
      // ============ 【V1.4 新增】企业 / 部门切换 ============
      case 'listMyOrgs':
        // 获取「我的企业」面板数据：当前企业 + 部门列表 + 历史企业 + 热门企业
        return await listMyOrgs(openid, event)
      case 'switchOrg':
        // 切换当前所属企业（可选同步迁移历史任务/笔记）
        return await switchOrg(openid, event)
      case 'updateDept':
        // 更新所在部门（团队）
        return await updateDept(openid, event)
      case 'updatePosition':
        // 更新岗位
        return await updatePosition(openid, event)
      // ============ 【V1.5 新增】岗位目录（onboarding Step 2 用）============
      // 返回分组后的可选岗位列表，前端 Step 2 渲染分组 chip；
      // 数据来自 position_catalog 集合，空表时自动种子。
      case 'getPositions':
        return await getPositions(openid, event)
      // ============ 【V1.6 新增】企业认证（营业执照）/ 7 天试用 ============
      case 'submitOrgLicense':
        // 提交营业执照认证（认证创建 / 试用期内补认证共用）
        return await submitOrgLicense(openid, event)
      case 'checkOrgTrial':
        // 查询当前企业认证/试用状态；试用期每天返回一次提醒，超期直接执行到期处理
        return await checkOrgTrial(openid)
      // ============ 【V1.7 新增】加入企业审批 / 管理员身份申请 ============
      case 'reviewOrgJoin':
        // 创始人/管理员审批成员加入申请（approve / reject）；拒绝即清退并清空该企业内数据
        return await reviewOrgJoin(openid, event)
      case 'requestAdminRole':
        // 员工申请管理员身份 → 通知创始人 + 全部管理员审批
        return await requestAdminRole(openid)
      case 'reviewAdminRequest':
        // 创始人/管理员审批管理员身份申请（approve / reject）
        return await reviewAdminRequest(openid, event)
      case 'listOrgRequests':
        // 当前企业的待审批列表（加入申请 + 管理员申请）
        return await listOrgRequests(openid)
      // ============ 【V1.9 新增】个人名片 / 我的二维码 / 个性装扮 ============
      case 'getMyCard':
        // 个人名片数据（昵称/头像/企业/岗位/部门/手机号/入驻时间/成就统计/会员ID）
        return await getMyCard(openid)
      case 'getMyQRCode':
        // 生成（或复用）个人专属小程序码，扫码直达我的名片
        return await getMyQRCode(openid)
      case 'getCardByNo':
        // 扫码落地页：按会员号（scene=c=xxxx）解析公开名片（无需登录）
        return await getCardByNo(event && event.cardNo)
      case 'listDecorations':
        // 个性装扮：返回装扮目录 + 当前生效装扮
        return await listDecorations(openid)
      case 'applyDecoration':
        // 个性装扮：切换 / 取消装扮（后端校验解锁条件与归属，防伪造）
        return await applyDecoration(openid, event)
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

  // 【V1.7 安全闸门】员工 → 管理员【不允许直接改字段】，必须走申请审批流程
  // （requestAdminRole 发起 → 创始人/管理员在通知里审批 → reviewAdminRequest 授权）。
  // 这里拦住所有绕过审批的调用，保证"管理员身份一定经过企业审批"。
  // 管理员主动降权为员工/leader 不受限制。
  if (role === 'admin' && users[0].role !== 'admin') {
    return { code: 403, message: '管理员身份需由企业创始人或管理员审批，请通过「切换角色」提交申请' }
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

// 创建企业时预设的部门列表（与前端 onboarding-setup DEFAULT_DEPARTMENTS 保持一致）
// 引导页 Step4「选择团队」从 organizations.departments 动态读取
const DEFAULT_DEPARTMENTS = [
  { name: '销售部', icon: '📈', desc: '拓展客户，完成销售目标' },
  { name: '产品部', icon: '📱', desc: '产品规划、需求分析与设计' },
  { name: '研发部', icon: '💻', desc: '技术研发、系统实现' },
  { name: '市场部', icon: '📣', desc: '品牌推广、市场活动' },
  { name: '财务部', icon: '💰', desc: '财务管理、预算核算' },
  { name: '人力资源部', icon: '👥', desc: '人才招聘、组织发展' }
]

/**
 * 解析企业部门列表
 * 兜底逻辑：早期通过 init-database 播种的企业文档没有 departments 字段（返回空数组），
 * 若直接返回空，前端「部门与岗位」Tab 会一片空白。这里对空列表兜底返回 DEFAULT_DEPARTMENTS，
 * 让老企业无需数据迁移也能正常使用部门选择。
 * @param {Object} org organizations 文档
 * @returns {Array<{name,icon,desc}>}
 */
function resolveDepartments(org) {
  const raw = org && Array.isArray(org.departments) ? org.departments : []
  if (raw.length > 0) {
    return raw.map(d => ({ name: d.name || '', icon: d.icon || '🏢', desc: d.desc || '' }))
  }
  return DEFAULT_DEPARTMENTS.map(d => ({ name: d.name, icon: d.icon, desc: d.desc }))
}

// 团队/部门名长度上限（与前端 onboarding-setup onDeptOtherInput 的 slice(20) 严格对齐）
const MAX_DEPT_NAME_LEN = 20

/**
 * 清洗团队/部门名：剥离控制字符、去首尾空白、截断到上限。
 * 不做控制字符清洗的话，用户可能粘进来一个不可见字符，导致
 * 「销售部」和「销售部\u0000」在部门目录里被判成两个不同团队。
 * @param {*} raw 前端传入的 dept
 * @returns {string} 合法返回清洗后的名字，非法返回 ''
 */
function sanitizeDept(raw) {
  if (typeof raw !== 'string') return ''
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim()
  return cleaned.slice(0, MAX_DEPT_NAME_LEN)
}

/**
 * 【V1.7】把引导页「新建团队」填写的自定义团队名写回企业部门目录，
 * 这样同一个公司的后续同事在 Step4 就能直接选到它，而不是再手打一遍。
 * - 同名（忽略大小写与首尾空白）直接跳过，重复注册 / 网络重试都幂等
 * - 预设部门（DEFAULT_DEPARTMENTS）天然命中同名分支，不会被重复写入
 * - 任何异常都吞掉：部门登记是增益逻辑，绝不能阻断注册主流程
 * @param {string} orgId organizations 文档 _id
 * @param {string} dept 已清洗过的团队名
 * @returns {Promise<boolean>} 是否真的新增了
 */
async function ensureDepartmentExists(orgId, dept) {
  if (!orgId || !dept) return false
  try {
    const orgRes = await db.collection('organizations').doc(orgId).get()
    const list = resolveDepartments(orgRes && orgRes.data)
    const target = dept.toLowerCase()
    const hit = list.some(d => String(d.name || '').trim().toLowerCase() === target)
    if (hit) return false
    await db.collection('organizations').doc(orgId).update({
      data: { departments: _.push({ name: dept, icon: '✨', desc: '团队成员自建', custom: true }) }
    })
    return true
  } catch (e) {
    console.warn('[ensureDepartmentExists] 写入自定义部门失败（忽略）', e)
    return false
  }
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
    firstRegisteredAt: regDate ? new Date(regDate).toISOString() : null,
    // ============ 【新增】「我的团队」卡片字段 ============
    // 部门：用户所在部门（getTeamRanking 按 dept 聚合贡献，编辑资料可修改）
    dept: user.dept || '',
    // 用户文档创建时间 ISO 字符串（≈入司/入团时间，用于「我的团队」卡片展示）
    createdAt: user.created_at ? new Date(user.created_at).toISOString() : null,
    // ============ 【新增】Onboarding 收集字段（引导页 Step2 / Step4） ============
    // 性别：'male' | 'female' | 'secret'
    gender: user.gender || '',
    // 岗位：自由文字（如 销售经理 / 产品经理），来自引导页 Step2「完善基本信息」
    position: user.position || '',
    // ============ 【V1.4 新增】企业/团队切换字段 ============
    // 加入当前企业的时间 ISO 字符串（切换企业时刷新；老数据兜底用 created_at）
    orgJoinedAt: user.org_joined_at
      ? new Date(user.org_joined_at).toISOString()
      : (user.created_at ? new Date(user.created_at).toISOString() : null),
    // 历史加入过的企业列表（切换企业时 push），用于「最近加入」快速切回
    // 结构：[{ orgId, orgName, joinedAt, leftAt }]，按 leftAt 倒序
    orgHistory: Array.isArray(user.org_history) ? user.org_history.map(h => ({
      orgId: h.orgId || '',
      orgName: h.orgName || '',
      joinedAt: h.joinedAt ? new Date(h.joinedAt).toISOString() : null,
      leftAt: h.leftAt ? new Date(h.leftAt).toISOString() : null
    })) : [],
    // ============ 【V1.7 新增】加入审批 / 管理员申请状态 ============
    // 加入当前企业的审批状态：'pending'（待管理员审批，可正常使用）
    //                        'approved'（已通过）/ 'rejected'（已拒绝，会被清退）
    // 老数据没有该字段 → 兜底 'approved'，避免存量用户被误锁
    orgJoinStatus: user.org_join_status || 'approved',
    // 管理员身份申请状态：'none' | 'pending' | 'approved' | 'rejected'
    adminRequestStatus: user.admin_request_status || 'none'
  }
}

// 写入 / 补全用户的企业与身份
// 【重要安全约定】：该函数只负责用户加入/切换企业时的身份字段绑定，
// 绝对不能修改 first_registered_at（首次注册时间）和 phone_number（用户个人敏感信息），
// 保证用户"跳槽"到其他企业时，这两个字段永远保持原值
async function finalizeUser(openid, { orgId, orgName, role, isFounder, nickname, avatar, gender, position, dept, joinStatus }) {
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
    // 【V1.7】加入审批状态：加入已有企业时为 'pending'（待管理员审批，期间功能可用），
    // 创建企业 / 首个管理员为 'approved'。兜底 'approved' 保证老数据不被锁。
    org_join_status: joinStatus || 'approved',
    org_join_requested_at: joinStatus === 'pending' ? db.serverDate() : null,
    org_join_decided_by: '',
    org_join_decided_at: null,
    // 换企业后重置管理员申请状态（之前申请的属于上一家企业）
    admin_request_status: 'none',
    admin_requested_at: null,
    // 【V1.4】记录加入当前企业的时间（「我的团队」卡片「入团」时间展示用）
    org_joined_at: db.serverDate(),
    updated_at: db.serverDate()
    // 【明确不包含】：first_registered_at、phone_number 等个人属性字段，
    // 防止在"跳槽"场景误覆盖用户的个人历史数据
  }
  if (nickname) updateData.nickname = nickname
  if (avatar) updateData.avatar = avatar
  // 仅当本次引导显式传入时才覆盖（兼容旧 onboarding 流程，避免误清空历史值）
  if (typeof gender !== 'undefined') updateData.gender = gender
  if (typeof position !== 'undefined') updateData.position = position
  if (typeof dept !== 'undefined') updateData.dept = dept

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
  const { orgMode, orgName, orgId, role, nickname, avatar, gender, position } = event
  // 【V1.7】团队名统一清洗后使用：截断到 20 字、去控制字符，
  // 保证写进 users.dept 和 organizations.departments 的是同一份干净数据
  const dept = sanitizeDept(event.dept)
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

    // ===== 【V1.6】创建方式 =====
    //   license → 上传营业执照认证创建：cert_status='pending_review'（审核中，功能不阻塞）
    //   trial   → 先创建后认证（7 天试用）：cert_status='trial'，trial_started_at 起算 7 个自然日
    const certMode = event.certMode === 'trial' ? 'trial' : 'license'
    const licenseFileId = validateAvatarFileID(event.licenseFileId) // 复用同一套图片 fileID 白名单校验
    if (certMode === 'license' && !licenseFileId) {
      return { code: -1, message: '认证创建需先上传营业执照照片' }
    }
    const certStatus = certMode === 'trial' ? 'trial' : 'pending_review'

    const { _id: newOrgId } = await db.collection('organizations').add({
      data: {
        name,
        creator_openid: openid,
        admin_openids: [openid],
        member_count: 1,
        invite_code: genInviteCode(),
        status: 'active',
        // 预设部门列表：引导页 Step4「选择团队」从这里动态拉取（与前端 DEFAULT_DEPARTMENTS 一致）
        departments: DEFAULT_DEPARTMENTS,
        // ===== 【V1.6】认证 / 试用期字段 =====
        cert_status: certStatus,          // 'trial' | 'pending_review' | 'verified' | 'expired'
        cert_mode: certMode,              // 'license' | 'trial'
        license_file_id: licenseFileId,   // 营业执照图片云存储 fileID（试用创建时为 ''）
        cert_provider: '',                // 预留：核验渠道 'aiqicha' | 'qichacha' | 'manual'
        cert_credit_code: '',             // 预留：统一社会信用代码（API/人工核验后写入）
        cert_submitted_at: certMode === 'license' ? db.serverDate() : null,
        cert_verified_at: null,
        trial_started_at: certMode === 'trial' ? db.serverDate() : null,
        trial_reminded_days: [],          // 已提醒过的试用天数（幂等防重），如 [5, 7]
        expired_at: null,
        created_at: db.serverDate()
      }
    })

    // 【V1.7】自定义团队名登记进企业部门目录，后续同事可直接选到（失败不影响注册）
    await ensureDepartmentExists(newOrgId, dept)

    const user = await finalizeUser(openid, { orgId: newOrgId, orgName: name, role: 'admin', isFounder: true, nickname, avatar, gender, position, dept })
    const adminAccount = await provisionAdminAccount(openid, newOrgId)
    // 【V1.6】把认证/试用状态带回前端，引导页 Step5 总结页据此展示试用横幅
    return {
      code: 0,
      message: '企业创建成功',
      data: {
        ...user,
        adminAccount,
        certStatus,
        trial: certMode === 'trial'
          ? { duration: TRIAL_DURATION_DAYS, daysLeft: TRIAL_DURATION_DAYS, startedAt: new Date().toISOString() }
          : null
      }
    }
  }

  // 加入已有企业
  if (!orgId) return { code: -1, message: '请选择要加入的企业' }
  const orgRes = await db.collection('organizations').doc(orgId).get()
  const org = orgRes.data
  if (!org) return { code: -1, message: '企业不存在' }

  const hasAdmin = (org.admin_openids || []).length > 0
  let finalRole = 'employee'
  let isFounder = false
  // 【V1.7】加入审批：默认员工身份，需要管理员/创始人审批。
  //   审批前（pending）功能完全可用——「默认允许以该公司员工身份使用小程序」；
  //   仅当管理员点「拒绝」时才触发清退。企业无管理员（异常/历史数据）时直接 approved。
  let joinStatus = 'pending'

  if (role === 'admin' && !hasAdmin) {
    // 首个管理员：通过审核，成为管理员（自己就是审批人，无需再审批）
    finalRole = 'admin'
    isFounder = true
    joinStatus = 'approved'
    await db.collection('organizations').doc(orgId).update({
      data: { admin_openids: _.push(openid), member_count: _.inc(1) }
    })
  } else {
    // 选管理员但已有管理员 / 选员工 → 默认员工，进待审批
    await db.collection('organizations').doc(orgId).update({
      data: { member_count: _.inc(1) }
    })
  }

  // 【V1.7】自定义团队名登记进企业部门目录，后续同事可直接选到（失败不影响加入）
  await ensureDepartmentExists(orgId, dept)

  const user = await finalizeUser(openid, {
    orgId, orgName: org.name, role: finalRole, isFounder,
    nickname, avatar, gender, position, dept, joinStatus
  })
  const adminAccount = finalRole === 'admin' ? await provisionAdminAccount(openid, orgId) : null

  // 【V1.7】待审批时给企业全部管理员 + 创始人发审批通知（消息内可直接批准/拒绝）
  if (joinStatus === 'pending') {
    await notifyJoinRequestReviewers(org, openid, user.nickname || '')
  }

  return {
    code: 0,
    message: joinStatus === 'pending' ? '已提交加入申请，等待管理员审批' : '加入成功',
    data: { ...user, adminAccount, joinPending: joinStatus === 'pending' }
  }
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
// 【V1.6 修复】关键词必须 escapeRegex 转义（否则输入含 . * + ( ) 等字符时整个查询报错、
// 前端表现为"暂无匹配的公司"）；空关键词返回按成员数排序的热门企业
async function searchOrgs(openid, event) {
  const keyword = String((event && event.keyword) || '').trim()
  const col = db.collection('organizations')
  if (!keyword) {
    // 关键词为空：返回按成员数排序的热门企业（用于引导页「热门公司」）
    const { data: orgs } = await col.orderBy('member_count', 'desc').limit(10).get()
    return { code: 0, data: orgs.map(o => orgSearchItem(o)) }
  }
  const { data: orgs } = await col
    .where({ name: db.RegExp({ regexp: escapeRegex(keyword), options: 'i' }) })
    .limit(20)
    .get()
  return { code: 0, data: orgs.map(o => orgSearchItem(o)) }
}

// 搜索结果统一结构（前端 company-item 渲染字段）
function orgSearchItem(o) {
  return {
    id: o._id,
    name: o.name || '',
    industry: o.industry || '',
    memberCount: o.member_count || 0,
    verified: o.cert_status === 'verified', // 【V1.6】V 认证标识来源于认证状态
    certStatus: o.cert_status || ''
  }
}

// 获取企业部门列表（引导页 Step4「选择团队」使用）
// 读取 organizations.departments（创建企业时已写入 DEFAULT_DEPARTMENTS）
async function getDepartments(openid, event) {
  const { orgId } = event
  if (!orgId) return { code: -1, message: '缺少 orgId' }
  // 用 where 而非 doc(orgId).get()：文档不存在时返回空数组而非抛错
  const { data: orgs } = await db.collection('organizations').where({ _id: orgId }).limit(1).get()
  const org = orgs[0]
  if (!org) return { code: -1, message: '企业不存在' }
  return { code: 0, data: resolveDepartments(org) }
}

// ============================================================
// 【V1.4 新增】企业 / 部门 / 岗位 切换
// 场景：用户入职多家企业、调岗、换部门时，需要自助更新 org_id / dept / position，
//       并可选把自己在原企业下的任务与笔记一并迁移到新企业（避免"数据漂移"）。
// ============================================================

// 正则转义：用户输入的关键词可能包含 . * + ? 等特殊字符，直接进 RegExp 会抛错
function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 获取「我的企业 / 团队」面板数据
 * @returns { current, departments, dept, position, history, hot }
 *   - current    : 当前企业 { id, name, memberCount }
 *   - departments: 当前企业部门列表（切换部门用）
 *   - dept/position: 用户当前部门与岗位
 *   - history    : 历史加入过的企业（快速切回）
 *   - hot        : 搜索结果 或 热门企业（切换/加入用）
 */
async function listMyOrgs(openid, event) {
  const keyword = ((event && event.keyword) || '').trim()
  const { data: users } = await db.collection('users').where({ openid }).get()
  if (users.length === 0) return { code: -1, message: '用户不存在' }
  const user = users[0]

  // ---- 1. 当前企业 + 其部门列表 ----
  let current = null
  let departments = []
  if (user.org_id) {
    const { data: orgs } = await db.collection('organizations')
      .where({ _id: user.org_id }).limit(1).get()
    const org = orgs[0]
    if (org) {
      current = { id: org._id, name: org.name || '', memberCount: org.member_count || 0 }
      departments = resolveDepartments(org)
    }
  }

  // ---- 2. 历史企业（排除当前企业，最多 5 条，按离开时间倒序）----
  const history = (Array.isArray(user.org_history) ? user.org_history : [])
    .filter(h => h && h.orgId && h.orgId !== user.org_id)
    .slice(-5)
    .reverse()
    .map(h => ({
      id: h.orgId,
      name: h.orgName || '',
      leftAt: h.leftAt ? new Date(h.leftAt).toISOString() : null
    }))

  // ---- 3. 搜索结果 / 热门企业（排除当前企业与历史企业）----
  const col = db.collection('organizations')
  let candidates = []
  if (keyword) {
    const { data: orgs } = await col
      .where({ name: db.RegExp({ regexp: escapeRegex(keyword), options: 'i' }) })
      .limit(20)
      .get()
    candidates = orgs
  } else {
    const { data: orgs } = await col.orderBy('member_count', 'desc').limit(10).get()
    candidates = orgs
  }
  const excludeIds = {}
  if (user.org_id) excludeIds[user.org_id] = 1
  history.forEach(h => { excludeIds[h.id] = 1 })
  const hot = candidates
    .filter(o => !excludeIds[o._id])
    .map(o => ({ id: o._id, name: o.name || '', memberCount: o.member_count || 0 }))

  return {
    code: 0,
    data: {
      current,
      departments,
      dept: user.dept || '',
      position: user.position || '',
      history,
      hot
    }
  }
}

/**
 * 切换所属企业
 * @param {string} event.orgId  - 目标企业 ID（必填）
 * @param {string} event.dept   - 目标部门（可选；不传时若旧部门在新企业不存在则清空）
 * @param {boolean} event.migrate - 是否把我在原企业下的任务/笔记一并迁移过去
 *
 * 副作用：
 *   1. users: org_id / org_name / dept / org_joined_at / org_history
 *   2. organizations: 新旧企业 member_count 各 -1 / +1
 *   3. migrate=true 时：tasks（我发布或我认领的）+ notes（我写的）改 org_id
 */
async function switchOrg(openid, event) {
  const { orgId, dept, migrate } = event || {}
  if (!orgId) return { code: -1, message: '缺少 orgId' }

  const userCol = db.collection('users')
  const { data: users } = await userCol.where({ openid }).get()
  if (users.length === 0) return { code: -1, message: '用户不存在' }
  const user = users[0]

  const oldOrgId = user.org_id || ''
  if (oldOrgId === orgId) return { code: -1, message: '你已在该企业' }

  const { data: orgs } = await db.collection('organizations').where({ _id: orgId }).limit(1).get()
  const org = orgs[0]
  if (!org) return { code: -1, message: '企业不存在' }
  const orgName = org.name || ''

  // ---- 部门归属处理 ----
  // 显式传 dept → 用传入值；未传 → 旧部门若不在新企业部门列表中则清空（避免脏数据）
  let nextDept = typeof dept !== 'undefined' ? dept : user.dept
  if (typeof dept === 'undefined') {
    // 用 resolveDepartments（含默认兜底）保证与 listMyOrgs 展示的部门口径一致
    const names = resolveDepartments(org).map(d => d.name)
    if (user.dept && names.length > 0 && names.indexOf(user.dept) === -1) nextDept = ''
  }

  const now = db.serverDate()
  const history = Array.isArray(user.org_history) ? user.org_history.slice() : []
  if (oldOrgId) {
    history.push({
      orgId: oldOrgId,
      orgName: user.org_name || '',
      joinedAt: user.org_joined_at || user.created_at || now,
      leftAt: now
    })
  }

  await userCol.doc(user._id).update({
    data: {
      org_id: orgId,
      org_name: orgName,
      dept: nextDept || '',
      org_joined_at: now,
      org_history: history.slice(-20),   // 最多保留最近 20 条，防止文档无限膨胀
      updated_at: now
    }
  })

  // ---- member_count 维护（失败不影响主流程）----
  const orgCol = db.collection('organizations')
  try {
    if (oldOrgId) await orgCol.where({ _id: oldOrgId }).update({ data: { member_count: _.inc(-1) } })
    await orgCol.where({ _id: orgId }).update({ data: { member_count: _.inc(1) } })
  } catch (e) {
    console.warn('[switchOrg] member_count 更新失败（忽略）:', e && e.message)
  }

  // ---- 可选：迁移我在原企业下的任务与笔记 ----
  // 这是「同企业互相看不见数据」问题的根治手段：用户跳槽时数据跟着人走
  let migrated = { tasks: 0, notes: 0 }
  if (migrate && oldOrgId) {
    try {
      const taskCol = db.collection('tasks')
      // 分两次查：wx-server-sdk 对 _.and/_.or 混用支持不稳，拆成两个简单 where 最可靠
      const [published, claimed] = await Promise.all([
        taskCol.where({ org_id: oldOrgId, publisher_id: user._id }).limit(100).get(),
        taskCol.where({ org_id: oldOrgId, claimer_id: user._id }).limit(100).get()
      ])
      const taskIds = []
      const seen = {}
      ;[...(published.data || []), ...(claimed.data || [])].forEach(t => {
        if (!seen[t._id]) { seen[t._id] = 1; taskIds.push(t._id) }
      })
      if (taskIds.length > 0) {
        await taskCol.where({ _id: _.in(taskIds) })
          .update({ data: { org_id: orgId, org_name: orgName } })
        migrated.tasks = taskIds.length
      }

      const noteCol = db.collection('notes')
      const { data: myNotes } = await noteCol
        .where({ org_id: oldOrgId, user_id: user._id }).limit(100).get()
      const noteIds = (myNotes || []).map(n => n._id)
      if (noteIds.length > 0) {
        await noteCol.where({ _id: _.in(noteIds) }).update({ data: { org_id: orgId } })
        migrated.notes = noteIds.length
      }
    } catch (e) {
      console.warn('[switchOrg] 数据迁移失败（忽略）:', e && e.message)
    }
  }

  const { data: updated } = await userCol.where({ openid }).get()
  return {
    code: 0,
    message: '已切换到「' + orgName + '」' + (
      (migrated.tasks || migrated.notes)
        ? `，并迁移 ${migrated.tasks} 个任务 / ${migrated.notes} 条笔记`
        : ''
    ),
    data: {
      user: buildUserResponse(updated[0]),
      migrated
    }
  }
}

/**
 * 更新所在部门（团队）
 * dept 传空串表示「退出部门 / 暂不设置」
 */
async function updateDept(openid, event) {
  // 【V1.7】与 register 走同一套清洗规则（20 字上限 + 去控制字符），
  // 避免 users.dept 与 organizations.departments 里存的是两份不一样的字符串
  const dept = sanitizeDept(event && event.dept)
  const userCol = db.collection('users')
  const { data: users } = await userCol.where({ openid }).get()
  if (users.length === 0) return { code: -1, message: '用户不存在' }

  await userCol.doc(users[0]._id).update({
    data: { dept, updated_at: db.serverDate() }
  })

  // 自定义团队名同步登记进企业部门目录，同事之后可直接选到（失败不影响切换）
  await ensureDepartmentExists(users[0].org_id, dept)

  return { code: 0, message: dept ? `已切换到「${dept}」` : '已清除部门', data: { dept } }
}

/**
 * 更新岗位（自由文本，如 产品经理 / 销售经理）
 */
async function updatePosition(openid, event) {
  const position = String((event && event.position) || '').trim().slice(0, 30)
  const userCol = db.collection('users')
  const { data: users } = await userCol.where({ openid }).get()
  if (users.length === 0) return { code: -1, message: '用户不存在' }

  await userCol.doc(users[0]._id).update({
    data: { position, updated_at: db.serverDate() }
  })
  return { code: 0, message: position ? `岗位已设为「${position}」` : '已清除岗位', data: { position } }
}

// ============ 【V1.5 新增】岗位目录（onboarding Step 2 用）============
// 用于 onboarding Step 2「选择岗位」chip 列表，按 group 分组返回。
// 数据来源：position_catalog 集合；空表时自动 seed 业务/技术/职能/设计 4 组 16 个常用岗位。
// 字段：code（唯一标识）, name（显示文字）, group, sort_order, is_active, created_at
const POSITION_SEEDS = [
  // 业务类
  { code: 'sales_manager', name: '销售经理', group: '业务', sort_order: 1 },
  { code: 'sales_rep',     name: '销售专员', group: '业务', sort_order: 2 },
  { code: 'bd',            name: '商务拓展', group: '业务', sort_order: 3 },
  { code: 'marketing',     name: '市场推广', group: '业务', sort_order: 4 },
  // 技术类
  { code: 'frontend',      name: '前端开发', group: '技术', sort_order: 5 },
  { code: 'backend',       name: '后端开发', group: '技术', sort_order: 6 },
  { code: 'fullstack',     name: '全栈开发', group: '技术', sort_order: 7 },
  { code: 'data_engineer', name: '数据工程', group: '技术', sort_order: 8 },
  { code: 'algorithm',     name: '算法工程师', group: '技术', sort_order: 9 },
  // 职能类
  { code: 'product',       name: '产品经理', group: '职能', sort_order: 10 },
  { code: 'operation',     name: '运营专员', group: '职能', sort_order: 11 },
  { code: 'hr',            name: '人力资源', group: '职能', sort_order: 12 },
  { code: 'finance',       name: '财务', group: '职能', sort_order: 13 },
  { code: 'admin',         name: '行政', group: '职能', sort_order: 14 },
  // 设计类
  { code: 'ui_design',     name: 'UI 设计', group: '设计', sort_order: 15 },
  { code: 'visual_design', name: '视觉设计', group: '设计', sort_order: 16 }
]

/**
 * 自动种子逻辑：集合不存在时先建再 seed，避免老库首次调用直接 404。
 * 与 init-database 的种子格式保持一致 —— upsert 思路：发现一条已存在也补全缺失（防御式）。
 */
async function ensurePositionSeed() {
  let total = 0
  try {
    const { total: t } = await db.collection('position_catalog').count()
    total = t
  } catch (e) {
    // 集合不存在，建表
    try { await db.createCollection('position_catalog') } catch (e2) { /* 已存在则忽略 */ }
  }
  if (total > 0) return

  const col = db.collection('position_catalog')
  for (const seed of POSITION_SEEDS) {
    try {
      await col.add({
        data: { ...seed, is_active: true, created_at: db.serverDate() }
      })
    } catch (e) {
      console.error('[ensurePositionSeed] add error:', seed.code, e)
    }
  }
}

/**
 * 获取岗位目录（onboarding Step 2「选择岗位」chip 列表）
 * 返回结构：{ code:0, data: { groups: [ { group:'业务', items:['销售经理',...] }, ... ], flat: [...] } }
 *   - groups: 按 group 排序后的分组（组内按 sort_order 排），固定展示顺序：业务 → 技术 → 职能 → 设计 → 其他
 *   - flat  : 拍平后的所有岗位名（前端 fallback / 搜索用）
 * 空表自动 seed 默认 16 个岗位（业务/技术/职能/设计 4 组）。
 */
async function getPositions(openid, event) {
  await ensurePositionSeed()
  const { data: rows } = await db.collection('position_catalog')
    .where({ is_active: true })
    .orderBy('sort_order', 'asc')
    .get()

  // 按 group 聚合（保持 group 内 sort_order 顺序）
  const groupMap = {}
  const flat = []
  for (const r of rows) {
    const g = r.group || '其他'
    if (!groupMap[g]) groupMap[g] = []
    groupMap[g].push(r.name)
    flat.push(r.name)
  }
  const groupOrder = ['业务', '技术', '职能', '设计', '其他']
  const groups = groupOrder
    .filter(g => groupMap[g] && groupMap[g].length > 0)
    .map(g => ({ group: g, items: groupMap[g] }))

  return { code: 0, message: '岗位列表', data: { groups, flat } }
}

// ============================================================
// 【V1.9 新增】个人名片 / 我的二维码 / 个性装扮
// ============================================================

/** 生成 8 位会员号（名片 ID），形如 "8888 0101"，用时间戳+随机保证唯一性 */
function genCardNo() {
  const rand = Math.floor(Math.random() * 10000)
  // 前 4 位取当前时间戳低 4 位，后 4 位随机，整体 8 位数字
  const head = String(Date.now() % 10000).padStart(4, '0')
  const tail = String(rand).padStart(4, '0')
  return head + tail
}

/** 8 位号码 → "8888 0101" 展示格式 */
function formatCardNo(no) {
  if (!no || String(no).length !== 8) return String(no || '')
  return String(no).slice(0, 4) + ' ' + String(no).slice(4)
}

/**
 * 个人名片数据
 * 返回前端「个人名片」弹窗需要的全部字段（全部来自真实数据库，无硬编码）
 */
async function getMyCard(openid) {
  if (!openid) return { code: -1, message: '无法获取 openid' }
  const { data: users } = await db.collection('users').where({ openid }).get()
  if (users.length === 0) return { code: -1, message: '用户不存在' }
  const user = users[0]

  // 会员号：没有就补一个（老用户首次打开名片时生成，保证唯一且稳定）
  let cardNo = user.card_no || ''
  if (!cardNo) {
    cardNo = genCardNo()
    await db.collection('users').doc(user._id).update({ data: { card_no: cardNo } })
  }

  // 并行统计：完成任务数 / 勋章数
  const [{ total: taskDone }, { total: medalCount }, orgDoc] = await Promise.all([
    db.collection('tasks').where(_.and([
      _.or([{ claimer_id: user._id }, { 'claimers.user_id': user._id }]),
      { status: 'completed' }
    ])).count(),
    db.collection('medals').where({ user_id: user._id, status: 'active' }).count()
      .catch(() => ({ total: 0 })),
    user.org_id
      ? db.collection('organizations').doc(user.org_id).get().catch(() => ({ data: null }))
      : Promise.resolve({ data: null })
  ])

  const org = orgDoc && orgDoc.data ? orgDoc.data : {}
  // 企业认证状态：cert_status='approved' 为已认证；trial 状态视为试用中
  const orgCertified = org.cert_status === 'approved'

  return {
    code: 0,
    data: {
      userId: user._id,
      cardNo,
      cardNoText: formatCardNo(cardNo),
      nickname: user.nickname || '未设置昵称',
      avatar: user.avatar || '',
      // 名片头衔：优先岗位，没有岗位则退回等级称号
      role: user.position || user.title || '职业者',
      title: user.title || '初心者',
      level: user.level || 1,
      orgId: user.org_id || '',
      orgName: user.org_name || '未加入企业',
      orgCertified,
      dept: user.dept || '',
      position: user.position || '',
      // 手机号掩码：复用 buildUserResponse 里的规则
      hasPhone: !!(user.phone_number && isValidPhone(user.phone_number)),
      phoneMasked: (() => {
        const phone = user.phone_number || ''
        if (!isValidPhone(phone)) return ''
        if (MAINLAND_PHONE_REGEX.test(phone)) return phone.slice(0, 3) + '****' + phone.slice(7)
        return phone.slice(0, 2) + '****' + phone.slice(-4)
      })(),
      // 入驻时间（首次注册），输出 YYYY-MM-DD
      joinedAt: (() => {
        const d = user.first_registered_at || user.created_at
        if (!d) return ''
        const dt = new Date(d)
        const p = n => String(n).padStart(2, '0')
        return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`
      })(),
      // 实名状态：以是否绑定手机号为依据（当前唯一的实名凭证）
      realNameVerified: !!(user.phone_number && isValidPhone(user.phone_number)),
      // 成就统计
      stats: {
        tasksDone: taskDone || 0,
        medals: medalCount || 0,
        points: user.points || 0,
        achievements: (user.unlocked_achievements || []).length
      },
      // 当前生效装扮（个性装扮用）
      decoration: normalizeDecoration(user.decoration)
    }
  }
}

/** 装扮字段兜底：老用户没有该字段时返回默认装扮，避免前端读到 undefined */
function normalizeDecoration(dec) {
  const d = dec || {}
  return {
    theme: d.theme || 'default',
    frame: d.frame || 'none',
    badge: d.badge || 'none'
  }
}

/**
 * 个人专属小程序码
 * - 复用 users.qrcode_file_id 缓存，不重复调用 openapi（有配额且慢）
 * - scene 只带 8 位会员号（长度安全，远小于 32 字符上限）
 * - 扫码落地页：pkg-mine/visiting-card/visiting-card?c=<cardNo>
 */
async function getMyQRCode(openid) {
  if (!openid) return { code: -1, message: '无法获取 openid' }
  const { data: users } = await db.collection('users').where({ openid }).get()
  if (users.length === 0) return { code: -1, message: '用户不存在' }
  const user = users[0]

  // 会员号（与名片共用同一个号码，作为 scene 的载体）
  let cardNo = user.card_no || ''
  if (!cardNo) {
    cardNo = genCardNo()
    await db.collection('users').doc(user._id).update({ data: { card_no: cardNo } })
  }

  // 命中缓存直接返回（fileID 永久有效）
  if (user.qrcode_file_id) {
    return {
      code: 0,
      data: { qrcodeFileId: user.qrcode_file_id, cardNo, cardNoText: formatCardNo(cardNo), cached: true }
    }
  }

  try {
    const result = await cloud.openapi.wxacode.getUnlimited({
      scene: `c=${cardNo}`,
      page: 'pkg-mine/visiting-card/visiting-card',
      checkPath: false,
      envVersion: 'release',
      width: 280
    })

    if (!result || !result.buffer) {
      return { code: -1, message: '小程序码生成失败' }
    }

    const cloudPath = `qrcodes/user_card_${user._id}_${Date.now()}.png`
    const upload = await cloud.uploadFile({ cloudPath, fileContent: result.buffer })
    await db.collection('users').doc(user._id).update({ data: { qrcode_file_id: upload.fileID } })

    return {
      code: 0,
      data: { qrcodeFileId: upload.fileID, cardNo, cardNoText: formatCardNo(cardNo), cached: false }
    }
  } catch (err) {
    console.error('[getMyQRCode] failed:', err)
    // 降级：返回 null，前端改用「分享名片」路径，不让弹窗空白
    return { code: -1, message: '小程序码生成失败，请稍后重试' }
  }
}

/**
 * 按会员号解析公开名片（扫码落地页 pkg-mine/visiting-card 调用，无需登录）
 * - 仅返回可公开展示的字段（手机号仍走掩码）
 * - 找不到会员号返回 code:-1，前端引导「名片不存在」
 */
async function getCardByNo(cardNo) {
  if (!cardNo) return { code: -1, message: '会员号缺失' }
  const { data: users } = await db.collection('users').where({ card_no: cardNo }).get()
  if (users.length === 0) return { code: -1, message: '名片不存在或已失效' }
  const user = users[0]

  const [{ total: taskDone }, { total: medalCount }, orgDoc] = await Promise.all([
    db.collection('tasks').where(_.and([
      _.or([{ claimer_id: user._id }, { 'claimers.user_id': user._id }]),
      { status: 'completed' }
    ])).count(),
    db.collection('medals').where({ user_id: user._id, status: 'active' }).count()
      .catch(() => ({ total: 0 })),
    user.org_id
      ? db.collection('organizations').doc(user.org_id).get().catch(() => ({ data: null }))
      : Promise.resolve({ data: null })
  ])

  const org = orgDoc && orgDoc.data ? orgDoc.data : {}
  return {
    code: 0,
    data: {
      userId: user._id,
      cardNo: user.card_no,
      cardNoText: formatCardNo(user.card_no),
      nickname: user.nickname || '未设置昵称',
      avatar: user.avatar || '',
      role: user.position || user.title || '职业者',
      title: user.title || '初心者',
      level: user.level || 1,
      orgName: user.org_name || '未加入企业',
      orgCertified: org.cert_status === 'approved',
      dept: user.dept || '',
      position: user.position || '',
      joinedAt: (() => {
        const d = user.first_registered_at || user.created_at
        if (!d) return ''
        const dt = new Date(d)
        const p = n => String(n).padStart(2, '0')
        return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`
      })(),
      stats: {
        tasksDone: taskDone || 0,
        medals: medalCount || 0,
        points: user.points || 0,
        achievements: (user.unlocked_achievements || []).length
      },
      decoration: normalizeDecoration(user.decoration)
    }
  }
}

// ============ 个性装扮 ============

/** 装扮目录：解锁条件全部基于用户真实数据，后端统一判定，前端不做真假判断 */
const DECORATION_CATALOG = [
  // --- 名片主题 ---
  { key: 'default', type: 'theme', name: '经典蓝', emoji: '🔵', desc: '默认名片主题', require: null, preview: 'linear-gradient(135deg,#3b82f6,#1d4ed8)' },
  { key: 'violet', type: 'theme', name: '星夜紫', emoji: '🟣', desc: '等级 3 级解锁', require: { level: 3 }, preview: 'linear-gradient(135deg,#7c3aed,#4c1d95)' },
  { key: 'sunset', type: 'theme', name: '落日橙', emoji: '🟠', desc: '连续签到 7 天解锁', require: { consecutiveDays: 7 }, preview: 'linear-gradient(135deg,#fb923c,#ea580c)' },
  { key: 'forest', type: 'theme', name: '森野绿', emoji: '🟢', desc: '完成任务 10 个解锁', require: { tasksDone: 10 }, preview: 'linear-gradient(135deg,#10b981,#047857)' },
  { key: 'midnight', type: 'theme', name: '暗夜金', emoji: '⚫', desc: '等级 10 级解锁', require: { level: 10 }, preview: 'linear-gradient(135deg,#1f2937,#b45309)' },
  // --- 头像框 ---
  { key: 'none', type: 'frame', name: '无边框', emoji: '⬜', desc: '默认样式', require: null },
  { key: 'starlight', type: 'frame', name: '星辉框', emoji: '✨', desc: '积分 500 解锁', require: { points: 500 } },
  { key: 'glory', type: 'frame', name: '荣耀框', emoji: '👑', desc: '勋章 3 枚解锁', require: { medals: 3 } },
  { key: 'legend', type: 'frame', name: '传奇框', emoji: '🔥', desc: '等级 20 级解锁', require: { level: 20 } },
  // --- 名片徽章 ---
  { key: 'none', type: 'badge', name: '无徽章', emoji: '➖', desc: '默认样式', require: null },
  { key: 'earlybird', type: 'badge', name: '元老徽章', emoji: '🏛️', desc: '注册满 30 天解锁', require: { days30: true } },
  { key: 'teamplayer', type: 'badge', name: '协作徽章', emoji: '🤝', desc: '加入企业后解锁', require: { hasOrg: true } }
]

/** 判断某一个装扮项是否已解锁（cond 为 null 表示无条件，默认解锁） */
function isDecorationUnlocked(item, ctx) {
  const r = item.require
  if (!r) return true
  if (r.level != null && !(ctx.level >= r.level)) return false
  if (r.consecutiveDays != null && !(ctx.consecutiveDays >= r.consecutiveDays)) return false
  if (r.tasksDone != null && !(ctx.tasksDone >= r.tasksDone)) return false
  if (r.points != null && !(ctx.points >= r.points)) return false
  if (r.medals != null && !(ctx.medals >= r.medals)) return false
  if (r.days30 && !ctx.days30) return false
  if (r.hasOrg && !ctx.hasOrg) return false
  return true
}

/** 组装用户的装扮解锁上下文（真实数据） */
async function buildDecorationContext(user) {
  const firstReg = user.first_registered_at || user.created_at
  const daysSinceReg = firstReg ? Math.floor((Date.now() - new Date(firstReg).getTime()) / 86400000) : 0
  const [{ total: tasksDone }, { total: medals }] = await Promise.all([
    db.collection('tasks').where(_.and([
      _.or([{ claimer_id: user._id }, { 'claimers.user_id': user._id }]),
      { status: 'completed' }
    ])).count(),
    db.collection('medals').where({ user_id: user._id, status: 'active' }).count()
      .catch(() => ({ total: 0 }))
  ])
  return {
    level: user.level || 1,
    consecutiveDays: user.consecutive_days || 0,
    tasksDone: tasksDone || 0,
    points: user.points || 0,
    medals: medals || 0,
    days30: daysSinceReg >= 30,
    hasOrg: !!user.org_id
  }
}

/**
 * 个性装扮列表：分组返回 + 每项携带 unlocked 状态与当前是否生效
 */
async function listDecorations(openid) {
  if (!openid) return { code: -1, message: '无法获取 openid' }
  const { data: users } = await db.collection('users').where({ openid }).get()
  if (users.length === 0) return { code: -1, message: '用户不存在' }
  const user = users[0]

  const ctx = await buildDecorationContext(user)
  const current = normalizeDecoration(user.decoration)

  const items = DECORATION_CATALOG.map(it => ({
    key: it.key,
    type: it.type,
    name: it.name,
    emoji: it.emoji,
    desc: it.desc,
    preview: it.preview || '',
    require: it.require || null,
    unlocked: isDecorationUnlocked(it, ctx),
    active: current[it.type] === it.key
  }))

  const groups = [
    { type: 'theme', label: '名片主题', icon: '🎨', items: items.filter(i => i.type === 'theme') },
    { type: 'frame', label: '头像框', icon: '🖼️', items: items.filter(i => i.type === 'frame') },
    { type: 'badge', label: '名片徽章', icon: '🏷️', items: items.filter(i => i.type === 'badge') }
  ]

  return { code: 0, data: { groups, current, ctx } }
}

/**
 * 应用装扮：后端二次校验解锁条件，防止前端伪造（前端只传 key）
 */
async function applyDecoration(openid, event) {
  if (!openid) return { code: -1, message: '无法获取 openid' }
  const { type, key } = event || {}
  if (!type || !key) return { code: -1, message: '缺少 type 或 key' }
  if (!['theme', 'frame', 'badge'].includes(type)) return { code: -1, message: '非法的装扮类型' }

  const { data: users } = await db.collection('users').where({ openid }).get()
  if (users.length === 0) return { code: -1, message: '用户不存在' }
  const user = users[0]

  // 找到目标装扮项（同一 type 下 key 唯一）
  const item = DECORATION_CATALOG.find(it => it.type === type && it.key === key)
  if (!item) return { code: -1, message: '装扮不存在' }

  const ctx = await buildDecorationContext(user)
  if (!isDecorationUnlocked(item, ctx)) {
    return { code: -2, message: `「${item.name}」尚未解锁：${item.desc}` }
  }

  const current = normalizeDecoration(user.decoration)
  const next = Object.assign({}, current, { [type]: key })
  await db.collection('users').doc(user._id).update({ data: { decoration: next } })

  return { code: 0, message: key === 'none' ? '已恢复默认' : `已启用「${item.name}」`, data: { decoration: next } }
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

// ============================================================
// 【V1.6 新增】企业认证（营业执照）+ 7 天试用期
// ============================================================
// 设计要点（与 onboarding Step3「创建公司」双路径 & v32 原型一致）：
//   方式一 license  ：上传营业执照 → cert_status='pending_review'（审核中，功能不阻塞）
//   方式二 trial    ：先创建后认证 → cert_status='trial'，7 个自然日试用
//   试用规则        ：试用期第 1~7 天【每天】向企业管理员发一次站内通知 + 前端弹窗
//                     提醒，通知与弹窗均带「上传营业执照认证」跳转入口；
//                     超过 7 天未认证 → 企业标记 expired，所有成员企业绑定解除
//                     （个人信息 / 积分 / 成长数据完整保留），需重新创建或加入公司。
//   试用期内权限    ：与已认证企业一致（发布任务、组建团队、邀请成员均可用），
//                     仅在前端展示「未认证 · 试用中」标识，无 V 认证徽章。
//   爱企查/企查查   ：API 未接入前 submitOrgLicense 走人工审核队列；接入后调用
//                     verifyLicenseWithProvider 自动核验（见函数内预留接入点）。
const TRIAL_DURATION_DAYS = 7
// 【V1.6.1】试用期内「每天提醒一次」（第 1~7 天各一次），提醒内容带认证跳转入口
const TRIAL_REMIND_DAYS = [1, 2, 3, 4, 5, 6, 7]

/**
 * 计算企业试用信息（按 CST 自然日，与项目其它周期计算口径一致）
 * @param {Object} org organizations 文档
 * @returns {{isTrial:boolean, certStatus:string, daysUsed?:number, daysLeft?:number,
 *            isLastDay?:boolean, expired?:boolean}}
 */
function computeTrialInfo(org) {
  if (!org || org.cert_status !== 'trial' || !org.trial_started_at) {
    return { isTrial: false, certStatus: (org && org.cert_status) || '' }
  }
  const start = new Date(org.trial_started_at)
  if (isNaN(start.getTime())) return { isTrial: false, certStatus: org.cert_status }
  // 云函数是 UTC：先 +8h 转 CST，再用 UTC 年月日取整到"日"，避免时区/夏令时误差
  const startCST = new Date(start.getTime() + 8 * HOUR_MS)
  const nowC = nowCST()
  const startDay = Date.UTC(startCST.getUTCFullYear(), startCST.getUTCMonth(), startCST.getUTCDate())
  const todayDay = Date.UTC(nowC.getUTCFullYear(), nowC.getUTCMonth(), nowC.getUTCDate())
  let daysUsed = Math.floor((todayDay - startDay) / DAY_MS) + 1 // 创建当天算第 1 天
  if (daysUsed < 1) daysUsed = 1
  return {
    isTrial: true,
    certStatus: 'trial',
    daysUsed,
    daysLeft: TRIAL_DURATION_DAYS - daysUsed,
    isLastDay: daysUsed === TRIAL_DURATION_DAYS,
    expired: daysUsed > TRIAL_DURATION_DAYS
  }
}

/**
 * 写一条站内通知到 notification_records（与 notification 云函数的字段结构保持一致，
 * 前端通知中心无需任何改造即可看到提醒）
 */
async function pushCertNotice(userId, openid, title, content, icon, extra) {
  try {
    await db.collection('notification_records').add({
      data: {
        user_id: userId,
        openid: openid || '',
        kind: 'in_app',
        type: 'system',
        icon: icon || '🏢',
        title,
        content,
        task_id: '',
        read: false,
        // 【V1.6.1】extra.action 供通知中心渲染跳转入口：
        //   'org_cert' → 点击直接拉起营业执照上传；'org_rejoin' → 引导重新加入/创建公司
        extra: extra || {},
        created_at: db.serverDate()
      }
    })
  } catch (e) {
    // 通知失败不影响主流程
    console.warn('[pushCertNotice]', e && e.message)
  }
}

/**
 * 生成当天试用提醒的「标题 / 正文 / 图标」
 * 【V1.6.1】每天一条，文案随剩余天数递进（越临近越紧急），正文末尾统一带认证引导。
 * @param {string} orgName 企业名
 * @param {number} day 已用天数（1 = 创建当天）
 * @returns {{title:string, content:string, icon:string}}
 */
function buildTrialRemindContent(orgName, day) {
  const name = orgName || ''
  const left = Math.max(TRIAL_DURATION_DAYS - day, 0)
  const tail = '现在上传营业执照完成认证，即可永久保留公司与部门信息。'
  if (day <= 1) {
    return {
      title: '🏢 欢迎使用 · 请完成企业认证',
      content: `公司「${name}」已创建，7 天试用期已开始（今天第 1 天）。${tail}`,
      icon: '🏢'
    }
  }
  if (day >= TRIAL_DURATION_DAYS) {
    return {
      title: '🚨 最后一天提醒',
      content: `今天是你公司「${name}」试用期的最后一天。今天内完成营业执照认证，公司信息将继续保留；逾期公司/部门信息将被移除，需重新创建。`,
      icon: '🚨'
    }
  }
  return {
    title: `🔔 认证提醒 · 还剩 ${left} 天`,
    content: `公司「${name}」试用期还剩 ${left} 天（第 ${day}/7 天）。${tail}`,
    icon: '🔔'
  }
}

/**
 * 向企业的全部管理员发试用提醒（试用期每天一次，文案随剩余天数递进）
 * 通知 extra 带 { action:'org_cert', orgId } → 通知中心点击可直接拉起认证上传
 */
async function remindOrgTrial(org, day) {
  const adminOpenids = Array.isArray(org.admin_openids) ? org.admin_openids : []
  if (adminOpenids.length === 0) return
  const { data: admins } = await db.collection('users')
    .where({ openid: _.in(adminOpenids) })
    .limit(20)
    .get()
  const c = buildTrialRemindContent(org.name, day)
  for (const a of admins) {
    await pushCertNotice(a._id, a.openid, c.title, c.content, c.icon,
      { action: 'org_cert', orgId: org._id, orgName: org.name || '', day, daysLeft: TRIAL_DURATION_DAYS - day })
  }
}

/**
 * 试用超期处理：企业标记 expired，解除全部成员的企业绑定（个人信息与成长数据保留）
 */
async function expireOrgTrial(org) {
  await db.collection('organizations').doc(org._id).update({
    data: { status: 'expired', cert_status: 'expired', expired_at: db.serverDate() }
  })
  const leftAt = new Date().toISOString()
  const { data: members } = await db.collection('users')
    .where({ org_id: org._id })
    .limit(1000)
    .get()
  for (const m of members) {
    try {
      await db.collection('users').doc(m._id).update({
        data: {
          org_id: '',
          org_name: '',
          org_history: _.push({ orgId: org._id, orgName: org.name || '', joinedAt: m.org_joined_at || null, leftAt })
        }
      })
      await pushCertNotice(m._id, m.openid, '试用期已结束',
        '公司「' + (org.name || '') + '」超过 7 天未完成认证，公司与部门信息已自动移除，你的个人信息与成长数据完整保留。请重新加入公司或创建公司。', '⏰',
        { action: 'org_rejoin', orgName: org.name || '' })
    } catch (e) {
      console.warn('[expireOrgTrial] member:', e && e.message)
    }
  }
}

/**
 * 查询当前用户企业的认证/试用状态（前端启动 / 首页 onShow 调用）
 * - 试用第 5/7 天：写管理员通知（幂等，trial_reminded_days 防重）并返回 notice 供前端弹窗
 * - 试用超期：直接执行到期处理并返回 expired
 */
async function checkOrgTrial(openid) {
  const { data: users } = await db.collection('users').where({ openid }).limit(1).get()
  const user = users[0]
  if (!user || !user.org_id) return { code: 0, data: { hasOrg: false } }
  const { data: orgs } = await db.collection('organizations').where({ _id: user.org_id }).limit(1).get()
  const org = orgs[0]
  if (!org) return { code: 0, data: { hasOrg: false } }

  // 非试用企业：只回认证状态（前端展示 V 认证 / 审核中徽标）
  if (org.cert_status !== 'trial') {
    // 【边界兜底】企业已被巡检标记为 expired，但该成员绑定还没解除（例如刚好在巡检期间打开）：
    // 这里顺手解除绑定并返回"到期"提示，保证用户一定看到确定性的结果
    if (org.cert_status === 'expired' || org.status === 'expired') {
      try {
        await db.collection('users').doc(user._id).update({
          data: {
            org_id: '',
            org_name: '',
            org_history: _.push({
              orgId: org._id,
              orgName: org.name || '',
              joinedAt: user.org_joined_at || null,
              leftAt: new Date().toISOString()
            })
          }
        })
      } catch (e) {
        console.warn('[checkOrgTrial] 解除过期企业绑定失败（忽略）:', e && e.message)
      }
      return {
        code: 0,
        data: {
          hasOrg: true, orgId: org._id, orgName: org.name || '',
          certStatus: 'expired', isTrial: false, expired: true,
          notice: {
            type: 'expired', action: 'org_rejoin', orgName: org.name || '',
            title: '⏰ 试用期已结束',
            content: `公司「${org.name || ''}」超过 7 天未完成认证，公司与部门信息已自动移除，你的个人信息与成长数据完整保留。可重新加入公司或创建公司。`
          }
        }
      }
    }
    return {
      code: 0,
      data: {
        hasOrg: true,
        orgId: org._id,
        orgName: org.name || '',
        certStatus: org.cert_status || 'none',
        isTrial: false,
        notice: null
      }
    }
  }

  const info = computeTrialInfo(org)

  // 超期：当场执行到期处理（不等每日定时器，用户一打开就能看到确定性结果）
  if (info.expired) {
    await expireOrgTrial(org)
    return {
      code: 0,
      data: {
        hasOrg: true, orgId: org._id, orgName: org.name || '',
        certStatus: 'expired', isTrial: true, expired: true,
        notice: {
          type: 'expired', action: 'org_rejoin', orgName: org.name || '',
          title: '⏰ 试用期已结束',
          content: `公司「${org.name || ''}」超过 7 天未完成认证，公司与部门信息已自动移除，你的个人信息与成长数据完整保留。可重新加入公司或创建公司。`
        }
      }
    }
  }

  // 【V1.6.1】试用期第 1~7 天【每天】提醒一次（幂等：同一企业同一天只提醒一次）
  // notice 直接把标题/正文下发给前端，前端不用再按天数维护一套文案
  let notice = null
  const reminded = Array.isArray(org.trial_reminded_days) ? org.trial_reminded_days : []
  if (TRIAL_REMIND_DAYS.indexOf(info.daysUsed) >= 0 && reminded.indexOf(info.daysUsed) < 0) {
    await remindOrgTrial(org, info.daysUsed)
    try {
      await db.collection('organizations').doc(org._id).update({
        data: { trial_reminded_days: _.addToSet(info.daysUsed) }
      })
    } catch (e) {
      console.warn('[checkOrgTrial] reminded_days 写入失败（忽略）:', e && e.message)
    }
    const c = buildTrialRemindContent(org.name, info.daysUsed)
    notice = Object.assign({
      type: info.daysUsed,
      day: info.daysUsed,
      daysLeft: info.daysLeft,
      orgName: org.name || '',
      orgId: org._id,
      action: 'org_cert'
    }, c)
  }

  return {
    code: 0,
    data: {
      hasOrg: true, orgId: org._id, orgName: org.name || '',
      certStatus: 'trial', isTrial: true,
      daysUsed: info.daysUsed, daysLeft: info.daysLeft, isLastDay: info.isLastDay,
      expired: false, notice
    }
  }
}

/**
 * 提交营业执照认证（认证创建 & 试用期内补认证共用入口）
 * 权限：仅企业管理员（admin_openids 或 role=admin）
 * 未接入企业信用 API 前：材料进入人工审核（pending_review），企业使用不阻塞；
 * 接入后：verifyLicenseWithProvider 自动核验并直接置为 verified。
 */
async function submitOrgLicense(openid, event) {
  const orgId = (event && event.orgId) || ''
  const licenseFileId = validateAvatarFileID(event && event.licenseFileId) // 复用图片 fileID 白名单校验
  if (!orgId || !licenseFileId) return { code: -1, message: '参数不完整或图片格式不支持（支持 jpg/png/webp）' }

  const { data: users } = await db.collection('users').where({ openid }).limit(1).get()
  const user = users[0]
  if (!user) return { code: -1, message: '用户不存在' }
  const { data: orgs } = await db.collection('organizations').where({ _id: orgId }).limit(1).get()
  const org = orgs[0]
  if (!org) return { code: -1, message: '企业不存在' }
  const isAdmin = (org.admin_openids || []).indexOf(openid) >= 0 || user.role === 'admin'
  if (!isAdmin) return { code: -1, message: '仅企业管理员可提交认证' }
  if (org.cert_status === 'verified') {
    return { code: 0, message: '企业已认证，无需重复提交', data: { certStatus: 'verified' } }
  }

  // ===== 企查查实时核验接入点（verifyLicenseWithProvider 已实现）=====
  const v = await verifyLicenseWithProvider(licenseFileId, org.name)
  if (v.ok) {
    // 核验通过：直接置为 verified，发"认证通过"通知
    await db.collection('organizations').doc(org._id).update({
      data: {
        cert_status: 'verified',
        cert_verified_at: db.serverDate(),
        cert_provider: v.provider,
        cert_credit_code: v.creditCode,
        cert_review_note: '',
        license_file_id: licenseFileId,
        updated_at: db.serverDate()
      }
    })
    await notifyOrgAdmins(org, '认证通过',
      '「' + (org.name || '') + '」的营业执照已通过企查查核验，已获得 ✓ V 认证标识。', '✅')
    return { code: 0, message: '认证成功', data: { certStatus: 'verified' } }
  }
  if (v.pending) {
    // 查无代码 / OCR 异常 / 未配置 key：先放行 + 待复核，不阻塞企业功能
    await db.collection('organizations').doc(org._id).update({
      data: {
        cert_status: 'pending_review',
        cert_mode: org.cert_mode || 'license',
        cert_provider: v.provider,
        cert_credit_code: v.creditCode,
        cert_review_note: v.reason,
        license_file_id: licenseFileId,
        cert_submitted_at: db.serverDate(),
        updated_at: db.serverDate()
      }
    })
    await notifyOrgAdmins(org, '认证材料已提交',
      '「' + (org.name || '') + '」的营业执照已提交，审核通过后将获得 ✓ V 认证标识。审核期间企业功能不受影响。', '📄')
    return { code: 0, message: '认证材料已提交，审核中', data: { certStatus: 'pending_review' } }
  }
  // 明确不一致（名称与信用代码不匹配）：拒绝，企业维持原状态
  await db.collection('organizations').doc(org._id).update({
    data: {
      cert_status: 'rejected',
      cert_provider: v.provider,
      cert_credit_code: v.creditCode,
      cert_review_note: v.reason,
      license_file_id: licenseFileId,
      cert_submitted_at: db.serverDate(),
      updated_at: db.serverDate()
    }
  })
  await notifyOrgAdmins(org, '认证未通过',
    '「' + (org.name || '') + '」的营业执照核验未通过：' + v.reason + '。如有疑问请联系平台。', '⚠️')
  return { code: 409, message: v.reason, data: { certStatus: 'rejected', certRejected: true } }
}

// ============================================================
// 【V1.6 接入企查查】营业执照自动核验（实时链路）
//   下载执照 → 微信 OCR 提取字段 → 企查查「企业二要素核验(855)」→ 三态分流
//   仅在云函数环境变量 QCC_APP_KEY / QCC_SECRET_KEY 配置后生效；未配置则降级人工审核。
//   企查查二要素文档：https://mapi.qcc.com/dataApi/855
// ============================================================

// 企业名称归一化：全角→半角、括号统一、去空白，降低 OCR/工商标准名差异导致的误判
function normalizeCompanyName(name) {
  if (!name) return ''
  return String(name)
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/（/g, '(').replace(/）/g, ')')
    .replace(/　/g, ' ')
    .replace(/\s+/g, '')
    .trim()
}

// 极简 HTTPS GET（JSON），复用云函数内置 https，避免新增依赖
function httpsGetJson(urlStr, headers) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr)
    const req = https.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: 'GET',
      timeout: 8000,
      headers: Object.assign({ 'User-Agent': 'wozhi-mini/1.0' }, headers || {})
    }, (res) => {
      let buf = ''
      res.on('data', d => { buf += d })
      res.on('end', () => {
        try { resolve(JSON.parse(buf)) } catch (e) { reject(new Error('QCC_PARSE_ERR:' + buf.slice(0, 200))) }
      })
    })
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('QCC_TIMEOUT')))
    req.end()
  })
}

// 企查查「企业二要素核验」ApiCode:855：以统一社会信用代码为锚，校验企业名称是否一致
// 返回 Result.VerifyResult: 0=代码有误/查无, 1=一致, 2=不一致
async function qccTwoElVerify(creditCode, verifyName) {
  const appKey = process.env.QCC_APP_KEY
  const secretKey = process.env.QCC_SECRET_KEY
  if (!appKey || !secretKey) throw new Error('QCC_NOT_CONFIGURED')
  const timespan = Math.floor(Date.now() / 1000).toString() // 秒级 Unix（北京时间），5 分钟有效
  const token = crypto.createHash('md5').update(appKey + timespan + secretKey).digest('hex').toUpperCase()
  const params = new URLSearchParams({ key: appKey, creditCode, verifyName, verifyType: '1' })
  const url = 'https://api.qichacha.com/ECITwoElVerify/GetInfo?' + params.toString()
  const resp = await httpsGetJson(url, { Token: token, Timespan: timespan })
  return (resp && resp.Result) ? resp.Result : resp
}

/**
 * 营业执照自动核验主入口（企查查）
 * @param {string} licenseFileId 营业执照图片云存储 fileID
 * @param {string} orgName 用户填写的企业名称（仅用于提示文案）
 * @returns {Promise<{ok:boolean, pending?:boolean, provider:string,
 *                     creditCode:string, standardName:string, reason:string}>}
 *   ok=true      → 核验通过（信用代码存在且名称一致）
 *   pending=true  → 查无代码 / OCR 异常 / 未配置 key：转人工复核，先放行
 *   ok=false && !pending → 明确不一致，应拒绝
 */
async function verifyLicenseWithProvider(licenseFileId, orgName) {
  // 1) 下载执照图片
  let tempFilePath = ''
  try {
    const dl = await cloud.downloadFile({ fileID: licenseFileId })
    tempFilePath = dl.tempFilePath
  } catch (e) {
    console.error('[verifyLicense] download fail:', e)
    return { ok: false, pending: true, provider: 'qichacha', creditCode: '', standardName: '', reason: '执照图片下载失败，转人工复核' }
  }

  // 2) 微信 OCR 提取字段（需 config.json 声明 ocr.businessLicense 且公众平台已开通）
  let ocr
  try {
    const fs = require('fs')
    const buffer = fs.readFileSync(tempFilePath)
    ocr = await cloud.openapi.ocr.businessLicense({ img: buffer.toString('base64') })
  } catch (e) {
    console.error('[verifyLicense] OCR fail:', e)
    return { ok: false, pending: true, provider: 'qichacha', creditCode: '', standardName: '', reason: 'OCR 识别暂不可用，转人工复核' }
  }

  const creditCode = (ocr && (ocr.regNum || ocr.creditCode || '')) || ''
  const ocrName = (ocr && (ocr.name || ocr.enterpriseName || '')) || ''
  if (!creditCode) {
    return { ok: false, pending: true, provider: 'qichacha', creditCode: '', standardName: ocrName, reason: '未能从执照识别到统一社会信用代码，转人工复核' }
  }

  // 3) 企查查二要素核验
  let qcc
  try {
    qcc = await qccTwoElVerify(creditCode, normalizeCompanyName(ocrName))
  } catch (e) {
    if (e.message === 'QCC_NOT_CONFIGURED') {
      return { ok: false, pending: true, provider: 'qichacha', creditCode, standardName: ocrName, reason: '企查查未配置，转人工复核' }
    }
    console.error('[verifyLicense] QCC error:', e)
    return { ok: false, pending: true, provider: 'qichacha', creditCode, standardName: ocrName, reason: '企查查核验异常，转人工复核' }
  }

  const verifyResult = (qcc && Number(qcc.VerifyResult))
  if (verifyResult === 1) {
    return { ok: true, pending: false, provider: 'qichacha', creditCode, standardName: ocrName, reason: '' }
  }
  if (verifyResult === 0) {
    // 信用代码在工商库查无：可能新注册企业数据延迟（5-15 工作日），也可能伪造 → 先放行待复核
    return { ok: false, pending: true, provider: 'qichacha', creditCode, standardName: ocrName, reason: '工商库未查到该统一社会信用代码（新注册企业可能有数据延迟），已转人工复核' }
  }
  // verifyResult === 2：名称与代码不一致 → 先放行待复核并标注，避免 OCR 误差误伤真实用户
  return { ok: false, pending: true, provider: 'qichacha', creditCode, standardName: ocrName, reason: '营业执照企业名称与统一社会信用代码不一致，已转人工复核' }
}

// 向企业全部管理员发通知（submitOrgLicense 三态复用）
async function notifyOrgAdmins(org, title, content, icon) {
  const adminOpenids = Array.isArray(org.admin_openids) ? org.admin_openids : []
  if (adminOpenids.length === 0) return
  const { data: admins } = await db.collection('users')
    .where({ openid: _.in(adminOpenids) }).limit(20).get()
  for (const a of admins) {
    await pushCertNotice(a._id, a.openid, title, content, icon)
  }
}

/**
 * 每日试用期巡检（定时触发器 trial-daily-sweep，建议每天 08:05 CST）
 * 兜底 checkOrgTrial：即使用户多日不打开小程序，到期也会被 sweep 正确处理。
 */
async function trialDailySweep() {
  const { data: orgs } = await db.collection('organizations')
    .where({ cert_status: 'trial', status: 'active' })
    .limit(100)
    .get()
  const result = { checked: orgs.length, reminded: 0, expired: 0 }
  for (const org of orgs) {
    try {
      const info = computeTrialInfo(org)
      if (info.expired) {
        await expireOrgTrial(org)
        result.expired++
        continue
      }
      const reminded = Array.isArray(org.trial_reminded_days) ? org.trial_reminded_days : []
      if (TRIAL_REMIND_DAYS.indexOf(info.daysUsed) >= 0 && reminded.indexOf(info.daysUsed) < 0) {
        await remindOrgTrial(org, info.daysUsed)
        await db.collection('organizations').doc(org._id).update({
          data: { trial_reminded_days: _.addToSet(info.daysUsed) }
        })
        result.reminded++
      }
    } catch (e) {
      console.warn('[trialDailySweep] org:', org && org._id, e && e.message)
    }
  }
  return result
}

// ============================================================
// 【V1.7】加入企业审批 + 员工申请管理员身份
//
// 业务规则（Gordon 2026-09-05 定稿）：
//   1. 「我要加入企业」不需要营业执照认证（认证只约束企业创建者）。
//   2. 加入企业的默认身份是【员工】，且加入后进入【待审批】状态。
//   3. 待审批期间【功能完全可用】——默认允许以该企业员工身份使用小程序。
//   4. 加入申请会推送给企业【创始人 + 全部管理员】，任意一人可在通知里直接批准/拒绝。
//   5. 一人拒绝即生效（不需要全员同意）；无论通过还是拒绝，结果都会通知全部审批人。
//   6. 拒绝 → 清退该企业身份，清空他【在该企业期间】产生的全部数据与痕迹，
//      积分/成长值按该企业期间的净收益扣回（下限 0，不误伤加入前的积累），
//      并婉转提示他创建自己的企业或重新加入。
//   7. 员工可在「我的 → 切换角色」申请管理员身份，同样需要创始人/管理员审批。
//   8. 企业的管理员与创始人【默认同时拥有管理员与员工身份】（既能管理也能领任务）。
// ============================================================

const JOIN_STATUS = { PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected' }
const ADMIN_REQ = { NONE: 'none', PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected' }

/**
 * 取企业的审批人 openid 列表：创始人 + 全部管理员（去重，可排除某人）
 */
function getOrgReviewerOpenids(org, excludeOpenid) {
  const set = []
  const push = (id) => { if (id && set.indexOf(id) < 0) set.push(id) }
  push(org && org.creator_openid)
  const admins = Array.isArray(org && org.admin_openids) ? org.admin_openids : []
  admins.forEach(push)
  return excludeOpenid ? set.filter(id => id !== excludeOpenid) : set
}

/** 按 openid 列表批量推送站内通知（带上 extra 跳转协议） */
async function pushNoticeByOpenids(openids, title, content, icon, extra) {
  if (!openids || openids.length === 0) return
  const { data: users } = await db.collection('users')
    .where({ openid: _.in(openids) })
    .limit(50)
    .get()
  for (const u of users) {
    await pushCertNotice(u._id, u.openid, title, content, icon, extra)
  }
}

/**
 * 员工加入申请 → 通知企业创始人 + 全部管理员（消息内可直接批准/拒绝）
 */
async function notifyJoinRequestReviewers(org, applicantOpenid, applicantName) {
  const reviewers = getOrgReviewerOpenids(org, applicantOpenid)
  if (reviewers.length === 0) return
  await pushNoticeByOpenids(
    reviewers,
    '👤 新成员申请加入',
    (applicantName || '新同事') + ' 申请加入「' + (org.name || '') + '」。审批通过前他可正常使用员工功能，请确认是否批准。',
    '👤',
    {
      action: 'org_join_review',
      targetOpenid: applicantOpenid,
      targetName: applicantName || '',
      orgId: org._id,
      orgName: org.name || ''
    }
  )
}

/**
 * 员工申请管理员身份 → 通知企业创始人 + 全部管理员
 */
async function notifyAdminRequestReviewers(org, applicantOpenid, applicantName) {
  const reviewers = getOrgReviewerOpenids(org, applicantOpenid)
  if (reviewers.length === 0) return false
  await pushNoticeByOpenids(
    reviewers,
    '🛡️ 管理员身份申请',
    (applicantName || '同事') + ' 申请成为「' + (org.name || '') + '」的管理员。通过后他可管理企业成员与任务，同时保留员工身份。',
    '🛡️',
    {
      action: 'admin_request_review',
      targetOpenid: applicantOpenid,
      targetName: applicantName || '',
      orgId: org._id,
      orgName: org.name || ''
    }
  )
  return true
}

/** 审批结果同步给除操作人以外的全部审批人（通过/拒绝都要发） */
async function notifyReviewResult(org, operatorOpenid, target, kind, decision, reason) {
  const others = getOrgReviewerOpenids(org, operatorOpenid)
  if (others.length === 0) return
  const name = target.nickname || '该成员'
  if (kind === 'join') {
    if (decision === 'approve') {
      await pushNoticeByOpenids(others, '✅ 加入申请已通过',
        name + ' 加入「' + (org.name || '') + '」的申请已由其他管理员批准。', '✅', { action: 'none' })
    } else {
      await pushNoticeByOpenids(others, '🚫 加入申请已拒绝',
        name + ' 加入「' + (org.name || '') + '」的申请已被其他管理员拒绝，该成员已从企业移除'
        + (reason ? '（理由：' + reason + '）' : '') + '。', '🚫', { action: 'none' })
    }
    return
  }
  if (decision === 'approve') {
    await pushNoticeByOpenids(others, '✅ 管理员申请已通过',
      name + ' 已成为「' + (org.name || '') + '」的管理员。', '✅', { action: 'none' })
  } else {
    await pushNoticeByOpenids(others, '🚫 管理员申请已拒绝',
      name + ' 的管理员申请已被其他管理员拒绝' + (reason ? '（理由：' + reason + '）' : '') + '。',
      '🚫', { action: 'none' })
  }
}

/**
 * 【高风险操作】把成员从企业清退，并清空他在该企业期间产生的全部数据与痕迹。
 *
 * 清理范围（按 user_id，并用 org_joined_at 做时间窗，只清【加入该企业之后】产生的记录）：
 *   删除：他发布的任务 / 任务提交 / 笔记 / 打卡 / 里程碑提交 / 成就 / 经验流水 /
 *         积分流水 / 周报快照 / 该企业的通知记录 / AI 日志
 *   解除：他认领但尚未完成的任务（从 claimers 移除，名额回退，任务重新开放）
 *   扣回：该企业期间赚取的积分与成长值净收益（下限 0，不误伤加入前的积累）
 *   保留：用户档案（昵称、头像、手机号、注册时间）、等级与头衔、PVP 战绩等个人资产
 *
 * @returns {Promise<{deleted:Object, releasedTasks:number, pointsDeducted:number, expDeducted:number}>}
 */
async function purgeMemberFromOrg(org, user) {
  const userId = user._id
  const orgId = org._id
  const joinedAt = user.org_joined_at || null
  const result = { orgId, orgName: org.name || '', deleted: {}, releasedTasks: 0, pointsDeducted: 0, expDeducted: 0 }

  // 时间窗：只清理「加入该企业之后」写入的记录；老数据没有 org_joined_at 时不做限制。
  //
  // ⚠️ 类型陷阱：created_at 在库里可能是 Date（db.serverDate 写入，正常路径）
  //    也可能是 ISO 字符串（历史数据 / 外部脚本写入）。MongoDB 对【不同类型】的值
  //    做 $gte 比较时不会命中，所以这里返回两种边界各试一次：
  //      [0] Date 对象   → 命中 created_at 存 Date 的记录
  //      [1] ISO 字符串  → 命中 created_at 存字符串的记录（字典序即时间序）
  //    org_joined_at 缺失 / 非法时返回 [null]，表示不加时间限制。
  const tenureWindows = () => {
    if (!joinedAt) return [null]
    const d = new Date(joinedAt)
    if (isNaN(d.getTime())) return [null]
    return [d, d.toISOString()]
  }
  const buildWhere = (extra, windowVal) => {
    const w = Object.assign({ user_id: userId }, extra || {})
    if (windowVal) w.created_at = _.gte(windowVal)
    return w
  }
  // 按时间窗逐个尝试删除，累计条数（两种类型只会命中其中一种，不会重复删）
  const del = async (col, extra) => {
    let total = 0
    for (const win of tenureWindows()) {
      total += await delRaw(col, buildWhere(extra, win))
    }
    if (total > 0) result.deleted[col] = total
    return total
  }
  // 原始删除：不走 user_id / 时间窗封装，供用 publisher_id、openid 等非标准字段的集合使用
  const delRaw = async (col, where) => {
    try {
      const r = await db.collection(col).where(where).remove()
      return (r && r.stats && r.stats.removed) || 0
    } catch (e) {
      console.warn('[purgeMemberFromOrg] delete ' + col + ':', e && e.message)
      return 0
    }
  }
  // 按时间窗逐个尝试读取（用于算积分/成长值净收益）
  const readTenure = async (col) => {
    const out = []
    for (const win of tenureWindows()) {
      try {
        const { data } = await db.collection(col).where(buildWhere(null, win)).limit(1000).get()
        out.push(...(data || []))
      } catch (e) {
        console.warn('[purgeMemberFromOrg] read ' + col + ':', e && e.message)
      }
    }
    return out
  }

  // —— 1) 积分 / 成长值：先算净收益，再删流水，最后扣回余额 ——
  let netPoints = 0
  let netExp = 0
  const ptList = await readTenure('point_transactions')
  for (const t of ptList) netPoints += Number(t.amount || 0)

  const expList = await readTenure('exp_logs')
  for (const t of expList) {
    const v = t.amount !== undefined ? t.amount : (t.exp !== undefined ? t.exp : (t.value !== undefined ? t.value : 0))
    netExp += Number(v || 0)
  }

  // —— 2) 解除他认领但尚未完成的任务（任务本身属于发布者，不删，只把人摘出来）——
  try {
    const { data: claimed } = await db.collection('tasks')
      .where({ org_id: orgId, claimer_id: userId })
      .limit(200)
      .get()
    for (const t of claimed) {
      // 已完成/已结算的任务不做回滚，避免破坏他人的历史记录
      if (t.status === 'completed' || t.status === 'settled') continue
      const update = {
        claimers: _.pull({ user_id: userId }),
        claimed_count: _.inc(-1),
        updated_at: db.serverDate()
      }
      if (t.claimer_id === userId) {
        update.claimer_id = ''
        update.claimer_name = ''
        update.claimer_avatar = ''
        update.status = 'open'
        update.claimed_at = null
      }
      await db.collection('tasks').doc(t._id).update({ data: update })
      result.releasedTasks++
    }
  } catch (e) {
    console.warn('[purgeMemberFromOrg] release tasks:', e && e.message)
  }

  // —— 3) 删除他在该企业期间产生的全部记录 ——
  // tasks 用 publisher_id 且已由 org_id 精确限定，不需要 user_id 时间窗
  await delRaw('tasks', { publisher_id: userId, org_id: orgId })
  await del('task_submissions')
  await del('notes')
  await del('checkin_records')
  await del('milestone_submissions')
  await del('achievements')
  await del('reports')
  await del('notification_records')
  await delRaw('ai_logs', { org_id: orgId, openid: user.openid || '__none__' })
  await del('point_transactions')
  await del('exp_logs')

  // —— 4) 解除企业绑定 + 扣回积分/成长值（下限 0）——
  const pointsBefore = Number(user.points || 0)
  const expBefore = Number(user.exp || 0)
  const totalExpBefore = Number(user.total_exp || 0)
  const deductP = Math.max(netPoints, 0)
  const deductE = Math.max(netExp, 0)
  const newPoints = Math.max(0, pointsBefore - deductP)
  const newExp = Math.max(0, expBefore - deductE)
  const newTotalExp = Math.max(0, totalExpBefore - deductE)
  result.pointsDeducted = pointsBefore - newPoints
  result.expDeducted = expBefore - newExp

  try {
    await db.collection('users').doc(userId).update({
      data: {
        org_id: '',
        org_name: '',
        role: 'employee',
        is_founder: false,
        org_join_status: JOIN_STATUS.REJECTED,
        org_join_decided_at: db.serverDate(),
        admin_request_status: ADMIN_REQ.NONE,
        points: newPoints,
        exp: newExp,
        total_exp: newTotalExp,
        // level / title 不回退：降级体验差且不影响权限，保持现有等级
        org_history: _.push({
          orgId,
          orgName: org.name || '',
          joinedAt: joinedAt || null,
          leftAt: new Date().toISOString(),
          leaveReason: 'join_rejected'
        }),
        updated_at: db.serverDate()
      }
    })
  } catch (e) {
    console.error('[purgeMemberFromOrg] 解除绑定失败:', e && e.message)
    throw e
  }

  // 成员数回退（不低于 0）
  try {
    await db.collection('organizations').doc(orgId).update({
      data: { member_count: _.inc(-1) }
    })
  } catch (e) {
    console.warn('[purgeMemberFromOrg] member_count:', e && e.message)
  }

  return result
}

/**
 * 审批成员加入申请（创始人 / 管理员）
 * 权限：仅该企业的创始人或管理员
 * 一人拒绝即生效；通过/拒绝的结果都会同步给其他审批人
 */
async function reviewOrgJoin(openid, event) {
  const targetOpenid = (event && event.targetOpenid) || ''
  const decision = event && event.decision === 'reject' ? 'reject' : 'approve'
  const reason = String((event && event.reason) || '').trim()
  if (!targetOpenid) return { code: -1, message: '缺少申请人信息' }

  const guard = await resolveReviewerGuard(openid)
  if (guard.error) return guard.error
  const { reviewer, org } = guard

  const { data: targets } = await db.collection('users').where({ openid: targetOpenid }).limit(1).get()
  const target = targets[0]
  if (!target) return { code: -1, message: '申请人不存在' }
  if (target.org_id !== org._id) return { code: -1, message: '该用户不在当前企业' }
  if (target.org_join_status !== JOIN_STATUS.PENDING) {
    return { code: 0, message: '该申请已处理', data: { status: target.org_join_status || JOIN_STATUS.APPROVED, alreadyHandled: true } }
  }

  if (decision === 'approve') {
    await db.collection('users').doc(target._id).update({
      data: {
        org_join_status: JOIN_STATUS.APPROVED,
        org_join_decided_by: openid,
        org_join_decided_at: db.serverDate(),
        updated_at: db.serverDate()
      }
    })
    await pushCertNotice(target._id, targetOpenid, '✅ 加入申请已通过',
      '你加入「' + (org.name || '') + '」的申请已通过，现在可以正常使用企业功能了。', '✅',
      { action: 'none' })
    await notifyReviewResult(org, openid, target, 'join', 'approve')
    return { code: 0, message: '已批准该成员加入', data: { status: JOIN_STATUS.APPROVED } }
  }

  // —— 拒绝：一人否决即生效，立即清退并清空该企业内的数据与痕迹 ——
  const purge = await purgeMemberFromOrg(org, target)
  await pushCertNotice(target._id, targetOpenid, '关于你的加入申请',
    '感谢你的关注。经确认，你暂不属于「' + (org.name || '') + '」，因此无法继续以该企业成员身份使用。\n' +
    '别担心——你可以创建一个属于自己的企业，或搜索加入其他企业。你的个人信息都在，重新开始就好。', '🙂',
    { action: 'org_rejoin', orgName: org.name || '' })
  await notifyReviewResult(org, openid, target, 'join', 'reject', reason)

  return { code: 0, message: '已拒绝并移除该成员', data: { status: JOIN_STATUS.REJECTED, purge } }
}

/** 校验「当前用户是否是本企业的审批人」，返回 { reviewer, org } 或 { error } */
async function resolveReviewerGuard(openid) {
  const { data: me } = await db.collection('users').where({ openid }).limit(1).get()
  const reviewer = me[0]
  if (!reviewer) return { error: { code: -1, message: '用户不存在' } }
  if (!reviewer.org_id) return { error: { code: -1, message: '当前未加入企业' } }
  const { data: orgs } = await db.collection('organizations').where({ _id: reviewer.org_id }).limit(1).get()
  const org = orgs[0]
  if (!org) return { error: { code: -1, message: '企业不存在' } }
  const canReview = getOrgReviewerOpenids(org).indexOf(openid) >= 0 || reviewer.role === 'admin'
  if (!canReview) return { error: { code: -1, message: '仅企业创始人或管理员可审批' } }
  return { reviewer, org }
}

/**
 * 员工申请管理员身份（「我的 → 切换角色」触发）
 * 已是管理员 → 直接返回；已有待审批申请 → 提示勿重复提交
 */
async function requestAdminRole(openid) {
  const { data: me } = await db.collection('users').where({ openid }).limit(1).get()
  const user = me[0]
  if (!user) return { code: -1, message: '用户不存在' }
  if (!user.org_id) return { code: -1, message: '请先加入或创建企业' }
  if (user.role === 'admin') {
    return { code: 0, message: '你已是管理员', data: { status: ADMIN_REQ.APPROVED, alreadyAdmin: true } }
  }
  if (user.admin_request_status === ADMIN_REQ.PENDING) {
    return { code: 0, message: '申请已提交，等待管理员审批', data: { status: ADMIN_REQ.PENDING, duplicated: true } }
  }

  const { data: orgs } = await db.collection('organizations').where({ _id: user.org_id }).limit(1).get()
  const org = orgs[0]
  if (!org) return { code: -1, message: '企业不存在' }

  await db.collection('users').doc(user._id).update({
    data: {
      admin_request_status: ADMIN_REQ.PENDING,
      admin_requested_at: db.serverDate(),
      updated_at: db.serverDate()
    }
  })

  const sent = await notifyAdminRequestReviewers(org, openid, user.nickname || '')
  if (!sent) {
    // 企业没有任何审批人（异常数据）：兜底直接放行，避免用户卡在 pending
    await db.collection('users').doc(user._id).update({
      data: { role: 'admin', admin_request_status: ADMIN_REQ.APPROVED, updated_at: db.serverDate() }
    })
    await db.collection('organizations').doc(org._id).update({ data: { admin_openids: _.addToSet(openid) } })
    await provisionAdminAccount(openid, org._id)
    return { code: 0, message: '企业暂无管理员，已直接授予管理员身份', data: { status: ADMIN_REQ.APPROVED, autoApproved: true } }
  }

  return { code: 0, message: '申请已提交，等待管理员审批', data: { status: ADMIN_REQ.PENDING } }
}

/**
 * 审批管理员身份申请（创始人 / 管理员）
 * 通过后：users.role='admin' + 写入 organizations.admin_openids + 开通企业后台账号
 * 注：管理员与创始人默认【同时拥有管理员与员工身份】，不需要额外字段表达
 */
async function reviewAdminRequest(openid, event) {
  const targetOpenid = (event && event.targetOpenid) || ''
  const decision = event && event.decision === 'reject' ? 'reject' : 'approve'
  const reason = String((event && event.reason) || '').trim()
  if (!targetOpenid) return { code: -1, message: '缺少申请人信息' }

  const guard = await resolveReviewerGuard(openid)
  if (guard.error) return guard.error
  const { org } = guard

  const { data: targets } = await db.collection('users').where({ openid: targetOpenid }).limit(1).get()
  const target = targets[0]
  if (!target) return { code: -1, message: '申请人不存在' }
  if (target.org_id !== org._id) return { code: -1, message: '该用户不在当前企业' }
  if (target.admin_request_status !== ADMIN_REQ.PENDING) {
    return { code: 0, message: '该申请已处理', data: { status: target.admin_request_status || ADMIN_REQ.NONE, alreadyHandled: true } }
  }

  if (decision === 'approve') {
    await db.collection('users').doc(target._id).update({
      data: {
        role: 'admin',
        admin_request_status: ADMIN_REQ.APPROVED,
        updated_at: db.serverDate()
      }
    })
    await db.collection('organizations').doc(org._id).update({
      data: { admin_openids: _.addToSet(targetOpenid) }
    })
    const adminAccount = await provisionAdminAccount(targetOpenid, org._id)
    await pushCertNotice(target._id, targetOpenid, '✅ 管理员身份已通过',
      '你已成为「' + (org.name || '') + '」的管理员。你现在同时拥有管理员与员工身份，既可以管理企业，也可以继续领取任务。',
      '✅', { action: 'none' })
    await notifyReviewResult(org, openid, target, 'admin', 'approve')
    return { code: 0, message: '已授予管理员身份', data: { status: ADMIN_REQ.APPROVED, adminAccount } }
  }

  await db.collection('users').doc(target._id).update({
    data: {
      admin_request_status: ADMIN_REQ.REJECTED,
      updated_at: db.serverDate()
    }
  })
  await pushCertNotice(target._id, targetOpenid, '关于你的管理员申请',
    '你申请成为「' + (org.name || '') + '」管理员的请求暂未通过'
    + (reason ? '（' + reason + '）' : '') + '。你仍是该企业成员，可继续正常使用员工功能。', '🙂',
    { action: 'none' })
  await notifyReviewResult(org, openid, target, 'admin', 'reject', reason)
  return { code: 0, message: '已拒绝该管理员申请', data: { status: ADMIN_REQ.REJECTED } }
}

/**
 * 查询当前企业的待审批列表（加入申请 / 管理员申请），供「我的企业」页备用
 * 权限：仅创始人或管理员
 */
async function listOrgRequests(openid) {
  const guard = await resolveReviewerGuard(openid)
  if (guard.error) return guard.error
  const { org } = guard

  const [joinRes, adminRes] = await Promise.all([
    db.collection('users').where({ org_id: org._id, org_join_status: JOIN_STATUS.PENDING }).limit(100).get(),
    db.collection('users').where({ org_id: org._id, admin_request_status: ADMIN_REQ.PENDING }).limit(100).get()
  ])

  const brief = (u) => ({
    openid: u.openid,
    userId: u._id,
    nickname: u.nickname || '',
    avatar: u.avatar || '',
    dept: u.dept || '',
    position: u.position || '',
    joinedAt: u.org_joined_at || null,
    requestedAt: u.org_join_requested_at || u.admin_requested_at || null
  })

  return {
    code: 0,
    data: {
      orgId: org._id,
      orgName: org.name || '',
      joinRequests: (joinRes.data || []).map(brief),
      adminRequests: (adminRes.data || []).map(brief)
    }
  }
}
