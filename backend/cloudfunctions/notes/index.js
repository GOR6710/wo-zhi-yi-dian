const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

/**
 * notes 云函数 - 学习笔记（V0.1.0）
 *
 * actions:
 *   - create:      创建学习笔记（关联任务，可选图文）
 *   - listMine:    获取我的笔记列表
 *   - listByTask:  获取某任务下的笔记列表
 *   - delete:      删除我的笔记（仅本人）
 *   - like:        点赞/取消点赞
 *   - comment:     发表评论
 *
 * notes 集合结构：
 * {
 *   user_id, task_id, content, images: [],
 *   likes: Number, liked_by: [user_id],
 *   comments: [{ user_id, nickname, content, created_at }],
 *   org_id, created_at
 * }
 */

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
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
  const { taskId, content, images = [], audio = '' } = event

  if (!content || !content.trim()) {
    if (images.length === 0 && !audio) {
      return { code: -1, message: '笔记内容不能为空' }
    }
  }
  if (content && content.trim().length > 2000) {
    return { code: -1, message: '笔记内容不能超过 2000 字' }
  }
  if (!Array.isArray(images) || images.length > 9) {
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

  const noteData = {
    user_id: user._id,
    nickname: user.nickname || '匿名',
    avatar: user.avatar || '',
    org_id: user.org_id || '',
    task_id: taskId || '',
    task_title: taskTitle,
    content: content.trim(),
    images: images.filter(img => typeof img === 'string' && img).slice(0, 9),
    audio: audio,
    likes: 0,
    liked_by: [],
    comments: [],
    created_at: db.serverDate()
  }

  const { _id } = await db.collection('notes').add({ data: noteData })

  // 关联任务的学习笔记奖励成长值（轻量激励，可通过 exp 云函数复用）
  if (taskId) {
    try {
      await cloud.callFunction({
        name: 'exp',
        data: { action: 'addExp', amount: 8, type: 'note', remark: `上传学习笔记《${taskTitle}》` }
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
  if (!note) {
    return { code: -1, message: '笔记不存在' }
  }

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
  if (!note) {
    return { code: -1, message: '笔记不存在' }
  }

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
