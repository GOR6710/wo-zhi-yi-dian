const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

/**
 * logger 云函数 - 客户端日志上报（V1.1 新增）
 *
 * 目的：笔记发布等功能在鸿蒙/安卓端失败而 iPhone 正常，线上无从排查。
 *      本函数收集客户端错误上下文（机型/系统/基础库/网络/失败步骤），
 *      写入 client_logs 集合，支持按 platform、scene、step 聚合定位。
 *
 * actions:
 *   - report:   上报一条日志（客户端调用，无需管理员权限）
 *   - list:     查询日志列表（仅 admin/leader）
 *   - stats:    按 平台/场景/步骤 聚合统计（仅 admin/leader）
 *   - clean:    清理 N 天前的日志（仅 admin）
 */

// ============ 可配置项 ============
const CONFIG = {
  // 单条日志各字段最大长度，防止超大 payload 撑爆集合
  MAX_MESSAGE_LEN: 500,
  MAX_ERRMSG_LEN: 1000,
  MAX_EXTRA_JSON_LEN: 2000,
  // 同一用户同一场景的写入频率限制（秒），防刷
  RATE_LIMIT_SECONDS: 2,
  // 日志默认保留天数
  RETENTION_DAYS: 30,
  ADMIN_ROLES: ['admin', 'leader']
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  // 与项目既有约定一致：允许 event.openid 用于 MCP/本地联调
  const openid = wxContext.OPENID || (event && event.openid) || ''
  const { action } = event

  try {
    switch (action) {
      case 'report':
        return await report(openid, event)
      case 'list':
        return await list(openid, event)
      case 'stats':
        return await stats(openid, event)
      case 'clean':
        return await clean(openid, event)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    // 日志函数自身出错也不能抛给客户端，静默返回成功避免影响主流程
    console.error('[logger] error:', err)
    return { code: 0, message: 'logged with error', data: { saved: false } }
  }
}

// ========== 工具 ==========

function truncate(str, max) {
  const s = typeof str === 'string' ? str : (str === undefined || str === null ? '' : String(str))
  return s.length > max ? s.slice(0, max) + '…[truncated]' : s
}

async function getUser(openid) {
  if (!openid) return null
  const { data } = await db.collection('users').where({ openid }).limit(1).get()
  return data.length ? data[0] : null
}

async function requireAdmin(openid) {
  const user = await getUser(openid)
  if (!user) return { ok: false, res: { code: -1, message: '用户不存在' } }
  if (CONFIG.ADMIN_ROLES.indexOf(user.role) === -1) {
    return { ok: false, res: { code: 403, message: '无权限访问日志' } }
  }
  return { ok: true, user }
}

// ========== 上报 ==========

async function report(openid, event) {
  const {
    scene = 'unknown',
    level = 'error',
    step = '',
    code = '',
    message = '',
    errMsg = '',
    extra = {},
    networkType = '',
    env = {},
    page = '',
    clientTime = 0
  } = event

  // 频控：同一 openid + scene 在 RATE_LIMIT_SECONDS 内只记一条，防止循环报错刷库
  if (openid) {
    const since = new Date(Date.now() - CONFIG.RATE_LIMIT_SECONDS * 1000)
    const { total } = await db.collection('client_logs')
      .where({ openid, scene, created_at: _.gt(since) })
      .count()
      .catch(() => ({ total: 0 }))
    if (total > 0) {
      return { code: 0, message: 'rate limited', data: { saved: false } }
    }
  }

  // extra 做安全序列化，避免循环引用/超大对象
  let safeExtra = {}
  try {
    safeExtra = JSON.parse(truncate(JSON.stringify(extra || {}), CONFIG.MAX_EXTRA_JSON_LEN))
  } catch (e) {
    safeExtra = { _parseError: true }
  }

  // 用户信息为可选，缺失不阻塞上报（未登录也可能报错）
  let userId = ''
  let orgId = ''
  try {
    const user = await getUser(openid)
    if (user) {
      userId = user._id
      orgId = user.org_id || ''
    }
  } catch (e) {}

  await db.collection('client_logs').add({
    data: {
      openid: openid || '',
      user_id: userId,
      org_id: orgId,
      scene: String(scene).slice(0, 50),
      level: String(level).slice(0, 20),
      step: String(step).slice(0, 50),
      code: String(code).slice(0, 50),
      message: truncate(message, CONFIG.MAX_MESSAGE_LEN),
      err_msg: truncate(errMsg, CONFIG.MAX_ERRMSG_LEN),
      extra: safeExtra,
      network_type: String(networkType).slice(0, 20),
      page: String(page).slice(0, 100),
      // 设备维度拆平字段，便于按机型/系统直接建索引查询
      platform: String(env.platform || '').slice(0, 20),
      brand: String(env.brand || '').slice(0, 50),
      model: String(env.model || '').slice(0, 80),
      system: String(env.system || '').slice(0, 50),
      wx_version: String(env.wxVersion || '').slice(0, 30),
      sdk_version: String(env.SDKVersion || '').slice(0, 30),
      client_time: Number(clientTime) || 0,
      created_at: db.serverDate()
    }
  })

  return { code: 0, message: 'ok', data: { saved: true } }
}

// ========== 查询列表（管理端） ==========

async function list(openid, event) {
  const auth = await requireAdmin(openid)
  if (!auth.ok) return auth.res

  const { scene, platform, level, page = 1, pageSize = 20 } = event
  const where = {}
  if (scene) where.scene = scene
  if (platform) where.platform = platform
  if (level) where.level = level

  const col = db.collection('client_logs')
  const { total } = await col.where(where).count()
  const { data } = await col.where(where)
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(Math.min(pageSize, 100))
    .get()

  return {
    code: 0,
    message: 'ok',
    data: {
      total,
      page,
      pageSize,
      list: data.map(l => ({
        id: l._id,
        scene: l.scene,
        level: l.level,
        step: l.step,
        code: l.code,
        message: l.message,
        errMsg: l.err_msg,
        platform: l.platform,
        brand: l.brand,
        model: l.model,
        system: l.system,
        sdkVersion: l.sdk_version,
        networkType: l.network_type,
        page: l.page,
        extra: l.extra,
        createdAt: l.created_at
      }))
    }
  }
}

// ========== 聚合统计（管理端） ==========

async function stats(openid, event) {
  const auth = await requireAdmin(openid)
  if (!auth.ok) return auth.res

  const { scene, days = 7 } = event
  const since = new Date(Date.now() - days * 24 * 3600 * 1000)
  const where = { created_at: _.gt(since) }
  if (scene) where.scene = scene

  // 数据量可控（单次最多 1000 条），在内存中聚合比 aggregate 更稳
  const { data } = await db.collection('client_logs')
    .where(where)
    .orderBy('created_at', 'desc')
    .limit(1000)
    .get()

  const byPlatform = {}
  const byStep = {}
  const byScene = {}
  const byModel = {}
  data.forEach(l => {
    const p = l.platform || 'unknown'
    byPlatform[p] = (byPlatform[p] || 0) + 1
    const s = l.step || 'unknown'
    byStep[s] = (byStep[s] || 0) + 1
    const sc = l.scene || 'unknown'
    byScene[sc] = (byScene[sc] || 0) + 1
    const m = `${l.brand || ''} ${l.model || ''}`.trim() || 'unknown'
    byModel[m] = (byModel[m] || 0) + 1
  })

  const toSortedList = (obj) => Object.keys(obj)
    .map(k => ({ key: k, count: obj[k] }))
    .sort((a, b) => b.count - a.count)

  return {
    code: 0,
    message: 'ok',
    data: {
      total: data.length,
      days,
      byPlatform: toSortedList(byPlatform),
      byStep: toSortedList(byStep),
      byScene: toSortedList(byScene),
      byModel: toSortedList(byModel).slice(0, 20)
    }
  }
}

// ========== 清理旧日志 ==========

async function clean(openid, event) {
  const auth = await requireAdmin(openid)
  if (!auth.ok) return auth.res
  if (auth.user.role !== 'admin') {
    return { code: 403, message: '仅管理员可清理日志' }
  }

  const days = Number(event.days) || CONFIG.RETENTION_DAYS
  const before = new Date(Date.now() - days * 24 * 3600 * 1000)

  // 云数据库单次 where().remove() 上限 1000 条，循环删除直到清空
  // 注意：remove 前不能链 limit（服务端 SDK 不支持），依靠多轮调用兜底
  let removed = 0
  for (let i = 0; i < 20; i++) {
    const res = await db.collection('client_logs')
      .where({ created_at: _.lt(before) })
      .remove()
    const n = (res.stats && res.stats.removed) || 0
    removed += n
    if (n === 0) break
  }

  return { code: 0, message: 'ok', data: { removed, before } }
}
