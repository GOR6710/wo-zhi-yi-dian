const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

// 任务状态枚举
const TASK_STATUS = {
  OPEN: 'open',
  IN_PROGRESS: 'in_progress',
  PENDING: 'pending',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled'
}

// 企业端允许的角色
const ENTERPRISE_ROLES = ['leader', 'admin']

exports.main = async (event, context) => {
  // 判断是否为 HTTP 请求
  const isHttp = event.httpMethod

  if (isHttp) {
    // 处理 HTTP 请求
    let body = event.body || '{}'
    try {
      body = JSON.parse(body)
    } catch (e) {
      return {
        isBase64Encoded: false,
        statusCode: 400,
        headers: {
          'content-type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST,OPTIONS',
          'Access-Control-Allow-Headers': 'content-type'
        },
        body: JSON.stringify({ code: -1, message: '请求体格式错误' })
      }
    }

    const { OPENID } = cloud.getWXContext()
    // 网页端（匿名登录）调用时 OPENID 为匿名会话 UUID，非空，会覆盖 body.openid。
    // 开发模式下网页端显式透传管理员 openid，故优先使用 body.openid，再回退到 OPENID。
    const openid = body.openid || OPENID || ''
    const { action } = body

    try {
      const user = await getUserByOpenid(openid)
      if (!user) {
        return {
          isBase64Encoded: false,
          statusCode: 401,
          headers: {
            'content-type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'POST,OPTIONS',
            'Access-Control-Allow-Headers': 'content-type'
          },
          body: JSON.stringify({ code: -1, message: '用户不存在，请先登录' })
        }
      }
      if (!ENTERPRISE_ROLES.includes(user.role)) {
        return {
          isBase64Encoded: false,
          statusCode: 403,
          headers: {
            'content-type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'POST,OPTIONS',
            'Access-Control-Allow-Headers': 'content-type'
          },
          body: JSON.stringify({ code: -2, message: '无企业端访问权限' })
        }
      }

      let result
      switch (action) {
        case 'dashboardStats':
          result = await dashboardStats(user, body)
          break
        case 'getTaskList':
          result = await getTaskList(user, body)
          break
        case 'getApprovalList':
          result = await getApprovalList(user, body)
          break
        case 'approveTask':
          result = await approveTask(user, body)
          break
        case 'rejectTask':
          result = await rejectTask(user, body)
          break
        case 'getRanking':
          result = await getRanking(user, body)
          break
        case 'getAIAdvice':
          result = await getAIAdvice(user, body)
          break
        case 'exportReport':
          result = await exportReport(user, body)
          break
        default:
          return {
            isBase64Encoded: false,
            statusCode: 400,
            headers: {
              'content-type': 'application/json',
              'Access-Control-Allow-Origin': '*',
              'Access-Control-Allow-Methods': 'POST,OPTIONS',
              'Access-Control-Allow-Headers': 'content-type'
            },
            body: JSON.stringify({ code: -1, message: `未知 action: ${action}` })
          }
      }

      // 返回 HTTP 响应
      return {
        isBase64Encoded: false,
        statusCode: 200,
        headers: {
          'content-type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST,OPTIONS',
          'Access-Control-Allow-Headers': 'content-type'
        },
        body: JSON.stringify(result)
      }
    } catch (err) {
      console.error('[enterprise] error:', err)
      return {
        isBase64Encoded: false,
        statusCode: 500,
        headers: {
          'content-type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST,OPTIONS',
          'Access-Control-Allow-Headers': 'content-type'
        },
        body: JSON.stringify({ code: -1, message: err.message || '服务器错误' })
      }
    }
  } else {
    // 处理云函数调用
    const { OPENID } = cloud.getWXContext()
    // 网页端（匿名登录）调用时 OPENID 为匿名会话 UUID，非空，会覆盖 event.openid。
    // 开发模式下网页端显式透传管理员 openid，故优先使用 event.openid，再回退到 OPENID。
    const openid = event.openid || OPENID || ''
    const { action } = event

    try {
      const user = await getUserByOpenid(openid)
      if (!user) {
        return { code: -1, message: '用户不存在，请先登录' }
      }
      if (!ENTERPRISE_ROLES.includes(user.role)) {
        return { code: -2, message: '无企业端访问权限' }
      }

      switch (action) {
        case 'dashboardStats':
          return await dashboardStats(user, event)
        case 'getTaskList':
          return await getTaskList(user, event)
        case 'getApprovalList':
          return await getApprovalList(user, event)
        case 'approveTask':
          return await approveTask(user, event)
        case 'rejectTask':
          return await rejectTask(user, event)
        case 'getRanking':
          return await getRanking(user, event)
        case 'getAIAdvice':
          return await getAIAdvice(user, event)
        case 'exportReport':
          return await exportReport(user, event)
        default:
          return { code: -1, message: `未知 action: ${action}` }
      }
    } catch (err) {
      console.error('[enterprise] error:', err)
      return { code: -1, message: err.message || '服务器错误' }
    }
  }
}

// ========== 工具函数 ==========

async function getUserByOpenid(openid) {
  if (!openid) return null
  const { data: users } = await db.collection('users').where({ openid }).get()
  return users.length > 0 ? users[0] : null
}

// ========== 数据总览 ==========

async function dashboardStats(user) {
  const orgId = user.org_id || 'none'
  const now = new Date()
  const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000)

  const [
    { total: totalUsers },
    { total: completedTasks },
    { total: activeUsers },
    { total: pendingApproval }
  ] = await Promise.all([
    db.collection('users').where({ org_id: orgId }).count(),
    db.collection('tasks').where({ org_id: orgId, status: TASK_STATUS.COMPLETED }).count(),
    db.collection('users').where({ org_id: orgId, last_sign_in: _.gte(sevenDaysAgo) }).count(),
    db.collection('tasks').where({ org_id: orgId, approval_status: 'pending' }).count()
  ])

  // 奖金池：进行中/待认证且已审批通过的任务悬赏金额之和
  let bonusPool = 0
  try {
    const { data: openTasks } = await db.collection('tasks')
      .where({
        org_id: orgId,
        status: _.in([TASK_STATUS.OPEN, TASK_STATUS.IN_PROGRESS, TASK_STATUS.PENDING]),
        approval_status: 'approved'
      })
      .limit(1000)
      .get()
    bonusPool = openTasks.reduce((s, t) => s + (Number(t.reward_amount) || 0), 0)
  } catch (err) {
    console.error('[dashboardStats] bonusPool error:', err)
  }

  const taskTrend = await getDailyCompletedTrend(orgId, 7)
  const growthTrend = await getMonthlyExpTrend(6)

  const dailyActiveRate = totalUsers > 0 ? +(activeUsers / totalUsers).toFixed(2) : 0

  return {
    code: 0,
    data: {
      completedTasks,
      activeUsers,
      totalUsers,
      bonusPool,
      dailyActiveRate,
      pendingApproval,
      taskTrend,
      growthTrend
    }
  }
}

// 最近 N 天每日完成任务数
async function getDailyCompletedTrend(orgId, days) {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - (days - 1))
  const buckets = {}
  for (let i = 0; i < days; i++) {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    buckets[`${d.getMonth() + 1}/${d.getDate()}`] = 0
  }
  try {
    const { data: tasks } = await db.collection('tasks')
      .where({ org_id: orgId, status: TASK_STATUS.COMPLETED, completed_at: _.gte(start) })
      .limit(1000)
      .get()
    tasks.forEach(t => {
      if (!t.completed_at) return
      const d = new Date(t.completed_at)
      const key = `${d.getMonth() + 1}/${d.getDate()}`
      if (key in buckets) buckets[key]++
    })
  } catch (err) {
    console.error('[getDailyCompletedTrend] error:', err)
  }
  return Object.keys(buckets).map(label => ({ label, value: buckets[label] }))
}

// 最近 N 月成长值发放总量
async function getMonthlyExpTrend(months) {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1)
  const buckets = {}
  for (let i = 0; i < months; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - (months - 1) + i, 1)
    buckets[`${d.getMonth() + 1}月`] = 0
  }
  try {
    const { data: logs } = await db.collection('exp_logs')
      .where({ created_at: _.gte(start) })
      .limit(2000)
      .get()
    logs.forEach(l => {
      if (!l.created_at) return
      const d = new Date(l.created_at)
      const key = `${d.getMonth() + 1}月`
      if (key in buckets) buckets[key] += (Number(l.amount) || 0)
    })
  } catch (err) {
    console.error('[getMonthlyExpTrend] error:', err)
  }
  return Object.keys(buckets).map(label => ({ label, value: buckets[label] }))
}

// ========== 任务管理列表 ==========

async function getTaskList(user, event) {
  const { status, category, page = 1, pageSize = 20 } = event
  const orgId = user.org_id || 'none'
  const where = { org_id: orgId }
  if (status && status !== 'all') where.status = status
  if (category && category !== 'all') where.category = category

  const { total } = await db.collection('tasks').where(where).count()
  const { data: tasks } = await db.collection('tasks')
    .where(where)
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()

  return {
    code: 0,
    data: { list: tasks.map(formatEntTask), total }
  }
}

// 将 Date / 时间戳 / 日期字符串统一转为 ISO 字符串（或 null）
// ⚠️ 关键：浏览器端 app.callFunction 走 WebSocket，直接返回 Date 对象会导致
// 响应反序列化失败、整条调用抛错（MCP/timer 调用序列化为字符串所以看不出）。
// 所有经 getTaskList / getApprovalList 返回的任务都经此函数，必须显式序列化。
function toISO(v) {
  if (!v) return null
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'string') return v
  if (typeof v === 'number') {
    const d = new Date(v)
    return isNaN(d.getTime()) ? null : d.toISOString()
  }
  // 部分 SDK 返回带 {$date: ms} 结构的对象
  if (typeof v === 'object' && typeof v.$date === 'number') {
    return new Date(v.$date).toISOString()
  }
  return null
}

function formatEntTask(task) {
  return {
    id: task._id,
    title: task.title,
    category: task.category || 'basic',
    starLevel: task.star_level,
    difficulty: task.difficulty || 1,
    status: task.status,
    approvalStatus: task.approval_status || 'approved',
    publisherName: task.publisher_name || '',
    publisherDept: task.publisher_dept || '',
    rewardAmount: task.reward_amount || 0,
    rewardPoints: task.reward_points || task.points_reward || 0,
    rewardExp: task.reward_exp || 0,
    claimerId: task.claimer_id || '',
    claimerName: task.claimer_name || '',
    createdAt: toISO(task.created_at),
    completedAt: toISO(task.completed_at)
  }
}

// ========== 审批中心列表 ==========

async function getApprovalList(user, event) {
  const { page = 1, pageSize = 20 } = event
  const orgId = user.org_id || 'none'

  const { total } = await db.collection('tasks')
    .where({ org_id: orgId, approval_status: 'pending' })
    .count()
  const { data: tasks } = await db.collection('tasks')
    .where({ org_id: orgId, approval_status: 'pending' })
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()

  return {
    code: 0,
    data: { list: tasks.map(formatEntTask), total }
  }
}

// ========== 审批通过 / 驳回 ==========

async function approveTask(user, event) {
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

  // 通知发布者：审批通过
  notifyPublisher(task, 'task_approved', `您发布的「${task.title}」已通过审批，现已上架任务广场，全员可认领。`, {
    taskTitle: task.title,
    points: task.points_reward || task.reward_points || 0
  })

  return { code: 0, message: '审批通过，任务已发布到任务广场' }
}

async function rejectTask(user, event) {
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

  // 通知发布者：任务被驳回（附原因）
  notifyPublisher(task, 'task_rejected', `您发布的「${task.title}」被驳回。原因：${reason.trim()}。修改后可在「我的发布」中重新提交审批。`, {
    taskTitle: task.title,
    reason: reason.trim()
  })

  return { code: 0, message: '已驳回任务' }
}

// 通知任务发布者（异步，不阻塞审批响应）
function notifyPublisher(task, type, content, extra = {}) {
  if (!task || !task.publisher_id) return
  cloud.callFunction({
    name: 'notification',
    data: {
      action: 'notify',
      type,
      userId: task.publisher_id,
      taskId: task._id,
      content,
      extra
    }
  }).catch(err => console.error('[notifyPublisher] error:', err))
}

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

// ========== 排行榜 ==========

async function getRanking(user, event) {
  const { type = 'points', page = 1, pageSize = 50 } = event
  const orgId = user.org_id || 'none'
  const orderField = type === 'exp' ? 'total_exp' : type === 'pvp' ? 'pvp_rank_score' : 'points'

  const { data: users } = await db.collection('users')
    .where({ org_id: orgId })
    .orderBy(orderField, 'desc')
    .limit(pageSize)
    .skip((page - 1) * pageSize)
    .get()

  const rankingData = users.map((u, i) => {
    const rank = i + 1
    const rankType = rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'normal'
    return {
      id: u._id,
      rank,
      name: u.nickname || '匿名',
      avatar: (u.nickname || '匿').charAt(0),
      score: Number(u[orderField]) || 0,
      department: u.dept || u.org_name || '—',
      rankType
    }
  })

  const myRank = rankingData.find(r => r.id === user._id)?.rank || 0

  return {
    code: 0,
    data: { rankingData, myRank, total: rankingData.length }
  }
}

// ========== AI 建议（规则引擎 + 模板）==========

async function getAIAdvice(user, event) {
  const orgId = user.org_id || 'none'

  const [
    { total: totalTasks },
    { total: completedTasks },
    { total: pendingApproval },
    { total: totalUsers },
    { total: activeUsers }
  ] = await Promise.all([
    db.collection('tasks').where({ org_id: orgId }).count(),
    db.collection('tasks').where({ org_id: orgId, status: TASK_STATUS.COMPLETED }).count(),
    db.collection('tasks').where({ org_id: orgId, approval_status: 'pending' }).count(),
    db.collection('users').where({ org_id: orgId }).count(),
    db.collection('users').where({ org_id: orgId, last_sign_in: _.gte(new Date(Date.now() - 7 * 86400000)) }).count()
  ])

  const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0
  const activeRate = totalUsers > 0 ? Math.round((activeUsers / totalUsers) * 100) : 0

  // 分类分布
  let catText = '暂无任务数据'
  try {
    const { data: tasks } = await db.collection('tasks').where({ org_id: orgId }).limit(1000).get()
    const catCount = {}
    tasks.forEach(t => {
      const c = t.category || 'basic'
      catCount[c] = (catCount[c] || 0) + 1
    })
    const entries = Object.entries(catCount).sort((a, b) => b[1] - a[1])
    if (entries.length > 0) {
      catText = entries.map(([c, n]) => `${CATEGORY_NAME[c] || c} ${n} 个`).join('，')
    }
  } catch (err) {
    console.error('[getAIAdvice] cat error:', err)
  }

  const adviceList = [
    {
      id: 1,
      type: 'analysis',
      title: '任务完成情况分析',
      content: `本组织共发布 ${totalTasks} 个任务，已完成 ${completedTasks} 个，整体完成率 ${completionRate}%。任务分布：${catText}。`
    },
    {
      id: 2,
      type: 'analysis',
      title: '团队活跃度分析',
      content: `组织共 ${totalUsers} 人，近 7 天活跃 ${activeUsers} 人，日活率 ${activeRate}%。${activeRate < 50 ? '活跃度偏低，建议通过签到和团队任务提升参与度。' : '活跃度良好，保持当前激励节奏。'}`
    },
    {
      id: 3,
      type: 'suggestion',
      title: '审批效率建议',
      content: pendingApproval > 0
        ? `当前有 ${pendingApproval} 个任务待审批，建议尽快处理，避免阻塞员工任务推进与积分结算。`
        : '当前无待审批任务，审批流程运转良好。'
    },
    {
      id: 4,
      type: 'suggestion',
      title: '任务分布优化建议',
      content: completionRate < 60
        ? '整体完成率偏低，建议将大目标拆分为更小的里程碑任务，并适当提高悬赏金与成长值以提升积极性。'
        : '完成率表现不错，可尝试引入更多跨团队协作任务，进一步扩大参与规模。'
    }
  ]

  if (event.refresh) {
    try {
      await db.collection('ai_logs').add({
        data: {
          org_id: orgId,
          type: 'dashboard',
          input_data: { totalTasks, completedTasks, pendingApproval, totalUsers, activeUsers },
          output_advice: JSON.stringify(adviceList),
          created_at: db.serverDate()
        }
      })
    } catch (err) {
      console.error('[getAIAdvice] cache error:', err)
    }
  }

  return { code: 0, data: { adviceList } }
}

const CATEGORY_NAME = {
  flash: '限时任务',
  life: '生活任务',
  basic: '基础任务',
  biz: '商业任务',
  sale: '销售任务',
  project: '项目任务',
  learn: '学习任务'
}

// ========== 导出报表 ==========

async function exportReport(user, event) {
  const { type = 'overview' } = event
  const statsRes = await dashboardStats(user, event)
  const stats = statsRes.data || {}

  const rows = [
    ['指标', '数值'],
    ['完成任务数', stats.completedTasks],
    ['活跃用户', stats.activeUsers],
    ['总用户', stats.totalUsers],
    ['奖金池(元)', stats.bonusPool],
    ['日活率', stats.dailyActiveRate],
    ['待审批任务', stats.pendingApproval]
  ]
  const csv = rows.map(r => r.join(',')).join('\n')

  return {
    code: 0,
    data: {
      type,
      stats,
      csv,
      note: '报表数据已生成，文件导出（Excel/PDF）将在后续版本接入云存储'
    }
  }
}
