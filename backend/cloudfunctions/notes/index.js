const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const growth = require('./growth-rules') // 成长值计算规则（可配置，见 growth-rules.js）

// ============ V1.2 附件文件ID校验（与 tasks 云函数对齐，防止伪造字符串入库）============
const NOTE_IMAGE_WHITELIST = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic']
const NOTE_AUDIO_WHITELIST = ['mp3', 'm4a', 'aac', 'wav', 'amr']
const NOTE_FILE_MAX_SINGLE = 20 * 1024 * 1024
const NOTE_FILE_ID_REGEX = /^cloud:\/\/[A-Za-z0-9._-]+\/[A-Za-z0-9._\-\/%?=&]+$/

function noteSafeExt(nameOrPath) {
  const clean = String(nameOrPath || '').split('?')[0].split('#')[0]
  const dot = clean.lastIndexOf('.')
  if (dot < 0 || dot === clean.length - 1) return ''
  const ext = clean.slice(dot + 1).toLowerCase()
  return /^[a-z0-9]{1,8}$/.test(ext) ? ext : ''
}

/**
 * notes 云函数专用附件校验（轻量版：只校验 images + audio，不校验文档
 * @param {Object} p
 * @param {string[]} p.images   图片 fileID 数组
 * @param {string}   p.audio    音频 fileID（单值
 * @param {number}   p.audioSize 音频大小（字节，前端可选回传
 * @returns {{ok:boolean,errors:string[],cleaned:{images:string[],audio:string}}}
 */
async function validateNoteAttachments({ images = [], audio = '', audioSize = 0 }) {
  const errors = []
  const cleaned = { images: [], audio: '' }

  if (Array.isArray(images)) {
    for (const raw of images.slice(0, 9)) {
      if (typeof raw !== 'string' || !raw) continue
      const ext = noteSafeExt(raw)
      if (!ext || NOTE_IMAGE_WHITELIST.indexOf(ext) === -1) { errors.push('笔记图片格式不支持'); continue }
      if (!NOTE_FILE_ID_REGEX.test(raw)) { errors.push('非法的笔记图片标识'); continue }
      cleaned.images.push(raw)
    }
  }

  if (typeof audio === 'string' && audio) {
    const ext = noteSafeExt(audio)
    if (!ext || NOTE_AUDIO_WHITELIST.indexOf(ext) === -1) {
      errors.push('笔记音频格式不支持')
    } else if (!NOTE_FILE_ID_REGEX.test(audio)) {
      errors.push('非法的笔记音频标识')
    } else if (Number(audioSize) > NOTE_FILE_MAX_SINGLE) {
      errors.push('音频超过 20MB')
    } else {
      cleaned.audio = audio
    }
  }

  return { ok: errors.length === 0, errors, cleaned }
}

/**
 * notes 云函数 - 学习笔记（V0.1.0）
 *
 * actions:
 *   - create:        创建学习笔记（关联任务，可选图文）
 *   - listMine:      获取我的笔记列表
 *   - listByTask:    获取某任务下的笔记列表
 *   - listCircle:    【V1.1 新增】值圈动态流（本公司公开笔记）
 *   - setVisibility: 【V1.1 新增】修改笔记可见范围（公开 / 仅自己）
 *   - getDetail:     【V1.2 新增】获取单条笔记详情（含权限校验）
 *   - update:        【V1.2 新增】编辑我的笔记（仅本人）
 *   - delete:        删除我的笔记（仅本人）
 *   - like:          点赞/取消点赞
 *   - comment:       发表评论
 *
 * notes 集合结构：
 * {
 *   user_id, task_id, content, images: [],
 *   likes: Number, liked_by: [user_id],
 *   comments: [{ user_id, nickname, content, created_at }],
 *   org_id, created_at,
 *   // ===== V1.1 新增 =====
 *   visibility: 'org' | 'private' | 'public',
 *      org     - 圈内公开：同公司成员可在「值圈」看到（默认）
 *      private - 仅自己可见：只在成长页「我的笔记」出现
 *      public  - 全网公开：为「圈外」板块预留，V1.1 暂不启用
 *   source: 'circle' | 'task' | 'growth'   发布来源，用于运营分析与差异化展示
 * }
 *
 * 向后兼容：存量笔记无 visibility 字段，一律按 'org'（圈内公开）处理，
 *           查询时用 visibility != 'private' 而非 == 'org' 来命中存量数据。
 */

// ============ V1.1 可见范围常量 ============
const VISIBILITY = {
  ORG: 'org',
  PRIVATE: 'private',
  PUBLIC: 'public'
}
const VALID_VISIBILITY = [VISIBILITY.ORG, VISIBILITY.PRIVATE, VISIBILITY.PUBLIC]
// 「圈外」板块开关：V1.1 灰度中，前端点击提示「敬请期待」，后端接口先行预留
const OUTER_CIRCLE_ENABLED = false

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  // 生产环境以微信鉴权的 OPENID 为准；仅当为空时（MCP/直接调用联调）才回退到 event.openid
  const OPENID = wxContext.OPENID || (event && event.openid) || ''
  const { action } = event

  try {
    const user = await getUserByOpenid(OPENID)
    if (!user) {
      return { code: -1, message: '用户不存在，请先登录' }
    }

    switch (action) {
      case 'create':
        return await createNote(user, event)
      case 'listMine':
        return await listMine(user, event)
      case 'listByTask':
        return await listByTask(user, event)
      case 'listCircle':
        return await listCircle(user, event)
      case 'setVisibility':
        return await setVisibility(user, event)
      case 'getDetail':
        return await getDetail(user, event)
      case 'update':
        return await updateNote(user, event)
      case 'delete':
        return await deleteNote(user, event)
      case 'like':
        return await toggleLike(user, event)
      case 'comment':
        return await addComment(user, event)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[notes] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

// ========== 工具函数 ==========

async function getUserByOpenid(openid) {
  if (!openid) return null
  const { data: users } = await db.collection('users').where({ openid }).get()
  return users.length > 0 ? users[0] : null
}

function formatNote(note) {
  return {
    id: note._id,
    taskId: note.task_id || '',
    taskTitle: note.task_title || '',
    content: note.content || '',
    images: note.images || [],
    audio: note.audio || '',
    // V1.1：可见范围与来源，成长页据此展示「仅自己可见」标记
    visibility: note.visibility || VISIBILITY.ORG,
    source: note.source || 'growth',
    likes: note.likes || 0,
    comments: (note.comments || []).map(c => ({
      userId: c.user_id,
      nickname: c.nickname || '匿名',
      content: c.content,
      createdAt: c.created_at
    })),
    createdAt: note.created_at
  }
}

// ========== 创建笔记 ==========

async function createNote(user, event) {
  const { taskId, images = [], audio = '' } = event
  // V1.1 健壮性：content 可能为 undefined/null/数字，统一归一化为字符串，
  // 否则下方 content.trim() 会抛 TypeError，客户端只会看到一句晦涩的报错
  const content = typeof event.content === 'string' ? event.content : String(event.content || '')

  // ============ V1.2 附件校验（images/audio 白名单 + fileID 格式正则 ============
  const attach = await validateNoteAttachments({
    images: images || [],
    audio:  audio  || '',
    audioSize: Number(event.audioSize) || 0
  })
  if (!attach.ok) {
    return { code: -1, message: attach.errors.join('；') }
  }
  const cleanImages = attach.cleaned.images
  const cleanAudio  = attach.cleaned.audio

  if (!content.trim()) {
    if (cleanImages.length === 0) {
      if (!cleanAudio) {
        return { code: -1, message: '笔记内容不能为空' }
      }
    }
  }
  if (content.trim().length > 2000) {
    return { code: -1, message: '笔记内容不能超过 2000 字' }
  }
  //（前端硬顶 3 张，后端 9 张兜底与旧代码保持一致）
  if (cleanImages.length > 9) {
    return { code: -1, message: '图片最多 9 张' }
  }

  // 关联任务时校验任务存在且属于同一组织
  let taskTitle = ''
  if (taskId) {
    const { data: task } = await db.collection('tasks').doc(taskId).get().catch(() => ({ data: null }))
    if (!task) {
      return { code: -1, message: '关联任务不存在' }
    }
    if (task.org_id && user.org_id && task.org_id !== user.org_id) {
      return { code: -2, message: '无权关联其他组织的任务' }
    }
    // V1.0：仅允许关联已发布且审批通过、未取消的任务
    if (task.approval_status && task.approval_status !== 'approved') {
      return { code: -1, message: '该任务未通过审批，暂不能关联' }
    }
    if (task.status === 'cancelled') {
      return { code: -1, message: '该任务已取消，不能关联' }
    }
    taskTitle = task.title || ''
  }

  // V1.1：可见范围与来源
  // 默认 org（圈内公开）—— 与「值圈是公共社交区」的产品定位一致；
  // 前端从成长页/任务页发布时可显式传 private 保持私密。
  const visibility = VALID_VISIBILITY.indexOf(event.visibility) > -1
    ? event.visibility
    : VISIBILITY.ORG
  // public 属于「圈外」，灰度未开放时降级为 org，避免提前泄露到公域
  const finalVisibility = (visibility === VISIBILITY.PUBLIC && !OUTER_CIRCLE_ENABLED)
    ? VISIBILITY.ORG
    : visibility
  const source = ['circle', 'task', 'growth'].indexOf(event.source) > -1 ? event.source : 'growth'

  const noteData = {
    user_id: user._id,
    nickname: user.nickname || '匿名',
    avatar: user.avatar || '',
    org_id: user.org_id || '',
    task_id: taskId || '',
    task_title: taskTitle,
    content: content.trim(),
    images: cleanImages,   // —— V1.2 使用校验后的纯净数组
    audio:  cleanAudio,    // —— V1.2 使用校验后的纯净值
    likes: 0,
    liked_by: [],
    comments: [],
    visibility: finalVisibility,
    source,
    created_at: db.serverDate()
  }

  const { _id } = await db.collection('notes').add({ data: noteData })

  // 关联任务的学习笔记奖励成长值（轻量激励，可通过 exp 云函数复用）
  if (taskId) {
    try {
      await cloud.callFunction({
        name: 'exp',
        data: { action: 'addExp', amount: growth.NOTE_PUBLISH_EXP, type: 'note', remark: `上传学习笔记《${taskTitle}》` }
      })
    } catch (err) {
      console.error('[createNote] addExp error:', err)
      // 奖励失败不阻塞笔记创建
    }
  }

  return {
    code: 0,
    message: '笔记发布成功',
    data: { noteId: _id }
  }
}

// ========== 我的笔记列表 ==========

async function listMine(user, event) {
  const { page = 1, pageSize = 20 } = event

  const { total } = await db.collection('notes')
    .where({ user_id: user._id })
    .count()

  const { data: notes } = await db.collection('notes')
    .where({ user_id: user._id })
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()

  return {
    code: 0,
    data: {
      list: notes.map(formatNote),
      total,
      hasMore: page * pageSize < total
    }
  }
}

// ========== 任务笔记列表 ==========

async function listByTask(user, event) {
  const { taskId, page = 1, pageSize = 20 } = event
  if (!taskId) {
    return { code: -1, message: '缺少 taskId' }
  }

  const { total } = await db.collection('notes')
    .where({ task_id: taskId })
    .count()

  const { data: notes } = await db.collection('notes')
    .where({ task_id: taskId })
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()

  return {
    code: 0,
    data: {
      list: notes.map(n => ({
        ...formatNote(n),
        nickname: n.nickname || '匿名',
        avatar: n.avatar || '',
        liked: (n.liked_by || []).includes(user._id)
      })),
      total,
      hasMore: page * pageSize < total
    }
  }
}

// ========== 【V1.1】值圈动态流 ==========
// 圈内：本公司全部「非私密」笔记（含自己的），按时间倒序
// 圈外：预留，OUTER_CIRCLE_ENABLED 打开后走 public 可见范围的全网流
async function listCircle(user, event) {
  const { scope = 'inner', page = 1, pageSize = 10 } = event
  const size = Math.min(Number(pageSize) || 10, 30)
  const current = Math.max(Number(page) || 1, 1)

  // ---- 圈外（灰度中）----
  if (scope === 'outer') {
    if (!OUTER_CIRCLE_ENABLED) {
      // 明确的功能未开放语义，前端据此展示「敬请期待」占位
      return {
        code: 0,
        message: '圈外功能敬请期待',
        data: { list: [], total: 0, hasMore: false, scope: 'outer', enabled: false }
      }
    }
    // 扩展位：开放后按 visibility=public 查询全网流（届时补充推荐/热度排序）
  }

  // ---- 圈内 ----
  if (!user.org_id) {
    return {
      code: 0,
      message: '尚未加入企业',
      data: { list: [], total: 0, hasMore: false, scope: 'inner', enabled: true, noOrg: true }
    }
  }

  // 关键：用 neq('private') 而非 eq('org')，让无 visibility 字段的存量笔记也能进圈
  const where = {
    org_id: user.org_id,
    visibility: _.neq(VISIBILITY.PRIVATE)
  }

  const col = db.collection('notes')
  const { total } = await col.where(where).count()
  const { data: notes } = await col.where(where)
    .orderBy('created_at', 'desc')
    .skip((current - 1) * size)
    .limit(size)
    .get()

  return {
    code: 0,
    data: {
      scope: 'inner',
      enabled: true,
      total,
      page: current,
      pageSize: size,
      hasMore: current * size < total,
      list: notes.map(n => ({
        ...formatNote(n),
        userId: n.user_id,
        nickname: n.nickname || '匿名',
        avatar: n.avatar || '',
        visibility: n.visibility || VISIBILITY.ORG,
        source: n.source || 'growth',
        // 前端据此渲染点赞态与「删除」按钮
        liked: (n.liked_by || []).indexOf(user._id) > -1,
        isMine: n.user_id === user._id,
        commentCount: (n.comments || []).length
      }))
    }
  }
}

// ========== 【V1.1】修改笔记可见范围（仅本人）==========
async function setVisibility(user, event) {
  const { noteId, visibility } = event
  if (!noteId) return { code: -1, message: '缺少 noteId' }
  if (VALID_VISIBILITY.indexOf(visibility) === -1) {
    return { code: -1, message: '可见范围参数不合法' }
  }
  if (visibility === VISIBILITY.PUBLIC && !OUTER_CIRCLE_ENABLED) {
    return { code: -1, message: '圈外发布敬请期待' }
  }

  const { data: note } = await db.collection('notes').doc(noteId).get().catch(() => ({ data: null }))
  if (!note) return { code: -1, message: '笔记不存在' }
  if (note.user_id !== user._id) return { code: -2, message: '只能修改自己的笔记' }

  await db.collection('notes').doc(noteId).update({
    data: { visibility, updated_at: db.serverDate() }
  })

  return { code: 0, message: '已更新可见范围', data: { noteId, visibility } }
}

// ========== 【V1.1】互动权限校验 ==========
// 值圈开放后，点赞/评论接口会被更多用户触达，必须校验：
//  ① 同公司（不能跨组织互动）；② 目标笔记非私密（私密笔记只有作者自己可见）
function canInteract(user, note) {
  if (!note) return { ok: false, res: { code: -1, message: '笔记不存在' } }
  const isOwner = note.user_id === user._id
  if (isOwner) return { ok: true }
  if ((note.visibility || VISIBILITY.ORG) === VISIBILITY.PRIVATE) {
    return { ok: false, res: { code: -2, message: '该笔记不可见' } }
  }
  // note.org_id 为空属存量数据，放行以保持向后兼容
  if (note.org_id && user.org_id && note.org_id !== user.org_id) {
    return { ok: false, res: { code: -2, message: '无法与其他企业的笔记互动' } }
  }
  return { ok: true }
}

// ========== 删除笔记（仅本人）==========

async function deleteNote(user, event) {
  const { noteId } = event
  if (!noteId) {
    return { code: -1, message: '缺少 noteId' }
  }

  const { data: note } = await db.collection('notes').doc(noteId).get().catch(() => ({ data: null }))
  if (!note) {
    return { code: -1, message: '笔记不存在' }
  }
  if (note.user_id !== user._id) {
    return { code: -2, message: '只能删除自己的笔记' }
  }

  await db.collection('notes').doc(noteId).remove()

  return { code: 0, message: '笔记已删除' }
}

// ========== 点赞 / 取消点赞 ==========

async function toggleLike(user, event) {
  const { noteId } = event
  if (!noteId) {
    return { code: -1, message: '缺少 noteId' }
  }

  const { data: note } = await db.collection('notes').doc(noteId).get().catch(() => ({ data: null }))
  // V1.1：值圈开放后需校验同组织 + 非私密，防止跨企业越权互动
  const perm = canInteract(user, note)
  if (!perm.ok) return perm.res

  const likedBy = note.liked_by || []
  const alreadyLiked = likedBy.includes(user._id)

  await db.collection('notes').doc(noteId).update({
    data: alreadyLiked
      ? { liked_by: _.pull(user._id), likes: _.inc(-1) }
      : { liked_by: _.push(user._id), likes: _.inc(1) }
  })

  return {
    code: 0,
    data: {
      liked: !alreadyLiked,
      likes: (note.likes || 0) + (alreadyLiked ? -1 : 1)
    }
  }
}

// ========== 发表评论 ==========

async function addComment(user, event) {
  const { noteId, content } = event
  if (!noteId) {
    return { code: -1, message: '缺少 noteId' }
  }
  if (!content || !content.trim()) {
    return { code: -1, message: '评论内容不能为空' }
  }
  if (content.trim().length > 500) {
    return { code: -1, message: '评论不能超过 500 字' }
  }

  const { data: note } = await db.collection('notes').doc(noteId).get().catch(() => ({ data: null }))
  // V1.1：同 toggleLike，校验组织归属与可见性
  const perm = canInteract(user, note)
  if (!perm.ok) return perm.res

  const comment = {
    user_id: user._id,
    nickname: user.nickname || '匿名',
    content: content.trim(),
    created_at: db.serverDate()
  }

  await db.collection('notes').doc(noteId).update({
    data: { comments: _.push(comment) }
  })

  return {
    code: 0,
    message: '评论成功',
    data: { comment }
  }
}

// ========== 【V1.2】获取单条笔记详情 ==========
async function getDetail(user, event) {
  const { noteId } = event
  if (!noteId) return { code: -1, message: '缺少 noteId' }

  const { data: note } = await db.collection('notes').doc(noteId).get().catch(() => ({ data: null }))
  if (!note) return { code: -1, message: '笔记不存在' }

  const isOwner = note.user_id === user._id
  const visibility = note.visibility || VISIBILITY.ORG
  if (!isOwner && visibility === VISIBILITY.PRIVATE) {
    return { code: -2, message: '该笔记不可见' }
  }
  if (!isOwner && note.org_id && user.org_id && note.org_id !== user.org_id) {
    return { code: -2, message: '无法查看其他企业的笔记' }
  }

  return {
    code: 0,
    data: {
      ...formatNote(note),
      userId: note.user_id,
      nickname: note.nickname || '匿名',
      avatar: note.avatar || '',
      isMine: isOwner,
      liked: (note.liked_by || []).includes(user._id),
      commentCount: (note.comments || []).length
    }
  }
}

// ========== 【V1.2】编辑笔记（仅本人）==========
async function updateNote(user, event) {
  const { noteId, taskId, images = [], audio = '' } = event
  if (!noteId) return { code: -1, message: '缺少 noteId' }

  const content = typeof event.content === 'string' ? event.content : String(event.content || '')

  const { data: note } = await db.collection('notes').doc(noteId).get().catch(() => ({ data: null }))
  if (!note) return { code: -1, message: '笔记不存在' }
  if (note.user_id !== user._id) return { code: -2, message: '只能编辑自己的笔记' }

  // 附件校验
  const attach = await validateNoteAttachments({
    images: images || [],
    audio: audio || '',
    audioSize: Number(event.audioSize) || 0
  })
  if (!attach.ok) {
    return { code: -1, message: attach.errors.join('；') }
  }
  const cleanImages = attach.cleaned.images
  const cleanAudio = attach.cleaned.audio

  if (!content.trim() && cleanImages.length === 0 && !cleanAudio) {
    return { code: -1, message: '笔记内容不能为空' }
  }
  if (content.trim().length > 2000) {
    return { code: -1, message: '笔记内容不能超过 2000 字' }
  }
  if (cleanImages.length > 9) {
    return { code: -1, message: '图片最多 9 张' }
  }

  // 可见范围
  const visibility = VALID_VISIBILITY.indexOf(event.visibility) > -1
    ? event.visibility
    : (note.visibility || VISIBILITY.ORG)
  const finalVisibility = (visibility === VISIBILITY.PUBLIC && !OUTER_CIRCLE_ENABLED)
    ? VISIBILITY.ORG
    : visibility

  // 关联任务：允许取消关联（taskId 传空），也允许更换任务
  let taskTitle = note.task_title || ''
  let finalTaskId = note.task_id || ''
  if (taskId !== undefined) {
    if (!taskId) {
      finalTaskId = ''
      taskTitle = ''
    } else if (taskId !== note.task_id) {
      const { data: task } = await db.collection('tasks').doc(taskId).get().catch(() => ({ data: null }))
      if (!task) return { code: -1, message: '关联任务不存在' }
      if (task.org_id && user.org_id && task.org_id !== user.org_id) {
        return { code: -2, message: '无权关联其他组织的任务' }
      }
      if (task.approval_status && task.approval_status !== 'approved') {
        return { code: -1, message: '该任务未通过审批，暂不能关联' }
      }
      if (task.status === 'cancelled') {
        return { code: -1, message: '该任务已取消，不能关联' }
      }
      finalTaskId = taskId
      taskTitle = task.title || ''
    }
  }

  const updateData = {
    content: content.trim(),
    images: cleanImages,
    audio: cleanAudio,
    visibility: finalVisibility,
    task_id: finalTaskId,
    task_title: taskTitle,
    updated_at: db.serverDate()
  }

  await db.collection('notes').doc(noteId).update({ data: updateData })

  return {
    code: 0,
    message: '笔记更新成功',
    data: { noteId }
  }
}
