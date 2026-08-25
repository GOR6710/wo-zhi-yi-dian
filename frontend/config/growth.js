// config/growth.js - 成长体系静态配置（V0.1.0）
// 成长阶段 / 雷达维度 / 签到格言 / 勋章与实体奖牌
// 说明：medals/shop 后端云函数未上线（P2），勋章解锁状态由用户统计本地计算，
// 后端上线后可切换为 medalApi 数据源，配置结构即数据库 medals 集合契约。

// ========== 成长阶段（经验皮肤阶段，对齐 v2.0 八阶段成就树） ==========
// 等级经验公式 threshold(n) = 25 × n × (n+1)，与后端 growth-rules.js / exp 云函数同源
// 经验皮肤：种子→幼苗→小树→青树→繁花→金叶→星辉→万象（成长轨迹可视化）
const EXP_LEVEL_MAX = 50

function expLevelThreshold(n) {
  const lv = Math.max(1, n || 1)
  return 25 * lv * (lv + 1)
}

// 累计经验 → 等级（二分查找，对齐后端 growth-rules.expToLevel）
function expToLevel(totalExp) {
  const exp = Math.max(0, totalExp || 0)
  let lo = 1, hi = EXP_LEVEL_MAX
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (expLevelThreshold(mid) <= exp) lo = mid
    else hi = mid - 1
  }
  return lo
}

// 八阶段，minLevel 为阶段起始等级，minExp 为该等级对应的累计经验阈值
// 对齐《积分体系方案 v2.0》§4.2 等级阶梯：金叶 Lv.30 / 星辉 Lv.40 / 万象 Lv.50
const GROWTH_STAGES = [
  { minLevel: 1,  minExp: 0,     name: '种子', phase: '萌芽期' },
  { minLevel: 5,  minExp: 750,   name: '幼苗', phase: '萌芽期' },
  { minLevel: 10, minExp: 2750,  name: '小树', phase: '成长期' },
  { minLevel: 15, minExp: 6000,  name: '青树', phase: '成长期' },
  { minLevel: 20, minExp: 10500, name: '繁花', phase: '繁盛期' },
  { minLevel: 30, minExp: 23250, name: '金叶', phase: '巅峰期' },
  { minLevel: 40, minExp: 41000, name: '星辉', phase: '巅峰期' },
  { minLevel: 50, minExp: 63750, name: '万象', phase: '传说期' },
]

// totalExp: 累计经验；返回当前经验皮肤阶段（与后端 users.title、exp.getExpInfo 同源）
function getStageByScore(totalExp) {
  const level = expToLevel(totalExp)
  let stage = GROWTH_STAGES[0]
  for (const s of GROWTH_STAGES) {
    if (level >= s.minLevel) stage = s
  }
  return stage
}

// ========== 值分段位（6 阶，值分驱动，决定成就树「本体形态」） ==========
// ⚠️ 与后端 growth-rules.ZHI_SCORE_STAGES 严格同源，依据《成就树皮肤双成长体系调和》文档。
// ⚠️ 务必与上方 GROWTH_STAGES 区分：
//    · 段位（本文件下方 6 阶，值分驱动）→ 决定成就树本体形态，慢变化、稀缺、有仪式感
//    · 品阶（上方 GROWTH_STAGES 8 阶，经验驱动）→ 决定装饰特效丰富度，快反馈
// 本地定义仅作 zhiScore 接口失败时的兜底；正常以后端返回的 stage/stages 为准。
const ZHI_SCORE_STAGES = [
  { index: 1, name: '新种', key: 'seed',   min: 0,   form: '一颗种子',          eta: '注册即得' },
  { index: 2, name: '萌芽', key: 'sprout', min: 100, form: '破土嫩芽 / 小树苗', eta: '约 1-3 个月' },
  { index: 3, name: '扎根', key: 'root',   min: 140, form: '有主干的小树',      eta: '约 6-9 个月' },
  { index: 4, name: '茁壮', key: 'strong', min: 200, form: '枝繁叶茂的青年树',  eta: '约 1.5-2.5 年' },
  { index: 5, name: '繁茂', key: 'lush',   min: 300, form: '开花结果的盛年树',  eta: '约 3-4.5 年' },
  { index: 6, name: '参天', key: 'sky',    min: 450, form: '行业标杆的大树',    eta: '约 5 年以上' },
]

// 值分 → 当前段位进度（结构与后端 growth-rules.getZhiStageProgress 一致）
function getZhiStage(zhiScore) {
  const z = Math.max(0, Number(zhiScore) || 0)
  let idx = 0
  for (let i = 0; i < ZHI_SCORE_STAGES.length; i++) {
    if (z >= ZHI_SCORE_STAGES[i].min) idx = i
  }
  const stage = ZHI_SCORE_STAGES[idx]
  const nextStage = ZHI_SCORE_STAGES[idx + 1] || null
  const nextMin = nextStage ? nextStage.min : null
  const span = nextMin !== null ? (nextMin - stage.min) : 0
  const progress = nextMin === null
    ? 100
    : Math.max(0, Math.min(100, Math.round(((z - stage.min) / span) * 100)))
  return {
    index: stage.index,
    name: stage.name,
    key: stage.key,
    form: stage.form,
    eta: stage.eta,
    min: stage.min,
    nextMin,
    nextName: nextStage ? nextStage.name : null,
    nextEta: nextStage ? nextStage.eta : null,
    toNext: nextMin === null ? 0 : Math.max(0, nextMin - z),
    progress,
  }
}

// 构建 6 段位轨道渲染数据（附 state：done 已达成 / current 当前 / locked 未解锁）
// stages 可传后端返回的 ZHI_SCORE_STAGES，缺省用本地兜底
function buildZhiRail(zhiScore, curIndex, stages) {
  const list = (stages && stages.length === 6) ? stages : ZHI_SCORE_STAGES
  const cur = Number(curIndex) || getZhiStage(zhiScore).index
  return list.map((s, i) => ({
    index: s.index || (i + 1),
    name: s.name,
    key: s.key,
    min: s.min,
    state: (s.index || i + 1) < cur ? 'done' : ((s.index || i + 1) === cur ? 'current' : 'locked'),
  }))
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

// ========== 连续签到积分奖励（对齐 v2.0 §3.2：3天+5 / 7天+15 / 15天+30 / 30天+50） ==========
// 说明：每日基础积分 +8（见后端 growth-rules.calcSignInPoints），以下为连续里程碑额外积分
const SIGNIN_REWARDS = [
  { days: 3,  medal: '🌱', bonus: '+5',  label: '3 天' },
  { days: 7,  medal: '🥉', bonus: '+15', label: '7 天' },
  { days: 15, medal: '🥈', bonus: '+30', label: '15 天' },
  { days: 30, medal: '🥇', bonus: '+50', label: '30 天' }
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
    page: '/pkg-mine/profile-edit/profile-edit',
    navType: 'navigate',
    condition: { type: 'hasProfile', value: 1 },
    medalName: '初来乍到',
    medalIcon: '🌱'
  },
  {
    id: 'signin',
    icon: '📅',
    title: '完成首次签到',
    desc: '每日签到领取经验与积分奖励',
    page: '/pkg-mine/signin/signin',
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
    page: '/pkg-achv/note-publish/note-publish',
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
  expToLevel,
  expLevelThreshold,
  ZHI_SCORE_STAGES,
  getZhiStage,
  buildZhiRail,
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
