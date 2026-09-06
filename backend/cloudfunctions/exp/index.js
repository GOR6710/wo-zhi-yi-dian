const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const growth = require('./growth-rules') // 成长值计算规则（可配置，见 growth-rules.js）

/**
 * exp 云函数 - 等级/经验值/签到/热力图
 *
 * actions:
 *   - getExpInfo:        获取当前用户等级/经验值/称号
 *   - addExp:            增加经验值（内部调用，处理升级）
 *   - signIn:            每日签到
 *   - getSignInCalendar: 获取签到日历
 *   - getHeatmap:        获取年度热力图数据
 *   - getHeatmapMonth:   获取月度热力图数据
 *   - getTeamHeatmap:    获取团队热力图（管理者视角）
 */

// ========== 等级体系配置 ==========

const LEVEL_TITLES = [
  { min: 1, max: 3, title: '初心者' },
  { min: 4, max: 6, title: '进取者' },
  { min: 7, max: 9, title: '突破者' },
  { min: 10, max: 12, title: '卓越者' },
  { min: 13, max: 999, title: '传奇者' }
]

// 每级升级所需累计经验值
const LEVEL_EXP_TABLE = [
  0,    // Lv.1
  100,  // Lv.2
  300,  // Lv.3
  600,  // Lv.4
  1000, // Lv.5
  1500, // Lv.6
  2200, // Lv.7
  3000, // Lv.8
  4000, // Lv.9
  5500, // Lv.10
  7000, // Lv.11
  9000, // Lv.12
  // Lv.13+ 每级 +2000
]

function getExpToNext(level) {
  if (level < 1) return 100
  if (level <= 12) {
    const current = LEVEL_EXP_TABLE[level - 1] || 0
    const next = LEVEL_EXP_TABLE[level] || (LEVEL_EXP_TABLE[12] + (level - 12) * 2000)
    return next - current
  }
  return 2000
}

function getTitleByLevel(level) {
  for (const t of LEVEL_TITLES) {
    if (level >= t.min && level <= t.max) return t.title
  }
  return '传奇者'
}

// ========== 签到奖励配置 ==========

function getSignInReward(consecutiveDays) {
  // 经验与积分均走 growth-rules.js（v2.0 单一真相源）
  // 经验：基础 +5，连续 7 天 +50，连续 30 天 +200
  const exp = growth.calcSignInExp(consecutiveDays)
  // 积分：基础 +8，连续 3/7/15/30 天分别额外 +5/+15/+30/+50（计入 pointsByOrg 上限折算）
  const points = growth.calcSignInPoints(consecutiveDays)

  // 特殊奖励（与积分里程碑解耦，保留旧设计中的惊喜奖励）
  let special = null
  if (consecutiveDays === 7) special = { type: 'fragment', desc: '随机成就碎片 ×1' }
  else if (consecutiveDays === 14) special = { type: 'title', desc: '限定称号「坚持者」' }
  else if (consecutiveDays === 30) special = { type: 'avatar', desc: '限定角色形象' }

  return { exp, points, special }
}

// ========== 主入口 ==========

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const openid = OPENID || (event && event.openid) || ''
  const { action } = event

  try {
    const user = await getUserByOpenid(openid)
    if (!user) {
      return { code: -1, message: '用户不存在，请先登录' }
    }

    switch (action) {
      case 'getExpInfo':
        return await getExpInfo(user)
      case 'addExp':
        return await addExp(user._id, event.amount || 0, event.type || 'manual', event.reason || '', event.relatedId || '')
      case 'signIn':
        return await signIn(user)
      case 'getSignInCalendar':
        return await getSignInCalendar(user, event)
      case 'getHeatmap':
        return await getHeatmap(user, event)
      case 'getHeatmapMonth':
        return await getHeatmapMonth(user, event)
      case 'getTeamHeatmap':
        return await getTeamHeatmap(user, event)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[exp] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

// ========== 工具函数 ==========

/**
 * 东八区（中国标准时间）当前时间构造函数
 * 作用：屏蔽云函数 UTC 环境与本地时区差异，避免跨日时区偏移下算错日期
 * 参数：无
 * 返回值：Date 对象，已修正为 UTC+8 的等效时间
 * 异常处理：无（纯计算函数）
 */
function nowCST() {
  const local = new Date() // 构造当前本地（或 UTC）时间对象
  const utcMs = local.getTime() + local.getTimezoneOffset() * 60000 // 换算为 UTC 毫秒数
  return new Date(utcMs + 8 * 3600000) // 在 UTC 基础上加 8 小时得到东八区时间
}

/**
 * 将任意 Date 格式化为「YYYY-MM-DD」字符串（东八区语义）
 * 作用：统一 sign_in_date / last_sign_in 等字段的日期字符串格式
 * 参数：d - Date 对象
 * 返回值：字符串，格式 'YYYY-MM-DD'
 * 异常处理：当 d 无效时返回空字符串
 */
function dateStrOfCST(d) {
  if (!d) return '' // 参数为空时返回空字符串防止报错
  const date = d instanceof Date ? d : new Date(d) // 兼容非 Date 入参
  if (isNaN(date.getTime())) return '' // 无效日期时返回空字符串
  const p = (n) => String(n).padStart(2, '0') // 补零工具函数
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}` // 拼接成目标格式
}

/**
 * 通过 openid 查询用户记录
 * 作用：根据微信上下文拿到的 openid 获取 users 集合中的完整用户文档
 * 参数：openid - 字符串，微信用户唯一标识
 * 返回值：用户对象（存在时）或 null（不存在时）
 * 异常处理：数据库查询失败会抛出（由外层 try/catch 兜底）
 */
async function getUserByOpenid(openid) {
  const { data: users } = await db.collection('users')
    .where({ openid })
    .get()
  return users.length > 0 ? users[0] : null
}

/**
 * 获得「今天」的日期字符串（东八区）
 * 作用：签到、日历查询等场景下确定「当日」的基准日期
 * 参数：无
 * 返回值：字符串，格式 'YYYY-MM-DD'
 * 异常处理：无
 */
function getTodayStr() {
  return dateStrOfCST(nowCST()) // 直接调用统一格式化函数
}

/**
 * 获得「昨天」的日期字符串（东八区）
 * 作用：用于判断签到是否连续，即上次签到是否恰为昨天
 * 参数：无
 * 返回值：字符串，格式 'YYYY-MM-DD'
 * 异常处理：无
 */
function getYesterdayStr() {
  const yesterday = nowCST() // 取东八区当前时间
  yesterday.setDate(yesterday.getDate() - 1) // 回退 1 天得到昨天
  return dateStrOfCST(yesterday) // 格式化输出
}

// ========== 等级信息派生（统一使用 v2.0 的 50 级公式，单一真相源 = growth-rules） ==========

/**
 * 由累计经验 totalExp 推导完整等级信息。
 * 与 growth-rules.getUserLevelInfo 对齐，但额外给出「当前级内进度」便于前端展示。
 */
function deriveLevelInfo(totalExp) {
  const info = growth.getUserLevelInfo(totalExp)
  const currentExp = Math.max(0, totalExp - info.threshold)            // 当前级已积累
  const expToNext = info.nextThreshold != null ? Math.max(0, info.nextThreshold - totalExp) : 0
  return { ...info, currentExp, expToNext }
}

// ========== 获取等级信息 ==========

async function getExpInfo(user) {
  const totalExp = user.total_exp || 0
  const li = deriveLevelInfo(totalExp)
  return {
    code: 0,
    data: {
      level: li.level,
      currentExp: li.currentExp,
      expToNext: li.expToNext,
      totalExp,
      title: li.title,
      skinName: li.skinName,
      phase: li.phase,
      consecutiveDays: user.consecutive_days || 0,
      totalSignIns: user.total_sign_ins || 0,
      lastSignIn: user.last_sign_in || null
    }
  }
}

// ========== 增加经验值（核心函数，含升级逻辑） ==========

async function addExp(userId, amount, type, reason, relatedId) {
  if (!userId || amount <= 0) {
    return { code: 0, data: { levelUp: false } }
  }

  const userRef = db.collection('users').doc(userId)
  const { data: user } = await userRef.get().catch(() => ({ data: null }))

  if (!user) {
    return { code: -1, message: '用户不存在' }
  }

  const oldLevel = user.level || 1
  const newTotalExp = (user.total_exp || 0) + amount
  const li = deriveLevelInfo(newTotalExp)
  const newLevel = li.level
  const levelUp = newLevel > oldLevel
  const unlockedFeatures = []

  // 逐个等级记录升级日志 + 解锁功能
  for (let lv = oldLevel + 1; lv <= newLevel; lv++) {
    if (lv === 7) unlockedFeatures.push('pvp_battle')
    await db.collection('exp_logs').add({
      data: {
        user_id: userId,
        type: 'level_up',
        amount: 0,
        from_level: lv - 1,
        to_level: lv,
        reason: 'level_up',
        created_at: db.serverDate()
      }
    })
  }

  // 更新用户数据（total_exp 为唯一真相源，level/title 由其派生）
  await userRef.update({
    data: {
      exp: li.currentExp,
      total_exp: newTotalExp,
      level: newLevel,
      title: li.title,
      exp_to_next: li.expToNext
    }
  })

  // 记录经验日志
  await db.collection('exp_logs').add({
    data: {
      user_id: userId,
      type,
      amount,
      reason: reason || type,
      related_id: relatedId || '',
      created_at: db.serverDate()
    }
  })

  return {
    code: 0,
    data: {
      levelUp,
      oldLevel,
      newLevel,
      newTitle: li.title,
      exp: li.currentExp,
      expToNext: li.expToNext,
      totalExp: newTotalExp,
      unlockedFeatures
    }
  }
}

// ========== 每日签到 ==========

/**
 * 执行每日签到流程
 * 作用：校验重复签到、计算连续天数、发放经验/积分奖励、写入签到记录与流水、
 *      更新 users 表的签到统计字段，并判断是否触发升级。
 * 参数：user - 当前执行签到的用户对象
 * 返回值：{ code, message, data } 结构，签到成功时 code=0，data 包含
 *         连续天数、奖励明细、升级状态与下一里程碑提示等。
 * 异常处理：数据库操作失败由外层 try/catch 兜底并返回 code=-1。
 */
async function signIn(user) {
  const today = getTodayStr() // 东八区「今日」字符串（与签到记录表字段值保持一致）
  const yesterday = getYesterdayStr() // 东八区「昨日」字符串（用于判断是否连续签到）

  // 校验：今日是否已完成签到（防止重复点击导致多次发放奖励）
  const lastSignIn = user.last_sign_in
  if (lastSignIn === today) {
    return { code: -1, message: '今天已经签到过了' }
  }

  // 计算本次签到对应的连续天数：
  // - 若上次签到恰为昨天：在原连续天数基础上 +1（延续连续记录）
  // - 否则（断签或首次签到）：从 1 开始重新计数
  let consecutiveDays = 1
  if (lastSignIn === yesterday) {
    consecutiveDays = (user.consecutive_days || 0) + 1
  }

  // 根据连续天数查询对应的经验/积分/特殊奖励配置
  const rewards = getSignInReward(consecutiveDays)

  // 步骤 1：写入签到明细记录（sign_in_records 集合，永久保存）
  // 唯一索引 (user_id, sign_in_date) 在数据库层保证一天一条
  await db.collection('sign_in_records').add({
    data: {
      user_id: user._id,
      sign_in_date: today,
      consecutive_days: consecutiveDays,
      rewards, // 记录本次签到实际发放的奖励（便于后续审计与补偿）
      created_at: db.serverDate()
    }
  })

  // 步骤 2：更新 users 表的签到统计字段
  // - consecutive_days: 本次算出的连续天数（覆盖原值）
  // - last_sign_in: 本次签到日期
  // - total_sign_ins: 累计签到数原子 +1
  // - points: 余额原子增加本次积分奖励（企业锁定：同时写入 pointsByOrg，并镜像全局 points 供企业/开发者端过渡读取）
  const orgId = user.org_id || ''
  const pbo = user.pointsByOrg || {}
  const orgEntry0 = pbo[orgId] || { balance: 0, history: [] }
  const curBal = orgEntry0.balance || 0
  const creditedPts = growth.applyPointsCap(rewards.points, curBal)
  const newPbo = Object.assign({}, pbo, {
    [orgId]: {
      balance: curBal + creditedPts,
      history: (orgEntry0.history || []).concat([{
        amount: creditedPts,
        earnedAt: new Date().toISOString(),
        spent: 0,
        source: 'sign_in'
      }])
    }
  })

  await db.collection('users').doc(user._id).update({
    data: {
      consecutive_days: consecutiveDays,
      last_sign_in: today,
      total_sign_ins: _.inc(1),
      points: _.inc(creditedPts),
      pointsByOrg: newPbo
    }
  })

  // 步骤 3：写入积分流水（point_transactions），保证积分余额变动可追溯
  // —— 修复【High·积分流水与实际入账不一致】——
  // 旧逻辑：amount = rewards.points（applyPointsCap 折算前的原始奖励），
  //         当用户余额超企业 8000 上限时，钱包实际增加 creditedPts，流水却记录 rewards.points，
  //         导致「流水求和 ≠ 余额」，对账与审计出现永久性差异。
  // 新逻辑：amount = creditedPts（applyPointsCap 折算后的实际入账值），
  //         在 description 中同时记录原值与折算值，便于审计时了解折算情况。
  await db.collection('point_transactions').add({
    data: {
      user_id: user._id,                      // 签到用户 ID（与 users._id 对应）
      type: 'sign_in',                        // 交易类型：签到入账
      amount: creditedPts,                    // 实际入账积分（已按 8000 上限折算）
      // 描述中附加原值与折算说明：若原值与实际值不同说明触发了上限折半，否则正常签到
      description: (creditedPts === rewards.points)
        ? `每日签到奖励（连续${consecutiveDays}天）：+${creditedPts} 积分`
        : `每日签到奖励（连续${consecutiveDays}天）：原+${rewards.points}，实际入账+${creditedPts}（触发企业积分上限折半）`,
      created_at: db.serverDate()             // 交易创建时间（服务器时间，用于排序与过期判定）
    }
  })

  // 步骤 4：调用内部经验累加函数发放经验（可能触发升级与解锁功能）
  const expResult = await addExpInternal(user._id, rewards.exp, 'sign_in', `每日签到（连续${consecutiveDays}天）`, '')

  // 步骤 5：计算下一连续签到里程碑（用于签到成功弹窗提示用户）
  let nextMilestone = null
  if (consecutiveDays < 7) nextMilestone = { days: 7, reward: '随机成就碎片 ×1' }
  else if (consecutiveDays < 14) nextMilestone = { days: 14, reward: '限定称号「坚持者」' }
  else if (consecutiveDays < 30) nextMilestone = { days: 30, reward: '限定角色形象' }

  return {
    code: 0,
    message: '签到成功',
    data: {
      signed: true,
      consecutiveDays, // 本次签到后的连续天数
      totalDays: (user.total_sign_ins || 0) + 1, // 本次签到后的累计签到天数
      rewards: {
        exp: rewards.exp,
        points: rewards.points,
        special: rewards.special // 可能为 null 或特殊奖励对象（碎片/称号/形象）
      },
      leveledUp: expResult.levelUp || false, // 是否触发升级
      newLevel: expResult.levelUp ? expResult.newLevel : (user.level || 1), // 升级后的等级（未升级则返回原等级）
      newTitle: expResult.levelUp ? expResult.newTitle : (user.title || ''), // 升级后的新称号
      unlockedFeatures: expResult.unlockedFeatures || [], // 本次升级解锁的新功能列表
      nextMilestone // 下一个连续签到里程碑提示
    }
  }
}

// ========== 内部 addExp（不通过云函数调用，直接操作数据库） ==========

async function addExpInternal(userId, amount, type, reason, relatedId) {
  if (!userId || amount <= 0) {
    return { levelUp: false }
  }

  const userRef = db.collection('users').doc(userId)
  const { data: user } = await userRef.get().catch(() => ({ data: null }))

  if (!user) return { levelUp: false }

  const oldLevel = user.level || 1
  const newTotalExp = (user.total_exp || 0) + amount
  const li = deriveLevelInfo(newTotalExp)
  const newLevel = li.level
  const levelUp = newLevel > oldLevel
  const unlockedFeatures = []

  for (let lv = oldLevel + 1; lv <= newLevel; lv++) {
    if (lv === 7) unlockedFeatures.push('pvp_battle')
    await db.collection('exp_logs').add({
      data: {
        user_id: userId,
        type: 'level_up',
        amount: 0,
        from_level: lv - 1,
        to_level: lv,
        reason: 'level_up',
        created_at: db.serverDate()
      }
    })
  }

  await userRef.update({
    data: {
      exp: li.currentExp,
      total_exp: newTotalExp,
      level: newLevel,
      title: li.title,
      exp_to_next: li.expToNext
    }
  })

  await db.collection('exp_logs').add({
    data: {
      user_id: userId,
      type,
      amount,
      reason: reason || type,
      related_id: relatedId || '',
      created_at: db.serverDate()
    }
  })

  return {
    levelUp,
    oldLevel,
    newLevel,
    newTitle: li.title,
    unlockedFeatures
  }
}

// ========== 获取签到日历 ==========

/**
 * 获取用户签到日历数据（含当月记录与本周每日状态）
 * 作用：为签到页面提供已签日期、连续天数、本周签到状态等展示数据
 * 参数：user - 当前用户对象；event - 入参：
 *       - month 字段指定查询月份（'YYYY-MM'，缺省为当前月）
 *       - all 字段为真时返回从 2000-01-01 至今的全部历史签到记录（覆盖所有月份）
 * 返回值：{ code, data } 结构，data 含 signedToday/consecutiveDays/weekDays/calendar/historyCount/nextMilestone 等字段
 * 异常处理：数据库查询失败由外层 try/catch 兜底
 */
async function getSignInCalendar(user, event) {
  const now = nowCST() // 取东八区当前时间作为计算基准，避免 UTC 导致周/月边界错位
  const today = getTodayStr() // 东八区「今日」字符串
  // 是否拉取全部历史签到（event.all 为真时返回从 2000 至今的所有记录）
  const fetchAll = !!event.all
  // 计算查询月份：未显式指定则使用当前年月
  const month = event.month || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

  // 计算查询起止日期字符串（用于数据库范围查询）
  let startDate, endDate
  if (fetchAll) {
    // 全量模式：从 2000 年至今，覆盖用户所有历史签到
    startDate = '2000-01-01'
    endDate = today
  } else {
    // 当月模式：仅查询指定月份（默认当前月）
    startDate = `${month}-01`
    const [year, mon] = month.split('-').map(Number)
    // 注意：Date 构造月份参数从 0 开始，所以 new Date(year, mon, 0) 得到当月最后一天
    endDate = `${month}-${String(new Date(year, mon, 0).getDate()).padStart(2, '0')}`
  }

  // ===== 先算本周范围（周一 ~ 周日）=====
  // 周标签：getDay() 返回 0 表示周日，故下标顺序是日、一、二...
  const weekLabels = ['日', '一', '二', '三', '四', '五', '六']
  const dayOfWeek = now.getDay() // 获取东八区当前是周几（0=周日，1=周一...）
  // 计算本周一的日期对象（东八区基准）
  const monday = new Date(now)
  // 周日(0)时要往前推6天；其余情况推到最近的周一
  const diff = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
  monday.setDate(now.getDate() + diff)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  const weekStart = dateStrOfCST(monday)
  const weekEnd = dateStrOfCST(sunday)

  // 实际数据库查询范围 = 业务范围 ∪ 本周范围
  // 【重要】本周可能跨月（如 8/31 周一 ~ 9/6 周日），若只按当月范围查询，
  // 属于上月的那几天永远查不到记录，会被误判成「未签到」。
  // 字符串 'YYYY-MM-DD' 的字典序等价于时间序，可直接比较。
  const qStart = startDate <= weekStart ? startDate : weekStart
  const qEnd = endDate >= weekEnd ? endDate : weekEnd

  // 查询该用户签到记录（按日期升序，便于后续日历/历史展示）
  const { data: records } = await db.collection('sign_in_records')
    .where({
      user_id: user._id,
      sign_in_date: _.gte(qStart).and(_.lte(qEnd))
    })
    .orderBy('sign_in_date', 'asc')
    .get()

  // 将已签到日期转成 Set 结构，以便 O(1) 判断某天是否签到
  // 注意：这里用全量查询结果（含跨月的本周部分），保证本周 7 天判断准确
  const signedDates = new Set(records.map(r => r.sign_in_date))
  // calendar 字段仍按「业务口径」返回：当月模式只回当月，全量模式全回
  const scopedRecords = records.filter(r => r.sign_in_date >= startDate && r.sign_in_date <= endDate)

  // 生成本周一到周日共7天的签到状态数组
  const weekDays = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i) // 从周一往后数 i 天
    const dateStr = dateStrOfCST(d) // 统一格式化
    weekDays.push({
      label: weekLabels[d.getDay()], // 周几标签（如「一」「二」）
      signed: signedDates.has(dateStr), // 该日是否已签到
      isToday: dateStr === today, // 是否恰好是今天（前端用于高亮渲染）
      isFuture: dateStr > today, // 是否未来的日期（前端置灰，避免与「漏签」混淆）
      date: dateStr
    })
  }

  // 根据当前连续天数计算下一里程碑（用于页面「距离 XX 还有 X 天」提示）
  const currentStreak = user.consecutive_days || 0
  let nextMilestone = null
  if (currentStreak < 7) nextMilestone = { days: 7, reward: '随机成就碎片 ×1' }
  else if (currentStreak < 14) nextMilestone = { days: 14, reward: '限定称号「坚持者」' }
  else if (currentStreak < 30) nextMilestone = { days: 30, reward: '限定角色形象' }

  return {
    code: 0,
    data: {
      signedToday: user.last_sign_in === today, // 今日是否已签到
      consecutiveDays: currentStreak, // 当前连续签到天数
      totalDays: user.total_sign_ins || 0, // 累计签到总天数
      lastSignIn: user.last_sign_in || null, // 最近一次签到日期
      weekDays, // 本周 7 天的签到状态数组
      calendar: scopedRecords.map(r => ({
        date: r.sign_in_date,
        signed: true,
        consecutiveDays: r.consecutive_days // 当日签到时的连续天数
      })),
      historyCount: scopedRecords.length, // 业务口径命中的签到总数（全量模式即历史累计天数）
      fetchAll, // 标记是否为全量查询，便于前端区分
      nextMilestone // 下一里程碑提示
    }
  }
}

// ========== 热力图活跃权重配置 ==========
// 不同活动类型的「活跃值」权重，用于综合评判每日活跃强度
const ACTIVITY_WEIGHTS = {
  sign_in: 1,          // 每日签到
  task_create: 2,      // 发布任务
  task_claim: 1,       // 认领任务
  task_submit: 3,      // 提交任务成果
  checkin: 2,          // 任务打卡（每次）
  certify: 5,          // 成就认证通过
  note: 2,             // 发布学习笔记
  other: 1             // 其他经验活动（兜底）
}

// 活动类型中文标签（与前端 heatmap.js 中 formatActivityTypes 保持一致）
const ACTIVITY_LABELS = {
  sign_in: '签到',
  task_create: '发布任务',
  task_claim: '认领任务',
  task_submit: '提交任务',
  checkin: '打卡',
  certify: '认证通过',
  note: '写笔记',
  other: '其他活动'
}

// ========== 获取年度热力图 ==========

/**
 * 获取用户指定年度的活动热力图数据
 * 作用：聚合签到、任务发布/认领/提交、打卡、成就认证、笔记等多来源活动，
 *      按日期统计活跃强度（权重综合评判），用于前端热力图日历渲染与年度统计。
 * 参数：user - 当前用户对象；event - 入参，可选 year 字段指定查询年份（默认当前年）
 * 返回值：{ code, data } 结构，data 含 days / activeDays / totalActivities /
 *         maxStreak / activityTypes / monthlyTrend 等字段，与前端 heatmap.js 直接对齐
 * 异常处理：数据库查询失败由外层 try/catch 兜底
 */
async function getHeatmap(user, event) {
  const now = nowCST() // 东八区当前时间基准
  const year = event.year || now.getFullYear() // 未指定年份时取东八区当前年份

  // 构造该年度的起止日期字符串（数据库查询条件）
  const startDate = `${year}-01-01`
  const endDate = `${year}-12-31`
  const startTs = new Date(startDate)
  const endTs = new Date(endDate + ' 23:59:59')

  // 并行查询七类活动数据（同一用户、同一年度）
  const [
    signInRes,          // 签到记录
    taskCreateRes,      // 我发布的任务
    taskClaimRes,       // 我认领的任务（认领时间）
    submissionsRes,     // 任务提交记录
    checkinRes,         // 打卡记录
    achievementsRes,    // 成就认证通过
    notesRes            // 学习笔记
  ] = await Promise.all([
    // 签到记录（sign_in_date 是字符串，字符串比较即可）
    db.collection('sign_in_records')
      .where({ user_id: user._id, sign_in_date: _.gte(startDate).and(_.lte(endDate)) })
      .get(),
    // 发布任务（按创建时间）
    db.collection('tasks')
      .where({ publisher_id: user._id, created_at: _.gte(startTs).and(_.lte(endTs)) })
      .get(),
    // 认领任务（按认领时间，单人任务在 claimed_at 字段）
    db.collection('tasks')
      .where({ claimer_id: user._id, claimed_at: _.gte(startTs).and(_.lte(endTs)) })
      .get(),
    // 任务提交记录（按提交时间）
    db.collection('task_submissions')
      .where({ submitter_id: user._id, created_at: _.gte(startTs).and(_.lte(endTs)) })
      .get(),
    // 打卡记录（全部，含待审批/已通过/已拒绝，只要打了就算活跃）
    db.collection('checkin_records')
      .where({ user_id: user._id, created_at: _.gte(startTs).and(_.lte(endTs)) })
      .get(),
    // 已认证通过的成就（按认证时间）
    db.collection('achievements')
      .where({ user_id: user._id, certified_at: _.gte(startTs).and(_.lte(endTs)) })
      .get(),
    // 学习笔记（按创建时间）
    db.collection('notes')
      .where({ user_id: user._id, created_at: _.gte(startTs).and(_.lte(endTs)) })
      .get()
  ])

  // 日期 -> 当日活动信息 的映射表
  const dayMap = {}

  /**
   * 往 dayMap 中累加指定类型的活动计数
   */
  function addActivity(dateStr, type, count = 1) {
    if (!dateStr) return
    if (!dayMap[dateStr]) {
      dayMap[dateStr] = { date: dateStr, types: {} }
    }
    dayMap[dateStr].types[type] = (dayMap[dateStr].types[type] || 0) + count
  }

  /**
   * 将 Date（或字符串/时间戳）转为东八区日期字符串
   */
  function getDateStr(date) {
    if (!date) return ''
    const d = date instanceof Date ? date : new Date(date)
    if (isNaN(d.getTime())) return ''
    return dateStrOfCST(d)
  }

  // 聚合：签到
  for (const r of signInRes.data) {
    addActivity(r.sign_in_date, 'sign_in')
  }
  // 聚合：发布任务
  for (const t of taskCreateRes.data) {
    addActivity(getDateStr(t.created_at), 'task_create')
  }
  // 聚合：认领任务
  for (const t of taskClaimRes.data) {
    addActivity(getDateStr(t.claimed_at), 'task_claim')
  }
  // 聚合：任务提交
  for (const sub of submissionsRes.data) {
    addActivity(getDateStr(sub.created_at), 'task_submit')
  }
  // 聚合：打卡
  for (const c of checkinRes.data) {
    addActivity(getDateStr(c.created_at), 'checkin')
  }
  // 聚合：成就认证通过
  for (const ach of achievementsRes.data) {
    addActivity(getDateStr(ach.certified_at), 'certify')
  }
  // 聚合：写笔记
  for (const n of notesRes.data) {
    addActivity(getDateStr(n.created_at), 'note')
  }

  // ========== 计算每日活跃值（综合评判）与等级 ==========
  // 活跃值 = Σ(该类型次数 × 权重)，反映当日「成长投入强度」
  // 热力等级按活跃值分级，比纯计数更能体现综合活跃程度
  const LEVEL_THRESHOLDS = [0, 2, 5, 10, 20] // level 1/2/3/4 的下限（不含 0）

  const days = []
  let activeDays = 0
  let totalActivities = 0   // 总活动次数（纯计数）
  let totalActivityValue = 0 // 总活跃值（加权）
  const typeBreakdown = {}  // 全年各类型活动次数汇总

  for (const dateStr in dayMap) {
    const day = dayMap[dateStr]
    let count = 0       // 当日活动次数
    let value = 0       // 当日活跃值（加权）
    for (const type in day.types) {
      const c = day.types[type]
      count += c
      value += c * (ACTIVITY_WEIGHTS[type] || ACTIVITY_WEIGHTS.other)
      typeBreakdown[type] = (typeBreakdown[type] || 0) + c
    }
    // 按活跃值计算热力等级
    let level = 0
    for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
      if (value >= LEVEL_THRESHOLDS[i]) {
        level = i
        break
      }
    }
    days.push({
      date: dateStr,
      count,        // 当日活动总次数
      value,        // 当日活跃值（综合评判）
      level,        // 热力等级 0-4
      types: day.types // 各类型次数 { sign_in: 1, task_submit: 2, ... }
    })

    if (count > 0) {
      activeDays++
      totalActivities += count
      totalActivityValue += value
    }
  }

  // 按日期升序排序
  days.sort((a, b) => a.date.localeCompare(b.date))

  // 计算年度最长连续活跃天数
  let maxStreak = 0
  let currentStreak = 0
  let prevDate = null
  for (const day of days) {
    if (day.count > 0) {
      if (prevDate) {
        const diff = (new Date(day.date) - new Date(prevDate)) / (1000 * 60 * 60 * 24)
        if (diff === 1) currentStreak++
        else currentStreak = 1
      } else {
        currentStreak = 1
      }
      maxStreak = Math.max(maxStreak, currentStreak)
      prevDate = day.date
    } else {
      currentStreak = 0
    }
  }

  // 活动类型分布（带中文标签，按次数倒序）
  const activityTypes = Object.entries(typeBreakdown)
    .map(([type, count]) => ({
      type,
      label: ACTIVITY_LABELS[type] || type,
      count,
      percent: totalActivities > 0 ? Math.round((count / totalActivities) * 100) : 0
    }))
    .sort((a, b) => b.count - a.count)

  // 月度趋势（12 个月）
  const monthLabels = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']
  const monthlyCounts = new Array(12).fill(0)
  const monthlyValues = new Array(12).fill(0)
  for (const day of days) {
    const month = parseInt(day.date.slice(5, 7), 10) - 1
    monthlyCounts[month] += day.count
    monthlyValues[month] += day.value
  }
  const monthlyTrend = monthLabels.map((label, i) => ({
    label,
    count: monthlyCounts[i],
    value: monthlyValues[i]
  }))

  return {
    code: 0,
    data: {
      year,
      days,                 // 全年每日热力图数据 [{ date, count, value, level, types }]
      activeDays,           // 年度活跃天数
      totalActivities,      // 年度总活动次数
      totalActivityValue,   // 年度总活跃值（加权综合）
      maxStreak,            // 年度最长连续活跃天数
      activityTypes,        // 活动类型分布数组（带标签、次数、百分比）
      monthlyTrend,         // 月度趋势（12 个月）
      monthlyMax: Math.max(...monthlyCounts, 1), // 月度最大值（用于柱状图缩放）
      // 兼容老字段（便于逐步迁移）
      summary: {
        activeDays,
        totalActivities,
        maxStreak,
        typeBreakdown
      }
    }
  }
}

// ========== 获取月度热力图 ==========

/**
 * 获取用户指定月度的热力图数据（简化版，轻量快速）
 * 作用：为成长中心月度视图提供精简的热力图数据，数据量小、加载更快
 * 参数：user - 当前用户对象；event - 可选 year / month 指定查询年月（默认本月）
 * 返回值：{ code, data } 结构，days 格式与 getHeatmap 对齐：{ date, count, value, level, types }
 * 异常处理：数据库查询失败由外层 try/catch 兜底
 */
async function getHeatmapMonth(user, event) {
  const now = nowCST() // 东八区当前时间基准
  const year = event.year || now.getFullYear()
  const month = event.month || (now.getMonth() + 1) // month 在业务入参里是 1-12
  const monthStr = `${year}-${String(month).padStart(2, '0')}`

  // 构造该月起止日期
  const startDate = `${monthStr}-01`
  const lastDay = new Date(year, month, 0).getDate()
  const endDate = `${monthStr}-${String(lastDay).padStart(2, '0')}`
  const endTs = new Date(endDate + ' 23:59:59')

  // 并行查询 5 类主要活动（月度精简版，不含任务发布/认领）
  const [signInRes, submissionsRes, checkinRes, achievementsRes, notesRes] = await Promise.all([
    db.collection('sign_in_records')
      .where({ user_id: user._id, sign_in_date: _.gte(startDate).and(_.lte(endDate)) })
      .get(),
    db.collection('task_submissions')
      .where({ submitter_id: user._id, created_at: _.gte(new Date(startDate)).and(_.lte(endTs)) })
      .get(),
    db.collection('checkin_records')
      .where({ user_id: user._id, created_at: _.gte(new Date(startDate)).and(_.lte(endTs)) })
      .get(),
    db.collection('achievements')
      .where({ user_id: user._id, certified_at: _.gte(new Date(startDate)).and(_.lte(endTs)) })
      .get(),
    db.collection('notes')
      .where({ user_id: user._id, created_at: _.gte(new Date(startDate)).and(_.lte(endTs)) })
      .get()
  ])

  const LEVEL_THRESHOLDS = [0, 2, 5, 10, 20]

  const dayMap = {}
  function add(dateStr, type, count = 1) {
    if (!dateStr) return
    if (!dayMap[dateStr]) dayMap[dateStr] = { date: dateStr, types: {} }
    dayMap[dateStr].types[type] = (dayMap[dateStr].types[type] || 0) + count
  }
  function getDStr(date) {
    if (!date) return ''
    const d = date instanceof Date ? date : new Date(date)
    if (isNaN(d.getTime())) return ''
    return dateStrOfCST(d)
  }

  for (const r of signInRes.data) add(r.sign_in_date, 'sign_in')
  for (const s of submissionsRes.data) add(getDStr(s.created_at), 'task_submit')
  for (const c of checkinRes.data) add(getDStr(c.created_at), 'checkin')
  for (const a of achievementsRes.data) add(getDStr(a.certified_at), 'certify')
  for (const n of notesRes.data) add(getDStr(n.created_at), 'note')

  const days = Object.values(dayMap).map(d => {
    let count = 0, value = 0
    for (const t in d.types) {
      count += d.types[t]
      value += d.types[t] * (ACTIVITY_WEIGHTS[t] || ACTIVITY_WEIGHTS.other)
    }
    let level = 0
    for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
      if (value >= LEVEL_THRESHOLDS[i]) { level = i; break }
    }
    return { date: d.date, count, value, level, types: d.types }
  })
  days.sort((a, b) => a.date.localeCompare(b.date))

  return { code: 0, data: { year, month, days } }
}

// ========== 团队热力图（管理者视角） ==========

/**
 * 管理者视角下的团队活跃度统计
 * 作用：查询同组织所有成员在指定周期（周/月/季度/自定义）内的活动汇总，用于排行和管理视图。
 * 参数：user - 当前用户（需 role === 'leader'）；event - 可选 period 字段（week/month/quarter，默认 week）
 * 返回值：{ code, data } 结构，data 含成员活跃列表 members 与团队统计 teamStats
 * 异常处理：非管理者调用返回 code=-1；数据库查询失败由外层 try/catch 兜底
 */
async function getTeamHeatmap(user, event) {
  // 权限校验：仅管理者（leader 角色）可查看团队数据
  if (user.role !== 'leader') {
    return { code: -1, message: '只有管理者可以查看团队热力图' }
  }

  const period = event.period || 'week' // 默认统计周期：本周
  let startDate // 周期起始日期对象（按东八区计算）
  const now = nowCST() // 东八区当前时间基准

  // 根据 period 计算统计起始日期
  if (period === 'week') {
    const day = now.getDay() || 7 // getDay() 周日=0，这里转成 7 方便统一计算
    startDate = new Date(now)
    startDate.setDate(now.getDate() - day + 1) // 回到本周一
  } else if (period === 'month') {
    startDate = new Date(now.getFullYear(), now.getMonth(), 1) // 本月 1 号
  } else if (period === 'quarter') {
    const q = Math.floor(now.getMonth() / 3) // 本季度是第几季度（0-3）
    startDate = new Date(now.getFullYear(), q * 3, 1) // 本季度第一个月 1 号
  } else {
    // 未识别的 period：默认取最近 7 天
    startDate = new Date(now)
    startDate.setDate(now.getDate() - 7)
  }
  startDate.setHours(0, 0, 0, 0) // 起始日从 00:00:00 开始（配合 created_at 日期比较）
  const startDateStr = dateStrOfCST(startDate) // 签到记录表使用字符串日期，需格式化

  // 查询当前组织下的所有成员（管理者也是组织一员）
  const { data: members } = await db.collection('users')
    .where({ org_id: user.org_id || '' })
    .get()

  // 并行查询每个成员在周期内的三类活动数量（使用 count() 更高效）
  const memberActivities = await Promise.all(members.map(async (m) => {
    const [subs, signIn, achs] = await Promise.all([
      // 任务提交数
      db.collection('task_submissions')
        .where({ submitter_id: m._id, created_at: _.gte(startDate) })
        .count(),
      // 签到天数（签到日期字符串 >= startDateStr）
      db.collection('sign_in_records')
        .where({ user_id: m._id, sign_in_date: _.gte(startDateStr) })
        .count(),
      // 认证通过的成就数
      db.collection('achievements')
        .where({ user_id: m._id, certified_at: _.gte(startDate) })
        .count()
    ])

    const total = subs.total + signIn.total + achs.total
    return {
      userId: m._id,
      nickname: m.nickname || '未设置', // 未设置昵称时使用兜底文案
      avatar: m.avatar || '',
      level: m.level || 1,
      title: m.title || '种子·Lv.1',
      totalActivities: total,
      breakdown: {
        taskSubmit: subs.total,
        signIn: signIn.total,
        certify: achs.total
      }
    }
  }))

  // 按总活跃度倒序排序（用于排行榜展示）
  memberActivities.sort((a, b) => b.totalActivities - a.totalActivities)

  // 团队层面的汇总统计
  const totalActivities = memberActivities.reduce((s, m) => s + m.totalActivities, 0)
  const avgPerMember = members.length > 0 ? totalActivities / members.length : 0
  // 低活跃成员：活跃度低于全组均值 30% 的成员名单（便于管理者跟进）
  const lowActivityMembers = memberActivities.filter(m => m.totalActivities < avgPerMember * 0.3).map(m => m.nickname)

  return {
    code: 0,
    data: {
      members: memberActivities, // 成员列表（已排序）
      teamStats: {
        totalActivities, // 团队总活动数
        avgPerMember: Math.round(avgPerMember * 10) / 10, // 人均活动数（保留 1 位小数）
        memberCount: members.length, // 团队成员总数
        lowActivityMembers // 低活跃成员名单
      }
    }
  }
}

// ========== 导出 addExpInternal 供其他云函数通过 callFunction 调用 ==========

// 注意：其他云函数调用 exp 的 addExp action 时，会走到上面的 addExp 函数
// 但在同一云函数内部（如 signIn），使用 addExpInternal 直接操作
