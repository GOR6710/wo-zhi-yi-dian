// utils/logger.js - 客户端错误日志上报（V1.1 新增）
//
// 背景：笔记发布在鸿蒙/安卓端失败但 iPhone 正常，线上完全黑盒无法定位。
// 本模块统一采集「设备型号 + 系统 + 微信版本 + 基础库版本 + 网络类型 + 错误详情」，
// 上报到 logger 云函数写入 client_logs 集合，供后续按机型/系统聚合排查。
//
// 设计约束：
//  ① 上报必须「静默失败」—— 日志本身出错绝不能影响主业务流程；
//  ② 上报是 fire-and-forget，不 await、不阻塞 UI；
//  ③ 同时写入微信官方实时日志（wx.getRealtimeLogManager），
//     即使云函数不可用也能在小程序后台看到（真机日志留存 7 天）。

let _sysInfo = null
let _realtimeLogger = null

/**
 * 采集设备与运行环境信息（结果缓存，避免重复系统调用）
 */
const getEnvInfo = () => {
  if (_sysInfo) return _sysInfo
  try {
    // getSystemInfoSync 在部分鸿蒙基础库上字段缺失，逐项兜底
    const s = wx.getSystemInfoSync() || {}
    _sysInfo = {
      brand: s.brand || '',                    // 设备品牌：华为 / 小米 / apple
      model: s.model || '',                    // 设备型号
      platform: s.platform || '',              // ios / android / ohos（鸿蒙）
      system: s.system || '',                  // 系统版本
      wxVersion: s.version || '',              // 微信版本
      SDKVersion: s.SDKVersion || '',          // 基础库版本 —— 排查兼容性的关键字段
      windowWidth: s.windowWidth || 0,
      windowHeight: s.windowHeight || 0
    }
  } catch (e) {
    _sysInfo = { brand: '', model: '', platform: 'unknown', system: '', wxVersion: '', SDKVersion: '' }
  }
  return _sysInfo
}

/**
 * 微信官方实时日志（真机可查，独立于云函数）
 */
const getRealtimeLogger = () => {
  if (_realtimeLogger !== null) return _realtimeLogger
  try {
    _realtimeLogger = (typeof wx.getRealtimeLogManager === 'function')
      ? wx.getRealtimeLogManager()
      : false
  } catch (e) {
    _realtimeLogger = false
  }
  return _realtimeLogger
}

/**
 * 获取当前网络类型（异步，失败返回 unknown）
 */
const getNetworkType = () => new Promise((resolve) => {
  try {
    wx.getNetworkType({
      success: (res) => resolve((res && res.networkType) || 'unknown'),
      fail: () => resolve('unknown')
    })
  } catch (e) {
    resolve('unknown')
  }
})

/**
 * 上报一条客户端错误日志（fire-and-forget，永不抛出）
 *
 * @param {string} scene  场景标识，如 'note_publish'
 * @param {Object} detail { step, code, message, errMsg, extra }
 */
const reportError = (scene, detail = {}) => {
  // 1) 先写微信实时日志（同步，零依赖，云函数挂了也能查）
  try {
    const rt = getRealtimeLogger()
    if (rt) {
      rt.error(`[${scene}]`, JSON.stringify({ ...detail, env: getEnvInfo() }))
    }
  } catch (e) {}

  // 2) 再异步写入云端 client_logs（失败静默）
  try {
    const app = getApp()
    // Mock 模式不上报，避免污染
    if (app && app.globalData && app.globalData.mockMode) return
    if (!wx.cloud) return

    getNetworkType().then((networkType) => {
      const payload = {
        action: 'report',
        scene,
        level: 'error',
        step: detail.step || '',
        code: detail.code || '',
        message: detail.message || '',
        errMsg: detail.errMsg || '',
        extra: detail.extra || {},
        networkType,
        env: getEnvInfo(),
        page: getCurrentPageRoute(),
        clientTime: Date.now()
      }
      wx.cloud.callFunction({
        name: 'logger',
        data: payload,
        fail: (e) => console.warn('[logger] 上报失败（已忽略）:', e && e.errMsg)
      })
    })
  } catch (e) {
    console.warn('[logger] reportError 内部异常（已忽略）:', e)
  }
}

/**
 * 当前页面路由（用于定位问题发生位置）
 */
const getCurrentPageRoute = () => {
  try {
    const pages = getCurrentPages()
    return pages.length ? pages[pages.length - 1].route : ''
  } catch (e) {
    return ''
  }
}

/**
 * 是否为鸿蒙系统（部分 API 需要差异化降级）
 * 鸿蒙 NEXT 的 platform 返回 'ohos'，旧鸿蒙（兼容安卓）返回 'android' 但 system 含 HarmonyOS
 */
const isHarmonyOS = () => {
  const env = getEnvInfo()
  const platform = (env.platform || '').toLowerCase()
  const system = (env.system || '').toLowerCase()
  return platform === 'ohos' || platform === 'harmonyos' || system.indexOf('harmony') > -1
}

const isIOS = () => (getEnvInfo().platform || '').toLowerCase() === 'ios'

module.exports = { reportError, getEnvInfo, getNetworkType, isHarmonyOS, isIOS }
