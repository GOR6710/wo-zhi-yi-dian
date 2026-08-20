/**
 * growth-rules.js — 成长值（EXP）/ 积分 / 值分 计算规则中心（v2.0）
 *
 * 设计目的：
 *   1. 把分散在 tasks / achievements / exp / notes 各云函数里的"魔法数字"
 *      （认领+5、提交+5、认证 star×20、签到公式…）收敛到一处；
 *   2. 新增文档 v2.0 三体系规则：
 *        · 积分（内部货币）：任务节点公式、企业锁定上限、季度过期
 *        · 值分（胜任评估）：五维雷达 + LDM 前快后慢 + 周引擎
 *        · 等级经验（成长轨迹）：50 级公式 + 8 阶段皮肤
 *   3. 后续运营调整规则只改本文件即可，无需动业务逻辑；
 *   4. 对任务奖励做统一校验与封顶，杜绝"3100 成长值"类脏数据。
 *
 * 注意：本文件为纯逻辑，不依赖 wx-server-sdk，可被任意云函数 require。
 *      各云函数目录需各自保留一份副本（CloudBase 按目录独立打包上传）。
 *      用 scripts/sync-growth-rules.js 一键同步 4 份副本，避免手抖漏改。
 */

module.exports = {
  // ======================================================================
  // 旧版：任务/签到/笔记 成长值（签到公式已按 v2.0 调整，见下方 SIGN_IN_*）
  // ======================================================================
  TASK_CLAIM_EXP: 5,                 // 任务被认领：发布者获得
  TASK_SUBMIT_EXP: 5,                // 任务提交凭证：认领者获得
  TASK_CERTIFY_MULTIPLIER: 20,       // 任务认证通过兜底规则：star_level × 该系数
  REWARD_EXP_CAP: 500,               // 任务奖励成长值上限（防止误填，如 3100）
  REWARD_EXP_DEFAULT_MULTIPLIER: 20, // 未显式填写 reward_exp 时默认 = star_level × 该系数

  // ===== 签到经验（文档 v2.0 §4.1 / §5.2：基础 +5，连续 7 天 +50，连续 30 天 +200） =====
  SIGN_IN_BASE_EXP: 5,
  SIGN_IN_MILESTONE_EXP: { 7: 50, 30: 200 },

  // ===== 签到积分（文档 v2.0 §3.2 / §5.2：基础 +8，连续 3/7/15/30 天 +5/+15/+30/+50） =====
  SIGN_IN_BASE_POINTS: 8,
  SIGN_IN_MILESTONE_POINTS: { 3: 5, 7: 15, 15: 30, 30: 50 },

  // ===== 笔记成长值 =====
  NOTE_PUBLISH_EXP: 8,               // 发布笔记获得

  calcTaskCertifyExp(task) {
    const cap = this.REWARD_EXP_CAP
    const reward = Number(task && task.reward_exp) || 0
    if (reward > 0) return Math.min(reward, cap)
    const star = Number(task && task.star_level) || 1
    return Math.min(star * this.TASK_CERTIFY_MULTIPLIER, cap)
  },

  calcDefaultRewardExp(starLevel) {
    const star = Number(starLevel) || 1
    return Math.min(star * this.REWARD_EXP_DEFAULT_MULTIPLIER, this.REWARD_EXP_CAP)
  },

  sanitizeRewardExp(input, starLevel) {
    let v = Number(input) || 0
    if (v < 0) v = 0
    if (v > this.REWARD_EXP_CAP) v = this.REWARD_EXP_CAP
    if (v === 0) v = this.calcDefaultRewardExp(starLevel)
    return v
  },

  calcSignInExp(consecutiveDays) {
    const d = Number(consecutiveDays) || 0
    return this.SIGN_IN_BASE_EXP + (this.SIGN_IN_MILESTONE_EXP[d] || 0)
  },

  /**
   * 每日签到积分（文档 v2.0 §3.2 / §5.2）。
   * 基础 +8，命中连续里程碑额外发放：3 天 +5 / 7 天 +15 / 15 天 +30 / 30 天 +50。
   * @param {number} consecutiveDays 当前连续签到天数
   * @returns {number}
   */
  calcSignInPoints(consecutiveDays) {
    const d = Number(consecutiveDays) || 0
    return this.SIGN_IN_BASE_POINTS + (this.SIGN_IN_MILESTONE_POINTS[d] || 0)
  },

  // ======================================================================
  // v2.0 三体系：积分（内部货币）
  // ======================================================================

  // 难度系数（任务难度）
  DIFFICULTY_MULTIPLIER: {
    easy:   0.8,   // 简单
    normal: 1.0,   // 常规
    hard:   1.3,   // 困难
    expert: 1.6,   // 专家
  },

  // 前端难度档位（整数 1–4）→ 系数 key 映射
  // 前端 task-create 的 difficultyOptions：1=简单 / 2=标准 / 3=困难（暂无 4）
  DIFFICULTY_INT_TO_KEY: {
    1: 'easy',
    2: 'normal',
    3: 'hard',
    4: 'expert',
  },

  /**
   * 把 createTask 传入的整数难度（1–4）映射为系数 key。
   * @param {number|string} difficulty
   * @returns {'easy'|'normal'|'hard'|'expert'}
   */
  getDifficultyKey(difficulty) {
    const n = parseInt(difficulty)
    return this.DIFFICULTY_INT_TO_KEY[n] || 'normal'
  },

  // 及时性系数（从领取到完成的耗时）
  TIMELINESS_MULTIPLIER: {
    fast:   1.5,   // 领取 48h 内完成
    normal: 1.2,   // 7 天内完成
    overdue: 1.0,  // 超时完成
  },

  // 值分「段位」→ 积分加成（§3.2 / §2.5）
  // 共 6 段位（新种/萌芽/扎根/茁壮/繁茂/参天），依据《成就树皮肤双成长体系调和》文档。
  // 经验等级的 8 品阶皮肤（种子→万象）由皮肤系统单独管理，此处不动。
  ZHI_SCORE_POINTS_BONUS: {
    seed:   1.0,   // 新种 (0–99)
    sprout: 1.0,   // 萌芽 (100–139)
    root:   1.0,   // 扎根 (140–199)
    strong: 1.1,   // 茁壮 (200–299)
    lush:   1.2,   // 繁茂 (300–449)
    sky:    1.3,   // 参天 (450+)
  },

  // 单企业积分余额上限
  POINTS_CAP_PER_ORG: 8000,
  // 超过上限后新积分的折算比例（封顶后只给 50%）
  POINTS_OVERCAP_RATIO: 0.5,

  /**
   * 任务节点积分 = star × 10 × 难度系数 × 及时性系数 × 值分等级加成
   * @param {number} starLevel   任务星级 1–5
   * @param {string} difficulty  easy|normal|hard|expert
   * @param {string} timeliness  fast|normal|overdue
   * @param {number} zhiScore    用户当前值分（决定加成）
   * @returns {number}
   */
  calcNodePoints(starLevel, difficulty, timeliness, zhiScore) {
    const star = Number(starLevel) || 1
    const diff = this.DIFFICULTY_MULTIPLIER[difficulty] || this.DIFFICULTY_MULTIPLIER.normal
    const time = this.TIMELINESS_MULTIPLIER[timeliness] || this.TIMELINESS_MULTIPLIER.overdue
    const bonus = this.getZhiScorePointsBonus(zhiScore)
    return Math.round(star * 10 * diff * time * bonus)
  },

  /**
   * 根据领取/完成时间计算及时性档位。
   * @param {Date|string|number} claimedAt  任务被认领时间
   * @param {Date|string|number} completedAt 节点完成时间
   * @returns {'fast'|'normal'|'overdue'}
   */
  getTimeliness(claimedAt, completedAt) {
    const t0 = new Date(claimedAt || Date.now()).getTime()
    const t1 = new Date(completedAt || Date.now()).getTime()
    const hours = (t1 - t0) / (1000 * 60 * 60)
    if (!isFinite(hours) || hours <= 48) return 'fast'
    if (hours <= 168) return 'normal'  // 7 天
    return 'overdue'
  },

  /**
   * 应用单企业积分上限：余额未到 8000 正常入账；
   * 已达 8000 时新积分按 50% 折算；部分超出时超出部分折半。
   * @param {number} earned          应发积分
   * @param {number} currentBalance  该企业当前余额
   * @returns {number} 实际入账积分
   */
  applyPointsCap(earned, currentBalance) {
    const cap = this.POINTS_CAP_PER_ORG
    const e = Math.max(0, Math.round(earned))
    const cur = Math.max(0, Number(currentBalance) || 0)
    if (cur >= cap) return Math.round(e * this.POINTS_OVERCAP_RATIO)
    const remaining = cap - cur
    if (e <= remaining) return e
    return remaining + Math.round((e - remaining) * this.POINTS_OVERCAP_RATIO)
  },

  // ======================================================================
  // v2.0 三体系：值分（胜任评估，每周一 09:00 更新）
  // ======================================================================

  // 值分初始值（新用户从「新种」段位起步，区间 0–99；依据调和文档"新种·注册即得"）
  // 取 30 而非接近 100 的值，确保新用户真正经历「新种」孵化期，不会注册即跳过。
  ZHI_SCORE_INITIAL: 30,

  // 新种期（值分 < 100）专属成长系数：
  // 新种期不走文档 §2.4 的 +1/+2 门槛制，改为「综合分 × 系数」直接折算，
  // 以匹配调和文档「新种 → 萌芽 约 1-3 个月」的节奏：
  //   活跃(综合~60) ≈ +15/周 → 约 5 周破土；普通(~45) ≈ +11/周 → 约 7 周；低活跃(~20) ≈ +5/周 → 约 14 周。
  // 一旦值分 ≥ 100（进入萌芽及以上），立即切回文档 §2.4 的 +1/+2 门槛制。
  ZHI_SCORE_SEED_RATIO: 0.25,
  // 新种期判定上界（= 萌芽段位起点）
  ZHI_SCORE_SEED_MAX: 100,
  // 周引擎执行日（0=周日 … 1=周一）与时刻
  ZHI_SCORE_WEEKLY_DAY: 1,
  ZHI_SCORE_WEEKLY_HOUR: 9,

  // 五维评估权重
  DIM_WEIGHTS: {
    checkin:   0.25,  // 打卡量
    streak:    0.20,  // 持续性
    tasks:     0.30,  // 完成任务
    share:     0.10,  // 分享积极性
    challenge: 0.15,  // 挑战创新
  },

  // 五维单维度满分所需原始计数
  DIM_FULL_COUNT: {
    checkin:   20,   // 4 次/周 × 5
    streak:    33,   // 约 33 天连续
    tasks:     7,    // 7 个任务
    share:     5,    // 5 次分享
    challenge: 4,    // 4 个挑战
  },

  /**
   * 值分「段位」（唯一真相源，共 6 阶）。
   * 依据《成就树皮肤双成长体系调和》文档：值分定"体"（成就树本体形态），
   * 共 6 段位；经验等级定"饰"（8 品阶皮肤由皮肤系统单独管理，此处不动）。
   * 区间（调和文档权威值）：
   *   新种 0–99 / 萌芽 100–139 / 扎根 140–199 / 茁壮 200–299 / 繁茂 300–449 / 参天 450+
   * LDM（等级难度系数）随段位单调递增：段位越低越易成长（前快后慢）。
   * @param {number} zhiScore
   * @returns {{index:number,name:string,key:string,ldm:number,pointsBonus:number}}
   */
  getZhiScoreLevel(zhiScore) {
    const z = Number(zhiScore) || 0
    if (z < 100) return { index: 1, name: '新种', key: 'seed',   ldm: 0.75, pointsBonus: this.ZHI_SCORE_POINTS_BONUS.seed }
    if (z < 140) return { index: 2, name: '萌芽', key: 'sprout', ldm: 0.85, pointsBonus: this.ZHI_SCORE_POINTS_BONUS.sprout }
    if (z < 200) return { index: 3, name: '扎根', key: 'root',   ldm: 1.00, pointsBonus: this.ZHI_SCORE_POINTS_BONUS.root }
    if (z < 300) return { index: 4, name: '茁壮', key: 'strong', ldm: 1.15, pointsBonus: this.ZHI_SCORE_POINTS_BONUS.strong }
    if (z < 450) return { index: 5, name: '繁茂', key: 'lush',   ldm: 1.30, pointsBonus: this.ZHI_SCORE_POINTS_BONUS.lush }
    return { index: 6, name: '参天', key: 'sky', ldm: 1.50, pointsBonus: this.ZHI_SCORE_POINTS_BONUS.sky }
  },

  /**
   * 值分 6 段位完整定义（供 UI 渲染「成长轨迹」轨道；与 getZhiScoreLevel 严格一致）。
   * 区间/形态/预计到达时间均取自《成就树皮肤双成长体系调和》文档。
   * ⚠️ 这是「段位」（值分驱动，决定成就树本体形态）；
   *    经验的 8「品阶」（种子→万象，决定装饰特效）见 SKIN_STAGES，两者不可混用。
   */
  ZHI_SCORE_STAGES: [
    { index: 1, name: '新种', key: 'seed',   min: 0,   form: '一颗种子',          eta: '注册即得' },
    { index: 2, name: '萌芽', key: 'sprout', min: 100, form: '破土嫩芽 / 小树苗', eta: '约 1-3 个月' },
    { index: 3, name: '扎根', key: 'root',   min: 140, form: '有主干的小树',      eta: '约 6-9 个月' },
    { index: 4, name: '茁壮', key: 'strong', min: 200, form: '枝繁叶茂的青年树',  eta: '约 1.5-2.5 年' },
    { index: 5, name: '繁茂', key: 'lush',   min: 300, form: '开花结果的盛年树',  eta: '约 3-4.5 年' },
    { index: 6, name: '参天', key: 'sky',    min: 450, form: '行业标杆的大树',    eta: '约 5 年以上' },
  ],

  /**
   * 值分 → 段位进度详情（供 growth 页 6 级轨道 / 进度条渲染）。
   * @param {number} zhiScore
   * @returns {{index:number,name:string,key:string,ldm:number,pointsBonus:number,
   *            form:string,eta:string,min:number,nextMin:number|null,
   *            nextName:string|null,toNext:number,progress:number}}
   */
  getZhiStageProgress(zhiScore) {
    const z = Math.max(0, Number(zhiScore) || 0)
    const lv = this.getZhiScoreLevel(z)
    const stage = this.ZHI_SCORE_STAGES[lv.index - 1] || this.ZHI_SCORE_STAGES[0]
    const nextStage = this.ZHI_SCORE_STAGES[lv.index] || null
    const nextMin = nextStage ? nextStage.min : null
    const span = nextMin !== null ? (nextMin - stage.min) : 0
    const progress = nextMin === null
      ? 100
      : Math.max(0, Math.min(100, Math.round(((z - stage.min) / span) * 100)))
    return {
      index: lv.index,
      name: lv.name,
      key: lv.key,
      ldm: lv.ldm,
      pointsBonus: lv.pointsBonus,
      form: stage.form,
      eta: stage.eta,
      min: stage.min,
      nextMin,
      nextName: nextStage ? nextStage.name : null,
      toNext: nextMin === null ? 0 : Math.max(0, nextMin - z),
      progress,
    }
  },

  // 等级难度系数（LDM）
  getLDM(zhiScore) {
    return this.getZhiScoreLevel(zhiScore).ldm
  },

  // 值分等级 → 积分加成
  getZhiScorePointsBonus(zhiScore) {
    return this.getZhiScoreLevel(zhiScore).pointsBonus
  },

  /**
   * 值分每周更新算法（§2.4）。
   * @param {{signins:number,streak:number,tasks:number,shares:number,challenges:number}} weekDim 本周五维原始计数
   * @param {number} zhiScore            当前值分
   * @param {number} consecutiveZeroWeeks 连续未加分周数
   * @returns {{delta:number, score:number, dim:object, ldm:number, t1:number, t2:number}}
   */
  calcWeeklyZhiScore(weekDim, zhiScore, consecutiveZeroWeeks) {
    const d = weekDim || {}
    const dim = {
      checkin:   Math.min(100, (Number(d.signins)     || 0) * 5),
      streak:    Math.min(100, (Number(d.streak)      || 0) * 3),
      tasks:     Math.min(100, (Number(d.tasks)       || 0) * 15),
      share:     Math.min(100, (Number(d.shares)      || 0) * 20),
      challenge: Math.min(100, (Number(d.challenges)  || 0) * 25),
    }
    let score = dim.checkin   * this.DIM_WEIGHTS.checkin
              + dim.streak    * this.DIM_WEIGHTS.streak
              + dim.tasks     * this.DIM_WEIGHTS.tasks
              + dim.share     * this.DIM_WEIGHTS.share
              + dim.challenge * this.DIM_WEIGHTS.challenge

    const minDim = Math.min(dim.checkin, dim.streak, dim.tasks, dim.share, dim.challenge)
    const allAbove60 = [dim.checkin, dim.streak, dim.tasks, dim.share, dim.challenge].every(v => v >= 60)
    if (minDim < score * 0.5) score *= 0.85   // 偏科惩罚
    if (allAbove60) score *= 1.05             // 均衡奖励
    score = Math.round(score)

    const ldm = this.getLDM(zhiScore)
    // ⚠️ 必须加 1e-9 消除浮点误差：50 × 1.15 = 57.4999999… 会被 Math.round 抹成 57，
    // 而文档 §2.2 明确规定茁壮段 +1 门槛为 58。加极小量后与文档表完全一致：
    //   萌芽 43/68 · 扎根 50/80 · 茁壮 58/92 · 繁茂 65/104 · 参天 75/120
    const t1 = Math.round(50 * ldm + 1e-9)  // +1 门槛
    const t2 = Math.round(80 * ldm + 1e-9)  // +2 门槛

    // ---- 新种期（值分 < 100）：孵化加速，按「综合分 × 系数」直接折算 ----
    // 不走文档 §2.4 的 +1/+2 门槛制，以匹配调和文档「新种 → 萌芽 约 1-3 个月」。
    // 一旦值分 ≥ 100 进入萌芽，下一周起自动切回下方的门槛制（严格按文档 §2.4）。
    const cur = Number(zhiScore) || 0
    if (cur < this.ZHI_SCORE_SEED_MAX) {
      const seedDelta = Math.max(0, Math.round(score * this.ZHI_SCORE_SEED_RATIO))
      return { delta: seedDelta, score, dim, ldm, t1, t2, seedPhase: true }
    }

    // ---- 萌芽及以上：严格按文档 §2.4 的 +1/+2 门槛制 ----
    let delta = 0
    if (score >= t2) delta = 2
    else if (score >= t1) delta = 1

    // 连续未加分保护（第 3 周降低门槛 70% 保底）
    if (delta === 0 && (Number(consecutiveZeroWeeks) || 0) >= 2 && score >= t1 * 0.7) {
      delta = 1
    }
    return { delta, score, dim, ldm, t1, t2, seedPhase: false }
  },

  // ======================================================================
  // v2.0 三体系：等级经验（成长轨迹）
  // ======================================================================

  // 等级上限
  EXP_LEVEL_MAX: 50,

  // 皮肤阶段（8 阶段，由等级区间决定）
  SKIN_STAGES: [
    { maxLevel: 4,  name: '种子', phase: '萌芽期' },
    { maxLevel: 9,  name: '幼苗', phase: '萌芽期' },
    { maxLevel: 14, name: '小树', phase: '成长期' },
    { maxLevel: 19, name: '青树', phase: '成长期' },
    { maxLevel: 29, name: '繁花', phase: '繁盛期' },
    { maxLevel: 39, name: '金叶', phase: '巅峰期' },
    { maxLevel: 49, name: '星辉', phase: '巅峰期' },
    { maxLevel: 50, name: '万象', phase: '传说期' },
  ],

  /**
   * 等级所需累计经验阈值：threshold(n) = 25 × n × (n+1)
   * @param {number} n 等级（1–50）
   */
  levelThreshold(n) {
    const lv = Math.max(1, Number(n) || 1)
    return 25 * lv * (lv + 1)
  },

  /**
   * 累计经验 → 等级（二分查找）
   * @param {number} totalExp
   * @returns {number} 1–50
   */
  expToLevel(totalExp) {
    const exp = Math.max(0, Number(totalExp) || 0)
    let lo = 1, hi = this.EXP_LEVEL_MAX
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2)
      if (this.levelThreshold(mid) <= exp) lo = mid
      else hi = mid - 1
    }
    return lo
  },

  /**
   * 由累计经验解析完整等级信息（供 exp 云函数 / 前端复用）。
   * @param {number} totalExp
   * @returns {{level:number,skinName:string,phase:string,title:string,threshold:number,nextThreshold:number}}
   */
  getUserLevelInfo(totalExp) {
    const level = this.expToLevel(totalExp)
    const stage = this.SKIN_STAGES.find(s => s.maxLevel >= level) || this.SKIN_STAGES[0]
    const next = level < this.EXP_LEVEL_MAX ? this.levelThreshold(level + 1) : null
    return {
      level,
      skinName: stage.name,
      phase: stage.phase,
      title: `${stage.name}·Lv.${level}`,
      threshold: this.levelThreshold(level),
      nextThreshold: next,
    }
  },

  // ======================================================================
  // v2.0：任务经验获取
  // ======================================================================

  /**
   * 单个节点经验 = star × 20
   * @param {number} starLevel
   * @returns {number}
   */
  calcNodeExp(starLevel) {
    return (Number(starLevel) || 1) * 20
  },

  /**
   * 全部节点完成额外经验 = star × 30
   * @param {number} starLevel
   * @returns {number}
   */
  calcCompletionBonusExp(starLevel) {
    return (Number(starLevel) || 1) * 30
  },
}
