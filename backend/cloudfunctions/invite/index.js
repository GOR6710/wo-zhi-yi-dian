const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const CFG = require('./config')

/**
 * invite 云函数 - V1.1.0 内测邀请码机制
 *
 * 用户端 actions:
 *   - checkStatus : 查询当前用户是否已通过邀请码门禁（登录后立即调用）
 *   - verify      : 提交邀请码校验并核销
 *
 * 管理端 actions（需 admin/leader 角色）:
 *   - generate    : 批量生成邀请码
 *   - list        : 邀请码列表（支持 status 过滤）
 *   - disable     : 禁用邀请码（未使用的码作废）
 *   - enable      : 重新启用被禁用的码
 *   - revoke      : 核销回收（把某个已使用的码释放出来，可选踢出使用者）
 *   - stats       : 名额统计概览
 *
 * 设计要点：
 *   1. 所有规则在 config.js，GATE_ENABLED=false 可一键全量放行（向后兼容 1.0）
 *   2. GRACE_BEFORE 之前注册的存量用户自动放行，不会被新门禁挡住
 *   3. 核销使用「原子自增 + 读后校验回滚」保证并发下不超发
 */
exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const openid = OPENID || (event && event.openid) || ''
  const { action } = event

  try {
    switch (action) {
      // ---- 用户端 ----
      case 'checkStatus':
        return await checkStatus(openid)
      case 'verify':
        return await verifyCode(openid, event)
      // ---- 管理端 ----
      case 'generate':
        return await generateCodes(openid, event)
      case 'list':
        return await listCodes(openid, event)
      case 'disable':
        return await setCodeStatus(openid, event, 'disabled')
      case 'enable':
        return await setCodeStatus(openid, event, 'unused')
      case 'revoke':
        return await revokeCode(openid, event)
      case 'stats':
        return await getStats(openid)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[invite] error:', action, err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

/* ==================================================================
 *  用户端
 * ================================================================== */

/**
 * 查询邀请码门禁状态
 * 返回 { gateEnabled, verified, reason }
 *   verified=true  → 前端放行进入主流程
 *   verified=false → 前端跳转 invite-gate 页面拦截
 */
async function checkStatus(openid) {
  // 门禁总开关关闭 → 直接放行（1.0 行为）
  if (!CFG.GATE_ENABLED) {
    return { code: 0, data: { gateEnabled: false, verified: true, reason: 'gate_off' } }
  }
  if (!openid) {
    return { code: -1, message: '无法获取 openid' }
  }
  // 白名单
  if (CFG.WHITELIST_OPENIDS.includes(openid)) {
    return { code: 0, data: { gateEnabled: true, verified: true, reason: 'whitelist' } }
  }

  const { data: users } = await db.collection('users').where({ openid }).get()
  if (users.length === 0) {
    // 用户还没建档（理论上 auth.login 已建）→ 需要邀请码
    return { code: 0, data: { gateEnabled: true, verified: false, reason: 'new_user' } }
  }

  const user = users[0]
  if (user.invite_verified === true) {
    return {
      code: 0,
      data: { gateEnabled: true, verified: true, reason: 'verified', inviteCode: user.invite_code || '' }
    }
  }

  // 存量用户宽限：GRACE_BEFORE 之前创建的老用户自动放行并补标记
  if (CFG.GRACE_BEFORE && user.created_at) {
    const createdAt = new Date(user.created_at).getTime()
    const graceTs = new Date(CFG.GRACE_BEFORE).getTime()
    if (createdAt < graceTs) {
      await db.collection('users').doc(user._id).update({
        data: {
          invite_verified: true,
          invite_code: 'LEGACY',
          invite_verified_at: db.serverDate()
        }
      })
      return { code: 0, data: { gateEnabled: true, verified: true, reason: 'legacy_grace' } }
    }
  }

  return { code: 0, data: { gateEnabled: true, verified: false, reason: 'need_invite' } }
}

/**
 * 校验并核销邀请码
 *
 * 并发安全策略（无事务也能保证不超发）：
 *   1. where(code, status!=disabled, used_count < max_uses) 原子 inc used_count
 *   2. 更新影响行数 = 0 → 说明被抢完/禁用，直接失败
 *   3. inc 成功后再读一次，若 used_count > max_uses（极端并发）→ 回滚 dec 并失败
 */
async function verifyCode(openid, event) {
  if (!CFG.GATE_ENABLED) {
    return { code: 0, message: '当前无需邀请码', data: { verified: true } }
  }
  if (!openid) return { code: -1, message: '无法获取 openid' }

  const raw = (event.code || '').toString().trim().toUpperCase().replace(/\s|-/g, '')
  if (!raw) return { code: 4001, message: '请输入邀请码' }
  if (raw.length !== CFG.CODE_LENGTH) {
    return { code: 4001, message: `邀请码为 ${CFG.CODE_LENGTH} 位字符，请检查后重试` }
  }

  const userCol = db.collection('users')
  const { data: users } = await userCol.where({ openid }).get()
  if (users.length === 0) return { code: -1, message: '用户不存在，请重新登录' }
  const user = users[0]

  // 已通过 → 幂等返回成功
  if (user.invite_verified === true) {
    return { code: 0, message: '已激活', data: { verified: true, inviteCode: user.invite_code || '' } }
  }

  // 防爆破：失败次数锁定
  const lockUntil = user.invite_lock_until ? new Date(user.invite_lock_until).getTime() : 0
  if (lockUntil > Date.now()) {
    const mins = Math.ceil((lockUntil - Date.now()) / 60000)
    return { code: 4029, message: `尝试次数过多，请 ${mins} 分钟后再试` }
  }

  const codeCol = db.collection('invite_codes')
  const { data: found } = await codeCol.where({ code: raw }).limit(1).get()

  // 邀请码不存在 → 记一次失败
  if (found.length === 0) {
    const left = await recordFail(userCol, user)
    return { code: 4004, message: left > 0 ? `邀请码不存在，还可尝试 ${left} 次` : '邀请码不存在' }
  }

  const codeDoc = found[0]

  if (codeDoc.status === 'disabled') {
    return { code: 4003, message: '该邀请码已被禁用，请联系管理员' }
  }
  if (codeDoc.expire_at && new Date(codeDoc.expire_at).getTime() < Date.now()) {
    return { code: 4005, message: '该邀请码已过期' }
  }
  const maxUses = codeDoc.max_uses || CFG.DEFAULT_MAX_USES
  if ((codeDoc.used_count || 0) >= maxUses) {
    return { code: 4006, message: '该邀请码名额已用完' }
  }
  // 同一个人重复用同一个码 → 幂等放行
  if ((codeDoc.used_by || []).some(u => u.openid === openid)) {
    await markUserVerified(userCol, user._id, codeDoc)
    return { code: 0, message: '激活成功', data: { verified: true, inviteCode: raw } }
  }

  // ---- 原子占位：条件更新，used_count 未满才 +1 ----
  const incRes = await codeCol.where({
    code: raw,
    status: _.neq('disabled'),
    used_count: _.lt(maxUses)
  }).update({
    data: {
      used_count: _.inc(1),
      used_by: _.push({
        user_id: user._id,
        openid,
        nickname: user.nickname || '',
        used_at: new Date()
      }),
      updated_at: db.serverDate()
    }
  })

  if (!incRes.stats || incRes.stats.updated === 0) {
    return { code: 4006, message: '手慢了，该邀请码名额刚被占用' }
  }

  // ---- 二次校验，极端并发下超发则回滚 ----
  const { data: after } = await codeCol.where({ code: raw }).limit(1).get()
  const nowCount = (after[0] && after[0].used_count) || 0
  if (nowCount > maxUses) {
    await codeCol.doc(codeDoc._id).update({
      data: {
        used_count: _.inc(-1),
        used_by: _.pull({ openid: _.eq(openid) }),
        updated_at: db.serverDate()
      }
    })
    return { code: 4006, message: '该邀请码名额已用完' }
  }

  // 用满则置为 used
  if (nowCount >= maxUses) {
    await codeCol.doc(codeDoc._id).update({ data: { status: 'used' } })
  }

  await markUserVerified(userCol, user._id, codeDoc)

  return {
    code: 0,
    message: '激活成功',
    data: {
      verified: true,
      inviteCode: raw,
      // 邀请码可预绑组织，前端据此可跳过「选择企业」步骤
      boundOrgId: codeDoc.org_id || '',
      boundOrgName: codeDoc.org_name || ''
    }
  }
}

/** 标记用户已通过门禁 */
async function markUserVerified(userCol, userId, codeDoc) {
  const data = {
    invite_verified: true,
    invite_code: codeDoc.code,
    invite_code_id: codeDoc._id,
    invite_verified_at: db.serverDate(),
    invite_fail_count: 0,
    invite_lock_until: null
  }
  // 邀请码绑定了角色则一并写入（如定向邀请管理者）
  if (codeDoc.bind_role && ['admin', 'leader', 'employee'].includes(codeDoc.bind_role)) {
    data.role = codeDoc.bind_role
  }
  await userCol.doc(userId).update({ data })
}

/** 记录一次校验失败，返回剩余可尝试次数 */
async function recordFail(userCol, user) {
  const failCount = (user.invite_fail_count || 0) + 1
  const data = { invite_fail_count: failCount }
  if (failCount >= CFG.MAX_FAIL_ATTEMPTS) {
    data.invite_lock_until = new Date(Date.now() + CFG.LOCK_MINUTES * 60000)
    data.invite_fail_count = 0
  }
  await userCol.doc(user._id).update({ data })
  return Math.max(0, CFG.MAX_FAIL_ATTEMPTS - failCount)
}

/* ==================================================================
 *  管理端
 * ================================================================== */

/** 管理员鉴权 */
async function requireAdmin(openid) {
  if (CFG.SUPER_ADMIN_OPENIDS.includes(openid)) {
    return { ok: true, user: { openid, role: 'admin', org_id: '' } }
  }
  const { data: users } = await db.collection('users').where({ openid }).get()
  if (users.length === 0) return { ok: false, message: '用户不存在' }
  const user = users[0]
  if (!CFG.ADMIN_ROLES.includes(user.role)) {
    return { ok: false, message: '无权限：仅企业管理员可管理邀请码' }
  }
  return { ok: true, user }
}

/** 生成随机码（避开易混淆字符） */
function genCode() {
  const A = CFG.CODE_ALPHABET
  let s = ''
  for (let i = 0; i < CFG.CODE_LENGTH; i++) {
    s += A[Math.floor(Math.random() * A.length)]
  }
  return s
}

/**
 * 批量生成邀请码
 * event: { count, maxUses, note, batch, orgId, orgName, bindRole, expireDays }
 */
async function generateCodes(openid, event) {
  const auth = await requireAdmin(openid)
  if (!auth.ok) return { code: 403, message: auth.message }

  const count = Math.max(1, Math.min(parseInt(event.count, 10) || 1, CFG.MAX_BATCH_SIZE))
  const maxUses = Math.max(1, parseInt(event.maxUses, 10) || CFG.DEFAULT_MAX_USES)
  const codeCol = db.collection('invite_codes')

  // 名额校验：已发放的「可容纳人数」不能超过内测总额度
  const { data: allCodes } = await codeCol.where({ status: _.neq('disabled') }).limit(1000).get()
  const issuedQuota = allCodes.reduce((sum, c) => sum + (c.max_uses || 1), 0)
  if (issuedQuota + count * maxUses > CFG.BETA_TOTAL_QUOTA) {
    return {
      code: 4007,
      message: `超出内测名额上限（${CFG.BETA_TOTAL_QUOTA}），当前已发放 ${issuedQuota} 个名额`,
      data: { issuedQuota, quota: CFG.BETA_TOTAL_QUOTA, remain: CFG.BETA_TOTAL_QUOTA - issuedQuota }
    }
  }

  // 已存在的码集合，本地查重避免逐个查库
  const existed = new Set(allCodes.map(c => c.code))
  const { data: usedCodes } = await codeCol.where({ status: 'disabled' }).limit(1000).get()
  usedCodes.forEach(c => existed.add(c.code))

  const expireDays = event.expireDays === null ? null : (parseInt(event.expireDays, 10) || CFG.DEFAULT_EXPIRE_DAYS)
  const expireAt = expireDays ? new Date(Date.now() + expireDays * 86400000) : null

  const created = []
  for (let i = 0; i < count; i++) {
    let code = genCode()
    let guard = 0
    while (existed.has(code) && guard < 20) { code = genCode(); guard++ }
    existed.add(code)

    const doc = {
      code,
      status: 'unused',
      max_uses: maxUses,
      used_count: 0,
      used_by: [],
      batch: event.batch || `beta-${new Date().toISOString().slice(0, 10)}`,
      note: event.note || '',
      org_id: event.orgId || auth.user.org_id || '',
      org_name: event.orgName || auth.user.org_name || '',
      bind_role: event.bindRole || '',
      expire_at: expireAt,
      created_by: openid,
      created_by_name: auth.user.nickname || '',
      created_at: db.serverDate(),
      updated_at: db.serverDate()
    }
    const { _id } = await codeCol.add({ data: doc })
    created.push({ id: _id, code, maxUses, expireAt })
  }

  return { code: 0, message: `成功生成 ${created.length} 个邀请码`, data: { list: created } }
}

/** 邀请码列表 event: { status, page, pageSize } */
async function listCodes(openid, event) {
  const auth = await requireAdmin(openid)
  if (!auth.ok) return { code: 403, message: auth.message }

  const page = parseInt(event.page, 10) || 1
  const pageSize = Math.min(parseInt(event.pageSize, 10) || 50, 100)
  const where = {}
  if (event.status && ['unused', 'used', 'disabled'].includes(event.status)) {
    where.status = event.status
  }
  if (event.batch) where.batch = event.batch

  const codeCol = db.collection('invite_codes')
  const { total } = await codeCol.where(where).count()
  const { data: list } = await codeCol
    .where(where)
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()

  return {
    code: 0,
    data: {
      total,
      page,
      pageSize,
      list: list.map(formatCode)
    }
  }
}

function formatCode(c) {
  return {
    id: c._id,
    code: c.code,
    status: c.status,
    maxUses: c.max_uses || 1,
    usedCount: c.used_count || 0,
    usedBy: (c.used_by || []).map(u => ({
      userId: u.user_id,
      nickname: u.nickname || '匿名',
      usedAt: u.used_at
    })),
    batch: c.batch || '',
    note: c.note || '',
    orgName: c.org_name || '',
    bindRole: c.bind_role || '',
    expireAt: c.expire_at || null,
    expired: !!(c.expire_at && new Date(c.expire_at).getTime() < Date.now()),
    createdAt: c.created_at
  }
}

/** 禁用 / 启用邀请码 */
async function setCodeStatus(openid, event, targetStatus) {
  const auth = await requireAdmin(openid)
  if (!auth.ok) return { code: 403, message: auth.message }

  const { codeId, code } = event
  if (!codeId && !code) return { code: -1, message: '缺少 codeId 或 code' }

  const codeCol = db.collection('invite_codes')
  const { data: found } = codeId
    ? await codeCol.where({ _id: codeId }).get()
    : await codeCol.where({ code: (code || '').toUpperCase() }).get()
  if (found.length === 0) return { code: 4004, message: '邀请码不存在' }

  const doc = found[0]
  // 启用时：已用满的码不能改回 unused
  let finalStatus = targetStatus
  if (targetStatus === 'unused' && (doc.used_count || 0) >= (doc.max_uses || 1)) {
    finalStatus = 'used'
  }

  await codeCol.doc(doc._id).update({
    data: { status: finalStatus, updated_at: db.serverDate() }
  })

  return {
    code: 0,
    message: targetStatus === 'disabled' ? '已禁用' : '已启用',
    data: { id: doc._id, code: doc.code, status: finalStatus }
  }
}

/**
 * 核销回收：释放某个已使用的名额
 * event: { codeId | code, targetUserId, kickUser }
 *   kickUser=true 时同时把该用户的 invite_verified 置回 false（下次进入需重新输码）
 */
async function revokeCode(openid, event) {
  const auth = await requireAdmin(openid)
  if (!auth.ok) return { code: 403, message: auth.message }

  const { codeId, code, targetUserId, kickUser } = event
  const codeCol = db.collection('invite_codes')
  const { data: found } = codeId
    ? await codeCol.where({ _id: codeId }).get()
    : await codeCol.where({ code: (code || '').toUpperCase() }).get()
  if (found.length === 0) return { code: 4004, message: '邀请码不存在' }

  const doc = found[0]
  const usedBy = doc.used_by || []
  const target = targetUserId
    ? usedBy.find(u => u.user_id === targetUserId)
    : usedBy[usedBy.length - 1]
  if (!target) return { code: -1, message: '该邀请码没有可回收的使用记录' }

  await codeCol.doc(doc._id).update({
    data: {
      used_count: _.inc(-1),
      used_by: usedBy.filter(u => u.user_id !== target.user_id),
      status: 'unused',
      updated_at: db.serverDate()
    }
  })

  if (kickUser && target.user_id) {
    await db.collection('users').doc(target.user_id).update({
      data: { invite_verified: false, invite_code: '', invite_verified_at: null }
    })
  }

  return {
    code: 0,
    message: '已回收名额',
    data: { code: doc.code, releasedUser: target.nickname || target.user_id }
  }
}

/** 名额统计概览 */
async function getStats(openid) {
  const auth = await requireAdmin(openid)
  if (!auth.ok) return { code: 403, message: auth.message }

  const codeCol = db.collection('invite_codes')
  const { data: all } = await codeCol.limit(1000).get()

  const active = all.filter(c => c.status !== 'disabled')
  const issuedQuota = active.reduce((s, c) => s + (c.max_uses || 1), 0)
  const usedQuota = active.reduce((s, c) => s + (c.used_count || 0), 0)
  const { total: verifiedUsers } = await db.collection('users').where({ invite_verified: true }).count()

  return {
    code: 0,
    data: {
      gateEnabled: CFG.GATE_ENABLED,
      totalQuota: CFG.BETA_TOTAL_QUOTA,   // 内测总名额
      issuedQuota,                         // 已发放名额
      usedQuota,                           // 已核销名额
      remainQuota: CFG.BETA_TOTAL_QUOTA - issuedQuota,
      codeCount: all.length,
      unusedCount: all.filter(c => c.status === 'unused').length,
      usedCount: all.filter(c => c.status === 'used').length,
      disabledCount: all.filter(c => c.status === 'disabled').length,
      verifiedUsers
    }
  }
}
