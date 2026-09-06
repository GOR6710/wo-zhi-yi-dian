const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const growth = require('./growth-rules') // 成长值计算规则（可配置，见 growth-rules.js）
const { computeCompletion, isMilestoneReviewer } = require('./completion') // 三段叠加完成条件判定引擎（与 achievements/completion.js 保持同步）
const https = require('https') // 腾讯地图逆地址解析（可选，依赖 QQMAP_KEY 环境变量，无 key 时自动跳过）

/**
 * tasks 云函数 - 任务管理
 *
 * actions:
 *   - create:       发布任务（leader）
 *   - listOpen:     获取开放认领的任务列表（employee）
 *   - listMine:     获取我发布的任务（leader）
 *   - listClaimed:  获取我认领的任务（employee）
 *   - getDetail:    获取任务详情
 *   - claim:        认领任务
 *   - unclaim:      取消认领
 *   - submit:       提交完成凭证
 *   - listPending:  获取待认证任务（leader）
 */

// ============ V1.2 附件统一校验工具（与前端 FILE_TYPE_CONFIG 严格对齐）============
// 解决：伪造 fileID 入库、类型不匹配、单文件过大、总体积失控的问题
// 设计：只依赖 cloud.getFileInfo（批量查询）+ 正则 + 白名单，无外部依赖

const ATTACHMENT_WHITELIST = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic'],
  document: ['doc', 'docx', 'pdf', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'txt', 'md', 'zip', 'rar', '7z'],
  audio: ['mp3', 'm4a', 'aac', 'wav', 'amr']
}
// 单文件硬上限：10MB
const ATTACHMENT_MAX_SINGLE = 10 * 1024 * 1024
// 单次提交总体积硬顶：25MB（task-submit 场景；打卡场景覆盖为 20MB）
const ATTACHMENT_MAX_TOTAL_DEFAULT = 25 * 1024 * 1024
// CloudBase fileID 正则：cloud://<env>.<hash>/<path>
const FILE_ID_REGEX = /^cloud:\/\/[A-Za-z0-9._-]+\/[A-Za-z0-9._\-\/%?=&]+$/

/**
 * 从任意字符串中安全提取扩展名（白名单正则），失败返回空串
 * @param {string} nameOrPath 文件名 / 路径 / fileID
 * @returns {string} 小写扩展名 / ''
 */
function safeExt(nameOrPath) {
  const clean = String(nameOrPath || '').split('?')[0].split('#')[0]
  const dot = clean.lastIndexOf('.')
  if (dot < 0 || dot === clean.length - 1) return ''
  const ext = clean.slice(dot + 1).toLowerCase()
  return /^[a-z0-9]{1,8}$/.test(ext) ? ext : ''
}

/**
 * 统一校验附件
 * @param {Object} p
 * @param {string[]} p.images 图片 fileID 数组
 * @param {Array<{name:string,fileID:string,size:number}>} p.files 文档数组
 * @param {Object} p.opts
 * @param {number} p.opts.maxImages        图片上限
 * @param {number} p.opts.maxFiles         文档上限
 * @param {number} p.opts.totalSizeLimit   总体积上限（字节）
 * @param {boolean} p.opts.checkExists     是否调用 cloud.getFileInfo 二次验证真实性（建议生产 true，开发环境可关闭省 QPS
 * @returns {{ok:boolean,errors:string[],cleaned:{images:string[],files:{name:string,fileID:string,size:number}[]},totalSize:number}}
 */
async function validateAttachments({ images = [], files = [], opts = {} }) {
  const {
    maxImages = 3,
    maxFiles = 2,
    totalSizeLimit = ATTACHMENT_MAX_TOTAL_DEFAULT,
    checkExists = true
  } = opts

  const errors = []
  const cleaned = { images: [], files: [] }
  let totalSize = 0

  // —— 1. 图片数组校验（纯字符串数组，类型白名单，fileID 格式正则
  if (!Array.isArray(images)) images = []
  for (const raw of images.slice(0, maxImages)) {
    if (typeof raw !== 'string' || !raw) continue
    const ext = safeExt(raw)
    if (!ext || ATTACHMENT_WHITELIST.image.indexOf(ext) === -1) {
      errors.push(`图片格式不支持：.${ext || '未知'}`)
      continue
    }
    if (!FILE_ID_REGEX.test(raw)) { errors.push(`非法图片标识：${raw.slice(0, 24)}`); continue }
    cleaned.images.push(raw)
  }

  // —— 2. 文档数组校验（{name,fileID,size} 三元组，白名单，大小 ≤10MB
  if (!Array.isArray(files)) files = []
  for (const raw of files.slice(0, maxFiles)) {
    if (!raw || typeof raw !== 'object') continue
    const name = String(raw.name || '').slice(0, 100).trim() || '未命名'
    const fileID = String(raw.fileID || '')
    const size = Number(raw.size) || 0
    const ext = safeExt(name) || safeExt(fileID)
    if (!ext || ATTACHMENT_WHITELIST.document.indexOf(ext) === -1) {
      errors.push(`文档格式不支持：${name}`)
      continue
    }
    if (!FILE_ID_REGEX.test(fileID)) { errors.push(`非法文档标识：${name}`); continue }
    if (size > ATTACHMENT_MAX_SINGLE) { errors.push(`${name} 超过 10MB`); continue }
    if (size < 0) continue
    totalSize += size
    cleaned.files.push({ name, fileID, size })
  }

  // —— 3. 总体积上限（防止大量小文件堆积过大
  if (totalSize > totalSizeLimit) {
    errors.push(`附件总体积超过 ${Math.round(totalSizeLimit / 1024 / 1024)}MB`)
  }

  // —— 4. 可选：cloud.getFileInfo 验证 fileID 真实存在（避免伪造字符串入库
  if (checkExists) {
    const allFileIDs = [...cleaned.images, ...cleaned.files.map(f => f.fileID)]
    if (allFileIDs.length > 0) {
      try {
        const info = await cloud.getFileInfo({ fileList: allFileIDs })
        const got = new Set((info.fileList || []).map(x => x.fileID))
        for (const fid of allFileIDs) {
          if (!got.has(fid)) errors.push('文件不存在或已过期，请重新上传')
        }
      } catch (e) {
        // getFileInfo 失败（权限/网络/QPS 超限）不阻断主流程，记日志即可
        console.error('[validateAttachments] getFileInfo fail:', e && e.errMsg ? e.errMsg : e)
      }
    }
  }

  return { ok: errors.length === 0, errors, cleaned, totalSize }
}

// 任务状态枚举
const TASK_STATUS = {
  OPEN: 'open',           // 开放认领
  IN_PROGRESS: 'in_progress', // 进行中（已认领）
  PENDING: 'pending',     // 待认证（已提交）
  COMPLETED: 'completed',  // 已完成
  CANCELLED: 'cancelled'   // 已取消
}

// 悬赏「积分兑换提升」成本表（与前端 REDEEM_OPTIONS 对齐）：+5% 扣 2000 积分，+10% 扣 4000 积分
const BOUNTY_REDEEM_COST = { 5: 2000, 10: 4000 }

// ========== V1.1 任务5：认领人数限制 ==========
// 设计原则（向后兼容 1.0）：
//   max_claimants = 1（默认/历史数据缺省）→ 单人任务，认领链路完全走 1.0 原逻辑，不引入任何行为差异
//   max_claimants > 1                     → 多人任务，用 claimers 数组 + claimed_count 管理名额
//   未满员时 status 保持 open（广场可见、可继续认领），满员自动切 in_progress（广场自动下架 = 满员关闭）
const MAX_CLAIMANTS_LIMIT = 50 // 单个任务认领上限硬顶，防止误填导致名额失控

// ===== 时区工具：云函数是 UTC，所有周期/日期计算必须转 CST =====
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

function nowCST() {
  return new Date(Date.now() + 8 * HOUR_MS)
}

function getWeekRangeCST() {
  const cst = nowCST()
  const day = cst.getUTCDay() // 0=周日,1=周一...
  const daysSinceMonday = day === 0 ? 6 : day - 1
  const monday = new Date(cst.getTime() - daysSinceMonday * DAY_MS)
  monday.setUTCHours(0, 0, 0, 0)
  const sunday = new Date(monday.getTime() + 7 * DAY_MS)
  return {
    start: new Date(monday.getTime() - 8 * HOUR_MS),
    end: new Date(sunday.getTime() - 8 * HOUR_MS)
  }
}

/**
 * 读取任务的认领上限（历史数据无该字段时按单人任务处理）
 * @returns {number} >=1 的整数
 */
function getMaxClaimants(task) {
  const n = parseInt(task && task.max_claimants)
  if (isNaN(n) || n < 1) return 1
  return Math.min(n, MAX_CLAIMANTS_LIMIT)
}

/**
 * 归一化任务的认领者列表
 * 兼容历史数据：老任务只有 claimer_id，没有 claimers 数组 → 用 claimer_id 合成一条
 * @returns {Array<{user_id, name, avatar, claimed_at}>}
 */
function normalizeClaimers(task) {
  if (Array.isArray(task.claimers) && task.claimers.length > 0) {
    return task.claimers
  }
  if (task.claimer_id) {
    return [{
      user_id: task.claimer_id,
      name: task.claimer_name || '',
      avatar: task.claimer_avatar || '',
      claimed_at: task.claimed_at || null
    }]
  }
  return []
}

/**
 * 判断用户是否为该任务的认领者之一（单人 / 多人任务通用）
 * 下游的提交、打卡、放弃等权限校验统一走这里，避免多人任务只有首位能提交
 */
function isTaskClaimer(task, userId) {
  if (!task || !userId) return false
  if (task.claimer_id && task.claimer_id === userId) return true
  return normalizeClaimers(task).some(c => c.user_id === userId)
}

/**
 * 校验并规整前端传入的认领上限
 * @returns {{ ok: boolean, value?: number, message?: string }}
 */
function sanitizeMaxClaimants(raw) {
  // 未传 → 默认单人任务，保持 1.0 行为
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: 1 }
  }
  const n = parseInt(raw)
  if (isNaN(n) || n < 1) {
    return { ok: false, message: '认领人数上限必须是不小于 1 的整数' }
  }
  if (n > MAX_CLAIMANTS_LIMIT) {
    return { ok: false, message: `认领人数上限不能超过 ${MAX_CLAIMANTS_LIMIT} 人` }
  }
  return { ok: true, value: n }
}

/**
 * 规整 taskType / checkinConfig（create / update / resubmit 三处共用）
 * - taskType 仅接受 normal / checkin，缺省或非法按 normal 计
 * - normal → checkinConfig 一律落 null（无视入参，杜绝脏配置）
 * - checkin → checkinConfig 逐字段规整（缺省值与前端 task-create 默认值对齐）
 * @returns {{ ok: boolean, taskType?: string, checkinConfig?: object|null, message?: string }}
 */
function sanitizeTaskTypeAndCheckin(taskType, checkinConfig) {
  const type = taskType === 'checkin' ? 'checkin' : 'normal'
  if (type === 'normal') {
    return { ok: true, taskType: type, checkinConfig: null }
  }
  const cfg = (checkinConfig && typeof checkinConfig === 'object') ? checkinConfig : {}
  // 打卡方式：支持单一 checkinMethod（旧）与组合 checkinMethods（新，可多选）
  const VALID_METHODS = ['photo', 'location', 'note']
  let checkinMethods = Array.isArray(cfg.checkinMethods)
    ? cfg.checkinMethods.filter(m => VALID_METHODS.includes(m))
    : []
  if (checkinMethods.length === 0) {
    const single = VALID_METHODS.includes(cfg.checkinMethod) ? cfg.checkinMethod : 'photo'
    checkinMethods = [single]
  }
  // checkinMethod 保留为首个方式（旧客户端/旧展示逻辑的兼容字段）
  const checkinMethod = checkinMethods[0]
  const frequency = ['daily', 'weekly', 'custom'].includes(cfg.frequency) ? cfg.frequency : 'daily'
  let customFrequency = parseInt(cfg.customFrequency)
  if (isNaN(customFrequency) || customFrequency < 1) customFrequency = 1
  if (customFrequency > 30) customFrequency = 30
  const remindTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(cfg.remindTime || '') ? cfg.remindTime : '09:00'
  let requiredCheckins = parseInt(cfg.requiredCheckins)
  if (isNaN(requiredCheckins) || requiredCheckins < 1) requiredCheckins = 1
  if (requiredCheckins > 365) requiredCheckins = 365
  return {
    ok: true,
    taskType: type,
    checkinConfig: { frequency, checkinMethod, checkinMethods, customFrequency, remindTime, requiredCheckins }
  }
}

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const openid = OPENID || event.openid || ''
  const { action } = event

  try {
    // 获取当前用户
    const user = await getUserByOpenid(openid)
    if (!user) {
      return { code: -1, message: '用户不存在，请先登录' }
    }

    switch (action) {
      case 'create':
        return await createTask(user, event)
      case 'listOpen':
        return await listOpenTasks(user, event)
      case 'listMine':
        return await listMyTasks(user, event)
      case 'listClaimed':
        return await listClaimedTasks(user, event)
      case 'getDetail':
        return await getTaskDetail(user, event)
      case 'claim':
        return await claimTask(user, event)
      case 'unclaim':
        return await unclaimTask(user, event)
      case 'submit':
        return await submitTask(user, event)
      case 'listPending':
        return await listPendingTasks(user, event)
      case 'update':
        return await updateTask(user, event)
      case 'cancel':
        return await cancelTask(user, event)
      case 'getSubmissionHistory':
        return await getSubmissionHistory(user, event)
      case 'listByCategory':
        return await listByCategory(user, event)
      case 'approveTask':
        return await approveTask(user, event)
      case 'rejectTask':
        return await rejectTask(user, event)
      case 'resubmit':
        return await resubmitTask(user, event)
      // 打卡记录相关操作
      case 'createCheckin':
        return await createCheckinRecord(user, event)
      case 'listCheckinRecordsByTask':
        return await listCheckinRecordsByTask(user, event)
      case 'listCheckinRecordsByUserAndTask':
        return await listCheckinRecordsByUserAndTask(user, event)
      case 'approveCheckin':
        return await approveCheckinRecord(user, event)
      case 'rejectCheckin':
        return await rejectCheckinRecord(user, event)
      // 里程碑节点凭证 + 完成条件进度（三段叠加完成条件）
      case 'submitMilestone':
        return await submitMilestone(user, event)
      case 'approveMilestone':
        return await approveMilestone(user, event)
      case 'rejectMilestone':
        return await rejectMilestone(user, event)
      case 'listMilestoneSubmissions':
        return await listMilestoneSubmissions(user, event)
      case 'getMyProgress':
        return await getMyProgress(user, event)
      // ===== 队长机制（MVP）：踢人申请与审核 =====
      case 'kickMember':
        return await kickMember(user, event)
      case 'reviewKick':
        return await reviewKick(user, event)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[tasks] error:', err)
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

// ========== 发布任务 ==========

async function createTask(user, event) {
  const isApprover = ['leader', 'admin'].includes(user.role)

  const { title, description, requirement, starLevel, stars, difficulty, category, rewardAmount, rewardPoints, rewardExp, bountyBonusPercent, publisherDept, milestones, deadline, pointsReward, taskType, checkinConfig, maxClaimants, completionPolicy, captainId } = event

  // 参数校验
  if (!title || !title.trim()) {
    return { code: -1, message: '任务标题不能为空' }
  }
  if (!description || !description.trim()) {
    return { code: -1, message: '任务描述不能为空' }
  }
  const star = parseInt(starLevel)
  if (isNaN(star) || star < 1 || star > 5) {
    return { code: -1, message: '星级必须是1-5的整数' }
  }
  const reward = parseInt(pointsReward)
  if (isNaN(reward) || reward <= 0) {
    return { code: -1, message: '积分奖励必须大于0' }
  }
  // V1.1 任务5：认领人数上限校验（不传 = 1，保持 1.0 单人任务行为）
  const maxClaimCheck = sanitizeMaxClaimants(maxClaimants)
  if (!maxClaimCheck.ok) {
    return { code: -1, message: maxClaimCheck.message }
  }
  const maxClaimantsValue = maxClaimCheck.value

  // ===== 队长机制（MVP）：多人任务才有队长 =====
  // 方式一：创建者自动为队长（"我攒的局我来带"）→ 创建者同时作为第一位认领者加入
  // 方式二：leader/admin 发布时在发布页指定一人当队长（队长不自动加入，等其自行认领）
  // 兜底：若发布时未指定且非创建者即队长模式，首位报名者会在 claimTask 时成为队长
  let captainIdVal = ''
  let autoJoinCreator = false
  if (maxClaimantsValue > 1) {
    if (captainId && typeof captainId === 'string' && captainId.trim()) {
      captainIdVal = captainId.trim() // 发布者指定队长
    } else {
      captainIdVal = user._id // 创建者自动为队长
      autoJoinCreator = true // 创建者作为第一位认领者加入队伍
    }
  }

  // 任务发布限制：每人最多同时发布10个3星及以下任务
  if (star <= 3) {
    const { total } = await db.collection('tasks')
      .where({
        publisher_id: user._id,
        star_level: _.lte(3),
        status: _.in([TASK_STATUS.OPEN, TASK_STATUS.IN_PROGRESS, TASK_STATUS.PENDING])
      })
      .count()
    if (total >= 10) {
      return { code: -1, message: '任务发布限制：每人最多同时发布10个3星及以下任务' }
    }
  }

  // V1.2 Dashboard 可创建任务配额：员工每周最多创建 10 个任务（leader/admin 不限）
  if (!['leader', 'admin'].includes(user.role)) {
    const weekRange = getWeekRangeCST()
    const { total: createdThisWeek } = await db.collection('tasks')
      .where({
        publisher_id: user._id,
        created_at: _.gte(weekRange.start).and(_.lt(weekRange.end))
      })
      .count()
    if (createdThisWeek >= 10) {
      return { code: -1, message: '本周可创建任务已达上限（10 个），请下周再来' }
    }
  }

  const approvalStatus = isApprover ? 'approved' : 'pending'

  // 任务类型 + 打卡配置统一规整（normal 落 null；checkin 逐字段规整，缺省值齐全）
  const typeCheck = sanitizeTaskTypeAndCheckin(taskType, checkinConfig)
  if (!typeCheck.ok) {
    return { code: -1, message: typeCheck.message }
  }

  // 悬赏「积分兑换提升」：发布时即扣减发布者积分（成本表见 BOUNTY_REDEEM_COST）
  const bountyCost = BOUNTY_REDEEM_COST[Number(bountyBonusPercent)] || 0
  if (bountyCost > 0 && (user.points || 0) < bountyCost) {
    return { code: -1, message: `积分不足，无法启用悬赏积分兑换提升（需 ${bountyCost} 积分）` }
  }

  const taskData = {
    title: title.trim(),
    description: description.trim(),
    requirement: (requirement || '').trim(),
    star_level: star,
    difficulty: parseInt(difficulty) || 1,
    category: (category || 'basic').trim(),
    task_type: typeCheck.taskType, // 任务类型（normal | checkin，已规整）
    checkin_config: typeCheck.checkinConfig, // 时间打卡配置（normal 恒为 null）
    completion_policy: {
      mode: (completionPolicy && completionPolicy.mode) || 'manual', // manual | auto-single | auto-all
      conditions: Array.isArray(completionPolicy && completionPolicy.conditions) ? completionPolicy.conditions : []
    },
    reward_amount: Number(rewardAmount) || 0,
    reward_points: Number(rewardPoints) || reward,
    // 校验并规整奖励成长值：未填按星级默认，超限封顶，杜绝 3100 类脏数据
    reward_exp: growth.sanitizeRewardExp(rewardExp, star),
    bounty_bonus_percent: Number(bountyBonusPercent) || 0,
    publisher_dept: (publisherDept || '').trim(),
    milestones: Array.isArray(milestones) ? milestones : [],
    deadline: deadline ? new Date(deadline) : null,
    points_reward: reward,
    status: TASK_STATUS.OPEN,
    publisher_id: user._id,
    publisher_name: user.nickname || (isApprover ? '管理者' : '员工'),
    publisher_avatar: user.avatar || '',
    claimer_id: '',
    claimer_name: '',
    claimer_avatar: '',
    // 队长机制（MVP）：多人任务有且只有一个队长（创建者自动 / leader 指定 / 首报名兜底）
    captain_id: captainIdVal,
    kick_requests: [], // 踢人申请列表（队长发起、发布者审核）[{request_id,target_id,target_name,target_avatar,requested_by,requested_at,status,reviewed_by,reviewed_at}]
    // V1.1 任务5：认领名额。max_claimants=1 时下游完全走单人任务原逻辑
    max_claimants: maxClaimantsValue,
    // 创建者自动为队长时，作为第一位认领者加入队伍；否则留空等待认领
    claimers: autoJoinCreator
      ? [{ user_id: user._id, name: user.nickname || '员工', avatar: user.avatar || '', claimed_at: db.serverDate() }]
      : [],
    claimer_id: autoJoinCreator ? user._id : '',
    claimer_name: autoJoinCreator ? (user.nickname || '员工') : '',
    claimer_avatar: autoJoinCreator ? (user.avatar || '') : '',
    claimed_count: autoJoinCreator ? 1 : 0,  // 冗余计数，用于原子防超卖 + 列表展示，避免每次算数组长度
    org_id: user.org_id || '',
    org_name: user.org_name || '',
    approval_status: approvalStatus,
    approval_reason: '',
    approval_at: null,
    approver_id: '',
    created_at: db.serverDate(),
    updated_at: db.serverDate(),
    claimed_at: autoJoinCreator ? db.serverDate() : null,
    submitted_at: null,
    completed_at: null
  }

  const { _id } = await db.collection('tasks').add({ data: taskData })

  // 悬赏积分兑换提升：原子扣减发布者积分并写流水（仅当存在兑换比例）
  if (bountyCost > 0) {
    await db.collection('users').doc(user._id).update({
      data: { points: _.inc(-bountyCost) }
    })
    await db.collection('point_transactions').add({
      data: {
        user_id: user._id,
        task_id: _id,
        task_title: taskData.title,
        amount: -bountyCost,
        type: 'bounty_exchange',
        description: `悬赏积分兑换提升 +${bountyBonusPercent}%`,
        created_at: db.serverDate()
      }
    })
  }

  // 员工创建 → 写入待审批记录
  if (!isApprover) {
    await db.collection('approvals').add({
      data: {
        task_id: _id,
        publisher_id: user._id,
        approver_id: '',
        status: 'pending',
        reason: '',
        created_at: db.serverDate(),
        updated_at: db.serverDate()
      }
    })
  }

  return {
    code: 0,
    message: isApprover ? '任务发布成功' : '任务已提交，等待企业审批',
    data: { taskId: _id, ...taskData }
  }
}

// ========== 获取开放认领的任务列表 ==========

async function listOpenTasks(user, event) {
  const page = event.page || 1
  const pageSize = event.pageSize || 20

  const { data: tasks } = await db.collection('tasks')
    .where({
      org_id: user.org_id || _.exists(true),
      status: TASK_STATUS.OPEN,
      // 在查询层过滤待审批/驳回任务（而非拿到分页结果后再 JS 过滤），
      // 否则 pending/rejected 会占用 skip/limit 名额，导致可见任务被截断甚至整页为空
      approval_status: _.nin(['pending', 'rejected'])
    })
    .orderBy('star_level', 'desc')
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()

  return {
    code: 0,
    data: tasks.map(formatTask)
  }
}

// ========== 获取我发布的任务 ==========

async function listMyTasks(user, event) {
  const { data: tasks } = await db.collection('tasks')
    .where({ publisher_id: user._id })
    .orderBy('created_at', 'desc')
    .get()

  return {
    code: 0,
    data: tasks.map(formatTask)
  }
}

// ========== 获取我认领的任务 ==========

async function listClaimedTasks(user, event) {
  // V1.1 任务5：多人任务的认领者记录在 claimers 数组里，claimer_id 只保留首位
  // 用 or 同时命中「单人任务的 claimer_id」和「多人任务的 claimers 数组元素」
  const { data: tasks } = await db.collection('tasks')
    .where(_.or([
      { claimer_id: user._id },
      { 'claimers.user_id': user._id } // 数组内对象字段匹配，命中任一元素即算
    ]))
    .orderBy('created_at', 'desc')
    .limit(1000) // 云函数服务端 get() 默认上限 100 条，认领历史多的用户会被截断
    .get()

  return {
    code: 0,
    data: tasks.map(formatTask)
  }
}

// ========== 获取任务详情 ==========

async function getTaskDetail(user, event) {
  const { taskId } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  // 获取该任务的全部提交记录，按 sequence 倒序
  const { data: submissions } = await db.collection('task_submissions')
    .where({ task_id: taskId })
    .orderBy('sequence', 'desc')
    .limit(50)
    .get()

  // 当前提交为最新一条（兼容 V0.0.1 无 sequence 的老数据）
  const currentSubmission = submissions.length > 0 ? submissions[0] : null
  const submissionHistory = submissions.map(formatSubmission)

  // 如果已完成，获取成就记录
  let achievement = null
  if (task.status === TASK_STATUS.COMPLETED) {
    const { data: achs } = await db.collection('achievements')
      .where({ task_id: taskId })
      .limit(1)
      .get()
    if (achs.length > 0) {
      achievement = achs[0]
    }
  }

  return {
    code: 0,
    data: {
      ...formatTask(task),
      submission: currentSubmission ? formatSubmission(currentSubmission) : null,
      submissionHistory,
      achievement: achievement ? {
        id: achievement._id,
        score: achievement.score,
        comment: achievement.comment,
        certifiedAt: achievement.certified_at
      } : null
    }
  }
}

// ========== 认领任务 ==========

async function claimTask(user, event) {
  const { taskId } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  if (task.status !== TASK_STATUS.OPEN) {
    // 多人任务满员后 status 已切 in_progress，这里给出更精确的提示
    if (getMaxClaimants(task) > 1 && task.status === TASK_STATUS.IN_PROGRESS) {
      return { code: -1, message: '认领名额已满' }
    }
    return { code: -1, message: '任务当前状态不可认领' }
  }

  // 修改逻辑：允许用户认领自己发布的任务（只要审批通过），管理者可以认领所有任务
  const isApprover = ['leader', 'admin'].includes(user.role)
  const isPublisher = task.publisher_id === user._id

  // 只有审批通过的任务才能被认领（包括自己发布的）
  // 历史任务无 approval_status 字段，与 formatTask 一致视为已通过
  const taskApprovalStatus = task.approval_status || 'approved'
  if (!isApprover && isPublisher && taskApprovalStatus !== 'approved') {
    return { code: -1, message: '任务未审批通过，无法认领' }
  }

  const maxClaimants = getMaxClaimants(task)
  const claimerEntry = {
    user_id: user._id,
    name: user.nickname || '员工',
    avatar: user.avatar || '',
    claimed_at: new Date() // 数组元素内不能用 serverDate，用服务端 Date 代替
  }

  // 防重复认领（单人 / 多人通用）
  if (isTaskClaimer(task, user._id)) {
    return { code: -1, message: '你已认领该任务' }
  }

  if (maxClaimants <= 1) {
    // ===== 单人任务：完全保持 1.0 原逻辑，仅附带写入 claimers/claimed_count 便于统一展示 =====
    // 用 where 条件更新替代 doc().update()，顺带消除「两人同时认领」的竞态
    const { stats } = await db.collection('tasks')
      .where({ _id: taskId, status: TASK_STATUS.OPEN })
      .update({
        data: {
          status: TASK_STATUS.IN_PROGRESS,
          claimer_id: user._id,
          claimer_name: claimerEntry.name,
          claimer_avatar: claimerEntry.avatar,
          claimers: [claimerEntry],
          claimed_count: 1,
          claimed_at: db.serverDate(),
          updated_at: db.serverDate()
        }
      })
    if (!stats || stats.updated === 0) {
      return { code: -1, message: '手慢了，该任务已被他人认领' }
    }
  } else {
    // ===== 多人任务：原子 push + 计数自增，claimed_count < max 作为防超卖闸门 =====
    const patch = {
      claimers: _.push(claimerEntry),
      claimed_count: _.inc(1),
      updated_at: db.serverDate()
    }
    // 首位认领者同步写入 claimer_id，保证 1.0 遗留的单认领者下游读取不为空
    if (!task.claimer_id) {
      patch.claimer_id = user._id
      patch.claimer_name = claimerEntry.name
      patch.claimer_avatar = claimerEntry.avatar
      patch.claimed_at = db.serverDate()
    }
    // 队长机制：首位报名者兜底成为队长（发布时未指定 captain_id 时生效；
    // 若发布者已预指定队长，则保留指定值不被覆盖）
    if (!task.captain_id) {
      patch.captain_id = user._id
    }

    const { stats } = await db.collection('tasks')
      .where({
        _id: taskId,
        status: TASK_STATUS.OPEN,
        claimed_count: _.lt(maxClaimants) // 名额闸门：并发下只有未满时才写得进去
      })
      .update({ data: patch })

    if (!stats || stats.updated === 0) {
      return { code: -1, message: '认领名额已满' }
    }

    // 二次读取判断是否已满员 → 满员则关闭认领（切 in_progress，广场自动下架）
    const { data: latest } = await db.collection('tasks').doc(taskId).get()
      .catch(() => ({ data: null }))
    const currentCount = latest ? (latest.claimed_count || 0) : 0
    if (latest && currentCount >= maxClaimants && latest.status === TASK_STATUS.OPEN) {
      await db.collection('tasks').doc(taskId).update({
        data: {
          status: TASK_STATUS.IN_PROGRESS, // 满员 → 进行中
          updated_at: db.serverDate()
        }
      })
    }
  }

  // 异步通知发布者（不阻塞主流程）
  sendNotificationAsync('task_claimed', task, task.publisher_id, {
    thing1: task.title,
    name2: user.nickname || '员工',
    time3: formatTime(new Date())
  })

  // V0.0.3: 给发布者加经验值（任务被认领，规则见 growth-rules.js）
  addExpAsync(task.publisher_id, growth.TASK_CLAIM_EXP, 'task_claimed', `任务「${task.title}」被认领`)

  const claimedCountAfter = maxClaimants <= 1 ? 1 : (task.claimed_count || 0) + 1
  return {
    code: 0,
    message: '认领成功',
    data: {
      maxClaimants,
      claimedCount: claimedCountAfter,
      remainingSlots: Math.max(0, maxClaimants - claimedCountAfter)
    }
  }
}

// ========== 取消认领 ==========

async function unclaimTask(user, event) {
  const { taskId } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  // V1.1 任务5：多人任务下非首位认领者也要能放弃，故改用 isTaskClaimer 判定
  if (!isTaskClaimer(task, user._id)) {
    return { code: -1, message: '只能取消自己认领的任务' }
  }

  const maxClaimants = getMaxClaimants(task)

  if (maxClaimants <= 1) {
    // ===== 单人任务：保持 1.0 原逻辑 =====
    if (task.status !== TASK_STATUS.IN_PROGRESS) {
      return { code: -1, message: '任务当前状态不可取消认领' }
    }

    await db.collection('tasks').doc(taskId).update({
      data: {
        status: TASK_STATUS.OPEN,
        claimer_id: '',
        claimer_name: '',
        claimer_avatar: '',
        claimers: [],
        claimed_count: 0,
        claimed_at: null,
        updated_at: db.serverDate()
      }
    })

    return { code: 0, message: '已取消认领' }
  }

  // ===== 多人任务：未满员(open) / 已满员(in_progress) 都允许放弃并释放名额 =====
  if (![TASK_STATUS.OPEN, TASK_STATUS.IN_PROGRESS].includes(task.status)) {
    return { code: -1, message: '任务当前状态不可取消认领' }
  }

  const restClaimers = normalizeClaimers(task).filter(c => c.user_id !== user._id)
  const patch = {
    claimers: restClaimers,
    claimed_count: restClaimers.length,
    // 名额释放 → 重新开放认领（这是「放弃后名额回收」的关键）
    status: TASK_STATUS.OPEN,
    updated_at: db.serverDate()
  }

  // 放弃者恰好是 claimer_id 时，把兼容字段顺延给剩余首位，避免下游读到已退出的人
  if (task.claimer_id === user._id) {
    const next = restClaimers[0]
    patch.claimer_id = next ? next.user_id : ''
    patch.claimer_name = next ? (next.name || '') : ''
    patch.claimer_avatar = next ? (next.avatar || '') : ''
    patch.claimed_at = next ? (next.claimed_at || null) : null
  }

  // 队长机制：退出者若是队长，将队长顺延给剩余首位（保持「永远只有一个队长」的硬规则）
  if (task.captain_id && task.captain_id === user._id) {
    const nextCap = restClaimers[0]
    patch.captain_id = nextCap ? nextCap.user_id : ''
  }

  await db.collection('tasks').doc(taskId).update({ data: patch })

  return {
    code: 0,
    message: '已取消认领',
    data: {
      maxClaimants,
      claimedCount: restClaimers.length,
      remainingSlots: Math.max(0, maxClaimants - restClaimers.length)
    }
  }
}

// ========== 提交完成凭证（V0.0.2 支持多次提交） ==========

async function submitTask(user, event) {
  const { taskId, content, images, files } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }
  if (!content || !content.trim()) {
    return { code: -1, message: '提交说明不能为空' }
  }

  // ============ V1.2 附件双重校验（前端 + 后端，防止绕过前端伪造请求 ============
  const attach = await validateAttachments({
    images: images || [],
    files:  files  || [],
    opts: { maxImages: 3, maxFiles: 2, totalSizeLimit: 25 * 1024 * 1024 }
  })
  if (!attach.ok) {
    return { code: -1, message: attach.errors.join('；') }
  }
  // 至少要有 1 个附件（图片 or 文档）——必传
  if (attach.cleaned.images.length + attach.cleaned.files.length === 0) {
    return { code: -1, message: '请至少上传一份凭证（图片或文档）' }
  }
  const imgList = attach.cleaned.images
  const fileList = attach.cleaned.files

  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  // V1.1 任务5：多人任务下每位认领者都可提交，故用 isTaskClaimer 替代单一 claimer_id 比对
  if (!isTaskClaimer(task, user._id)) {
    return { code: -1, message: '只能提交自己认领的任务' }
  }

  // 队长机制（MVP）：多人任务且已确立队长 → 仅队长可统一提交全队成果
  // （老多人任务无 captain_id 时退回旧逻辑：每位认领者各自提交，保持向后兼容）
  const submitMax = getMaxClaimants(task)
  if (submitMax > 1 && task.captain_id && task.captain_id !== user._id) {
    return { code: -1, message: '多人任务仅队长可提交成果' }
  }

  // V0.0.2：进行中 或 待认证（被驳回后重新提交）均可追加提交
  // V1.1：多人任务未满员时 status 仍为 open，此时认领者也应能提交，故放行 open
  const submittableStatus = getMaxClaimants(task) > 1
    ? [TASK_STATUS.OPEN, TASK_STATUS.IN_PROGRESS, TASK_STATUS.PENDING]
    : [TASK_STATUS.IN_PROGRESS, TASK_STATUS.PENDING]
  if (!submittableStatus.includes(task.status)) {
    return { code: -1, message: '任务当前状态不可提交' }
  }

  // 三段叠加完成条件门槛（V2.0）：打卡达标 + 里程碑全过 才允许提交最终凭证；
  // 无打卡/无里程碑的 normal 任务两条件恒满足，行为与旧版完全一致
  const completion = await computeCompletion(db, task, user._id)
  if (!completion.checkinMet) {
    return {
      code: -1,
      message: `打卡次数未达标（已通过 ${completion.checkinApprovedCount}/${completion.checkinRequired} 次），暂不能提交最终凭证`
    }
  }
  if (!completion.milestonesMet) {
    const pendingNames = completion.milestones
      .filter(m => m.status !== 'approved')
      .map(m => m.title)
      .slice(0, 3)
      .join('、')
    return {
      code: -1,
      message: `请先完成并通过全部里程碑节点（未完成：${pendingNames}）`
    }
  }
  if (completion.finalProofMet) {
    return {
      code: -1,
      message: completion.finalStatus === 'pending'
        ? '已有待认证的最终凭证，请耐心等待审核'
        : '你的最终凭证已认证通过，无需重复提交'
    }
  }

  // 计算本次是第几次提交
  const { total: existingCount } = await db.collection('task_submissions')
    .where({ task_id: taskId })
    .count()
  const sequence = existingCount + 1

  // 创建提交记录（V1.2 新增 files 字段入库，与打卡记录结构对齐
  const { _id: submissionId } = await db.collection('task_submissions').add({
    data: {
      task_id: taskId,
      task_title: task.title,
      submitter_id: user._id,
      submitter_name: user.nickname || '员工',
      submitter_avatar: user.avatar || '',
      content: content.trim(),
      images: imgList,
      files: fileList,   // —— V1.2 新增：文档列表 [{name,fileID,size}]
      total_attachment_size: attach.totalSize, // 总体积记录，未来可按用户做配额
      sequence,
      status: 'pending',
      reject_reason: '',
      rejected_at: null,
      rejected_by: '',
      rejected_by_name: '',
      created_at: db.serverDate()
    }
  })

  // 更新任务状态为待认证，并指向最新提交
  await db.collection('tasks').doc(taskId).update({
    data: {
      status: TASK_STATUS.PENDING,
      current_submission_id: submissionId,
      submitted_at: db.serverDate(),
      updated_at: db.serverDate()
    }
  })

  // 异步通知发布者
  sendNotificationAsync('task_submitted', task, task.publisher_id, {
    thing1: task.title,
    name2: user.nickname || '员工',
    time3: formatTime(new Date())
  })
  // 应用内消息（消息中心）：发布者收到「有新的完成凭证」
  notifyAsync('task_submitted', task, task.publisher_id,
    `${user.nickname || '员工'}提交了「${task.title}」的完成凭证，待认证`,
    { userName: user.nickname || '员工' })

  // V0.0.3: 给认领者加经验值（任务提交，规则见 growth-rules.js）
  addExpAsync(user._id, growth.TASK_SUBMIT_EXP, 'task_submit', `提交任务「${task.title}」凭证`)

  return {
    code: 0,
    message: '提交成功，等待认证',
    data: { submissionId, sequence }
  }
}

// ========== 获取待认证任务列表 ==========

async function listPendingTasks(user, event) {
  if (user.role !== 'leader') {
    return { code: -1, message: '只有管理者可以查看待认证任务' }
  }

  const { data: tasks } = await db.collection('tasks')
    .where({
      publisher_id: user._id,
      status: TASK_STATUS.PENDING
    })
    .orderBy('submitted_at', 'asc')
    .get()

  return {
    code: 0,
    data: tasks.map(formatTask)
  }
}

// ========== 编辑任务（仅 open 状态）==========

async function updateTask(user, event) {
  const {
    taskId, title, description, requirement, starLevel, deadline, pointsReward, maxClaimants,
    // 以下字段由前端编辑模式一并提交（仅 open 状态可改，函数开头已拦截非 open）
    category, taskType, checkinConfig, difficulty, rewardExp, rewardAmount, rewardPoints, bountyBonusPercent, milestones
  } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  // 仅发布者本人可编辑（leader/admin 也不能改他人任务，管理侧请用撤销）
  if (task.publisher_id !== user._id) {
    return { code: -1, message: '只能编辑自己发布的任务' }
  }

  if (task.status !== TASK_STATUS.OPEN) {
    return { code: -1, message: '只有未认领的任务可以编辑' }
  }

  // 多人任务被认领后 status 仍是 open，必须按认领记录拦截「已有人认领」
  if (normalizeClaimers(task).length > 0) {
    return { code: -1, message: '任务已有人认领，不能再编辑' }
  }

  const updateData = {}
  if (title !== undefined) updateData.title = title.trim()
  if (description !== undefined) updateData.description = description.trim()
  if (requirement !== undefined) updateData.requirement = (requirement || '').trim()
  if (starLevel !== undefined) {
    const star = parseInt(starLevel)
    if (isNaN(star) || star < 1 || star > 5) {
      return { code: -1, message: '星级必须是1-5的整数' }
    }
    updateData.star_level = star
  }
  // ===== 编辑模式可改字段（对齐发布表单，仅 open 状态允许）=====
  if (category !== undefined) updateData.category = (category || 'basic').trim()
  // 任务类型 + 打卡配置统一规整（与 createTask 同一函数；未传 taskType 时以库存类型为基准）
  if (taskType !== undefined || checkinConfig !== undefined) {
    const typeCheck = sanitizeTaskTypeAndCheckin(
      taskType !== undefined ? taskType : task.task_type,
      checkinConfig
    )
    if (!typeCheck.ok) {
      return { code: -1, message: typeCheck.message }
    }
    updateData.task_type = typeCheck.taskType
    updateData.checkin_config = typeCheck.checkinConfig
  }
  if (difficulty !== undefined) updateData.difficulty = parseInt(difficulty) || 1
  if (rewardExp !== undefined) {
    const baseStar = (starLevel !== undefined) ? parseInt(starLevel) : (task.star_level || 1)
    updateData.reward_exp = growth.sanitizeRewardExp(rewardExp, baseStar)
  }
  if (rewardAmount !== undefined) updateData.reward_amount = Number(rewardAmount) || 0
  if (rewardPoints !== undefined) updateData.reward_points = Number(rewardPoints) || 0
  if (bountyBonusPercent !== undefined) updateData.bounty_bonus_percent = Number(bountyBonusPercent) || 0
  if (milestones !== undefined) updateData.milestones = Array.isArray(milestones) ? milestones : []
  if (deadline !== undefined) updateData.deadline = deadline ? new Date(deadline) : null
  if (pointsReward !== undefined) {
    const reward = parseInt(pointsReward)
    if (isNaN(reward) || reward <= 0) {
      return { code: -1, message: '积分奖励必须大于0' }
    }
    updateData.points_reward = reward
  }
  // V1.1 任务5：调整认领名额（仅 open 状态可改，上方已拦截非 open）
  if (maxClaimants !== undefined) {
    const check = sanitizeMaxClaimants(maxClaimants)
    if (!check.ok) {
      return { code: -1, message: check.message }
    }
    const alreadyClaimed = normalizeClaimers(task).length
    if (check.value < alreadyClaimed) {
      return { code: -1, message: `已有 ${alreadyClaimed} 人认领，名额不能小于该人数` }
    }
    updateData.max_claimants = check.value
    // 老任务可能没有 claimers/claimed_count，改成多人任务时一并补齐，避免名额闸门失效
    updateData.claimers = normalizeClaimers(task)
    updateData.claimed_count = alreadyClaimed
  }

  if (Object.keys(updateData).length === 0) {
    return { code: -1, message: '没有需要更新的字段' }
  }

  updateData.updated_at = db.serverDate()

  await db.collection('tasks').doc(taskId).update({ data: updateData })

  return {
    code: 0,
    message: '任务更新成功',
    data: { taskId }
  }
}

// ========== 被驳回任务修改后重新提交审批（V0.1.0）==========

/**
 * resubmit：员工对 approval_status === 'rejected' 的任务修改内容并重新送审
 * - 仅发布者本人可操作
 * - 仅被驳回（rejected）或已取消（cancelled）的任务可重新提交
 * - 成功后 approval_status 重置为 pending，等待企业端再次审批
 */
async function resubmitTask(user, event) {
  // 从 event 中解构所需字段，新增 maxClaimants 支持（V1.1 任务5：认领人数上限）
  const { taskId, title, description, requirement, starLevel, deadline, category, rewardAmount, rewardPoints, rewardExp, difficulty, milestones, maxClaimants, taskType, checkinConfig } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  if (task.publisher_id !== user._id) {
    return { code: -1, message: '只能操作自己发布的任务' }
  }

  if (task.approval_status !== 'rejected') {
    return { code: -1, message: '只有被驳回的任务才能重新提交审批' }
  }

  if (task.status !== TASK_STATUS.OPEN) {
    return { code: -1, message: '任务当前状态不支持重新提交' }
  }

  const updateData = {}
  if (title !== undefined) {
    if (!title.trim()) return { code: -1, message: '任务标题不能为空' }
    updateData.title = title.trim()
  }
  if (description !== undefined) updateData.description = description.trim()
  if (requirement !== undefined) updateData.requirement = (requirement || '').trim()
  if (starLevel !== undefined) {
    const star = parseInt(starLevel)
    if (isNaN(star) || star < 1 || star > 5) {
      return { code: -1, message: '星级必须是1-5的整数' }
    }
    updateData.star_level = star
  }
  if (deadline !== undefined) updateData.deadline = deadline ? new Date(deadline) : null
  if (category !== undefined) updateData.category = (category || 'basic').trim()
  if (rewardAmount !== undefined) updateData.reward_amount = Number(rewardAmount) || 0
  if (rewardPoints !== undefined) updateData.reward_points = Number(rewardPoints) || 0
  if (rewardExp !== undefined) {
    // 星级兜底：仅当本次提交携带 starLevel 时用新值，否则沿用任务现有星级
    const baseStar = (starLevel !== undefined) ? parseInt(starLevel) : (task.star_level || 1)
    updateData.reward_exp = growth.sanitizeRewardExp(rewardExp, baseStar)
  }
  if (difficulty !== undefined) updateData.difficulty = parseInt(difficulty) || 1
  if (milestones !== undefined) updateData.milestones = Array.isArray(milestones) ? milestones : []
  // 任务类型 + 打卡配置统一规整（与 createTask 同一函数；未传 taskType 时以库存类型为基准）
  if (taskType !== undefined || checkinConfig !== undefined) {
    const typeCheck = sanitizeTaskTypeAndCheckin(
      taskType !== undefined ? taskType : task.task_type,
      checkinConfig
    )
    if (!typeCheck.ok) {
      return { code: -1, message: typeCheck.message }
    }
    updateData.task_type = typeCheck.taskType
    updateData.checkin_config = typeCheck.checkinConfig
  }
  // ========== V1.1 任务5：重新提交审批时也允许修改认领人数 ==========
  // 规则与 updateTask 完全一致：必须在合法范围内，且不得小于当前已认领人数
  if (maxClaimants !== undefined) {
    const check = sanitizeMaxClaimants(maxClaimants)
    if (!check.ok) {
      return { code: -1, message: check.message }
    }
    const alreadyClaimed = normalizeClaimers(task).length
    if (check.value < alreadyClaimed) {
      return { code: -1, message: `已有 ${alreadyClaimed} 人认领，名额不能小于该人数` }
    }
    updateData.max_claimants = check.value
    // 老任务可能没有 claimers/claimed_count，改成多人任务时一并补齐，避免后续认领闸门失效
    updateData.claimers = normalizeClaimers(task)
    updateData.claimed_count = alreadyClaimed
  }

  // 重置审批状态，重新进入待审批
  updateData.approval_status = 'pending'
  updateData.approval_reason = ''
  updateData.approval_at = null
  updateData.approver_id = ''
  updateData.resubmit_count = (task.resubmit_count || 0) + 1
  updateData.updated_at = db.serverDate()

  await db.collection('tasks').doc(taskId).update({ data: updateData })

  // 同步审批记录为待审批
  try {
    const { data: existing } = await db.collection('approvals').where({ task_id: taskId }).limit(1).get()
    if (existing.length > 0) {
      await db.collection('approvals').doc(existing[0]._id).update({
        data: { status: 'pending', reason: '', approver_id: '', updated_at: db.serverDate() }
      })
    }
  } catch (err) {
    console.error('[resubmitTask] approvals sync error:', err)
  }

  return {
    code: 0,
    message: '已重新提交审批，请等待管理员处理',
    data: { taskId }
  }
}

// ========== 撤销任务 ==========

async function cancelTask(user, event) {
  const { taskId, reason } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  // 员工只能撤销自己发布的任务，管理者（leader/admin）可以撤销任意任务
  const isApprover = ['leader', 'admin'].includes(user.role)
  if (!isApprover && task.publisher_id !== user._id) {
    return { code: -1, message: '只能撤销自己发布的任务' }
  }

  if (![TASK_STATUS.OPEN, TASK_STATUS.IN_PROGRESS, TASK_STATUS.PENDING].includes(task.status)) {
    return { code: -1, message: '任务当前状态不可撤销' }
  }

  await db.collection('tasks').doc(taskId).update({
    data: {
      status: TASK_STATUS.CANCELLED,
      cancelled_at: db.serverDate(),
      cancelled_reason: reason ? reason.trim() : '',
      updated_at: db.serverDate()
    }
  })

  return {
    code: 0,
    message: '任务已撤销',
    data: { taskId, status: TASK_STATUS.CANCELLED }
  }
}

// ========== 队长机制（MVP）：踢人申请 ==========
// 仅队长可发起；硬规则：不能踢自己、完成后不能踢、被踢者不拿积分（移出 claimers 即不再结算）
// 发布者即队长本人时免审；否则写入 kick_requests 待发布者审核通过后才真正移出
async function kickMember(user, event) {
  const { taskId, targetId } = event
  if (!taskId || !targetId) {
    return { code: -1, message: '缺少 taskId 或 targetId' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get().catch(() => ({ data: null }))
  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  const maxClaimants = getMaxClaimants(task)
  if (maxClaimants <= 1) {
    return { code: -1, message: '单人任务无队长机制' }
  }

  // 仅队长可发起踢人
  if (task.captain_id !== user._id) {
    return { code: -1, message: '只有队长可以发起踢人' }
  }

  // 硬规则1：队长不能踢自己
  if (targetId === user._id) {
    return { code: -1, message: '队长不能踢自己' }
  }

  // 硬规则2：任务完成/已撤销后不能踢人（防干完活把人踢了独吞积分）
  if (task.status === TASK_STATUS.COMPLETED || task.status === TASK_STATUS.CANCELLED) {
    return { code: -1, message: '任务已完成或已撤销，不能再移出成员' }
  }

  // 目标必须是当前认领者
  const claimerList = normalizeClaimers(task)
  const target = claimerList.find(c => c.user_id === targetId)
  if (!target) {
    return { code: -1, message: '该成员不在任务中' }
  }

  // 去重：已有该成员的待审核申请则拒绝重复提交
  const kickRequests = Array.isArray(task.kick_requests) ? task.kick_requests : []
  if (kickRequests.some(k => k.target_id === targetId && k.status === 'pending')) {
    return { code: -1, message: '该成员已有待审核的移出申请' }
  }

  const requestId = `kick_${Date.now()}_${Math.floor(Math.random() * 1000)}`
  const req = {
    request_id: requestId,
    target_id: targetId,
    target_name: target.name || '',
    target_avatar: target.avatar || '',
    requested_by: user._id,
    requested_at: new Date(),
    status: 'pending',
    reviewed_by: '',
    reviewed_at: null,
    review_note: ''
  }

  // 硬规则4：发布者即队长本人 → 免审，直接通过并立即移出
  if (task.publisher_id === task.captain_id) {
    req.status = 'approved'
    req.reviewed_by = user._id
    req.reviewed_at = new Date()
  }

  const updateData = { kick_requests: kickRequests.concat([req]), updated_at: db.serverDate() }

  // 免审通过：立即把目标移出 claimers（释放名额、顺延兼容字段）
  if (req.status === 'approved') {
    applyRemoveFromClaimers(updateData, task, claimerList, targetId)
  }

  await db.collection('tasks').doc(taskId).update({ data: updateData })

  if (req.status === 'approved') {
    // 被踢者不拿积分（移出 claimers 后认证时不再结算）；仅通知被移出
    notifyAsync('task_kicked', task, targetId,
      `你已被移出「${task.title}」（队长操作）`, { userName: target.name || '成员' })
    sendNotificationAsync('task_kicked', task, targetId, {
      thing1: task.title, time3: formatTime(new Date())
    })
    return { code: 0, message: '已移出该成员', data: { requestId, status: 'approved' } }
  }

  // 待审核：通知发布者
  notifyAsync('kick_review', task, task.publisher_id,
    `队长申请将「${target.name || '成员'}」移出「${task.title}」，请审核`, { userName: target.name || '成员' })
  sendNotificationAsync('kick_review', task, task.publisher_id, {
    thing1: task.title, name2: target.name || '成员', time3: formatTime(new Date())
  })
  return { code: 0, message: '已提交移出申请，等待发布者审核', data: { requestId, status: 'pending' } }
}

// ========== 队长机制（MVP）：踢人审核 ==========
// 仅发布者（或 leader/admin）可审核；通过 → 移出 claimers，驳回 → 标记 rejected
async function reviewKick(user, event) {
  const { taskId, requestId, approve } = event
  if (!taskId || !requestId) {
    return { code: -1, message: '缺少 taskId 或 requestId' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get().catch(() => ({ data: null }))
  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  const maxClaimants = getMaxClaimants(task)
  if (maxClaimants <= 1) {
    return { code: -1, message: '单人任务无队长机制' }
  }

  // 仅发布者或管理者可审核
  const isApprover = ['leader', 'admin'].includes(user.role)
  if (task.publisher_id !== user._id && !isApprover) {
    return { code: -1, message: '只有发布者可以审核移出申请' }
  }

  const kickRequests = Array.isArray(task.kick_requests) ? task.kick_requests : []
  const req = kickRequests.find(k => k.request_id === requestId)
  if (!req) {
    return { code: -1, message: '移出申请不存在' }
  }
  if (req.status !== 'pending') {
    return { code: -1, message: '该申请已处理' }
  }

  // 硬规则2：完成后不能处理踢人（与发起侧一致）
  if (task.status === TASK_STATUS.COMPLETED || task.status === TASK_STATUS.CANCELLED) {
    return { code: -1, message: '任务已完成或已撤销，不能再处理移出' }
  }

  const approved = !!approve
  const claimerList = normalizeClaimers(task)
  const updateData = { updated_at: db.serverDate() }
  updateData.kick_requests = kickRequests.map(k => {
    if (k.request_id === requestId) {
      return Object.assign({}, k, {
        status: approved ? 'approved' : 'rejected',
        reviewed_by: user._id,
        reviewed_at: new Date(),
        review_note: ''
      })
    }
    return k
  })

  if (approved) {
    applyRemoveFromClaimers(updateData, task, claimerList, req.target_id)
    // 被踢者不拿积分：移出 claimers 后认证时自动跳过（已发的积分不往回扣）
    notifyAsync('task_kicked', task, req.target_id,
      `你已被移出「${task.title}」（发布者已批准队长申请）`, { userName: req.target_name || '成员' })
    sendNotificationAsync('task_kicked', task, req.target_id, {
      thing1: task.title, time3: formatTime(new Date())
    })
  } else {
    notifyAsync('kick_rejected', task, task.captain_id || '',
      `发布者驳回了将「${req.target_name || '成员'}」移出「${task.title}」的申请`, { userName: req.target_name || '成员' })
  }

  await db.collection('tasks').doc(taskId).update({ data: updateData })

  return {
    code: 0,
    message: approved ? '已批准，该成员已移出' : '已驳回移出申请',
    data: { status: approved ? 'approved' : 'rejected' }
  }
}

// 把目标成员从 claimers 移出，并顺延 claimer_id / captain_id 兼容字段，状态回 open 释放名额
function applyRemoveFromClaimers(updateData, task, claimerList, targetId) {
  const rest = claimerList.filter(c => c.user_id !== targetId)
  updateData.claimers = rest
  updateData.claimed_count = rest.length
  // 若被移出者是正首位 claimer_id，顺延给剩余首位
  if (task.claimer_id === targetId) {
    const next = rest[0]
    updateData.claimer_id = next ? next.user_id : ''
    updateData.claimer_name = next ? (next.name || '') : ''
    updateData.claimer_avatar = next ? (next.avatar || '') : ''
    updateData.claimed_at = next ? (next.claimed_at || null) : null
  }
  // 若被移出者是队长（极少见，兜底），顺延队长给剩余首位
  if (task.captain_id && task.captain_id === targetId) {
    const nextCap = rest[0]
    updateData.captain_id = nextCap ? nextCap.user_id : ''
  }
  // 名额释放 → 重新开放认领
  updateData.status = TASK_STATUS.OPEN
}

// ========== 获取提交历史 ==========

async function getSubmissionHistory(user, event) {
  const { taskId } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get()
    .catch(() => ({ data: null }))

  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  // 仅任务相关方可查看（V1.1：多人任务下所有认领者均视为相关方）
  if (task.publisher_id !== user._id && !isTaskClaimer(task, user._id)) {
    return { code: -1, message: '无权查看该任务的提交历史' }
  }

  const { data: submissions } = await db.collection('task_submissions')
    .where({ task_id: taskId })
    .orderBy('sequence', 'desc')
    .limit(50)
    .get()

  return {
    code: 0,
    data: submissions.map(formatSubmission)
  }
}

// ========== 按分类获取任务列表（员工端任务广场）==========
async function listByCategory(user, event) {
  const page = event.page || 1
  const pageSize = event.pageSize || 20
  const category = event.category

  // ===== V1.3 梦想规划任务：不是公开可认领任务，只展示「我自己的梦想任务」=====
  // 梦想任务由 dreamPlan 云函数点亮时创建，发布者=认领者=本人，status=in_progress（不在广场流通）。
  // 因此在任务广场切到「🌈 梦想规划」分类时，查询口径改为「我的 + source=dream_plan + 未取消」。
  if (category === 'dream') {
    const { data: dreamTasks } = await db.collection('tasks')
      .where({
        source: 'dream_plan',
        claimer_id: user._id,
        status: _.nin([TASK_STATUS.CANCELLED])
      })
      .orderBy('created_at', 'desc')
      .limit(pageSize)
      .get()
    return { code: 0, data: dreamTasks.map(formatTask) }
  }

  const where = {
    org_id: user.org_id || _.exists(true),
    status: TASK_STATUS.OPEN,
    // 在查询层过滤待审批/驳回任务，避免占用分页名额（同 listOpenTasks）
    approval_status: _.nin(['pending', 'rejected'])
  }
  if (category && category !== 'all') {
    where.category = category
  }

  const { data: tasks } = await db.collection('tasks')
    .where(where)
    .orderBy('star_level', 'desc')
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()

  return {
    code: 0,
    data: tasks.map(formatTask)
  }
}

// ========== 审批通过（leader/admin）==========
async function approveTask(user, event) {
  if (!['leader', 'admin'].includes(user.role)) {
    return { code: -1, message: '只有管理者或管理员可以审批任务' }
  }
  const { taskId } = event
  if (!taskId) return { code: -1, message: '缺少 taskId' }

  const { data: task } = await db.collection('tasks').doc(taskId).get().catch(() => ({ data: null }))
  if (!task) return { code: -1, message: '任务不存在' }
  if (task.approval_status === 'approved') return { code: -1, message: '该任务已审批通过' }

  await db.collection('tasks').doc(taskId).update({
    data: {
      approval_status: 'approved',
      approval_at: db.serverDate(),
      approver_id: user._id,
      approval_reason: '',
      updated_at: db.serverDate()
    }
  })

  await upsertApprovalRecord(taskId, 'approved', user._id, '')

  sendNotificationAsync('task_approved', task, task.publisher_id, {
    thing1: task.title,
    time3: formatTime(new Date())
  })

  return { code: 0, message: '审批通过，任务已发布到任务广场' }
}

// ========== 审批驳回（leader/admin）==========
async function rejectTask(user, event) {
  if (!['leader', 'admin'].includes(user.role)) {
    return { code: -1, message: '只有管理者或管理员可以审批任务' }
  }
  const { taskId, reason } = event
  if (!taskId) return { code: -1, message: '缺少 taskId' }
  if (!reason || !reason.trim()) return { code: -1, message: '请填写驳回原因' }

  const { data: task } = await db.collection('tasks').doc(taskId).get().catch(() => ({ data: null }))
  if (!task) return { code: -1, message: '任务不存在' }

  await db.collection('tasks').doc(taskId).update({
    data: {
      approval_status: 'rejected',
      approval_at: db.serverDate(),
      approver_id: user._id,
      approval_reason: reason.trim(),
      updated_at: db.serverDate()
    }
  })

  await upsertApprovalRecord(taskId, 'rejected', user._id, reason.trim())

  sendNotificationAsync('task_rejected', task, task.publisher_id, {
    thing1: task.title,
    thing2: reason.trim(),
    time3: formatTime(new Date())
  })

  return { code: 0, message: '已驳回任务' }
}

// ========== 审批记录 upsert（写入 approvals 集合）==========
async function upsertApprovalRecord(taskId, status, approverId, reason) {
  try {
    const { data: existing } = await db.collection('approvals').where({ task_id: taskId }).limit(1).get()
    if (existing.length > 0) {
      await db.collection('approvals').doc(existing[0]._id).update({
        data: { status, approver_id: approverId, reason, updated_at: db.serverDate() }
      })
    } else {
      await db.collection('approvals').add({
        data: {
          task_id: taskId,
          publisher_id: '',
          approver_id: approverId,
          status,
          reason,
          created_at: db.serverDate(),
          updated_at: db.serverDate()
        }
      })
    }
  } catch (err) {
    console.error('[upsertApprovalRecord] error:', err)
  }
}

// ========== 格式化任务 ==========

function formatTask(task) {
  // V1.1 任务5：认领名额相关派生字段（历史数据自动降级为单人任务）
  const maxClaimants = getMaxClaimants(task)
  const claimerList = normalizeClaimers(task)
  const claimedCount = typeof task.claimed_count === 'number'
    ? task.claimed_count
    : claimerList.length // 老数据无 claimed_count，用归一化后的数组长度兜底

  return {
    id: task._id,
    title: task.title,
    description: task.description,
    requirement: task.requirement || '',
    starLevel: task.star_level,
    difficulty: task.difficulty || 1,
    category: task.category || 'basic',
    // V1.3 梦想规划：来源标记。source='dream_plan' 的任务由梦想规划图点亮生成，
    // 卡片据此展示「🌈 梦想」徽标，详情页展示「来自你的梦想规划图」并支持跳回。
    source: task.source || 'normal',
    dreamItemId: task.dream_item_id || '',
    dreamCategoryKey: task.dream_category_key || '',
    taskType: task.task_type || 'normal', // 任务类型
    checkinConfig: task.checkin_config || null, // 时间打卡配置
    deadline: task.deadline,
    pointsReward: task.points_reward,
    rewardAmount: task.reward_amount || 0,
    rewardPoints: task.reward_points || task.points_reward || 0,
    rewardExp: task.reward_exp || 0,
    bountyBonusPercent: task.bounty_bonus_percent || 0,
    publisherDept: task.publisher_dept || '',
    milestones: task.milestones || [],
    approvalStatus: task.approval_status || 'approved',
    approvalReason: task.approval_reason || '',
    status: task.status,
    publisherId: task.publisher_id,
    publisherName: task.publisher_name,
    publisherAvatar: task.publisher_avatar,
    claimerId: task.claimer_id,
    claimerName: task.claimer_name,
    claimerAvatar: task.claimer_avatar,
    // V1.1 任务5：认领名额
    maxClaimants,                                   // 认领上限，1=单人任务
    isMultiClaim: maxClaimants > 1,                 // 前端用它决定是否展示「x/y 人」
    claimedCount,                                   // 已认领人数
    remainingSlots: Math.max(0, maxClaimants - claimedCount), // 剩余名额
    isFull: claimedCount >= maxClaimants,           // 是否满员（满员=停止认领）
    claimers: claimerList.map(c => ({               // 认领者列表（前端头像组）
      userId: c.user_id,
      name: c.name || '',
      avatar: c.avatar || '',
      claimedAt: c.claimed_at || null
    })),
    // 队长机制（MVP）：队长标识 + 踢人申请列表（前端据此展示徽标/成员管理/审核入口）
    captainId: task.captain_id || '',
    kickRequests: Array.isArray(task.kick_requests) ? task.kick_requests : [],
    orgId: task.org_id,
    orgName: task.org_name,
    currentSubmissionId: task.current_submission_id || '',
    rejectedCount: task.rejected_count || 0,
    cancelledAt: task.cancelled_at || null,
    cancelledReason: task.cancelled_reason || '',
    createdAt: task.created_at,
    claimedAt: task.claimed_at,
    submittedAt: task.submitted_at,
    completedAt: task.completed_at
  }
}

// ========== 格式化提交记录 ==========

function formatSubmission(sub) {
  return {
    id: sub._id,
    taskId: sub.task_id,
    sequence: sub.sequence || 1,
    content: sub.content,
    images: sub.images || [],
    files:  sub.files  || [],   // —— V1.2 新增：文档附件列表
    totalAttachmentSize: sub.total_attachment_size || 0,
    status: sub.status || 'pending',
    rejectReason: sub.reject_reason || '',
    rejectedAt: sub.rejected_at || null,
    rejectedBy: sub.rejected_by_name || '',
    submittedAt: sub.created_at
  }
}

// ========== 格式化打卡记录 ==========
function formatCheckinRecord(record) {
  return {
    id: record._id,
    taskId: record.task_id,
    taskTitle: record.task_title,
    userId: record.user_id,
    userName: record.user_name,
    userAvatar: record.user_avatar,
    content: record.content,
    images: record.images || [],
    location: record.location || null, // 定位打卡：{latitude, longitude, name, address}
    files: record.files || [], // 文字记录打卡附件：[{name, fileID, size}]
    checkinDate: record.checkin_date,
    checkinTime: record.checkin_time,
    status: record.status || 'pending',
    reviewComment: record.review_comment || '',
    reviewedAt: record.reviewed_at || null,
    reviewedBy: record.reviewed_by_name || '',
    createdAt: record.created_at
  }
}

// ========== 创建打卡记录 ==========
// 腾讯地图逆地址解析：经纬度 -> 具体地点名称/地址
// 仅当配置了 QQMAP_KEY 环境变量时才请求；无 key 或解析失败均返回 null，调用方回退到坐标。
function reverseGeocode(latitude, longitude) {
  const key = process.env.QQMAP_KEY
  if (!key) return Promise.resolve(null)
  const url = `https://apis.map.qq.com/ws/geocoder/v1/?location=${Number(latitude).toFixed(6)},${Number(longitude).toFixed(6)}&key=${encodeURIComponent(key)}&get_poi=0`
  return new Promise((resolve) => {
    const req = https.get(url, (res) => {
      let body = ''
      res.on('data', (chunk) => { body += chunk })
      res.on('end', () => {
        try {
          const json = JSON.parse(body)
          if (json && json.status === 0 && json.result) {
            const r = json.result
            const recommend = r.formatted_addresses && (r.formatted_addresses.recommend || r.formatted_addresses.standard)
            const name = String(recommend || '').slice(0, 100)
            const address = String(r.address || '').slice(0, 100)
            resolve(name || address ? { name, address } : null)
          } else {
            resolve(null)
          }
        } catch (e) {
          resolve(null)
        }
      })
    })
    req.on('error', () => resolve(null))
    req.setTimeout(3000, () => { req.destroy(); resolve(null) })
  })
}

async function createCheckinRecord(user, event) {
  const { taskId, content, images, location, files } = event

  // 检查任务是否存在且是时间打卡任务
  const { data: task } = await db.collection('tasks').doc(taskId).get().catch(() => ({ data: null }))
  if (!task) {
    return { code: -1, message: '任务不存在' }
  }
  if (task.task_type !== 'checkin') {
    return { code: -1, message: '该任务不是时间打卡任务' }
  }

  // 清洗入参
  const contentText = (content || '').trim()
  // —— V1.2 用统一 validateAttachments 替代原来写死的 filter/slice，加强类型/大小/fileID 真实性
  const attach = await validateAttachments({
    images: images || [],
    files:  files  || [],
    opts: { maxImages: 3, maxFiles: 2, totalSizeLimit: 20 * 1024 * 1024 }
  })
  if (!attach.ok) {
    return { code: -1, message: attach.errors.join('；') }
  }
  const imgList = attach.cleaned.images
  const fileList = attach.cleaned.files
  let locationData = null
  if (location && Number.isFinite(Number(location.latitude)) && Number.isFinite(Number(location.longitude))
    && Math.abs(Number(location.latitude)) <= 90 && Math.abs(Number(location.longitude)) <= 180) {
    locationData = {
      latitude: Number(location.latitude),
      longitude: Number(location.longitude),
      name: String(location.name || '').slice(0, 100),
      address: String(location.address || '').slice(0, 100)
    }
  }

  // 逆地址解析：定位打卡未携带名称/地址且已配置地图 key 时，补全具体地点
  if (locationData && (!locationData.name || !locationData.address) && process.env.QQMAP_KEY) {
    const geo = await reverseGeocode(locationData.latitude, locationData.longitude)
    if (geo) {
      locationData.name = locationData.name || geo.name
      locationData.address = locationData.address || geo.address
    }
  }

  // 创建打卡记录时也记录总体积（配额监控用
  const recordAttachSize = attach.totalSize

  // 按任务配置的打卡方式做服务端校验（V2.0 支持组合打卡：checkinMethods 多选时每种方式都需对应凭证）
  const cfgMethods = (task.checkin_config || {}).checkinMethods
  const checkinMethods = Array.isArray(cfgMethods) && cfgMethods.length > 0
    ? cfgMethods
    : [(task.checkin_config || {}).checkinMethod || 'photo']
  if (checkinMethods.includes('photo') && imgList.length === 0) {
    return { code: -1, message: '请上传打卡照片' }
  }
  if (checkinMethods.includes('location') && !locationData) {
    return { code: -1, message: '请获取打卡位置' }
  }
  if (checkinMethods.includes('note') && !contentText && fileList.length === 0) {
    return { code: -1, message: '请填写打卡内容或上传文件' }
  }

  // 检查是否已在今天打卡（日期/时间统一按北京时间 UTC+8 口径，SCF 容器可能为 UTC）
  const beijingNow = new Date(Date.now() + 8 * 3600 * 1000)
  const today = beijingNow.toISOString().split('T')[0]
  const { data: existing } = await db.collection('checkin_records')
    .where({
      task_id: taskId,
      user_id: user._id,
      checkin_date: today
    })
    .get()
  if (existing.length > 0) {
    return { code: -1, message: '今天已经打卡过了' }
  }

  // 创建打卡记录
  const recordData = {
    task_id: taskId,
    task_title: task.title,
    user_id: user._id,
    user_name: user.nickname || '用户',
    user_avatar: user.avatar || '',
    content: contentText,
    images: imgList,
    location: locationData,
    files: fileList,
    total_attachment_size: recordAttachSize, // V1.2 新增：附件总体积
    checkin_date: today,
    checkin_time: beijingNow.toISOString().slice(11, 16),
    status: 'pending',
    review_comment: '',
    reviewed_at: null,
    reviewed_by: '',
    reviewed_by_name: '',
    created_at: db.serverDate()
  }

  const { _id: recordId } = await db.collection('checkin_records').add({ data: recordData })

  // 发送通知给任务发布者
  sendNotificationAsync('checkin_submitted', task, task.publisher_id, {
    thing1: task.title,
    name2: user.nickname || '用户',
    time3: formatTime(new Date())
  })
  // 应用内消息（消息中心）：发布者收到「有新的打卡记录」
  notifyAsync('checkin_submitted', task, task.publisher_id,
    `${user.nickname || '用户'}在「${task.title}」打卡，待审核`,
    { userName: user.nickname || '用户', checkinMethod: checkinMethods.join('+') })

  return {
    code: 0,
    message: '打卡成功',
    data: { recordId, ...formatCheckinRecord(recordData) }
  }
}

// ========== 获取任务的打卡记录列表 ==========
async function listCheckinRecordsByTask(user, event) {
  const { taskId } = event

  const { data: records } = await db.collection('checkin_records')
    .where({ task_id: taskId })
    .orderBy('checkin_date', 'desc')
    .orderBy('checkin_time', 'desc')
    .get()

  return {
    code: 0,
    data: records.map(formatCheckinRecord)
  }
}

// ========== 获取用户在任务中的打卡记录列表 ==========
async function listCheckinRecordsByUserAndTask(user, event) {
  const { taskId } = event

  const { data: records } = await db.collection('checkin_records')
    .where({
      task_id: taskId,
      user_id: user._id
    })
    .orderBy('checkin_date', 'desc')
    .orderBy('checkin_time', 'desc')
    .get()

  return {
    code: 0,
    data: records.map(formatCheckinRecord)
  }
}

// ========== 审批通过打卡记录 ==========
async function approveCheckinRecord(user, event) {
  const { recordId, comment } = event

  const { data: record } = await db.collection('checkin_records').doc(recordId).get().catch(() => ({ data: null }))
  if (!record) {
    return { code: -1, message: '打卡记录不存在' }
  }

  const { data: task } = await db.collection('tasks').doc(record.task_id).get().catch(() => ({ data: null }))
  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  // 只有任务发布者或领导可以审批
  if (!['leader', 'admin'].includes(user.role) && task.publisher_id !== user._id) {
    return { code: -1, message: '无权审批该打卡记录' }
  }

  await db.collection('checkin_records').doc(recordId).update({
    data: {
      status: 'approved',
      review_comment: comment || '',
      reviewed_at: db.serverDate(),
      reviewed_by: user._id,
      reviewed_by_name: user.nickname || '审批者'
    }
  })

  // 发送通知给打卡用户
  sendNotificationAsync('checkin_approved', task, record.user_id, {
    thing1: task.title,
    time2: formatTime(new Date()),
    thing3: comment || '打卡内容符合要求'
  })
  // 应用内消息（消息中心）：打卡人收到「打卡审批通过」
  notifyAsync('checkin_approved', task, record.user_id,
    `你在「${task.title}」的打卡已通过审核${comment ? `：${comment}` : ''}`,
    { userName: record.user_name || '用户', comment: comment || '' })

  // 三段叠加完成条件联动：approved 打卡数恰好达到 requiredCheckins 时，
  // 增发「打卡已达标，可提交最终凭证」通知（仅踩线一次，避免每次审批都骚扰）
  const requiredCheckins = parseInt((task.checkin_config || {}).requiredCheckins) || 1
  const { total: approvedCount } = await db.collection('checkin_records')
    .where({ task_id: record.task_id, user_id: record.user_id, status: 'approved' })
    .count()
  if (approvedCount === requiredCheckins) {
    sendNotificationAsync('checkin_approved', task, record.user_id, {
      thing1: task.title,
      time2: formatTime(new Date()),
      thing3: `打卡已达标 ${approvedCount}/${requiredCheckins}，可提交最终凭证`
    })
  }

  return {
    code: 0,
    message: '审批通过',
    data: { status: 'approved' }
  }
}

// ========== 驳回打卡记录 ==========
async function rejectCheckinRecord(user, event) {
  const { recordId, comment } = event

  const { data: record } = await db.collection('checkin_records').doc(recordId).get().catch(() => ({ data: null }))
  if (!record) {
    return { code: -1, message: '打卡记录不存在' }
  }

  const { data: task } = await db.collection('tasks').doc(record.task_id).get().catch(() => ({ data: null }))
  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  // 只有任务发布者或领导可以审批
  if (!['leader', 'admin'].includes(user.role) && task.publisher_id !== user._id) {
    return { code: -1, message: '无权审批该打卡记录' }
  }

  await db.collection('checkin_records').doc(recordId).update({
    data: {
      status: 'rejected',
      review_comment: comment || '',
      reviewed_at: db.serverDate(),
      reviewed_by: user._id,
      reviewed_by_name: user.nickname || '审批者'
    }
  })

  // 发送通知给打卡用户
  sendNotificationAsync('checkin_rejected', task, record.user_id, {
    thing1: task.title,
    time2: formatTime(new Date()),
    thing3: comment || '打卡内容不符合要求'
  })
  // 应用内消息（消息中心）：打卡人收到「打卡被驳回」（含驳回原因）
  notifyAsync('checkin_rejected', task, record.user_id,
    `你在「${task.title}」的打卡被驳回${comment ? `：${comment}` : ''}`,
    { userName: record.user_name || '用户', comment: comment || '' })

  return {
    code: 0,
    message: '已驳回',
    data: { status: 'rejected' }
  }
}

// ========== 格式化里程碑节点凭证 ==========
function formatMilestoneSubmission(record) {
  return {
    id: record._id,
    taskId: record.task_id,
    taskTitle: record.task_title,
    userId: record.user_id,
    userName: record.user_name,
    userAvatar: record.user_avatar,
    milestoneOrder: record.milestone_order,
    milestoneTitle: record.milestone_title || '',
    content: record.content,
    images: record.images || [],
    files: record.files || [],
    status: record.status || 'pending',
    reviewComment: record.review_comment || '',
    reviewedAt: record.reviewed_at || null,
    reviewedBy: record.reviewed_by_name || '',
    sequence: record.sequence || 1,
    createdAt: record.created_at
  }
}

// ========== 提交里程碑节点凭证（三段叠加完成条件 · 第②段） ==========
async function submitMilestone(user, event) {
  const { taskId, milestoneOrder, content, images, files } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }
  if (!content || !content.trim()) {
    return { code: -1, message: '节点说明不能为空' }
  }

  // 附件校验与 submitTask 同口径（图 3 + 文 2 / 25MB，凭证必传）
  const attach = await validateAttachments({
    images: images || [],
    files: files || [],
    opts: { maxImages: 3, maxFiles: 2, totalSizeLimit: 25 * 1024 * 1024 }
  })
  if (!attach.ok) {
    return { code: -1, message: attach.errors.join('；') }
  }
  if (attach.cleaned.images.length + attach.cleaned.files.length === 0) {
    return { code: -1, message: '请至少上传一份节点凭证（图片或文档）' }
  }

  const { data: task } = await db.collection('tasks').doc(taskId).get().catch(() => ({ data: null }))
  if (!task) {
    return { code: -1, message: '任务不存在' }
  }
  if (!isTaskClaimer(task, user._id)) {
    return { code: -1, message: '只能提交自己认领的任务' }
  }

  // 状态闸门与 submitTask 同口径；放行 pending 是为了让存量「已提交最终凭证」的老任务可补交节点凭证
  const submittableStatus = getMaxClaimants(task) > 1
    ? [TASK_STATUS.OPEN, TASK_STATUS.IN_PROGRESS, TASK_STATUS.PENDING]
    : [TASK_STATUS.IN_PROGRESS, TASK_STATUS.PENDING]
  if (!submittableStatus.includes(task.status)) {
    return { code: -1, message: '任务当前状态不可提交节点凭证' }
  }

  const order = parseInt(milestoneOrder)
  const milestoneDefs = Array.isArray(task.milestones) ? task.milestones : []
  const milestone = milestoneDefs.find(m => m.order === order)
  if (!milestone) {
    return { code: -1, message: '里程碑节点不存在' }
  }

  // 并发闸门：该节点最新一条为 pending / approved 时禁止重复提交（rejected 可重提）
  const { data: history } = await db.collection('milestone_submissions')
    .where({ task_id: taskId, user_id: user._id, milestone_order: order })
    .orderBy('created_at', 'desc')
    .limit(1)
    .get()
  const latest = history[0]
  if (latest && latest.status === 'pending') {
    return { code: -1, message: '该节点正在审核中，请勿重复提交' }
  }
  if (latest && latest.status === 'approved') {
    return { code: -1, message: '该节点已审核通过' }
  }

  const { total: submitCount } = await db.collection('milestone_submissions')
    .where({ task_id: taskId, user_id: user._id, milestone_order: order })
    .count()

  const recordData = {
    task_id: taskId,
    task_title: task.title,
    user_id: user._id,
    user_name: user.nickname || '用户',
    user_avatar: user.avatar || '',
    milestone_order: order,
    milestone_title: milestone.title || '', // 冗余快照：任务后续改标题不影响历史展示
    content: content.trim(),
    images: attach.cleaned.images,
    files: attach.cleaned.files,
    total_attachment_size: attach.totalSize,
    status: 'pending',
    review_comment: '',
    reviewed_at: null,
    reviewed_by: '',
    reviewed_by_name: '',
    sequence: (submitCount || 0) + 1,
    created_at: db.serverDate(),
    updated_at: db.serverDate()
  }
  const { _id: submissionId } = await db.collection('milestone_submissions').add({ data: recordData })

  // 通知发布者（复用 task_submitted 模板场景，避免新增订阅模板）
  sendNotificationAsync('task_submitted', task, task.publisher_id, {
    thing1: task.title,
    name2: user.nickname || '用户',
    time3: formatTime(new Date())
  })
  // 应用内消息（消息中心）：发布者收到「有新的节点凭证」
  notifyAsync('milestone_submitted', task, task.publisher_id,
    `${user.nickname || '用户'}提交了「${task.title}」节点 ${order}（${milestone.title}）的凭证，待审核`,
    { userName: user.nickname || '用户' })

  return {
    code: 0,
    message: '节点凭证已提交，等待审核',
    data: { submissionId, sequence: recordData.sequence }
  }
}

// ========== 审批通过里程碑节点凭证 ==========
async function approveMilestone(user, event) {
  const { submissionId, comment } = event

  const { data: record } = await db.collection('milestone_submissions').doc(submissionId).get().catch(() => ({ data: null }))
  if (!record) {
    return { code: -1, message: '节点凭证不存在' }
  }
  const { data: task } = await db.collection('tasks').doc(record.task_id).get().catch(() => ({ data: null }))
  if (!task) {
    return { code: -1, message: '任务不存在' }
  }
  // 与 approveCheckinRecord 同口径：任务发布者 或 leader/admin
  if (!isMilestoneReviewer(user, task)) {
    return { code: -1, message: '无权审核该节点凭证' }
  }
  if (record.status !== 'pending') {
    return { code: -1, message: '该记录已审核' }
  }

  await db.collection('milestone_submissions').doc(submissionId).update({
    data: {
      status: 'approved',
      review_comment: comment || '',
      reviewed_at: db.serverDate(),
      reviewed_by: user._id,
      reviewed_by_name: user.nickname || '审批者',
      updated_at: db.serverDate()
    }
  })

  sendNotificationAsync('checkin_approved', task, record.user_id, {
    thing1: task.title,
    time2: formatTime(new Date()),
    thing3: comment || `里程碑「${record.milestone_title}」审核通过`
  })
  // 应用内消息（消息中心）：提交人收到「节点审核通过」
  notifyAsync('milestone_approved', task, record.user_id,
    `你在「${task.title}」的节点「${record.milestone_title}」已通过审核${comment ? `：${comment}` : ''}`,
    { userName: record.user_name || '用户', comment: comment || '' })

  // 联动：本次通过后该用户里程碑恰好全部达标 → 增发「可提交最终凭证」通知
  const completion = await computeCompletion(db, task, record.user_id)
  if (completion.milestonesMet) {
    sendNotificationAsync('checkin_approved', task, record.user_id, {
      thing1: task.title,
      time2: formatTime(new Date()),
      thing3: '里程碑已全部通过，可提交最终凭证'
    })
  }

  return {
    code: 0,
    message: '已通过',
    data: { status: 'approved', milestonesMet: completion.milestonesMet }
  }
}

// ========== 驳回里程碑节点凭证 ==========
async function rejectMilestone(user, event) {
  const { submissionId, comment } = event
  if (!comment || !comment.trim()) {
    return { code: -1, message: '驳回时必须填写原因' }
  }

  const { data: record } = await db.collection('milestone_submissions').doc(submissionId).get().catch(() => ({ data: null }))
  if (!record) {
    return { code: -1, message: '节点凭证不存在' }
  }
  const { data: task } = await db.collection('tasks').doc(record.task_id).get().catch(() => ({ data: null }))
  if (!task) {
    return { code: -1, message: '任务不存在' }
  }
  if (!isMilestoneReviewer(user, task)) {
    return { code: -1, message: '无权审核该节点凭证' }
  }
  if (record.status !== 'pending') {
    return { code: -1, message: '该记录已审核' }
  }

  await db.collection('milestone_submissions').doc(submissionId).update({
    data: {
      status: 'rejected',
      review_comment: comment.trim(),
      reviewed_at: db.serverDate(),
      reviewed_by: user._id,
      reviewed_by_name: user.nickname || '审批者',
      updated_at: db.serverDate()
    }
  })

  sendNotificationAsync('checkin_rejected', task, record.user_id, {
    thing1: task.title,
    time2: formatTime(new Date()),
    thing3: comment.trim()
  })
  // 应用内消息（消息中心）：提交人收到「节点被驳回」（含驳回原因）
  notifyAsync('milestone_rejected', task, record.user_id,
    `你在「${task.title}」的节点「${record.milestone_title}」被驳回：${comment.trim()}`,
    { userName: record.user_name || '用户', comment: comment.trim() })

  return {
    code: 0,
    message: '已驳回',
    data: { status: 'rejected' }
  }
}

// ========== 获取任务的里程碑节点凭证列表（发布者 / leader / admin） ==========
async function listMilestoneSubmissions(user, event) {
  const { taskId, status } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }
  const { data: task } = await db.collection('tasks').doc(taskId).get().catch(() => ({ data: null }))
  if (!task) {
    return { code: -1, message: '任务不存在' }
  }
  if (!isMilestoneReviewer(user, task)) {
    return { code: -1, message: '无权查看该任务的节点凭证' }
  }

  const where = { task_id: taskId }
  if (status && ['pending', 'approved', 'rejected'].includes(status)) {
    where.status = status
  }
  const { data: records } = await db.collection('milestone_submissions')
    .where(where)
    .orderBy('created_at', 'desc')
    .limit(100)
    .get()

  return {
    code: 0,
    data: records.map(formatMilestoneSubmission)
  }
}

// ========== 完成条件进度聚合（认领者自查；发布者/leader 可指定 userId 查看认领者） ==========
async function getMyProgress(user, event) {
  const { taskId, userId } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }
  const { data: task } = await db.collection('tasks').doc(taskId).get().catch(() => ({ data: null }))
  if (!task) {
    return { code: -1, message: '任务不存在' }
  }

  const targetUserId = userId || user._id
  if (targetUserId !== user._id && !isMilestoneReviewer(user, task)) {
    return { code: -1, message: '无权查看他人进度' }
  }

  const c = await computeCompletion(db, task, targetUserId)

  // 今日是否已打卡（与 createCheckinRecord 同一北京时间口径），供前端置灰打卡组件
  let todayCheckedIn = false
  if (task.task_type === 'checkin') {
    const beijingNow = new Date(Date.now() + 8 * 3600 * 1000)
    const today = beijingNow.toISOString().split('T')[0]
    const { data: todayRecords } = await db.collection('checkin_records')
      .where({ task_id: taskId, user_id: targetUserId, checkin_date: today })
      .limit(1)
      .get()
    todayCheckedIn = todayRecords.length > 0
  }

  return {
    code: 0,
    data: {
      taskId,
      taskType: task.task_type || 'normal',
      taskStatus: task.status,
      checkinMethod: (task.checkin_config || {}).checkinMethod || null,
      checkinMethods: (Array.isArray((task.checkin_config || {}).checkinMethods) && task.checkin_config.checkinMethods.length > 0)
        ? task.checkin_config.checkinMethods
        : ((task.checkin_config || {}).checkinMethod ? [task.checkin_config.checkinMethod] : null),
      isClaimer: isTaskClaimer(task, targetUserId),
      todayCheckedIn,
      checkin: task.task_type === 'checkin'
        ? { required: c.checkinRequired, approvedCount: c.checkinApprovedCount, met: c.checkinMet }
        : null,
      milestones: c.milestones,
      milestonesMet: c.milestonesMet,
      legacyMilestones: c.legacyMilestones,
      finalStatus: c.finalStatus,
      finalProofMet: c.finalProofMet,
      canSubmitFinal: c.canSubmitFinal,
      canCertify: c.canCertify
    }
  }
}

// ========== 通知辅助 ==========

async function sendNotificationAsync(scene, task, recipientUserId, data) {
  if (!recipientUserId) return
  try {
    const { data: recipient } = await db.collection('users').doc(recipientUserId).get().catch(() => ({ data: null }))
    if (!recipient || !recipient.openid) return

    cloud.callFunction({
      name: 'notification',
      data: {
        action: 'sendSubscribeMessage',
        scene,
        taskId: task._id,
        touser: recipient.openid,
        page: `/pkg-task/task-detail/task-detail?id=${task._id}`,
        data,
        userId: recipientUserId
      }
    }).catch(err => console.error('[sendNotificationAsync] error:', err))
  } catch (err) {
    console.error('[sendNotificationAsync] error:', err)
  }
}

// ========== 应用内消息辅助（消息中心记录） ==========
// 与 sendNotificationAsync 互补：sendSubscribeMessage 只写订阅发送日志（不进消息中心），
// 消息中心只显示 kind='in_app' 的记录（notification.listMine），
// 这里统一走 notification.notify 并 skipSubscribe，避免与 sendNotificationAsync 双发微信服务通知。
function notifyAsync(type, task, recipientUserId, content, extra = {}) {
  if (!recipientUserId) return
  try {
    cloud.callFunction({
      name: 'notification',
      data: {
        action: 'notify',
        type,
        userId: recipientUserId,
        taskId: task._id,
        content,
        extra: { taskTitle: task.title, ...extra },
        skipSubscribe: true
      }
    }).catch(err => console.error('[notifyAsync] error:', err))
  } catch (err) {
    console.error('[notifyAsync] error:', err)
  }
}

// ========== V0.0.3 经验值辅助 ==========

function addExpAsync(userId, amount, type, reason) {
  if (!userId || amount <= 0) return
  try {
    cloud.callFunction({
      name: 'exp',
      data: {
        action: 'addExp',
        amount,
        type,
        reason,
        relatedId: userId
      }
    }).catch(err => console.error('[addExpAsync] error:', err))
  } catch (err) {
    console.error('[addExpAsync] error:', err)
  }
}

function formatTime(date) {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  if (isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
