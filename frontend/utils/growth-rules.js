/**
 * frontend/utils/growth-rules.js — 小程序端"奖励预估"公式镜像
 *
 * ⚠️ 必须与 backend/cloudfunctions/{tasks,exp,achievements,notes,zhiScore}/growth-rules.js
 *    的数值保持完全一致。本文件仅用于"前端预估展示"，权威结算以后端 certifyTask 为准。
 *    后端改了系数，这里也要同步改（目前由人工保证，无自动同步脚本）。
 */

module.exports = {
  // 难度系数
  DIFFICULTY_MULTIPLIER: {
    easy: 0.8,   // 简单
    normal: 1.0, // 标准
    hard: 1.3,   // 挑战
    expert: 1.6, // 专家
  },

  // 前端难度档位（整数 1–4）→ 系数 key
  DIFFICULTY_INT_TO_KEY: {
    1: 'easy',
    2: 'normal',
    3: 'hard',
    4: 'expert',
  },

  // 及时性系数（预估统一按 fast：领取后 48h 内完成，最理想情形）
  TIMELINESS_MULTIPLIER: {
    fast: 1.5,
    normal: 1.2,
    overdue: 1.0,
  },

  // 值分「段位」→ 积分加成（与后端 growth-rules.js 6 段位保持一致）
  ZHI_SCORE_POINTS_BONUS: {
    seed:   1.0, // 新种 (0–99)
    sprout: 1.0, // 萌芽 (100–139)
    root:   1.0, // 扎根 (140–199)
    strong: 1.1, // 茁壮 (200–299)
    lush:   1.2, // 繁茂 (300–449)
    sky:    1.3, // 参天 (450+)
  },

  getDifficultyKey(difficulty) {
    const n = parseInt(difficulty)
    return this.DIFFICULTY_INT_TO_KEY[n] || 'normal'
  },

  getZhiScorePointsBonus(zhiScore) {
    const z = Number(zhiScore) || 0
    if (z < 100) return this.ZHI_SCORE_POINTS_BONUS.seed
    if (z < 140) return this.ZHI_SCORE_POINTS_BONUS.sprout
    if (z < 200) return this.ZHI_SCORE_POINTS_BONUS.root
    if (z < 300) return this.ZHI_SCORE_POINTS_BONUS.strong
    if (z < 450) return this.ZHI_SCORE_POINTS_BONUS.lush
    return this.ZHI_SCORE_POINTS_BONUS.sky
  },

  // 单节点积分 = star × 10 × 难度 × 及时性 × 值分加成
  calcNodePoints(starLevel, difficulty, timeliness, zhiScore) {
    const star = Number(starLevel) || 1
    const diff = this.DIFFICULTY_MULTIPLIER[difficulty] || this.DIFFICULTY_MULTIPLIER.normal
    const time = this.TIMELINESS_MULTIPLIER[timeliness] || this.TIMELINESS_MULTIPLIER.overdue
    const bonus = this.getZhiScorePointsBonus(zhiScore)
    return Math.round(star * 10 * diff * time * bonus)
  },

  // 单节点经验 = star × 20
  calcNodeExp(starLevel) {
    return (Number(starLevel) || 1) * 20
  },

  // 全部节点完成额外经验 = star × 30
  calcCompletionBonusExp(starLevel) {
    return (Number(starLevel) || 1) * 30
  },

  /**
   * 任务完成奖励预估（与后端 certifyTask 同源公式）。
   * 注意：实际结算以"认领者当前值分"和"真实及时性"为准，
   *       此处用发布者当前值分 + fast 及时性做基准预估，故标注 ≈。
   * @param {number} starLevel      任务星级 1–5
   * @param {number} difficultyInt  前端难度整数 1–4
   * @param {number} nodeCount     里程碑节点数（无里程碑按 1）
   * @param {number} viewerZhiScore 发布者当前值分（默认 50 新种）
   * @returns {{perNodePts,perNodeExp,pts,exp,nodes,bonus}}
   */
  estimateTaskReward(starLevel, difficultyInt, nodeCount, viewerZhiScore) {
    const diffKey = this.getDifficultyKey(difficultyInt)
    const nodes = Math.max(1, Number(nodeCount) || 1)
    const bonus = this.getZhiScorePointsBonus(viewerZhiScore)
    const perNodePts = this.calcNodePoints(starLevel, diffKey, 'fast', viewerZhiScore)
    const perNodeExp = this.calcNodeExp(starLevel)
    const pts = perNodePts * nodes
    const exp = perNodeExp * nodes + this.calcCompletionBonusExp(starLevel)
    return { perNodePts, perNodeExp, pts, exp, nodes, bonus }
  },
}
