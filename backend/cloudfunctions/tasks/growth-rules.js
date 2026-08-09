/**
 * growth-rules.js — 成长值（EXP）计算规则中心
 *
 * 设计目的：
 *   1. 把分散在 tasks / achievements / exp 各云函数里的"魔法数字"
 *      （认领+5、提交+5、认证 star×20、签到公式…）收敛到一处；
 *   2. 后续运营调整规则（如调高/调低奖励、改系数）只改本文件即可，无需动业务逻辑；
 *   3. 对任务奖励成长值 reward_exp 做统一校验与封顶，杜绝"3100 成长值"类脏数据。
 *
 * 注意：本文件为纯逻辑，不依赖 wx-server-sdk，可被任意云函数 require。
 *      各云函数目录需各自保留一份副本（CloudBase 按目录独立打包上传）。
 */

module.exports = {
  // ===== 任务相关成长值 =====
  TASK_CLAIM_EXP: 5,                 // 任务被认领：发布者获得
  TASK_SUBMIT_EXP: 5,                // 任务提交凭证：认领者获得
  TASK_CERTIFY_MULTIPLIER: 20,       // 任务认证通过兜底规则：star_level × 该系数
  REWARD_EXP_CAP: 500,               // 任务奖励成长值上限（防止误填，如 3100）
  REWARD_EXP_DEFAULT_MULTIPLIER: 20, // 未显式填写 reward_exp 时默认 = star_level × 该系数

  // ===== 签到成长值 =====
  SIGN_IN_BASE_EXP: 10,              // 签到基础经验
  SIGN_IN_PER_DAY_EXP: 2,            // 每连续 1 天额外经验

  // ===== 笔记成长值 =====
  NOTE_PUBLISH_EXP: 8,               // 发布笔记获得

  /**
   * 计算任务认证时应发放的成长值。
   * 优先使用任务自设的 reward_exp（已封顶），否则回退到 star_level × 系数。
   * @param {object} task 任务文档（需含 reward_exp / star_level）
   * @returns {number}
   */
  calcTaskCertifyExp(task) {
    const cap = this.REWARD_EXP_CAP
    const reward = Number(task && task.reward_exp) || 0
    if (reward > 0) return Math.min(reward, cap)
    const star = Number(task && task.star_level) || 1
    return Math.min(star * this.TASK_CERTIFY_MULTIPLIER, cap)
  },

  /**
   * 计算新建任务时 reward_exp 的默认值（星级 × 系数，封顶）。
   * @param {number} starLevel
   * @returns {number}
   */
  calcDefaultRewardExp(starLevel) {
    const star = Number(starLevel) || 1
    return Math.min(star * this.REWARD_EXP_DEFAULT_MULTIPLIER, this.REWARD_EXP_CAP)
  },

  /**
   * 校验并规整用户输入的 reward_exp：
   *   - 负数归零；超过上限封顶到 REWARD_EXP_CAP；
   *   - 为 0（未填写）时按星级给默认值，保证卡片展示与实发一致。
   * @param {number|string} input
   * @param {number} starLevel
   * @returns {number}
   */
  sanitizeRewardExp(input, starLevel) {
    let v = Number(input) || 0
    if (v < 0) v = 0
    if (v > this.REWARD_EXP_CAP) v = this.REWARD_EXP_CAP
    if (v === 0) v = this.calcDefaultRewardExp(starLevel)
    return v
  },

  /**
   * 计算连续签到天数对应的成长值（供 exp 云函数复用，保持单一真相源）。
   * @param {number} consecutiveDays
   * @returns {number}
   */
  calcSignInExp(consecutiveDays) {
    return this.SIGN_IN_BASE_EXP + (Number(consecutiveDays) || 0) * this.SIGN_IN_PER_DAY_EXP
  }
}
