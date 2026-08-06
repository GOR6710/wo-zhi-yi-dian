// config/growth.js - 成长体系静态配置（V0.1.0）
// 成长阶段 / 雷达维度 / 签到格言 / 勋章与实体奖牌
// 说明：medals/shop 后端云函数未上线（P2），勋章解锁状态由用户统计本地计算，
// 后端上线后可切换为 medalApi 数据源，配置结构即数据库 medals 集合契约。

// ========== 成长阶段（按值分=累计成长值划分，对齐 V10 值分轴） ==========
const GROWTH_STAGES = [
  { min: 0, name: '启程' },
  { min: 350, name: '进阶' },
  { min: 500, name: '优秀' },
  { min: 700, name: '卓越' },
  { min: 800, name: '顶尖' }
]

function getStageByScore(score) {
  let stage = GROWTH_STAGES[0]
  for (const s of GROWTH_STAGES) {
    if ((score || 0) >= s.min) stage = s
  }
  return stage
}

// ========== 成长雷达 5 维（对齐 V10：打卡量/持续性/完成任务/分享积极性/挑战创新） ==========
// score: 0-100，由用户统计归一化计算；grade 由分数映射
const RADAR_DIMENSIONS = [
  { key: 'checkin', label: '打卡量' },
  { key: 'streak', label: '持续性' },
  { key: 'tasks', label: '完成任务' },
  { key: 'share', label: '分享积极性' },
  { key: 'challenge', label: '挑战创新' }
]

function scoreToGrade(score) {
  if (score >= 90) return 'A+'
  if (score >= 80) return 'A'
  if (score >= 70) return 'B+'
  if (score >= 60) return 'B'
  return 'C'
}

// stats: { totalSignIns, consecutiveDays, achievementCount, noteCount, pvpWins }
function buildRadarScores(stats = {}) {
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)))
  return {
    checkin: clamp((stats.totalSignIns || 0) * 2),            // 50 天打卡 ≈ 满分
    streak: clamp((stats.consecutiveDays || 0) * 100 / 30),   // 连续 30 天 ≈ 满分
    tasks: clamp((stats.achievementCount || 0) * 5),          // 20 个成就 ≈ 满分
    share: clamp(30 + (stats.noteCount || 0) * 10),           // 笔记为分享主要载体
    challenge: clamp((stats.pvpWins || 0) * 15 + (stats.highStarCount || 0) * 10)
  }
}

// ========== 签到格言（按一年中的第几天轮换） ==========
const MOTTOS = [
  { text: '日拱一卒，功不唐捐。', author: '曾国藩' },
  { text: '不积跬步，无以至千里。', author: '荀子' },
  { text: '千里之行，始于足下。', author: '老子' },
  { text: '宝剑锋从磨砺出，梅花香自苦寒来。', author: '《警世贤文》' },
  { text: '路虽远，行则将至；事虽难，做则必成。', author: '《荀子》' },
  { text: '业精于勤，荒于嬉；行成于思，毁于随。', author: '韩愈' },
  { text: '苟日新，日日新，又日新。', author: '《礼记》' },
  { text: '天行健，君子以自强不息。', author: '《周易》' },
  { text: '锲而舍之，朽木不折；锲而不舍，金石可镂。', author: '荀子' },
  { text: '每一个不曾起舞的日子，都是对生命的辜负。', author: '尼采' },
  { text: '长风破浪会有时，直挂云帆济沧海。', author: '李白' },
  { text: '博观而约取，厚积而薄发。', author: '苏轼' },
  { text: '志之所趋，无远弗届。', author: '《格言联璧》' },
  { text: '世上无难事，只要肯登攀。', author: '毛泽东' },
  { text: '把每一件简单的事做好就是不简单。', author: '张瑞敏' }
]

function getTodayMotto(date = new Date()) {
  const start = new Date(date.getFullYear(), 0, 0)
  const dayOfYear = Math.floor((date - start) / 86400000)
  return MOTTOS[dayOfYear % MOTTOS.length]
}

// ========== 连续签到奖励（对齐 V10：7/30/100 天） ==========
const SIGNIN_REWARDS = [
  { days: 7, medal: '🥉', bonus: '+5', label: '7 天' },
  { days: 30, medal: '🥈', bonus: '+30', label: '30 天' },
  { days: 100, medal: '🥇', bonus: '+100', label: '100 天' }
]

// ========== 勋章墙（12 枚，对齐 V10「已获勋章 (6/12)」） ==========
// condition: { type, value } — type 对应用户统计字段，满足即解锁
const MEDALS = [
  { code: 'signin_7', name: '7天坚持', icon: '📅', gradient: 'green', condition: { type: 'consecutiveDays', value: 7 }, desc: '连续签到 7 天' },
  { code: 'signin_100', name: '100天签到', icon: '🥉', gradient: 'orange', condition: { type: 'totalSignIns', value: 100 }, desc: '累计签到 100 天' },
  { code: 'signin_365', name: '365天签到', icon: '🥈', gradient: 'gray', condition: { type: 'totalSignIns', value: 365 }, desc: '累计签到 365 天' },
  { code: 'signin_1000', name: '1000天签到', icon: '👑', gradient: 'gold', condition: { type: 'totalSignIns', value: 1000 }, desc: '累计签到 1000 天' },
  { code: 'signin_1500', name: '1500天签到', icon: '💎', gradient: 'blue', condition: { type: 'totalSignIns', value: 1500 }, desc: '累计签到 1500 天' },
  { code: 'first_task', name: '初出茅庐', icon: '🎯', gradient: 'green', condition: { type: 'achievementCount', value: 1 }, desc: '完成第 1 个任务' },
  { code: 'task_10', name: '小有所成', icon: '📋', gradient: 'purple', condition: { type: 'achievementCount', value: 10 }, desc: '完成 10 个任务' },
  { code: 'task_100', name: '100目标达成', icon: '🏆', gradient: 'orange', condition: { type: 'achievementCount', value: 100 }, desc: '完成 100 个任务' },
  { code: 'note_10', name: '学习达人', icon: '📚', gradient: 'purple', condition: { type: 'noteCount', value: 10 }, desc: '发布 10 篇学习笔记' },
  { code: 'level_10', name: '独当一面', icon: '🌳', gradient: 'green', condition: { type: 'level', value: 10 }, desc: '等级达到 Lv.10' },
  { code: 'pvp_win', name: '初战告捷', icon: '⚔️', gradient: 'red', condition: { type: 'pvpWins', value: 1 }, desc: '赢得 1 场 PVP 对战' },
  { code: 'public_good', name: '公益大使', icon: '💗', gradient: 'pink', condition: { type: 'points', value: 5000 }, desc: '累计积分达 5000（公益荣誉）' }
]

// ========== 实体奖牌（对齐 V10：铜/银/金，资格+价格展示） ==========
const MATERIAL_MEDALS = [
  { code: 'bronze_100', name: '100天铜牌', price: 99, gradient: 'bronze', condition: { type: 'totalSignIns', value: 100 }, conditionDesc: '累计签到满 100 天' },
  { code: 'silver_365', name: '365天银牌', price: 199, gradient: 'silver', condition: { type: 'totalSignIns', value: 365 }, conditionDesc: '累计签到满 365 天' },
  { code: 'gold_1000', name: '1000天金牌', price: 399, gradient: 'gold', condition: { type: 'totalSignIns', value: 1000 }, conditionDesc: '累计签到满 1000 天' }
]

// ========== 新手启程任务（V0.1.0：让新用户有事可做） ==========
// 完成启程任务可解锁对应基础勋章；page 为引导跳转地址，navType 区分跳转方式
const STARTER_TASKS = [
  {
    id: 'profile',
    icon: '✏️',
    title: '完善个人资料',
    desc: '设置头像与昵称，让同事认识你',
    page: '/pages/profile-edit/profile-edit',
    navType: 'navigate',
    condition: { type: 'hasProfile', value: 1 },
    medalName: '初来乍到',
    medalIcon: '🌱'
  },
  {
    id: 'signin',
    icon: '📅',
    title: '完成首次签到',
    desc: '每日签到领取成长值与积分奖励',
    page: '/pages/signin/signin',
    navType: 'tab',
    condition: { type: 'totalSignIns', value: 1 },
    medalName: '启程打卡',
    medalIcon: '📅'
  },
  {
    id: 'claim',
    icon: '💪',
    title: '认领第一个任务',
    desc: '去任务广场挑一个心仪的任务',
    page: '/pages/task-square/task-square',
    navType: 'tab',
    condition: { type: 'claimedCount', value: 1 },
    medalName: '主动出击',
    medalIcon: '💪'
  },
  {
    id: 'note',
    icon: '📝',
    title: '发布第一篇学习笔记',
    desc: '记录今天的学习心得，可关联已认领的任务',
    page: '/pages/note-publish/note-publish',
    navType: 'navigate',
    condition: { type: 'noteCount', value: 1 },
    medalName: '学而不倦',
    medalIcon: '📚'
  },
  {
    id: 'achieve',
    icon: '🏆',
    title: '获得首个成就认证',
    desc: '提交任务成果，通过认证摘下第一颗果实',
    page: '/pages/task-square/task-square',
    navType: 'tab',
    condition: { type: 'achievementCount', value: 1 },
    medalName: '初出茅庐',
    medalIcon: '🎯'
  }
]

// ========== 新手基础勋章（前端计算，随启程任务解锁） ==========
// 注意：后端 medals 云函数返回 12 枚进阶勋章，前端在此基础上前置 5 枚新手勋章
const STARTER_MEDALS = [
  { code: 'starter_profile', name: '初来乍到', icon: '🌱', gradient: 'green', condition: { type: 'hasProfile', value: 1 }, desc: '完善个人资料' },
  { code: 'starter_signin', name: '启程打卡', icon: '📅', gradient: 'orange', condition: { type: 'totalSignIns', value: 1 }, desc: '完成首次签到' },
  { code: 'starter_claim', name: '主动出击', icon: '💪', gradient: 'blue', condition: { type: 'claimedCount', value: 1 }, desc: '认领第一个任务' },
  { code: 'starter_note', name: '学而不倦', icon: '📚', gradient: 'purple', condition: { type: 'noteCount', value: 1 }, desc: '发布第一篇笔记' },
  { code: 'starter_achieve', name: '初出茅庐', icon: '🎯', gradient: 'gold', condition: { type: 'achievementCount', value: 1 }, desc: '获得首个成就认证' }
]

// 计算勋章/奖牌的解锁状态
// stats: { totalSignIns, consecutiveDays, achievementCount, noteCount, level, points, pvpWins }
function withUnlockState(list, stats = {}) {
  return list.map(item => {
    const current = stats[item.condition.type] || 0
    const unlocked = current >= item.condition.value
    return {
      ...item,
      unlocked,
      progress: Math.min(100, Math.round(current / item.condition.value * 100)),
      remaining: Math.max(0, item.condition.value - current)
    }
  })
}

module.exports = {
  GROWTH_STAGES,
  getStageByScore,
  RADAR_DIMENSIONS,
  scoreToGrade,
  buildRadarScores,
  MOTTOS,
  getTodayMotto,
  SIGNIN_REWARDS,
  MEDALS,
  MATERIAL_MEDALS,
  STARTER_TASKS,
  STARTER_MEDALS,
  withUnlockState
}
