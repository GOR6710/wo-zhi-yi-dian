const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

// 引入成长规则引擎（提供 applyPointsCap / getZhiScorePointsBonus 等工具）
// 本副本与 tasks/exp/zhiScore/notes 等云函数目录中的 growth-rules.js 同源，
// 由 scripts/sync-growth-rules.js 统一同步，避免各自维护导致的算法不一致。
const growth = require('./growth-rules')

/**
 * catalog 云函数 - 成就图鉴系统
 *
 * actions:
 *   - list:        获取成就图鉴列表（支持分类筛选）
 *   - getProgress: 获取图鉴收集进度
 *   - checkUnlock: 检查并解锁成就（内部调用）
 *   - initSeed:    初始化种子数据（仅首次调用）
 */

// ========== 成就图鉴种子数据（24个） ==========

const ACHIEVEMENT_SEEDS = [
  // 任务达人 (4)
  { code: 'first_task', name: '初出茅庐', description: '完成你的第一个任务', category: 'task', rarity: 'common', icon: '🎯', condition: { type: 'task_completed', threshold: 1 }, rewards: { exp: 20, points: 10 }, sort_order: 1 },
  { code: 'ten_tasks', name: '小有所成', description: '完成10个任务', category: 'task', rarity: 'common', icon: '📋', condition: { type: 'task_completed', threshold: 10 }, rewards: { exp: 30, points: 20 }, sort_order: 2 },
  { code: 'hundred_tasks', name: '百任务成', description: '完成100个任务', category: 'task', rarity: 'rare', icon: '🏅', condition: { type: 'task_completed', threshold: 100 }, rewards: { exp: 100, points: 100 }, sort_order: 3 },
  { code: 'speed_king', name: '速度之王', description: '在任务发布后1小时内完成提交', category: 'task', rarity: 'epic', icon: '⚡', condition: { type: 'fast_submit', threshold: 1 }, rewards: { exp: 50, points: 50 }, sort_order: 4 },

  // 认证之星 (4)
  { code: 'first_five_star', name: '五星好评', description: '获得首次5星认证', category: 'certify', rarity: 'rare', icon: '⭐', condition: { type: 'five_star_count', threshold: 1 }, rewards: { exp: 30, points: 20 }, sort_order: 5 },
  { code: 'ten_five_stars', name: '连续五星', description: '连续10次获得5星认证', category: 'certify', rarity: 'epic', icon: '🌟', condition: { type: 'consecutive_five_star', threshold: 10 }, rewards: { exp: 80, points: 60 }, sort_order: 6 },
  { code: 'zero_reject', name: '零驳回', description: '连续完成20个任务从未被驳回', category: 'certify', rarity: 'legendary', icon: '💎', condition: { type: 'no_reject_streak', threshold: 20 }, rewards: { exp: 120, points: 100, title: '完美主义者' }, sort_order: 7 },
  { code: 'high_scorer', name: '高分选手', description: '累计获得10次95分以上认证', category: 'certify', rarity: 'rare', icon: '🏆', condition: { type: 'high_score_count', threshold: 10 }, rewards: { exp: 50, points: 40 }, sort_order: 8 },

  // 签到达人 (4)
  { code: 'sign_in_7', name: '坚持7天', description: '连续签到7天', category: 'sign_in', rarity: 'common', icon: '📅', condition: { type: 'consecutive_sign_in', threshold: 7 }, rewards: { exp: 20, points: 15 }, sort_order: 9 },
  { code: 'sign_in_14', name: '半月不停', description: '连续签到14天', category: 'sign_in', rarity: 'rare', icon: '🗓️', condition: { type: 'consecutive_sign_in', threshold: 14 }, rewards: { exp: 40, points: 30, title: '坚持者' }, sort_order: 10 },
  { code: 'sign_in_30', name: '月度满勤', description: '连续签到30天', category: 'sign_in', rarity: 'epic', icon: '📆', condition: { type: 'consecutive_sign_in', threshold: 30 }, rewards: { exp: 80, points: 60 }, sort_order: 11 },
  { code: 'sign_in_100', name: '百日不辍', description: '累计签到100天', category: 'sign_in', rarity: 'legendary', icon: '🔆', condition: { type: 'total_sign_in', threshold: 100 }, rewards: { exp: 150, points: 120 }, sort_order: 12 },

  // PVP 战神 (4)
  { code: 'pvp_first_win', name: '初战告捷', description: '赢得第一场PVP对战', category: 'pvp', rarity: 'rare', icon: '⚔️', condition: { type: 'pvp_win', threshold: 1 }, rewards: { exp: 30, points: 20 }, sort_order: 13, is_hidden: false },
  { code: 'pvp_ten_streak', name: '十连胜', description: 'PVP对战10连胜', category: 'pvp', rarity: 'legendary', icon: '🔥', condition: { type: 'pvp_streak', threshold: 10 }, rewards: { exp: 120, points: 100, title: '战神' }, sort_order: 14 },
  { code: 'pvp_rank_master', name: '段位王者', description: '达到铂金段位', category: 'pvp', rarity: 'legendary', icon: '👑', condition: { type: 'pvp_rank', threshold: 3800 }, rewards: { exp: 100, points: 80 }, sort_order: 15 },
  { code: 'pvp_50_wins', name: '常胜将军', description: 'PVP累计胜利50场', category: 'pvp', rarity: 'epic', icon: '🛡️', condition: { type: 'pvp_win', threshold: 50 }, rewards: { exp: 80, points: 60 }, sort_order: 16 },

  // 社交达人 (4)
  { code: 'first_share', name: '分享之星', description: '首次分享成就海报', category: 'social', rarity: 'common', icon: '📤', condition: { type: 'share_count', threshold: 1 }, rewards: { exp: 10, points: 10 }, sort_order: 17 },
  { code: 'ten_shares', name: '邀请达人', description: '分享10次成就海报', category: 'social', rarity: 'rare', icon: '📨', condition: { type: 'share_count', threshold: 10 }, rewards: { exp: 40, points: 30 }, sort_order: 18 },
  { code: 'fifty_shares', name: '人气王', description: '分享50次成就海报', category: 'social', rarity: 'epic', icon: '🎊', condition: { type: 'share_count', threshold: 50 }, rewards: { exp: 80, points: 60 }, sort_order: 19 },
  { code: 'task_publisher', name: '发任务达人', description: '发布20个任务', category: 'social', rarity: 'rare', icon: '📝', condition: { type: 'task_published', threshold: 20 }, rewards: { exp: 40, points: 30 }, sort_order: 20 },

  // 成长之路 (4)
  { code: 'level_5', name: '初露锋芒', description: '达到等级 Lv.5', category: 'growth', rarity: 'common', icon: '🌱', condition: { type: 'level', threshold: 5 }, rewards: { exp: 30, points: 20 }, sort_order: 21 },
  { code: 'level_10', name: '独当一面', description: '达到等级 Lv.10', category: 'growth', rarity: 'rare', icon: '🌳', condition: { type: 'level', threshold: 10 }, rewards: { exp: 60, points: 50 }, sort_order: 22 },
  { code: 'level_15', name: '登峰造极', description: '达到等级 Lv.15', category: 'growth', rarity: 'epic', icon: '🏔️', condition: { type: 'level', threshold: 15 }, rewards: { exp: 100, points: 80 }, sort_order: 23 },
  { code: 'level_20', name: '传奇降临', description: '达到等级 Lv.20', category: 'growth', rarity: 'legendary', icon: '🌈', condition: { type: 'level', threshold: 20 }, rewards: { exp: 200, points: 150, title: '传奇者' }, sort_order: 24 }
]

// ========== 主入口 ==========

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const openid = OPENID || (event && event.openid) || ''
  const { action } = event

  try {
    // initSeed 不需要用户身份验证
    if (action === 'initSeed') {
      return await initSeed()
    }

    const user = await getUserByOpenid(openid)
    if (!user) {
      return { code: -1, message: '用户不存在，请先登录' }
    }

    switch (action) {
      case 'list':
        return await listCatalog(user, event)
      case 'getProgress':
        return await getProgress(user)
      case 'checkUnlock':
        return await checkUnlock(user, event)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[catalog] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

// ========== 工具函数 ==========

async function getUserByOpenid(openid) {
  const { data: users } = await db.collection('users')
    .where({ openid })
    .get()
  return users.length > 0 ? users[0] : null
}

// ========== 获取成就图鉴列表 ==========

async function listCatalog(user, event) {
  const category = event.category || ''

  // 确保种子数据已初始化
  await ensureSeed()

  let query = db.collection('achievement_catalog')
  if (category && category !== 'all') {
    query = query.where({ category })
  }

  const { data: catalog } = await query
    .orderBy('sort_order', 'asc')
    .get()

  // 获取用户已解锁列表
  const unlockedSet = new Set(user.unlocked_achievements || [])

  // 标记已解锁/未解锁
  const result = catalog.map(item => {
    const unlocked = unlockedSet.has(item._id)
    return {
      id: item._id,
      code: item.code,
      name: unlocked ? item.name : (item.is_hidden ? '???' : item.name),
      description: unlocked ? item.description : (item.is_hidden ? '隐藏成就' : item.description),
      category: item.category,
      rarity: item.rarity,
      icon: unlocked ? item.icon : '🔒',
      condition: unlocked ? item.condition : null,
      rewards: unlocked ? item.rewards : null,
      isHidden: item.is_hidden || false,
      unlocked,
      unlockedAt: null, // 可从 exp_logs 查询，这里简化
      sortOrder: item.sort_order
    }
  })

  return { code: 0, data: result }
}

// ========== 获取收集进度 ==========

async function getProgress(user) {
  await ensureSeed()

  const { total: totalCatalog } = await db.collection('achievement_catalog').count()
  const unlockedCount = (user.unlocked_achievements || []).length

  // 按分类统计
  const { data: catalog } = await db.collection('achievement_catalog').get()
  const categoryStats = {}
  const rarityStats = { common: { total: 0, unlocked: 0 }, rare: { total: 0, unlocked: 0 }, epic: { total: 0, unlocked: 0 }, legendary: { total: 0, unlocked: 0 } }

  const unlockedSet = new Set(user.unlocked_achievements || [])

  for (const item of catalog) {
    if (!categoryStats[item.category]) {
      categoryStats[item.category] = { total: 0, unlocked: 0 }
    }
    categoryStats[item.category].total++
    if (unlockedSet.has(item._id)) {
      categoryStats[item.category].unlocked++
      rarityStats[item.rarity].unlocked++
    }
    rarityStats[item.rarity].total++
  }

  return {
    code: 0,
    data: {
      total: totalCatalog,
      unlocked: unlockedCount,
      progress: totalCatalog > 0 ? Math.round(unlockedCount / totalCatalog * 100) : 0,
      categoryStats,
      rarityStats
    }
  }
}

// ========== 检查并解锁成就 ==========

async function checkUnlock(user, event) {
  const { conditionType, currentValue } = event

  if (!conditionType) {
    return { code: -1, message: '缺少 conditionType' }
  }

  await ensureSeed()

  // 查找符合条件类型的未解锁成就
  const { data: catalog } = await db.collection('achievement_catalog')
    .where({
      'condition.type': conditionType
    })
    .get()

  const unlockedSet = new Set(user.unlocked_achievements || [])
  const newlyUnlocked = []

  for (const item of catalog) {
    // 已解锁则跳过
    if (unlockedSet.has(item._id)) continue

    // 检查是否达到条件
    if (currentValue >= item.condition.threshold) {
      // 解锁成就
      newlyUnlocked.push(item)

      // 添加到用户已解锁列表
      await db.collection('users').doc(user._id).update({
        data: {
          unlocked_achievements: _.push(item._id)
        }
      })

      // 发放奖励
      if (item.rewards) {
        // 积分奖励 —— 修复【High·成就奖励只更新全局 points，未同步 pointsByOrg 企业余额】
        // 旧逻辑：仅对 users.points 做 _.inc(points)，未按企业分桶写入 pointsByOrg，
        //         导致企业侧（enterprise-web）读取 pointsByOrg 余额与小程序（读全局 points）不一致，
        //         也绕过了 8000 上限折半机制（防通胀的 applyPointsCap 未执行）。
        // 新逻辑：
        //   1. 根据用户 org_id 定位当前企业桶的余额；
        //   2. 调用 growth.applyPointsCap 对原始奖励做上限折半；
        //   3. 双写：users.points 镜像 + users.pointsByOrg[orgId] 分桶 + history 流水追加；
        //   4. point_transactions 记录实际入账金额，description 注明原值与折算说明。
        if (item.rewards.points > 0) {
          // 用户所属企业 ID（缺失则不写入分桶，仅走全局 points 镜像，兼容未初始化 org_id 的老用户）
          const orgId = (user.org_id || '').trim()
          // 读取当前 pointsByOrg 分桶结构（可能为空对象或已有多企业余额）
          const pbo = user.pointsByOrg || {}
          // 该用户在当前企业下的「现有余额」与「历史 earned/spent 记录」（缺省默认 0 + 空数组）
          const orgEntry0 = (orgId && pbo[orgId]) || { balance: 0, history: [] }
          const curBal = orgEntry0.balance || 0
          // 原始奖励积分（成就图鉴配置的名义值，可能被上限折算）
          const rawPoints = item.rewards.points
          // 应用单企业 8000 上限折半（防通胀机制，与任务/签到入账口径一致）
          const creditedPts = growth.applyPointsCap(rawPoints, curBal)

          // 构造 users 表更新对象：points 镜像原子增量
          const userPatch = { points: _.inc(creditedPts) }
          // 仅当存在有效 org_id 时才写入分企业桶（避免空字符串 key 的脏数据）
          if (orgId) {
            userPatch.pointsByOrg = Object.assign({}, pbo, {
              [orgId]: {
                // 分桶余额 = 旧余额 + 实际入账积分
                balance: curBal + creditedPts,
                // history 追加一条来源记录（供季度过期 30% 核销遍历使用）
                history: (orgEntry0.history || []).concat([{
                  amount: creditedPts,        // 实际入账积分（已按上限折算）
                  earnedAt: new Date().toISOString(),  // 入账时间戳（ISO 字符串）
                  spent: 0,                   // 已消耗积分（成就解锁为赚取，=0）
                  expiredAmt: 0,              // 已过期核销积分（季度过期脚本扣减时回填）
                  source: 'achievement_unlock', // 来源类型：成就解锁
                  achievementId: item._id     // 关联成就 ID（便于审计追溯）
                }])
              }
            })
          }
          // 执行 users 表更新
          await db.collection('users').doc(user._id).update({ data: userPatch })

          // 写入积分流水（point_transactions）：amount 为实际入账 creditedPts
          await db.collection('point_transactions').add({
            data: {
              user_id: user._id,                                     // 收益人 ID（users._id）
              type: 'achievement_unlock',                            // 交易类型：成就解锁
              amount: creditedPts,                                   // 实际入账积分（已折算）
              achievement_id: item._id,                              // 关联成就 ID
              // 描述中区分「原值」与「实际入账」：触发上限折半时注明「上限折半」字样，便于审计
              description: (creditedPts === rawPoints)
                ? `解锁成就「${item.name}」奖励：+${creditedPts} 积分`
                : `解锁成就「${item.name}」：原+${rawPoints}，实际入账+${creditedPts}（触发企业积分上限折半）`,
              created_at: db.serverDate()                            // 交易创建时间（服务端时钟，用于排序与过期判定）
            }
          })
        }

        // 经验奖励（通过调用 exp 云函数）
        if (item.rewards.exp > 0) {
          try {
            await cloud.callFunction({
              name: 'exp',
              data: {
                action: 'addExp',
                amount: item.rewards.exp,
                type: 'achievement_unlock',
                reason: `解锁成就「${item.name}」`,
                relatedId: item._id
              }
            })
          } catch (e) {
            console.error('[checkUnlock] addExp error:', e)
          }
        }

        // 称号奖励
        if (item.rewards.title) {
          await db.collection('users').doc(user._id).update({
            data: { title: item.rewards.title }
          })
        }
      }

      // 记录经验日志
      await db.collection('exp_logs').add({
        data: {
          user_id: user._id,
          type: 'achievement_unlock',
          amount: item.rewards?.exp || 0,
          reason: `解锁成就「${item.name}」`,
          related_id: item._id,
          created_at: db.serverDate()
        }
      })
    }
  }

  return {
    code: 0,
    data: {
      newlyUnlocked: newlyUnlocked.map(item => ({
        id: item._id,
        code: item.code,
        name: item.name,
        description: item.description,
        icon: item.icon,
        rarity: item.rarity,
        category: item.category,
        rewards: item.rewards
      }))
    }
  }
}

// ========== 初始化种子数据 ==========

async function initSeed() {
  const results = []

  for (const seed of ACHIEVEMENT_SEEDS) {
    // 检查是否已存在
    const { data: existing } = await db.collection('achievement_catalog')
      .where({ code: seed.code })
      .get()

    if (existing.length > 0) {
      results.push({ code: seed.code, status: 'exists' })
      continue
    }

    await db.collection('achievement_catalog').add({
      data: {
        ...seed,
        is_hidden: seed.is_hidden || false,
        created_at: db.serverDate()
      }
    })
    results.push({ code: seed.code, status: 'created' })
  }

  return { code: 0, message: `种子数据初始化完成: ${results.length} 条`, data: results }
}

// ========== 确保种子数据已初始化 ==========

async function ensureSeed() {
  try {
    const { total } = await db.collection('achievement_catalog').count()
    if (total === 0) {
      await initSeed()
    }
  } catch (e) {
    // 集合可能不存在，尝试初始化
    try {
      await db.createCollection('achievement_catalog')
      await initSeed()
    } catch (e2) {
      console.error('[ensureSeed] error:', e2)
    }
  }
}
