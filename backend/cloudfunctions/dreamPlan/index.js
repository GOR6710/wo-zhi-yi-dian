/**
 * dreamPlan 云函数 - 我的梦想规划图（V1.3）
 *
 * 业务定位：
 *   用户在「我的梦想规划图」里维护 3 章 14 条人生目标（事业/生活/社会），
 *   「点亮」某条梦想 = 给自己生成一条自承诺梦想任务（tasks.category='dream'，source='dream_plan'），
 *   达成后反向同步状态，页面出现金色达成态与彩虹点亮。
 *
 * 已确认规则（2026-09-03）：
 *   1. 模板来自 dream_plan_config 集合，运营可热更新，不发版
 *   2. 梦想任务免审批（approval_status='approved'），且不占每周 10 个创建配额
 *   3. 点亮/达成不发积分、经验、成就，只做页面内仪式反馈
 *   4. 见证人会收到应用内消息通知（dream_witness / dream_completed）
 *   5. 变更次数 maxEdit=3，用尽即锁定，不提供任何自增/重置接口
 *
 * actions:
 *   - getPlan          获取（无则按 config 初始化）我的梦想规划
 *   - updateItem       编辑某条梦想内容（消耗 1 次变更）
 *   - claimItem        点亮梦想：创建梦想任务并绑定 taskId（不消耗变更）
 *   - completeItem     标记达成（不消耗变更，给见证人发消息）
 *   - updateSignature  保存签名/日期/见证人（消耗 1 次变更，给新见证人发消息）
 *   - searchWitness    搜索见证人候选（同企业成员 + 平台用户）
 */
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const DEFAULT_VERSION = 'v1'

// 任务状态（与 tasks 云函数 TASK_STATUS 保持一致）
const TASK_STATUS = {
  OPEN: 'open',
  IN_PROGRESS: 'in_progress',
  PENDING: 'pending',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled'
}

// 梦想条目状态
const ITEM_STATUS = {
  IDLE: 'idle',           // 未点亮
  LIT: 'lit',             // 已点亮（任务进行中）
  COMPLETED: 'completed'  // 已达成
}

// ===== 时区：云函数容器是 UTC，所有日期一律走 CST =====
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const YEAR_MS = 365 * DAY_MS
function nowCST() {
  return new Date(Date.now() + 8 * HOUR_MS)
}
function todayCST() {
  const d = nowCST()
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

/**
 * 兜底模板：仅在 dream_plan_config 集合为空时使用（如误删）。
 * ⚠️ 与 init-database 的 dream_plan_config 种子保持一致，改模板请两处同步。
 */
const FALLBACK_CATEGORIES = [
  {
    key: 'biz', name: '事业', icon: '💼', seal: '壹', color: '#7c3aed', bg: '#ede9fe',
    items: [
      { id: 'd-biz-1', name: '个人业绩目标', content: '个人 150W+ · 下半年' },
      { id: 'd-biz-2', name: '团队业绩目标', content: '团队 400W+ · 下半年' },
      { id: 'd-biz-3', name: '职业生涯规划', content: '完善销售流程标准化与组织架构，三年内成为团队核心，成为销售分享驱动者' },
      { id: 'd-biz-4', name: '团队规模', content: '团队目前 12 人，从线下店面拓展线上，以分销补充品类，增添爆款选品' },
      { id: 'd-biz-5', name: '人才培养数量', content: '在现有基础上打造一支人才储备充足的运营团队' }
    ]
  },
  {
    key: 'life', name: '生活', icon: '🏡', seal: '贰', color: '#10b981', bg: '#d1fae5',
    items: [
      { id: 'd-life-1', name: '家庭', content: '年底前陪伴家人一次出国游，并进行一次体检' },
      { id: 'd-life-2', name: '健康', content: '6 月底前到医院检查血压血脂等健康问题' },
      { id: 'd-life-3', name: '学习', content: '每周参加两次以上的专业培训，并做好书面培训记录' },
      { id: 'd-life-4', name: '度假', content: '暑假期间带家人在附近游乐园或山里旅游，预算 3000 元以内' },
      { id: 'd-life-5', name: '成长', content: '年底前坚持表达锻炼，每周输出一篇稿件并投递到公众号' },
      { id: 'd-life-6', name: '车子', content: '计划一年内升级一辆 30 万左右的二手车，宝马等品牌' },
      { id: 'd-life-7', name: '房子', content: '年内购买一套 100m² 的大平层新居' }
    ]
  },
  {
    key: 'social', name: '社会', icon: '🌍', seal: '叁', color: '#f59e0b', bg: '#fef3c7',
    items: [
      { id: 'd-soc-1', name: '社会价值', content: '指导 2 位处于迷茫状态的青年，一起加入学习成长的行列' },
      { id: 'd-soc-2', name: '社会捐赠', content: '参加公益活动一次，捐赠帮助 1 位困难学生 5000 元助学金' }
    ]
  }
]

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const openid = OPENID || event.openid || ''
  const { action } = event

  try {
    const user = await getUserByOpenid(openid)
    if (!user) {
      return { code: -1, message: '用户不存在，请先登录' }
    }

    switch (action) {
      case 'getPlan':
        return await getPlan(user, event)
      case 'updateItem':
        return await updateItem(user, event)
      case 'claimItem':
        return await claimItem(user, event)
      case 'completeItem':
        return await completeItem(user, event)
      case 'save':
        return await save(user, event)
      case 'updateSignature':
        return await updateSignature(user, event)
      case 'searchWitness':
        return await searchWitness(user, event)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[dreamPlan] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

// ========== 工具函数 ==========

async function getUserByOpenid(openid) {
  if (!openid) return null
  const { data: users } = await db.collection('users').where({ openid }).get()
  return users.length > 0 ? users[0] : null
}

async function getConfig() {
  try {
    const { data } = await db.collection('dream_plan_config')
      .where({ enabled: true })
      .limit(1)
      .get()
    if (data && data[0]) return data[0]
  } catch (err) {
    console.error('[dreamPlan] read config failed, use fallback:', err)
  }
  return { version: DEFAULT_VERSION, enabled: true, maxEdit: 3, categories: FALLBACK_CATEGORIES }
}

function buildPlanFromConfig(config) {
  return {
    configVersion: config.version || DEFAULT_VERSION,
    planStatus: 'draft',   // draft（草稿，保存前可自由编辑）→ active（已保存，有效期一年，计 3 次变更）
    savedAt: null,         // 首次保存时刻（Date）
    validUntil: null,      // 有效期截止（savedAt + 一年，Date）
    editCount: 0,
    maxEdit: typeof config.maxEdit === 'number' ? config.maxEdit : 3,
    signature: '',
    signatureDate: '',
    witnesses: [],
    categories: (config.categories || []).map(c => ({
      key: c.key,
      name: c.name,
      icon: c.icon || '⭐',
      seal: c.seal || '',
      color: c.color || '#7c3aed',
      bg: c.bg || '#ede9fe',
      items: (c.items || []).map(it => ({
        id: it.id,
        name: it.name,
        content: it.content || '',
        taskId: '',
        status: ITEM_STATUS.IDLE,
        litAt: null,
        completedAt: null,
        edited: false
      }))
    })),
    createdAt: db.serverDate(),
    updatedAt: db.serverDate()
  }
}

/**
 * 增量同步运营模板变更：
 *  - 新增章节/条目 → 追加
 *  - 已删除条目 → 仅对未点亮（idle）的移除，已点亮/已达成的保留历史
 *  - 文案变更 → 仅对未编辑过（edited=false）且未点亮的条目更新，绝不覆盖用户填写内容
 */
function syncConfigToPlan(plan, config) {
  const oldCats = Array.isArray(plan.categories) ? plan.categories : []
  const oldMap = {}   // itemId -> item
  oldCats.forEach(c => (c.items || []).forEach(it => { oldMap[it.id] = it }))

  const categories = (config.categories || []).map(c => ({
    key: c.key,
    name: c.name,
    icon: c.icon || '⭐',
    seal: c.seal || '',
    color: c.color || '#7c3aed',
    bg: c.bg || '#ede9fe',
    items: (c.items || []).map(it => {
      const old = oldMap[it.id]
      if (!old) {
        return { id: it.id, name: it.name, content: it.content || '', taskId: '', status: ITEM_STATUS.IDLE, litAt: null, completedAt: null, edited: false }
      }
      // 用户已编辑过或已点亮 → 保留用户数据，只同步章节级展示信息
      if (old.edited || old.status !== ITEM_STATUS.IDLE) {
        return { ...old, content: old.content || it.content || '' }
      }
      return { ...old, name: it.name, content: it.content || '' }
    })
  }))

  const configIds = new Set()
  ;(config.categories || []).forEach(c => (c.items || []).forEach(it => configIds.add(it.id)))
  // 模板里已被删除的条目：仅保留用户已点亮/已达成的（作为历史），未点亮的丢弃
  const removed = Object.keys(oldMap).filter(id => !configIds.has(id) && oldMap[id].status !== ITEM_STATUS.IDLE)
  if (removed.length > 0) {
    categories.push({
      key: 'archived', name: '历史梦想', icon: '🗂️', seal: '旧',
      color: '#64748b', bg: '#f1f5f9',
      items: removed.map(id => oldMap[id])
    })
  }

  return { ...plan, configVersion: config.version || DEFAULT_VERSION, categories }
}

/** 读取本人全部梦想任务，返回 dream_item_id -> task 映射 */
async function loadDreamTaskMap(userId) {
  const { data } = await db.collection('tasks')
    .where({ publisher_id: userId, source: 'dream_plan' })
    .limit(100)
    .get()
  const map = {}
  for (const t of (data || [])) {
    if (t.dream_item_id) map[t.dream_item_id] = t
  }
  return map
}

/** 用任务真实状态反填条目状态（任务被取消则回退为未点亮） */
function applyTaskStatus(categories, taskMap) {
  let total = 0, lit = 0, completed = 0
  const next = categories.map(c => ({
    ...c,
    items: (c.items || []).map(it => {
      total++
      const task = taskMap[it.id]
      if (!task) {
        if (it.taskId) return { ...it, taskId: '', status: ITEM_STATUS.IDLE, litAt: null, completedAt: null }
        return it
      }
      if (task.status === TASK_STATUS.COMPLETED) {
        completed++
        return { ...it, taskId: task._id, status: ITEM_STATUS.COMPLETED, deadline: task.deadline || null }
      }
      if (task.status === TASK_STATUS.CANCELLED) {
        return { ...it, taskId: '', status: ITEM_STATUS.IDLE, litAt: null, completedAt: null, deadline: null }
      }
      lit++
      return { ...it, taskId: task._id, status: ITEM_STATUS.LIT, deadline: task.deadline || null }
    })
  }))
  return { categories: next, stats: { total, lit, completed, percent: total ? Math.round(completed / total * 100) : 0 } }
}

function findItem(plan, itemId) {
  const cats = Array.isArray(plan.categories) ? plan.categories : []
  for (let i = 0; i < cats.length; i++) {
    const items = cats[i].items || []
    for (let j = 0; j < items.length; j++) {
      if (items[j].id === itemId) return { catIndex: i, itemIndex: j, cat: cats[i], item: items[j] }
    }
  }
  return null
}

function replaceItem(categories, catIndex, itemIndex, patch) {
  const next = JSON.parse(JSON.stringify(categories))
  next[catIndex].items[itemIndex] = { ...next[catIndex].items[itemIndex], ...patch }
  return next
}

/** 尽力而为地发应用内消息（失败不影响主流程） */
async function notifyUser({ type, userId, content, extra = {} }) {
  try {
    const res = await cloud.callFunction({
      name: 'notification',
      data: { action: 'notify', type, userId, content, extra, skipSubscribe: false }
    })
    return res && res.result
  } catch (err) {
    console.error('[dreamPlan] notify failed:', err)
    return null
  }
}

async function savePlan(userId, patch) {
  await db.collection('users').doc(userId).update({
    data: { ...patch, 'dreamPlan.updatedAt': db.serverDate() }
  })
}

/** 由 plan 推导：当前状态 draft|active、有效期截止、是否已过期（老数据 planStatus 缺省视为 active） */
function getPlanStatusMeta(plan) {
  const status = plan.planStatus || 'active'
  const validUntil = plan.validUntil ? new Date(plan.validUntil) : null
  const expired = status === 'active' && !!validUntil && Date.now() > validUntil.getTime()
  return { status, validUntil, expired }
}

/**
 * 变更配额门卫：仅 active（未过期）扣次。
 *  - draft：可自由编辑，不校验、不扣次
 *  - expired：已过期，编辑被拦，需重新保存续约
 *  - active 且用尽：锁定
 */
function checkQuota(plan) {
  const meta = getPlanStatusMeta(plan)
  if (meta.expired) return { code: -1, message: '规划已到期，重新保存可续约一年' }
  if (meta.status !== 'active') return null
  const maxEdit = typeof plan.maxEdit === 'number' ? plan.maxEdit : 3
  if ((plan.editCount || 0) >= maxEdit) {
    return { code: -1, message: `变更次数已用尽（${maxEdit}/${maxEdit}），规划图已锁定` }
  }
  return null
}

// ========== actions ==========

/**
 * 获取我的梦想规划（无则按 config 初始化）
 */
async function getPlan(user) {
  const config = await getConfig()
  let plan = user.dreamPlan

  if (!plan || !Array.isArray(plan.categories) || plan.categories.length === 0) {
    plan = buildPlanFromConfig(config)
    await db.collection('users').doc(user._id).update({
      data: { dreamPlan: plan }
    })
  } else if (plan.configVersion !== (config.version || DEFAULT_VERSION)) {
    plan = syncConfigToPlan(plan, config)
    await savePlan(user._id, { 'dreamPlan.categories': plan.categories, 'dreamPlan.configVersion': plan.configVersion })
  }

  // 老规划迁移：补齐 planStatus/savedAt/validUntil（仅一次），老规划一律视为「已保存 active」，
  // 有效期从建档时刻起算一年（决策：仅新领取生效，老任务不回填期限）。
  if (plan && !plan.planStatus) {
    const base = plan.createdAt ? new Date(plan.createdAt) : new Date()
    const savedAt = new Date(base.getTime())
    const validUntil = new Date(savedAt.getTime() + YEAR_MS)
    plan.planStatus = 'active'
    plan.savedAt = savedAt
    plan.validUntil = validUntil
    await savePlan(user._id, {
      'dreamPlan.planStatus': 'active',
      'dreamPlan.savedAt': savedAt,
      'dreamPlan.validUntil': validUntil
    })
  }

  const taskMap = await loadDreamTaskMap(user._id)
  const { categories, stats } = applyTaskStatus(plan.categories, taskMap)

  const maxEdit = typeof plan.maxEdit === 'number' ? plan.maxEdit : (config.maxEdit || 3)
  const editCount = plan.editCount || 0
  const meta = getPlanStatusMeta(plan)

  return {
    code: 0,
    data: {
      configVersion: plan.configVersion || DEFAULT_VERSION,
      categories,
      signature: plan.signature || '',
      signatureDate: plan.signatureDate || '',
      witnesses: Array.isArray(plan.witnesses) ? plan.witnesses : [],
      planStatus: meta.status,
      savedAt: plan.savedAt ? new Date(plan.savedAt) : null,
      validUntil: plan.validUntil ? new Date(plan.validUntil) : null,
      expired: meta.expired,
      maxEdit,
      editCount,
      editLeft: Math.max(0, maxEdit - editCount),
      locked: meta.status === 'active' && !meta.expired && editCount >= maxEdit,
      stats
    }
  }
}

/**
 * 编辑某条梦想内容（消耗 1 次变更次数）
 */
async function updateItem(user, event) {
  const { itemId, content } = event
  if (!itemId) return { code: -1, message: '缺少 itemId' }
  const text = (content || '').trim()
  if (!text) return { code: -1, message: '梦想内容不能为空' }
  if (text.length > 200) return { code: -1, message: '梦想内容最多 200 字' }

  const plan = user.dreamPlan
  if (!plan || !Array.isArray(plan.categories)) {
    return { code: -1, message: '梦想规划尚未初始化，请刷新重试' }
  }
  const maxEdit = typeof plan.maxEdit === 'number' ? plan.maxEdit : 3
  const guard = checkQuota(plan)
  if (guard) return guard

  const found = findItem(plan, itemId)
  if (!found) return { code: -1, message: '未找到该梦想条目' }
  if (found.item.status === ITEM_STATUS.COMPLETED) {
    return { code: -1, message: '已达成的梦想不可再修改' }
  }

  const meta = getPlanStatusMeta(plan)
  const counted = meta.status === 'active' && !meta.expired   // 仅 active 扣次
  const categories = replaceItem(plan.categories, found.catIndex, found.itemIndex, { content: text, edited: true })
  const patch = { 'dreamPlan.categories': categories }
  if (counted) patch['dreamPlan.editCount'] = _.inc(1)
  await savePlan(user._id, patch)

  const used = (plan.editCount || 0) + (counted ? 1 : 0)
  const left = Math.max(0, maxEdit - used)
  return {
    code: 0,
    message: counted ? `已保存，剩余变更次数 ${left} 次` : '已保存到草稿（保存规划后才开始计算变更次数）',
    data: { editLeft: left, counted }
  }
}

/**
 * 点亮梦想：创建一条自承诺梦想任务并绑定 taskId（免审批、不占配额、无奖励）
 */
async function claimItem(user, event) {
  const { itemId } = event
  if (!itemId) return { code: -1, message: '缺少 itemId' }

  const plan = user.dreamPlan
  if (!plan || !Array.isArray(plan.categories)) {
    return { code: -1, message: '梦想规划尚未初始化，请刷新重试' }
  }
  const found = findItem(plan, itemId)
  if (!found) return { code: -1, message: '未找到该梦想条目' }
  if (found.item.status !== ITEM_STATUS.IDLE || found.item.taskId) {
    return { code: -1, message: '这条梦想已经点亮过了' }
  }

  // 幂等：同一个人 + 同一个梦想条目只允许一条任务
  const { data: exist } = await db.collection('tasks')
    .where({ publisher_id: user._id, source: 'dream_plan', dream_item_id: itemId })
    .limit(1)
    .get()
  if (exist && exist[0]) {
    const categories = replaceItem(plan.categories, found.catIndex, found.itemIndex, { taskId: exist[0]._id, status: ITEM_STATUS.LIT, litAt: db.serverDate() })
    await savePlan(user._id, { 'dreamPlan.categories': categories })
    return { code: 0, message: '已点亮', data: { taskId: exist[0]._id } }
  }

  const title = `${found.cat.name} · ${found.item.name}`
  const content = found.item.content || found.item.name
  const taskData = {
    title,
    description: content,
    requirement: content,
    category: 'dream',                 // 展示分类：梦想规划
    task_type: 'normal',               // 执行机制：结果认证
    checkin_config: null,
    completion_policy: { mode: 'manual', conditions: [] },
    source: 'dream_plan',              // 来源标记
    dream_item_id: itemId,
    dream_category_key: found.cat.key,
    star_level: 1,
    difficulty: 1,
    points_reward: 0,                  // 决策 3：无积分奖励
    reward_points: 0,
    reward_exp: 0,                     // 决策 3：无经验奖励
    reward_amount: 0,
    bounty_bonus_percent: 0,
    publisher_dept: user.dept || user.department || '',
    milestones: [],
    // 领取即计时：自承诺梦想任务期限 = 领取时刻 + 一年（原来无期限，2026-09 规则调整）
    deadline: new Date(Date.now() + YEAR_MS),
    status: TASK_STATUS.IN_PROGRESS,   // 自承诺任务发布即认领
    approval_status: 'approved',       // 决策 2：免审批
    approval_reason: '',
    approval_at: db.serverDate(),
    approver_id: user._id,
    publisher_id: user._id,
    publisher_name: user.nickname || '我',
    publisher_avatar: user.avatar || '',
    claimer_id: user._id,
    claimer_name: user.nickname || '我',
    claimer_avatar: user.avatar || '',
    captain_id: '',
    kick_requests: [],
    max_claimants: 1,
    claimers: [{ user_id: user._id, name: user.nickname || '我', avatar: user.avatar || '', claimed_at: db.serverDate() }],
    claimed_count: 1,
    org_id: user.org_id || '',
    org_name: user.org_name || '',
    created_at: db.serverDate(),
    updated_at: db.serverDate(),
    claimed_at: db.serverDate(),
    submitted_at: null,
    completed_at: null
  }

  const { _id: taskId } = await db.collection('tasks').add({ data: taskData })

  const categories = replaceItem(plan.categories, found.catIndex, found.itemIndex, {
    taskId,
    status: ITEM_STATUS.LIT,
    litAt: db.serverDate()
  })
  await savePlan(user._id, { 'dreamPlan.categories': categories })

  return { code: 0, message: '梦想已点亮，去完成它吧！', data: { taskId, title } }
}

/**
 * 标记达成本条梦想（不消耗变更次数，给见证人发消息）
 */
async function completeItem(user, event) {
  const { itemId } = event
  if (!itemId) return { code: -1, message: '缺少 itemId' }

  const plan = user.dreamPlan
  if (!plan || !Array.isArray(plan.categories)) {
    return { code: -1, message: '梦想规划尚未初始化，请刷新重试' }
  }
  const found = findItem(plan, itemId)
  if (!found) return { code: -1, message: '未找到该梦想条目' }
  if (found.item.status === ITEM_STATUS.COMPLETED) {
    return { code: -1, message: '这条梦想已经达成过了' }
  }

  // 允许「未点亮直接达成」：补建任务，保证任务体系数据完整
  let taskId = found.item.taskId
  if (!taskId) {
    const claimRes = await claimItem(user, { itemId })
    if (claimRes.code !== 0) return claimRes
    taskId = claimRes.data.taskId
  }

  await db.collection('tasks').doc(taskId).update({
    data: { status: TASK_STATUS.COMPLETED, completed_at: db.serverDate(), updated_at: db.serverDate() }
  })

  const freshPlan = (await db.collection('users').doc(user._id).get()).data.dreamPlan || plan
  const freshFound = findItem(freshPlan, itemId) || found
  const categories = replaceItem(freshPlan.categories, freshFound.catIndex, freshFound.itemIndex, {
    status: ITEM_STATUS.COMPLETED,
    completedAt: db.serverDate(),
    taskId
  })
  await savePlan(user._id, { 'dreamPlan.categories': categories })

  // 决策 4：给见证人发「梦想达成」消息
  const taskMap = await loadDreamTaskMap(user._id)
  const { stats } = applyTaskStatus(categories, taskMap)
  const witnesses = Array.isArray(freshPlan.witnesses) ? freshPlan.witnesses : []
  const name = user.nickname || '你的好友'
  for (const w of witnesses) {
    if (!w || !w.id || w.id === user._id) continue
    await notifyUser({
      type: 'dream_completed',
      userId: w.id,
      content: `🎉 ${name} 点亮了第 ${stats.completed} 道彩虹：${freshFound.cat.name} · ${freshFound.item.name}`,
      extra: { dreamItemId: itemId, dreamTitle: `${freshFound.cat.name} · ${freshFound.item.name}`, completedCount: stats.completed, taskId }
    })
  }

  return {
    code: 0,
    message: '🎉 恭喜达成，又一道彩虹被点亮！',
    data: { taskId, stats, notified: witnesses.length }
  }
}

/**
 * 保存我的彩虹之约（首次保存 / 到期续约）
 *  - draft   → active：savedAt=now，validUntil=now+一年，editCount 归 0，契约自此生效
 *  - active 且未过期 → 幂等返回当前有效期（页面不显示按钮，正常不会走到）
 *  - expired → 续约：savedAt=now，validUntil=now+一年，editCount 归 0
 */
async function save(user, event) {
  const plan = user.dreamPlan
  if (!plan || !Array.isArray(plan.categories)) {
    return { code: -1, message: '梦想规划尚未初始化，请刷新重试' }
  }
  const meta = getPlanStatusMeta(plan)
  const maxEdit = typeof plan.maxEdit === 'number' ? plan.maxEdit : 3
  const needsReset = meta.status !== 'active' || meta.expired
  const savedAt = needsReset ? new Date() : (plan.savedAt ? new Date(plan.savedAt) : new Date())
  const validUntil = new Date(savedAt.getTime() + YEAR_MS)
  const editCount = needsReset ? 0 : (plan.editCount || 0)

  await savePlan(user._id, {
    'dreamPlan.planStatus': 'active',
    'dreamPlan.savedAt': savedAt,
    'dreamPlan.validUntil': validUntil,
    'dreamPlan.editCount': editCount
  })

  return {
    code: 0,
    message: needsReset ? '已保存！有效期一年，期间仅可修改 3 次' : '规划已保存',
    data: {
      planStatus: 'active',
      savedAt,
      validUntil,
      expired: false,
      editLeft: Math.max(0, maxEdit - editCount)
    }
  }
}

/**
 * 保存签名 / 日期 / 见证人（消耗 1 次变更次数，仅给新增见证人发消息）
 */
async function updateSignature(user, event) {
  const { signature, signatureDate, witnesses } = event
  const sig = (signature || '').trim()
  if (!sig) return { code: -1, message: '请写下你的签名' }
  if (sig.length > 20) return { code: -1, message: '签名最多 20 个字' }

  const list = Array.isArray(witnesses) ? witnesses : []
  if (list.length > 10) return { code: -1, message: '见证人最多 10 位' }

  const plan = user.dreamPlan
  if (!plan || !Array.isArray(plan.categories)) {
    return { code: -1, message: '梦想规划尚未初始化，请刷新重试' }
  }
  const maxEdit = typeof plan.maxEdit === 'number' ? plan.maxEdit : 3
  const guard = checkQuota(plan)
  if (guard) return guard

  const meta = getPlanStatusMeta(plan)
  const counted = meta.status === 'active' && !meta.expired   // 仅 active 扣次

  const oldIds = new Set((plan.witnesses || []).map(w => w && w.id))
  const newOnes = list.filter(w => w && w.id && w.id !== user._id && !oldIds.has(w.id))

  const date = signatureDate || todayCST()
  const patch = {
    'dreamPlan.signature': sig,
    'dreamPlan.signatureDate': date,
    'dreamPlan.witnesses': list
  }
  if (counted) patch['dreamPlan.editCount'] = _.inc(1)
  await savePlan(user._id, patch)

  // 决策 4：给新增见证人发「邀请见证」消息
  const name = user.nickname || '一位朋友'
  for (const w of newOnes) {
    await notifyUser({
      type: 'dream_witness',
      userId: w.id,
      content: `${name} 在《我的梦想规划图》中邀请你作为见证人，一起见证 TA 的彩虹之约 🌈`,
      extra: { inviterName: name, inviterId: user._id }
    })
  }

  const used = (plan.editCount || 0) + (counted ? 1 : 0)
  const left = Math.max(0, maxEdit - used)
  return {
    code: 0,
    message: newOnes.length > 0 ? `已签署，${newOnes.length} 位见证人收到通知` : '已签署',
    data: { notified: newOnes.length, editLeft: left, counted }
  }
}

/**
 * 见证人候选：同企业成员（team）+ 平台其他用户（platform）
 */
async function searchWitness(user, event) {
  const keyword = (event.keyword || '').trim()
  const orgId = user.org_id || ''

  const buildCond = (extra) => {
    const base = Object.assign({}, extra)
    if (keyword) {
      base.nickname = db.RegExp({ regexp: keyword, options: 'i' })
    }
    return base
  }

  const limit = 20
  let team = []
  let platform = []

  if (orgId) {
    const { data } = await db.collection('users')
      .where(buildCond({ org_id: orgId, openid: _.neq(user.openid) }))
      .limit(limit)
      .get()
    team = data || []
  }

  const platformCond = buildCond({})
  if (orgId) platformCond.org_id = _.neq(orgId)
  platformCond.openid = _.neq(user.openid)
  const { data: others } = await db.collection('users')
    .where(platformCond)
    .limit(limit)
    .get()
  platform = others || []

  const pick = (u, type) => ({
    id: u._id,
    name: u.nickname || '用户',
    avatar: u.avatar || '🙂',
    dept: u.dept || u.department || (type === 'team' ? (u.org_name || '同事') : '平台用户'),
    position: u.position || '',
    type
  })

  return {
    code: 0,
    data: {
      team: team.map(u => pick(u, 'team')),
      platform: platform.map(u => pick(u, 'platform'))
    }
  }
}
