/**
 * utils/dataCache.js —— 全局数据缓存层（性能优化核心模块）
 *
 * 【解决的问题】
 *  原实现中 4 个 Tab 页面的 onShow 每次切页都会调用 5~8 个云函数，
 *  其中 authApi.getStats / expApi.getSignInCalendar / taskApi.listClaimed
 *  三个接口每次跨 Tab 都会重复请求，造成云函数冷启动 × 重复调用的叠加延迟。
 *
 * 【核心能力】
 *  1. 内存缓存 + TTL（Time To Live，过期时间）：避免短时间内重复请求
 *  2. 在途请求去重（In-Flight Dedup）：同一时刻相同请求只发 1 份，后续调用复用同一个 Promise
 *  3. 手动失效机制：任务认领/提交后调用 invalidate()，下次访问自动重新拉取
 *  4. 通配符 / 正则批量失效：如 invalidate('tasks:*') 一次清空所有任务相关缓存
 *
 * 【使用方式】
 *  // 1. 读取（未命中则调用 loader 加载，结果自动缓存）
 *  const stats = await cache.fetch('auth:getStats', () => authApi.getStats())
 *
 *  // 2. 强制刷新（跳过缓存，重新加载）
 *  const stats = await cache.fetch('auth:getStats', () => authApi.getStats(), { force: true })
 *
 *  // 3. 手动失效（如认领任务后，下次切 Tab 自动刷新）
 *  cache.invalidate(['tasks:listClaimed', 'tasks:listOpen', 'auth:getStats'])
 *
 * 【键名约定】
 *  统一使用 "云函数名:action" 格式，如：
 *  - auth:getStats         → auth 云函数，getStats 操作
 *  - exp:getSignInCalendar → exp 云函数，getSignInCalendar 操作
 *  - tasks:listClaimed     → tasks 云函数，listClaimed 操作
 *  - tasks:listOpen        → tasks 云函数，listOpen 操作
 */

// ============ 全局缓存容器（Map 结构，键为缓存 key，值为缓存项对象）============
// 为什么用 Map 不用 Object：
//   - Map 支持任意类型键（这里用字符串就够，但 Map 的迭代/删除性能更稳定）
//   - Map 有 size 属性可直接查条目数，便于后续加容量上限
const _cache = new Map()

// ============ TTL 默认配置（毫秒级）============
// 不同接口的 TTL 不同：
//   - 统计类（getStats）：数据相对稳定，60 秒缓存
//   - 签到日历（getSignInCalendar）：一天不变，60 秒足够
//   - 任务列表（listOpen/listClaimed）：变化较频繁，15~30 秒缓存
//   - default：兜底默认值 30 秒
const DEFAULT_TTL = {
  // auth 云函数：用户统计（等级/签到/成就数/任务数等）
  'auth:getStats': 60 * 1000,
  // auth 云函数：团队排名（变化频率低）
  'auth:getTeamRanking': 120 * 1000,
  // exp 云函数：签到日历（一天内不会变）
  'exp:getSignInCalendar': 60 * 1000,
  // exp 云函数：用户经验等级信息
  'exp:getExpInfo': 60 * 1000,
  // exp 云函数：年度热力图（极低频变化）
  'exp:getHeatmap': 300 * 1000,
  // tasks 云函数：我认领的任务（认领/提交后会手动失效）
  'tasks:listClaimed': 30 * 1000,
  // tasks 云函数：开放任务列表（新任务发布时会手动失效）
  'tasks:listOpen': 15 * 1000,
  // tasks 云函数：我发布的任务
  'tasks:listMine': 30 * 1000,
  // tasks 云函数：待认证任务（管理者视角）
  'tasks:listPending': 15 * 1000,
  // points 云函数：积分余额
  'points:getBalance': 60 * 1000,
  // catalog 云函数：图鉴进度
  'catalog:getProgress': 120 * 1000,
  // zhiScore 云函数：值分周更
  'zhiScore:getZhiScore': 600 * 1000,
  // notes 云函数：我的笔记列表
  'notes:listMine': 30 * 1000,
  // notes 云函数：值圈动态流
  'notes:listCircle': 15 * 1000,
  // notification 云函数：未读消息数
  'notification:unreadCount': 15 * 1000,
  // medals 云函数：勋章列表
  'medals:listMedals': 120 * 1000,
  // report 云函数：成长报告
  'report:get': 300 * 1000,
  // 兜底默认 TTL（未明确配置的 key 都用这个）
  'default': 30 * 1000
}

/**
 * 【内部函数】读取缓存值（若过期或不存在则返回 null）
 * @param {string} key 缓存键，格式 '云函数名:action'
 * @returns {*|null} 缓存命中返回值，未命中/过期返回 null
 */
function get(key) {
  // 从 Map 中取出缓存项对象 { value, expireAt, pending }
  const item = _cache.get(key)
  // 无该 key → 返回 null
  if (!item) return null
  // 判断是否过期：当前时间戳 > 过期时间戳 → 过期
  if (Date.now() > item.expireAt) {
    // 过期则从 Map 删除，避免内存泄漏
    _cache.delete(key)
    return null
  }
  // 命中且未过期 → 返回缓存的值
  return item.value
}

/**
 * 【内部函数】写入缓存
 * @param {string} key 缓存键
 * @param {*} value 要缓存的值（可以是任意类型：对象/数组/字符串/数字等）
 * @param {number} [ttlMs] 自定义过期时间（毫秒），不填则查 DEFAULT_TTL
 */
function set(key, value, ttlMs) {
  // 决定本次缓存的 TTL：传入自定义 ttlMs 优先，否则查默认配置表，再否则用 default 兜底
  const ttl = ttlMs != null ? ttlMs : (DEFAULT_TTL[key] || DEFAULT_TTL.default)
  // 写入 Map，结构：
  //   value    → 缓存的实际数据
  //   expireAt → 过期的绝对时间戳（当前时间 + TTL），get 时用它判断是否过期
  //   pending  → 在途请求的 Promise，没在途请求时为 null
  _cache.set(key, {
    value: value,
    expireAt: Date.now() + ttl,
    pending: null
  })
}

/**
 * 【核心 API】带在途去重的"获取或加载"函数
 * 这是外部最常调用的函数，封装了"查缓存 → 未命中则加载 → 写入缓存 → 返回"的全流程
 *
 * 【在途去重逻辑解释】
 *  假设 task-square 和 growth 同时都要调用 authApi.getStats()：
 *    第 1 次调用 → 缓存未命中 → 创建 Promise P → 把 P 挂到 pending → 发起真实请求
 *    第 2 次调用（距第 1 次不到 1ms）→ 检测到 pending 上已经有 P → 直接 return P
 *  最终两个调用者等的是同一个 Promise，真实云函数只发 1 次
 *
 * @param {string} key 缓存键，如 'auth:getStats'
 * @param {Function} loader 未命中缓存时的加载函数，必须返回 Promise（如 () => authApi.getStats()）
 * @param {Object} [options] 可选配置项
 * @param {boolean} [options.force=false] 是否强制刷新（true=跳过缓存，必定调用 loader 重新加载）
 * @param {number} [options.ttlMs] 自定义 TTL（毫秒），不传则用 DEFAULT_TTL 中的配置
 * @returns {Promise<*>} 缓存值或 loader 返回的新值
 */
async function fetch(key, loader, options) {
  // ===== 防御性参数校验 =====
  // key 必须是非空字符串，防止误传 undefined/数字导致 Map 行为异常
  if (typeof key !== 'string' || !key) {
    throw new Error('[dataCache] fetch() key 必须是非空字符串，实际收到：' + String(key))
  }
  // loader 必须是函数，否则没法加载
  if (typeof loader !== 'function') {
    throw new Error('[dataCache] fetch() loader 必须是函数，实际收到：' + typeof loader)
  }
  // 空对象兜底，避免后面 options.xxx 判空
  options = options || {}

  // ===== 第 1 步：在途请求去重 =====
  // 检查该 key 有没有未完成的请求（即 pending 不为 null）
  const existing = _cache.get(key)
  // 非强制刷新模式 且 有在途 Promise → 直接等待同一个 Promise，不发新请求
  if (existing && existing.pending && !options.force) {
    // 这里 return 的不是数据本身，而是同一个 Promise 对象
    // 调用方 await 后拿到的结果和真正发起请求的那一方完全一致
    return existing.pending
  }

  // ===== 第 2 步：非强制刷新时，先查本地缓存 =====
  if (!options.force) {
    const cached = get(key)
    // cached !== null 表示缓存命中且未过期 → 直接返回缓存，零延迟
    if (cached !== null) {
      return cached
    }
  }

  // ===== 第 3 步：缓存未命中（或强制刷新）→ 创建 Promise 并发起真实请求 =====
  // 这里用 IIFE（立即执行异步函数）创建一个 Promise 供多方复用
  const promise = (async () => {
    try {
      // 调用外部传入的 loader 函数，拿到真实数据
      // loader 里通常是 cloud.call → 云函数调用，也可能是本地 Mock
      const value = await loader()
      // 加载成功 → 写入缓存（携带 TTL）
      set(key, value, options.ttlMs)
      // 返回真实数据给 await 的调用方
      return value
    } finally {
      // finally 无论成功/失败都会执行
      // 清除 pending 标记：
      //   - 成功：下次访问就走缓存，不需要 pending 了
      //   - 失败：下次访问应重新请求，不能再复用同一个失败的 Promise
      const item = _cache.get(key)
      if (item) {
        item.pending = null
      }
    }
  })()

  // 计算 TTL（和 set 内部逻辑一致，用于 pending 阶段写入 expireAt）
  const ttl = options.ttlMs != null ? options.ttlMs : (DEFAULT_TTL[key] || DEFAULT_TTL.default)

  // 先把 pending Promise 挂到 Map 上（即使 value 还没回来）
  // 这样"同一时刻"后续的相同 key 调用就会在第 1 步命中 pending，直接复用
  // value 用 existing.value（若之前有老缓存则保留老缓存，失败时还能用老数据兜底）
  _cache.set(key, {
    value: existing ? existing.value : null,
    expireAt: Date.now() + ttl,
    pending: promise
  })

  // 返回 Promise 给外部 await
  return promise
}

/**
 * 【缓存失效 API】手动标记某些缓存为无效
 * 使用场景：
 *   - 用户认领任务后 → 失效 tasks:listClaimed、tasks:listOpen、auth:getStats
 *   - 用户签到后 → 失效 exp:getSignInCalendar、auth:getStats
 *   - 用户发布笔记后 → 失效 notes:listMine、notes:listCircle
 *
 * @param {string|RegExp|Array<string>} pattern 失效规则，支持三种格式：
 *   1. string 精确键：如 'tasks:listClaimed'
 *   2. string 通配前缀：如 'tasks:*'（以 :* 结尾的字符串，匹配该前缀下的所有 key）
 *   3. RegExp 正则：如 /^tasks:/（匹配所有 tasks 开头的 key）
 *   4. Array<string> 键数组：如 ['tasks:listClaimed', 'auth:getStats']
 */
function invalidate(pattern) {
  // ===== 场景 1：传入数组 → 逐个精确删除 =====
  if (Array.isArray(pattern)) {
    // 遍历数组，每个 key 都从 Map 中删除
    pattern.forEach(function (k) {
      _cache.delete(k)
    })
    return
  }

  // ===== 场景 2：传入正则表达式 → 遍历所有 key，匹配正则的就删掉 =====
  if (pattern instanceof RegExp) {
    // Map.keys() 返回键的迭代器，for...of 遍历每个 key
    for (const key of _cache.keys()) {
      // RegExp.test(string) 返回 true/false，表示是否匹配
      if (pattern.test(key)) {
        _cache.delete(key)
      }
    }
    return
  }

  // ===== 场景 3：传入字符串 =====
  if (typeof pattern === 'string') {
    // 子场景 3a：字符串以 ':*' 结尾 → 前缀通配匹配
    // 例：'tasks:*' → 匹配 'tasks:listOpen'、'tasks:listClaimed' 等
    if (pattern.endsWith(':*')) {
      // 截取 ':*' 前面的部分作为前缀
      const prefix = pattern.slice(0, -2)
      // 遍历所有 key，以 prefix+':' 开头的都删掉
      for (const key of _cache.keys()) {
        if (key.indexOf(prefix + ':') === 0) {
          _cache.delete(key)
        }
      }
      return
    }

    // 子场景 3b：普通字符串 → 精确删除单个 key
    _cache.delete(pattern)
    return
  }

  // 走到这里说明 pattern 类型不对，静默兜底（不抛异常以免影响业务逻辑）
}

/**
 * 【全量清空 API】清空所有缓存（退出登录 / 切换企业账号时调用）
 * 为什么需要：不同用户的数据不能混在同一个缓存里
 */
function clearAll() {
  // Map.clear() 直接清空所有条目，比 for 循环 delete 更快更安全
  _cache.clear()
}

/**
 * 【调试用 API】获取当前缓存条目数（仅开发调试用，正式逻辑不需要）
 * @returns {number} 缓存中现存的条目数量
 */
function size() {
  return _cache.size
}

/**
 * 【调试用 API】dump 所有缓存 key（开发时观察缓存命中情况用）
 * @returns {Array<{key:string, expireAt:number, hasValue:boolean, hasPending:boolean}>}
 */
function dumpKeys() {
  const result = []
  // Map.entries() 返回 [key, value] 迭代器
  for (const entry of _cache.entries()) {
    const key = entry[0]
    const item = entry[1]
    result.push({
      key: key,
      expireAt: item.expireAt,
      hasValue: item.value !== null && item.value !== undefined,
      hasPending: !!item.pending
    })
  }
  return result
}

// ============ 导出模块对外 API ============
// 只有这些函数会被外部调用，内部的 Map 和 DEFAULT_TTL 完全私有
module.exports = {
  // 读缓存（直接取）— 一般外部不用，都走 fetch()
  get: get,
  // 写缓存（直接放）— 一般外部不用，都走 fetch() 自动写入
  set: set,
  // 核心：获取或加载（带在途去重 + TTL）
  fetch: fetch,
  // 失效缓存（任务/笔记/签到变更后调用）
  invalidate: invalidate,
  // 清空全部缓存（登出/切换账号后调用）
  clearAll: clearAll,
  // 调试辅助：条目数
  size: size,
  // 调试辅助：列出所有 key 的状态
  dumpKeys: dumpKeys
}
