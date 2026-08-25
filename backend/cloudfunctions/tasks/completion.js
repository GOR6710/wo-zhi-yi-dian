/**
 * completion.js —— 任务「三段叠加完成条件」判定引擎
 *
 * ⚠️ 本文件在 tasks 与 achievements 两个云函数中各持一份副本
 *    （与 growth-rules.js 的双副本部署模式一致），修改时请同步两边，避免判定口径漂移。
 *
 * 任务完成 = AND(
 *   ① 打卡达标：approved 打卡数 ≥ requiredCheckins（仅 checkin 任务；normal 任务恒满足）
 *   ② 里程碑：每个节点都有 approved 的节点凭证（仅含 milestones 的任务；无里程碑恒满足）
 *   ③ 最终凭证：task_submissions 最新一条为 pending → 由 certify 完成最终结算
 * )
 */

const MILESTONE_STATUS = { NONE: 'none', PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected' }

/**
 * 计算某用户对某任务的三段完成条件进度（全链路唯一事实来源）
 * @param {object} db     cloud.database() 实例
 * @param {object} task   tasks 集合文档（需含 _id / task_type / checkin_config / milestones / status）
 * @param {string} userId 用户 _id
 * @returns {Promise<{
 *   checkinRequired: number, checkinApprovedCount: number, checkinMet: boolean,
 *   milestones: Array<{order:number, title:string, status:string, submissionId:string, reviewComment:string}>,
 *   milestonesMet: boolean, legacyMilestones: boolean,
 *   finalStatus: 'none'|'pending'|'accepted'|'approved'|'rejected', finalProofMet: boolean,
 *   canSubmitFinal: boolean, canCertify: boolean
 * }>}
 */
async function computeCompletion(db, task, userId) {
  // —— ① 打卡段：非打卡任务恒满足 ——
  let checkinRequired = 0
  let checkinApprovedCount = 0
  let checkinMet = true
  if (task.task_type === 'checkin') {
    checkinRequired = parseInt((task.checkin_config || {}).requiredCheckins) || 1
    const { total } = await db.collection('checkin_records')
      .where({ task_id: task._id, user_id: userId, status: 'approved' })
      .count()
    checkinApprovedCount = total
    checkinMet = checkinApprovedCount >= checkinRequired
  }

  // —— ② 里程碑段：无里程碑任务恒满足；同 (task,user,order) 最新一条定节点状态 ——
  const milestoneDefs = Array.isArray(task.milestones) ? task.milestones : []
  let milestones = []
  let milestonesMet = true
  let legacyMilestones = false
  if (milestoneDefs.length > 0) {
    // 个人在单任务下的节点提交量级很小（≤5 节点 × 重提次数），一次取回内存分组
    const { data: subs } = await db.collection('milestone_submissions')
      .where({ task_id: task._id, user_id: userId })
      .orderBy('created_at', 'desc')
      .limit(100)
      .get()
    const latestByOrder = {}
    for (const s of subs) {
      const key = String(s.milestone_order)
      if (!latestByOrder[key]) latestByOrder[key] = s // 已按 created_at desc，首见即最新
    }
    milestones = milestoneDefs.map(m => {
      const latest = latestByOrder[String(m.order)]
      return {
        order: m.order,
        title: m.title,
        status: latest ? (latest.status || MILESTONE_STATUS.PENDING) : MILESTONE_STATUS.NONE,
        submissionId: latest ? latest._id : '',
        reviewComment: latest ? (latest.review_comment || '') : ''
      }
    })
    milestonesMet = milestones.every(m => m.status === MILESTONE_STATUS.APPROVED)
    // 存量兼容：新功能上线前已提交最终凭证（pending）的老任务没有节点提交记录，
    // 按满足计并打标，供 certify 放行，避免老任务被新门槛锁死。
    // 新任务因 submit 门槛不可能绕过里程碑到达 pending，不会误入此分支。
    if (!milestonesMet && subs.length === 0 && task.status === 'pending') {
      milestonesMet = true
      legacyMilestones = true
    }
  }

  // —— ③ 最终凭证段：该用户最新一条提交 ——
  // 状态全集：pending（待认证）/ accepted（certify 通过后的落库值）/ rejected（被驳回）
  const { data: finals } = await db.collection('task_submissions')
    .where({ task_id: task._id, submitter_id: userId })
    .orderBy('created_at', 'desc')
    .limit(1)
    .get()
  const finalStatus = finals.length > 0 ? (finals[0].status || MILESTONE_STATUS.PENDING) : 'none'
  const finalProofMet = finalStatus === 'pending' || finalStatus === 'approved' || finalStatus === 'accepted'

  return {
    checkinRequired,
    checkinApprovedCount,
    checkinMet,
    milestones,
    milestonesMet,
    legacyMilestones,
    finalStatus,
    finalProofMet,
    canSubmitFinal: checkinMet && milestonesMet && !finalProofMet,
    canCertify: milestonesMet && finalStatus === 'pending'
  }
}

/**
 * 里程碑节点凭证的审核权限（与 approveCheckinRecord 口径对齐）：
 * 任务发布者本人 或 leader/admin
 */
function isMilestoneReviewer(user, task) {
  if (!user || !task) return false
  return task.publisher_id === user._id || ['leader', 'admin'].includes(user.role)
}

module.exports = { computeCompletion, isMilestoneReviewer, MILESTONE_STATUS }
