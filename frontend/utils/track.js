/**
 * utils/track.js - 小程序页面访问埋点采集（开发者端「板块分析」数据源）
 *
 * ⚠️ 注入顺序要求：必须在 app.js 第一行 require('./utils/track')，
 *    先于 App() 执行；页面文件在 app.js 之后才求值，Page patch 才能生效。
 *
 * 原理：包装全局 Page 构造器，在 onShow/onHide/onUnload/onShare* 中追加埋点，
 * 不改动任何页面文件。所有包装均「先执行原函数、异常静默吞掉」，绝不阻断页面逻辑。
 *
 * 节流策略：内存 buffer 满 10 条立即发送，否则 5s 防抖合并；wx.onAppHide 时 flush；
 * 发送失败暂存 storage('track_pending') 下次启动补发；单次 flush ≤20 条。
 *
 * 口径说明：
 * - view：页面 onShow（同一路由 1500ms 内去重）
 * - dwell：页面 onHide/onUnload，dwell_ms = 停留时长
 * - share：onShareAppMessage/onShareTimeline 被调用（只能记「发起分享」，无法获知是否成功）
 * - launch：wx.onAppShow（「打开 App」口径）
 *
 * Mock 模式（globalData.mockMode === true）不上报。
 * 直接调 wx.cloud.callFunction，不走 utils/cloud.js 的 call() —— 埋点必须静默失败。
 */

// ============ module 映射表（与 developer 云函数/spec 5.1 共用约定）============
var MODULE_PREFIXES = [
  ['task-square', 'task'],
  ['task-detail', 'task'],
  ['task-complete', 'task'],
  ['task-certify', 'task'],
  ['task-mine', 'task'],
  ['task-create', 'taskCreate'],
  ['growth-report', 'growth'],
  ['growth', 'growth'],
  ['heatmap', 'growth'],
  ['signin', 'signin'],
  ['achievement-detail', 'achievements'],
  ['achievement-catalog', 'achievements'],
  ['achievements', 'achievements'],
  ['profile-edit', 'profile'],
  ['profile', 'profile'],
  ['points-history', 'profile'],
  ['ranking', 'profile'],
  ['notification', 'profile']
]

function moduleOf (route) {
  if (!route) return 'other'
  for (var i = 0; i < MODULE_PREFIXES.length; i++) {
    if (route.indexOf(MODULE_PREFIXES[i][0]) !== -1) return MODULE_PREFIXES[i][1]
  }
  return 'other'
}

// ============ 缓冲与发送 ============
var BUFFER_FLUSH_SIZE = 10
var FLUSH_DEBOUNCE_MS = 5000
var FLUSH_SLICE_SIZE = 20
var PENDING_KEY = 'track_pending'
var VIEW_DEDUP_MS = 1500

var buffer = []
var flushTimer = null
var lastViewRoute = ''
var lastViewTime = 0

function isMockMode () {
  try {
    var app = getApp({ allowDefault: true })
    return !!(app && app.globalData && app.globalData.mockMode)
  } catch (e) {
    return false
  }
}

function pushEvent (e) {
  try {
    if (isMockMode()) return
    e.ts = Date.now()
    buffer.push(e)
    if (buffer.length >= BUFFER_FLUSH_SIZE) {
      flush()
    } else {
      scheduleFlush()
    }
  } catch (err) { /* 静默 */ }
}

function scheduleFlush () {
  if (flushTimer) return
  flushTimer = setTimeout(function () {
    flushTimer = null
    flush()
  }, FLUSH_DEBOUNCE_MS)
}

function flush () {
  try {
    if (flushTimer) {
      clearTimeout(flushTimer)
      flushTimer = null
    }
    if (!buffer.length) return
    if (isMockMode()) {
      buffer = []
      return
    }
    if (!wx.cloud || !wx.cloud.callFunction) return // 云开发未初始化则保留待下次

    var events = buffer.slice(0, FLUSH_SLICE_SIZE)
    buffer = buffer.slice(events.length)

    wx.cloud.callFunction({
      name: 'track',
      data: { action: 'report', events: events },
      success: function () { /* fire-and-forget */ },
      fail: function () {
        // 失败回存 storage，下次启动补发（上限 100 条防膨胀）
        try {
          var pending = wx.getStorageSync(PENDING_KEY) || []
          var merged = events.concat(pending).slice(0, 100)
          wx.setStorageSync(PENDING_KEY, merged)
        } catch (e) { /* 静默 */ }
      }
    })

    // 还有剩余则继续发
    if (buffer.length) scheduleFlush()
  } catch (err) { /* 静默 */ }
}

// 启动时补发上次失败的暂存
function loadPending () {
  try {
    var pending = wx.getStorageSync(PENDING_KEY)
    if (pending && pending.length) {
      wx.removeStorageSync(PENDING_KEY)
      buffer = buffer.concat(pending).slice(0, 100)
      scheduleFlush()
    }
  } catch (e) { /* 静默 */ }
}

// ============ Page 构造器 patch ============
function wrapHandler (config, name, after) {
  var original = config[name]
  config[name] = function () {
    var ret
    if (typeof original === 'function') {
      ret = original.apply(this, arguments)
    }
    try {
      after.call(this)
    } catch (e) { /* 静默 */ }
    return ret
  }
}

/**
 * 仅当页面自身已定义该 handler 时才包装。
 * 用于 onShareAppMessage / onShareTimeline —— 若无条件包装，
 * 会给所有页面凭空注入分享能力（右上角菜单出现「分享给朋友/朋友圈」），
 * 属于埋点不该产生的副作用。
 */
function wrapHandlerIfExists (config, name, after) {
  if (typeof config[name] !== 'function') return
  wrapHandler(config, name, after)
}

function patchPage () {
  var OriginalPage
  try {
    OriginalPage = typeof Page !== 'undefined' ? Page : null
  } catch (e) {
    OriginalPage = null
  }
  if (!OriginalPage) return

  var PatchedPage = function (config) {
    config = config || {}

    wrapHandler(config, 'onShow', function () {
      var route = this.route || ''
      var now = Date.now()
      // 同一路由 1500ms 内重复 onShow 去重（防抖双击 / tab 抖动）
      if (route === lastViewRoute && now - lastViewTime < VIEW_DEDUP_MS) return
      lastViewRoute = route
      lastViewTime = now
      this.__trackShowTime = now
      pushEvent({ event: 'view', page: route, module: moduleOf(route) })
    })

    var reportDwell = function () {
      if (this.__trackShowTime) {
        var dwell = Date.now() - this.__trackShowTime
        this.__trackShowTime = 0
        var route = this.route || ''
        pushEvent({ event: 'dwell', page: route, module: moduleOf(route), dwell_ms: dwell })
      }
    }
    wrapHandler(config, 'onHide', reportDwell)
    wrapHandler(config, 'onUnload', reportDwell)

    wrapHandlerIfExists(config, 'onShareAppMessage', function () {
      pushEvent({ event: 'share', page: this.route || '', module: 'share' })
    })
    wrapHandlerIfExists(config, 'onShareTimeline', function () {
      pushEvent({ event: 'share', page: this.route || '', module: 'share' })
    })

    return OriginalPage.call(this, config)
  }

  try {
    if (typeof globalThis !== 'undefined') {
      globalThis.Page = PatchedPage
    } else {
      /* eslint-disable-next-line no-global-assign */
      Page = PatchedPage
    }
  } catch (e) { /* 静默：patch 失败则不上报，不影响业务 */ }
}

// ============ 初始化 ============
// 【时序要求】patchPage 必须同步执行：app.js 首行 require 本模块，
// 页面文件在其后才求值，此刻替换全局 Page 构造器才能覆盖到所有页面。
// 它只做纯函数赋值，无 IO、无 wx API 调用，不会拖慢逻辑层脚本注入。
try {
  patchPage()
} catch (e) { /* 静默：patch 失败则不上报，不影响业务 */ }

// 【性能要求】其余副作用（同步 storage 读取 + App 级事件注册）一律延后到
// 首个宏任务再跑。原实现把它们放在模块顶层，会在「逻辑层脚本注入」阶段
// 同步阻塞，项目变大后容易触发 appServiceSDKScriptError: timeout；
// 且 wx.onAppShow/onAppHide 在 App() 注册前调用属于非常规时序。
setTimeout(function () {
  try {
    loadPending()

    if (typeof wx.onAppShow === 'function') {
      wx.onAppShow(function () {
        lastViewRoute = '' // 回到前台重置去重，保证 launch 后的首个 view 必上报
        pushEvent({ event: 'launch', page: 'app', module: 'other' })
      })
    }
    if (typeof wx.onAppHide === 'function') {
      wx.onAppHide(function () {
        flush()
      })
    }

    // 冷启动首次 launch：onAppShow 只在「后台→前台」触发，
    // 首次进入不会回调，这里补一次，口径与原实现一致。
    pushEvent({ event: 'launch', page: 'app', module: 'other' })
  } catch (e) { /* 静默 */ }
}, 0)

module.exports = {
  // 供页面手动补点（一般不需要）
  track: pushEvent,
  flush: flush
}
