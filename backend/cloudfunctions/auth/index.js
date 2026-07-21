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
  const { action } = event

  try {
    switch (action) {
      case 'login':
        return await login(OPENID, event)
      case 'getUserInfo':
        return await getUserInfo(OPENID)
      case 'getStats':
        return await getUserStats(OPENID)
      case 'updateRole':
        return await updateRole(OPENID, event)
      case 'setUserProfile':
        return await setUserProfile(OPENID, event)
      case 'searchUsers':
        return await searchUsers(OPENID, event)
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
      data: {
        userId: user._id,
        openid: user.openid,
        nickname: user.nickname || '',
        avatar: user.avatar || '',
        role: user.role || 'employee',
        orgId: user.org_id || '',
        orgName: user.org_name || '',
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
        isNewUser: false
      }
    }
  }

  // 查找演示企业
  const { data: orgs } = await db.collection('organizations')
    .where({ name: db.RegExp({ regexp: '演示企业' }) })
    .get()

  const orgId = orgs.length > 0 ? orgs[0]._id : ''
  const orgName = orgs.length > 0 ? orgs[0].name : ''

  // 创建新用户
  const { _id: userId } = await userCol.add({
    data: {
      openid,
      nickname: '',
      avatar: '',
      role: 'employee',
      org_id: orgId,
      org_name: orgName,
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
    data: {
      userId,
      openid,
      nickname: '',
      avatar: '',
      role: 'employee',
      orgId,
      orgName,
      points: 0,
      isNewUser: true
    }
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
