const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

/**
 * auth 云函数 - 微信登录与用户体系
 *
 * actions:
 *   - login: 微信登录，自动创建用户（默认角色 employee，0.0.1版本手动配置角色）
 *   - getUserInfo: 获取当前用户信息
 *   - getStats: 获取用户统计概览（个人中心数据）
 *   - updateRole: 更新用户角色（0.0.1版本手动配置 leader/employee）
 *   - setUserProfile: 设置用户头像和昵称
 */
exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const openid = OPENID || (event && event.openid) || ''
  const { action } = event

  try {
    switch (action) {
      case 'login':
        return await login(openid, event)
      case 'getUserInfo':
        return await getUserInfo(openid)
      case 'getStats':
        return await getUserStats(openid)
      case 'updateRole':
        return await updateRole(openid, event)
      case 'setUserProfile':
        return await setUserProfile(openid, event)
      case 'searchUsers':
        return await searchUsers(openid, event)
      case 'register':
        return await register(openid, event)
      case 'searchOrgs':
        return await searchOrgs(openid, event)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[auth] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

/**
 * 微信登录
 * 1. 根据 openid 查找用户
 * 2. 不存在则创建（默认 employee 角色，绑定到演示企业）
 * 3. 返回用户信息
 */
async function login(openid, event) {
  if (!openid) {
    return { code: -1, message: '无法获取 openid' }
  }

  const userCol = db.collection('users')

  // 查找用户
  const { data: existingUsers } = await userCol
    .where({ openid })
    .get()

  if (existingUsers.length > 0) {
    const user = existingUsers[0]
    // 更新最后登录时间
    await userCol.doc(user._id).update({
      data: { last_login_at: db.serverDate() }
    })
    return {
      code: 0,
      message: '登录成功',
      data: { ...buildUserResponse(user), isNewUser: !user.org_id }
    }
  }

  // 新用户：暂不绑定企业，等引导页 register 完成（用 org_id 是否为空判断是否需要引导）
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
      created_at: db.serverDate(),
      last_login_at: db.serverDate()
    }
  })

  return {
    code: 0,
    message: '注册成功',
    data: { ...buildUserResponse({ _id: userId, openid, role: 'employee' }), isNewUser: true }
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
  if (nickname) updateData.nickname = nickname
  if (avatar) updateData.avatar = avatar
  updateData.updated_at = db.serverDate()

  await db.collection('users').doc(users[0]._id).update({
    data: updateData
  })

  return {
    code: 0,
    message: '资料更新成功',
    data: { nickname, avatar }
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
    pvpRankScore: user.pvp_rank_score || 0
  }
}

// 写入 / 补全用户的企业与身份
async function finalizeUser(openid, { orgId, orgName, role, isFounder, nickname, avatar }) {
  const userCol = db.collection('users')
  const { data: users } = await userCol.where({ openid }).get()

  const updateData = {
    role,
    org_id: orgId,
    org_name: orgName,
    is_founder: !!isFounder,
    onboarded: true,
    status: 'active',
    updated_at: db.serverDate()
  }
  if (nickname) updateData.nickname = nickname
  if (avatar) updateData.avatar = avatar

  if (users.length === 0) {
    await userCol.add({
      data: {
        openid,
        nickname: nickname || '',
        avatar: avatar || '',
        ...updateData,
        // 养成 / PVP 等字段默认值
        level: 1, exp: 0, exp_to_next: 100, total_exp: 0, title: '初心者',
        consecutive_days: 0, total_sign_ins: 0,
        unlocked_achievements: [], achievement_fragments: [],
        pvp_rank: 'bronze_iii', pvp_rank_score: 0, pvp_wins: 0, pvp_losses: 0,
        pvp_max_streak: 0, pvp_current_streak: 0, pvp_last_battle_at: null,
        pvp_cooldown_until: null, pvp_today_count: 0, pvp_today_date: '',
        created_at: db.serverDate(), last_login_at: db.serverDate()
      }
    })
  } else {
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
    return { code: 0, message: '企业创建成功', data: user }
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
  return { code: 0, message: '加入成功', data: user }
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

  // 并行统计 4 项数据，减少等待时间
  const [
    { total: publishedTotal },
    { total: claimedTotal },
    { total: pendingTotal },
    { total: achievementTotal },
    { total: orgUserCount },
    { total: orgCompletedCount },
    { total: orgPendingApprovalCount }
  ] = await Promise.all([
    db.collection('tasks').where({ publisher_id: user._id }).count(),
    db.collection('tasks').where({ claimer_id: user._id }).count(),
    db.collection('tasks').where({ publisher_id: user._id, status: 'pending' }).count(),
    db.collection('achievements').where({ user_id: user._id }).count(),
    // V0.1.0 企业端统计字段
    db.collection('users').where({ org_id: user.org_id || 'none' }).count(),
    db.collection('tasks').where({ org_id: user.org_id || 'none', status: 'completed' }).count(),
    db.collection('tasks').where({ org_id: user.org_id || 'none', approval_status: 'pending' }).count()
  ])

  return {
    code: 0,
    data: {
      points: user.points || 0,
      publishedCount: publishedTotal,
      claimedCount: claimedTotal,
      pendingCount: pendingTotal,
      achievementCount: achievementTotal,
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
