const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

/**
 * medals 云函数 - 勋章与实体奖牌（V0.1.0 P2）
 *
 * actions:
 *   - listMedals:     勋章墙列表（带当前用户解锁状态）
 *   - listMaterial:   实体奖牌列表（带解锁状态与兑换标记）
 *   - exchangeMedal:  实体奖牌兑换登记（参数 medalId）
 *   - checkUnlock:    检查新解锁（预留，当前返回空）
 *   - initSeed:       初始化配置种子数据（仅 medals 集合为空时）
 *
 * 返回结构与前端 mock-data.js handleMedals 完全对齐（同一契约），
 * 前端将 config/backend-status.js 的 medals 置 true 即可无缝切换。
 */

// ========== 新手基础勋章配置（5 枚，与前端 STARTER_MEDALS 对齐） ==========
const STARTER_MEDAL_SEEDS = [
  { code: 'starter_profile', name: '初来乍到', icon: '🌱', gradient: 'green', condition: { type: 'hasProfile', value: 1 }, desc: '完善个人资料', is_material: false, sort_order: 1 },
  { code: 'starter_signin', name: '启程打卡', icon: '📅', gradient: 'orange', condition: { type: 'totalSignIns', value: 1 }, desc: '完成首次签到', is_material: false, sort_order: 2 },
  { code: 'starter_claim', name: '主动出击', icon: '💪', gradient: 'blue', condition: { type: 'claimedCount', value: 1 }, desc: '认领第一个任务', is_material: false, sort_order: 3 },
  { code: 'starter_note', name: '学而不倦', icon: '📚', gradient: 'purple', condition: { type: 'noteCount', value: 1 }, desc: '发布第一篇笔记', is_material: false, sort_order: 4 },
  { code: 'starter_achieve', name: '初出茅庐', icon: '🎯', gradient: 'gold', condition: { type: 'achievementCount', value: 1 }, desc: '获得首个成就认证', is_material: false, sort_order: 5 }
]

// ========== 进阶勋章配置（12 枚，与前端 config/growth.js 对齐） ==========
const MEDAL_SEEDS = [
  { code: 'signin_7', name: '7天坚持', icon: '📅', gradient: 'green', condition: { type: 'consecutiveDays', value: 7 }, desc: '连续签到 7 天', is_material: false, sort_order: 101 },
  { code: 'signin_100', name: '100天签到', icon: '🥉', gradient: 'orange', condition: { type: 'totalSignIns', value: 100 }, desc: '累计签到 100 天', is_material: false, sort_order: 102 },
  { code: 'signin_365', name: '365天签到', icon: '🥈', gradient: 'gray', condition: { type: 'totalSignIns', value: 365 }, desc: '累计签到 365 天', is_material: false, sort_order: 103 },
  { code: 'signin_1000', name: '1000天签到', icon: '👑', gradient: 'gold', condition: { type: 'totalSignIns', value: 1000 }, desc: '累计签到 1000 天', is_material: false, sort_order: 104 },
  { code: 'signin_1500', name: '1500天签到', icon: '💎', gradient: 'blue', condition: { type: 'totalSignIns', value: 1500 }, desc: '累计签到 1500 天', is_material: false, sort_order: 105 },
  { code: 'first_task', name: '初出茅庐', icon: '🎯', gradient: 'green', condition: { type: 'achievementCount', value: 1 }, desc: '完成第 1 个任务', is_material: false, sort_order: 106 },
  { code: 'task_10', name: '小有所成', icon: '📋', gradient: 'purple', condition: { type: 'achievementCount', value: 10 }, desc: '完成 10 个任务', is_material: false, sort_order: 107 },
  { code: 'task_100', name: '100目标达成', icon: '🏆', gradient: 'orange', condition: { type: 'achievementCount', value: 100 }, desc: '完成 100 个任务', is_material: false, sort_order: 108 },
  { code: 'note_10', name: '学习达人', icon: '📚', gradient: 'purple', condition: { type: 'noteCount', value: 10 }, desc: '发布 10 篇学习笔记', is_material: false, sort_order: 109 },
  { code: 'level_10', name: '独当一面', icon: '🌳', gradient: 'green', condition: { type: 'level', value: 10 }, desc: '等级达到 Lv.10', is_material: false, sort_order: 110 },
  { code: 'pvp_win', name: '初战告捷', icon: '⚔️', gradient: 'red', condition: { type: 'pvpWins', value: 1 }, desc: '赢得 1 场 PVP 对战', is_material: false, sort_order: 111 },
  { code: 'public_good', name: '公益大使', icon: '💗', gradient: 'pink', condition: { type: 'points', value: 5000 }, desc: '累计积分达 5000（公益荣誉）', is_material: false, sort_order: 112 }
]

// ========== 实体奖牌配置（铜/银/金） ==========
const MATERIAL_MEDAL_SEEDS = [
  { code: 'bronze_100', name: '100天铜牌', price: 99, gradient: 'bronze', condition: { type: 'totalSignIns', value: 100 }, conditionDesc: '累计签到满 100 天', is_material: true, sort_order: 101 },
  { code: 'silver_365', name: '365天银牌', price: 199, gradient: 'silver', condition: { type: 'totalSignIns', value: 365 }, conditionDesc: '累计签到满 365 天', is_material: true, sort_order: 102 },
  { code: 'gold_1000', name: '1000天金牌', price: 399, gradient: 'gold', condition: { type: 'totalSignIns', value: 1000 }, conditionDesc: '累计签到满 1000 天', is_material: true, sort_order: 103 }
]

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { action } = event

  try {
    const user = await getUserByOpenid(OPENID)
    if (!user && action !== 'initSeed') {
      return { code: -1, message: '用户不存在，请先登录' }
    }

    switch (action) {
      case 'listMedals':
        return await listMedals(user, event)
      case 'listMaterial':
        return await listMaterial(user, event)
      case 'exchangeMedal':
        return await exchangeMedal(user, event)
      case 'checkUnlock':
        return { code: 0, data: { newlyUnlocked: [] } }
      case 'initSeed':
        return await initSeed()
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[medals] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

// ========== 工具函数 ==========

async function getUserByOpenid(openid) {
  if (!openid) return null
  const { data: users } = await db.collection('users').where({ openid }).get()
  return users.length > 0 ? users[0] : null
}

// 聚合用户勋章统计（与前端 buildMedalStats / withUnlockState 的 stats 字段对齐）
async function getUserMedalStats(user) {
  const [
    { total: achievementCount },
    { total: noteCount },
    { total: claimedCount }
  ] = await Promise.all([
    db.collection('achievements').where({ user_id: user._id }).count().catch(() => ({ total: 0 })),
    db.collection('notes').where({ user_id: user._id }).count().catch(() => ({ total: 0 })),
    // 认领数：多人任务的认领者存在 claimers 数组里，需 or 命中（与 auth getStats 的查询对齐）；
    // tasks 集合没有 user_id 字段，直接查 user_id 会恒为 0
    db.collection('tasks').where(_.or([
      { claimer_id: user._id },
      { 'claimers.user_id': user._id }
    ])).count().catch(() => ({ total: 0 }))
  ])

  // 判断用户是否完善了个人资料
  const hasProfile = (user.nickname && user.nickname !== '新用户' && user.nickname !== '未设置昵称') ? 1 : 0

  return {
    totalSignIns: user.total_sign_ins || 0,
    consecutiveDays: user.consecutive_days || 0,
    achievementCount,
    claimedCount,
    noteCount,
    level: user.level || 1,
    points: user.points || 0,
    pvpWins: user.pvp_wins || 0,
    hasProfile
  }
}

// 与前端 withUnlockState 输出结构一致：保留原配置字段 + unlocked/progress/remaining
function withUnlockState(item, stats) {
  const current = stats[item.condition.type] || 0
  const unlocked = current >= item.condition.value
  const { is_material, sort_order, ...publicFields } = item
  return {
    ...publicFields,
    unlocked,
    progress: Math.min(100, Math.round(current / item.condition.value * 100)),
    remaining: Math.max(0, item.condition.value - current)
  }
}

// 读取配置（集合为空时用内置种子，保证新环境可用）
async function getConfigs(isMaterial) {
  let configs = []
  try {
    const { data } = await db.collection('medals')
      .where({ is_material: isMaterial })
      .orderBy('sort_order', 'asc')
      .limit(100).get()
    configs = data
  } catch (err) {
    console.warn('[medals] read collection failed:', err.message)
  }
  if (configs.length === 0) {
    configs = isMaterial ? MATERIAL_MEDAL_SEEDS : [...STARTER_MEDAL_SEEDS, ...MEDAL_SEEDS]
  }
  return configs
}

// ========== 勋章墙列表 ==========

async function listMedals(user, event) {
  const { userId } = event
  let targetUser = user

  // 如果指定了 userId，则获取该用户的勋章列表
  if (userId && userId !== user._id) {
    const { data: users } = await db.collection('users').doc(userId).get().catch(() => ({ data: null }))
    if (!users) {
      return { code: -1, message: '用户不存在' }
    }
    targetUser = users
  }

  const configs = await getConfigs(false)
  const stats = await getUserMedalStats(targetUser)

  // 确保返回的勋章列表包含新手基础勋章
  let allMedals = configs
  // 如果集合中没有新手基础勋章（可能是旧数据），则添加到返回结果中
  const existingStarterCodes = new Set(allMedals.map(m => m.code))
  const missingStarterMedals = STARTER_MEDAL_SEEDS.filter(m => !existingStarterCodes.has(m.code))
  if (missingStarterMedals.length > 0) {
    allMedals = [...missingStarterMedals, ...allMedals]
  }

  const medals = allMedals.map(c => withUnlockState(c, stats))
  const unlocked = medals.filter(m => m.unlocked).length

  return {
    code: 0,
    data: { medals, unlocked, total: medals.length }
  }
}

// ========== 实体奖牌列表 ==========

async function listMaterial(user, event) {
  const configs = await getConfigs(true)
  const stats = await getUserMedalStats(user)

  // 已兑换记录
  const { data: exchanges } = await db.collection('medal_exchanges')
    .where({ user_id: user._id })
    .limit(100).get().catch(() => ({ data: [] }))
  const exchangedCodes = new Set((exchanges || []).map(e => e.medal_code))

  const list = configs.map(c => ({
    ...withUnlockState(c, stats),
    exchanged: exchangedCodes.has(c.code)
  }))

  return { code: 0, data: { list } }
}

// ========== 实体奖牌兑换登记 ==========

async function exchangeMedal(user, event) {
  const medalId = event.medalId || event.medalCode
  if (!medalId) {
    return { code: -1, message: '缺少 medalId' }
  }

  const configs = await getConfigs(true)
  const medal = configs.find(m => m.code === medalId)
  if (!medal) {
    return { code: -1, message: '奖牌不存在' }
  }

  // 防重复兑换
  const { data: existing } = await db.collection('medal_exchanges')
    .where({ user_id: user._id, medal_code: medalId })
    .limit(1).get().catch(() => ({ data: [] }))
  if (existing.length > 0) {
    return { code: -1, message: '已兑换过该奖牌' }
  }

  // 校验资格
  const stats = await getUserMedalStats(user)
  const current = stats[medal.condition.type] || 0
  if (current < medal.condition.value) {
    return {
      code: -1,
      message: `未满足兑换条件：${medal.conditionDesc}（还差 ${medal.condition.value - current}）`
    }
  }

  // 登记兑换（V0.1.0：记录意向，实际发放走线下流程）
  await db.collection('medal_exchanges').add({
    data: {
      user_id: user._id,
      nickname: user.nickname || '匿名',
      org_id: user.org_id || '',
      medal_code: medalId,
      medal_name: medal.name,
      price: medal.price || 0,
      status: 'registered', // registered / confirmed / shipped / done
      created_at: db.serverDate()
    }
  })

  return {
    code: 0,
    message: '兑换登记成功',
    data: {
      exchanged: true,
      medalId,
      message: `已登记兑换「${medal.name}」，请联系企业管理员确认发货`
    }
  }
}

// ========== 种子数据初始化 ==========

async function initSeed() {
  const { total } = await db.collection('medals').count().catch(() => ({ total: 0 }))
  if (total > 0) {
    return { code: 0, message: 'medals 集合已有配置，跳过初始化', data: { total } }
  }

  const all = [...STARTER_MEDAL_SEEDS, ...MEDAL_SEEDS, ...MATERIAL_MEDAL_SEEDS]
  let created = 0
  for (const item of all) {
    try {
      await db.collection('medals').add({ data: { ...item, created_at: db.serverDate() } })
      created++
    } catch (err) {
      console.error('[initSeed] add failed:', item.code, err.message)
    }
  }

  return { code: 0, message: `勋章配置初始化完成，共 ${created} 条`, data: { created } }
}
