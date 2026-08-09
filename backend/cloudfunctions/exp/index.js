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
  // 基础经验（规则见 growth-rules.js，保持单一真相源）
  const exp = growth.calcSignInExp(consecutiveDays)
  // 基础积分
  let points = 5
  if (consecutiveDays >= 30) points = 100
  else if (consecutiveDays >= 14) points = 50
  else if (consecutiveDays >= 7) points = 30
  else if (consecutiveDays >= 5) points = 15
  else if (consecutiveDays >= 3) points = 10

  // 特殊奖励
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

async function getUserByOpenid(openid) {
  const { data: users } = await db.collection('users')
    .where({ openid })
    .get()
  return users.length > 0 ? users[0] : null
}

function getTodayStr() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function getYesterdayStr() {
  const now = new Date()
  now.setDate(now.getDate() - 1)
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

// ========== 获取等级信息 ==========

async function getExpInfo(user) {
  const level = user.level || 1
  const expToNext = user.exp_to_next || getExpToNext(level)
  const currentExp = user.exp || 0
  return {
    code: 0,
    data: {
      level,
      currentExp,
      expToNext,
      totalExp: user.total_exp || 0,
      title: user.title || getTitleByLevel(level),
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
  const oldExp = user.exp || 0
  const oldExpToNext = user.exp_to_next || 100
  let newExp = oldExp + amount
  let newTotalExp = (user.total_exp || 0) + amount
  let newLevel = oldLevel
  let newTitle = user.title || getTitleByLevel(oldLevel)
  let levelUp = false
  const unlockedFeatures = []

  // 检查升级
  while (newExp >= (newLevel === oldLevel ? oldExpToNext : getExpToNext(newLevel))) {
    const need = newLevel === oldLevel ? oldExpToNext : getExpToNext(newLevel)
    newExp -= need
    newLevel++
    newTitle = getTitleByLevel(newLevel)
    levelUp = true

    // 检查解锁功能
    if (newLevel === 7) {
      unlockedFeatures.push('pvp_battle')
    }

    // 记录升级日志
    await db.collection('exp_logs').add({
      data: {
        user_id: userId,
        type: 'level_up',
        amount: 0,
        from_level: newLevel - 1,
        to_level: newLevel,
        reason: 'level_up',
        created_at: db.serverDate()
      }
    })
  }

  // 计算新的 exp_to_next
  const newExpToNext = getExpToNext(newLevel)

  // 更新用户数据
  await userRef.update({
    data: {
      exp: newExp,
      total_exp: newTotalExp,
      level: newLevel,
      title: newTitle,
      exp_to_next: newExpToNext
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
      newTitle,
      exp: newExp,
      expToNext: newExpToNext,
      totalExp: newTotalExp,
      unlockedFeatures
    }
  }
}

// ========== 每日签到 ==========

async function signIn(user) {
  const today = getTodayStr()
  const yesterday = getYesterdayStr()

  // 检查今天是否已签到
  const lastSignIn = user.last_sign_in
  if (lastSignIn === today) {
    return { code: -1, message: '今天已经签到过了' }
  }

  // 计算连续天数
  let consecutiveDays = 1
  if (lastSignIn === yesterday) {
    consecutiveDays = (user.consecutive_days || 0) + 1
  }

  // 获取签到奖励
  const rewards = getSignInReward(consecutiveDays)

  // 1. 写入签到记录
  await db.collection('sign_in_records').add({
    data: {
      user_id: user._id,
      sign_in_date: today,
      consecutive_days: consecutiveDays,
      rewards,
      created_at: db.serverDate()
    }
  })

  // 2. 更新用户签到字段
  await db.collection('users').doc(user._id).update({
    data: {
      consecutive_days: consecutiveDays,
      last_sign_in: today,
      total_sign_ins: _.inc(1),
      // 签到积分直接加到余额
      points: _.inc(rewards.points)
    }
  })

  // 3. 记录积分流水
  await db.collection('point_transactions').add({
    data: {
      user_id: user._id,
      type: 'sign_in',
      amount: rewards.points,
      description: `每日签到奖励（连续${consecutiveDays}天）`,
      created_at: db.serverDate()
    }
  })

  // 4. 增加经验值（通过内部调用 addExp 逻辑）
  const expResult = await addExpInternal(user._id, rewards.exp, 'sign_in', `每日签到（连续${consecutiveDays}天）`, '')

  // 5. 计算下个里程碑
  let nextMilestone = null
  if (consecutiveDays < 7) nextMilestone = { days: 7, reward: '随机成就碎片 ×1' }
  else if (consecutiveDays < 14) nextMilestone = { days: 14, reward: '限定称号「坚持者」' }
  else if (consecutiveDays < 30) nextMilestone = { days: 30, reward: '限定角色形象' }

  return {
    code: 0,
    message: '签到成功',
    data: {
      signed: true,
      consecutiveDays,
      totalDays: (user.total_sign_ins || 0) + 1,
      rewards: {
        exp: rewards.exp,
        points: rewards.points,
        special: rewards.special
      },
      leveledUp: expResult.levelUp || false,
      newLevel: expResult.levelUp ? expResult.newLevel : (user.level || 1),
      newTitle: expResult.levelUp ? expResult.newTitle : (user.title || ''),
      unlockedFeatures: expResult.unlockedFeatures || [],
      nextMilestone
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
  const oldExp = user.exp || 0
  const oldExpToNext = user.exp_to_next || 100
  let newExp = oldExp + amount
  let newTotalExp = (user.total_exp || 0) + amount
  let newLevel = oldLevel
  let newTitle = user.title || getTitleByLevel(oldLevel)
  let levelUp = false
  const unlockedFeatures = []

  while (newExp >= (newLevel === oldLevel ? oldExpToNext : getExpToNext(newLevel))) {
    const need = newLevel === oldLevel ? oldExpToNext : getExpToNext(newLevel)
    newExp -= need
    newLevel++
    newTitle = getTitleByLevel(newLevel)
    levelUp = true

    if (newLevel === 7) unlockedFeatures.push('pvp_battle')

    await db.collection('exp_logs').add({
      data: {
        user_id: userId,
        type: 'level_up',
        amount: 0,
        from_level: newLevel - 1,
        to_level: newLevel,
        reason: 'level_up',
        created_at: db.serverDate()
      }
    })
  }

  const newExpToNext = getExpToNext(newLevel)

  await userRef.update({
    data: {
      exp: newExp,
      total_exp: newTotalExp,
      level: newLevel,
      title: newTitle,
      exp_to_next: newExpToNext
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
    newTitle,
    unlockedFeatures
  }
}

// ========== 获取签到日历 ==========

async function getSignInCalendar(user, event) {
  const month = event.month || getTodayStr().slice(0, 7) // '2026-07'

  // 查询当月签到记录
  const startDate = `${month}-01`
  const [year, mon] = month.split('-').map(Number)
  const endDate = `${month}-${String(new Date(year, mon, 0).getDate()).padStart(2, '0')}`

  const { data: records } = await db.collection('sign_in_records')
    .where({
      user_id: user._id,
      sign_in_date: _.gte(startDate).and(_.lte(endDate))
    })
    .orderBy('sign_in_date', 'asc')
    .get()

  // 构建已签到日期集合
  const signedDates = new Set(records.map(r => r.sign_in_date))
  const today = getTodayStr()

  // 构建本周签到状态（周一到周日）
  const now = new Date()
  const dayOfWeek = now.getDay() // 0=周日, 1=周一...
  const weekLabels = ['日', '一', '二', '三', '四', '五', '六']

  // 计算本周一日期
  const monday = new Date(now)
  const diff = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
  monday.setDate(now.getDate() + diff)

  const weekDays = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    weekDays.push({
      label: weekLabels[d.getDay()],
      signed: signedDates.has(dateStr),
      isToday: dateStr === today,
      date: dateStr
    })
  }

  // 计算下个里程碑
  const currentStreak = user.consecutive_days || 0
  let nextMilestone = null
  if (currentStreak < 7) nextMilestone = { days: 7, reward: '随机成就碎片 ×1' }
  else if (currentStreak < 14) nextMilestone = { days: 14, reward: '限定称号「坚持者」' }
  else if (currentStreak < 30) nextMilestone = { days: 30, reward: '限定角色形象' }

  return {
    code: 0,
    data: {
      signedToday: user.last_sign_in === today,
      consecutiveDays: currentStreak,
      totalDays: user.total_sign_ins || 0,
      lastSignIn: user.last_sign_in || null,
      weekDays,
      calendar: records.map(r => ({
        date: r.sign_in_date,
        signed: true,
        consecutiveDays: r.consecutive_days
      })),
      nextMilestone
    }
  }
}

// ========== 获取年度热力图 ==========

async function getHeatmap(user, event) {
  const year = event.year || new Date().getFullYear()

  // 查询该年度所有活动数据
  const startDate = `${year}-01-01`
  const endDate = `${year}-12-31`

  // 并行查询各类活动
  const [
    submissionsRes,
    achievementsRes,
    signInRes,
    expLogsRes
  ] = await Promise.all([
    // 任务提交
    db.collection('task_submissions')
      .where({ submitter_id: user._id, created_at: _.gte(new Date(startDate)).and(_.lte(new Date(endDate))) })
      .get(),
    // 任务认证通过
    db.collection('achievements')
      .where({ user_id: user._id, certified_at: _.gte(new Date(startDate)).and(_.lte(new Date(endDate))) })
      .get(),
    // 签到记录
    db.collection('sign_in_records')
      .where({ user_id: user._id, sign_in_date: _.gte(startDate).and(_.lte(endDate)) })
      .get(),
    // 经验日志（其他活动）
    db.collection('exp_logs')
      .where({ user_id: user._id, created_at: _.gte(new Date(startDate)).and(_.lte(new Date(endDate))) })
      .get()
  ])

  // 按日期聚合
  const dayMap = {}

  function addActivity(dateStr, type, count = 1) {
    if (!dayMap[dateStr]) {
      dayMap[dateStr] = { date: dateStr, level: 0, activities: {} }
    }
    dayMap[dateStr].activities[type] = (dayMap[dateStr].activities[type] || 0) + count
  }

  function getDateStr(date) {
    if (!date) return ''
    const d = date instanceof Date ? date : new Date(date)
    if (isNaN(d.getTime())) return ''
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }

  // 任务提交
  for (const sub of submissionsRes.data) {
    const dateStr = getDateStr(sub.created_at)
    if (dateStr) addActivity(dateStr, 'task_submit')
  }

  // 认证通过
  for (const ach of achievementsRes.data) {
    const dateStr = getDateStr(ach.certified_at)
    if (dateStr) addActivity(dateStr, 'certify')
  }

  // 签到
  for (const sir of signInRes.data) {
    addActivity(sir.sign_in_date, 'sign_in')
  }

  // 其他经验活动
  for (const log of expLogsRes.data) {
    if (log.type === 'level_up') continue
    const dateStr = getDateStr(log.created_at)
    if (dateStr && !dayMap[dateStr]) {
      addActivity(dateStr, log.type, 0)
    }
  }

  // 计算每日活动等级和汇总
  const days = []
  let activeDays = 0
  let totalActivities = 0
  const typeBreakdown = {}

  for (const dateStr in dayMap) {
    const day = dayMap[dateStr]
    let count = 0
    for (const type in day.activities) {
      count += day.activities[type]
      typeBreakdown[type] = (typeBreakdown[type] || 0) + day.activities[type]
    }
    day.level = count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 9 ? 3 : 4
    day.activities = Object.entries(day.activities).map(([type, c]) => ({ type, count: c }))
    days.push(day)

    if (count > 0) {
      activeDays++
      totalActivities += count
    }
  }

  days.sort((a, b) => a.date.localeCompare(b.date))

  // 计算最长连续天数
  let maxStreak = 0
  let currentStreak = 0
  let prevDate = null
  for (const day of days) {
    const dayCount = day.activities.reduce((s, a) => s + a.count, 0)
    if (dayCount > 0) {
      if (prevDate) {
        const diff = (new Date(day.date) - new Date(prevDate)) / (1000 * 60 * 60 * 24)
        if (diff === 1) {
          currentStreak++
        } else {
          currentStreak = 1
        }
      } else {
        currentStreak = 1
      }
      maxStreak = Math.max(maxStreak, currentStreak)
      prevDate = day.date
    } else {
      currentStreak = 0
    }
  }

  return {
    code: 0,
    data: {
      year,
      days,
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

async function getHeatmapMonth(user, event) {
  const year = event.year || new Date().getFullYear()
  const month = event.month || (new Date().getMonth() + 1)
  const monthStr = `${year}-${String(month).padStart(2, '0')}`

  const startDate = `${monthStr}-01`
  const [y, m] = [year, month]
  const lastDay = new Date(y, m, 0).getDate()
  const endDate = `${monthStr}-${String(lastDay).padStart(2, '0')}`

  const { data: records } = await db.collection('sign_in_records')
    .where({
      user_id: user._id,
      sign_in_date: _.gte(startDate).and(_.lte(endDate))
    })
    .get()

  const { data: submissions } = await db.collection('task_submissions')
    .where({
      submitter_id: user._id,
      created_at: _.gte(new Date(startDate)).and(_.lte(new Date(endDate + ' 23:59:59')))
    })
    .get()

  const dayMap = {}
  for (const r of records) {
    if (!dayMap[r.sign_in_date]) dayMap[r.sign_in_date] = { date: r.sign_in_date, level: 0, activities: [] }
    dayMap[r.sign_in_date].activities.push({ type: 'sign_in', count: 1 })
  }
  for (const s of submissions) {
    const d = s.created_at instanceof Date ? s.created_at : new Date(s.created_at)
    if (isNaN(d.getTime())) continue
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    if (!dayMap[dateStr]) dayMap[dateStr] = { date: dateStr, level: 0, activities: [] }
    dayMap[dateStr].activities.push({ type: 'task_submit', count: 1 })
  }

  const days = Object.values(dayMap).map(d => {
    const count = d.activities.reduce((s, a) => s + a.count, 0)
    d.level = count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 9 ? 3 : 4
    return d
  })

  return { code: 0, data: { year, month, days } }
}

// ========== 团队热力图（管理者视角） ==========

async function getTeamHeatmap(user, event) {
  if (user.role !== 'leader') {
    return { code: -1, message: '只有管理者可以查看团队热力图' }
  }

  const period = event.period || 'week'
  let startDate
  const now = new Date()

  if (period === 'week') {
    const day = now.getDay() || 7
    startDate = new Date(now)
    startDate.setDate(now.getDate() - day + 1)
  } else if (period === 'month') {
    startDate = new Date(now.getFullYear(), now.getMonth(), 1)
  } else if (period === 'quarter') {
    const q = Math.floor(now.getMonth() / 3)
    startDate = new Date(now.getFullYear(), q * 3, 1)
  } else {
    startDate = new Date(now)
    startDate.setDate(now.getDate() - 7)
  }

  const startDateStr = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}-${String(startDate.getDate()).padStart(2, '0')}`

  // 查询同组织所有成员
  const { data: members } = await db.collection('users')
    .where({ org_id: user.org_id || '' })
    .get()

  // 并行查询每个成员的活动数据
  const memberActivities = await Promise.all(members.map(async (m) => {
    const [subs, signIn, achs] = await Promise.all([
      db.collection('task_submissions')
        .where({ submitter_id: m._id, created_at: _.gte(startDate) })
        .count(),
      db.collection('sign_in_records')
        .where({ user_id: m._id, sign_in_date: _.gte(startDateStr) })
        .count(),
      db.collection('achievements')
        .where({ user_id: m._id, certified_at: _.gte(startDate) })
        .count()
    ])

    const total = subs.total + signIn.total + achs.total
    return {
      userId: m._id,
      nickname: m.nickname || '未设置',
      avatar: m.avatar || '',
      level: m.level || 1,
      title: m.title || '初心者',
      totalActivities: total,
      breakdown: {
        taskSubmit: subs.total,
        signIn: signIn.total,
        certify: achs.total
      }
    }
  }))

  // 按活跃度排序
  memberActivities.sort((a, b) => b.totalActivities - a.totalActivities)

  // 团队统计
  const totalActivities = memberActivities.reduce((s, m) => s + m.totalActivities, 0)
  const avgPerMember = members.length > 0 ? totalActivities / members.length : 0
  const lowActivityMembers = memberActivities.filter(m => m.totalActivities < avgPerMember * 0.3).map(m => m.nickname)

  return {
    code: 0,
    data: {
      members: memberActivities,
      teamStats: {
        totalActivities,
        avgPerMember: Math.round(avgPerMember * 10) / 10,
        memberCount: members.length,
        lowActivityMembers
      }
    }
  }
}

// ========== 导出 addExpInternal 供其他云函数通过 callFunction 调用 ==========

// 注意：其他云函数调用 exp 的 addExp action 时，会走到上面的 addExp 函数
// 但在同一云函数内部（如 signIn），使用 addExpInternal 直接操作
