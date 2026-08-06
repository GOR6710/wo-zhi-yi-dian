// utils/cloud.js - 云函数调用统一封装
// 所有后端请求都通过 wx.cloud.callFunction 发送到 CloudBase 云函数
// 当 mockMode 开启时，自动走本地 Mock 数据，无需云开发环境

const { mockCall } = require('./mock-data')

/**
 * 调用云函数（或 Mock）
 * @param {string} name - 云函数名 (auth / tasks / achievements / points)
 * @param {Object} data - 传入参数，必须包含 action 字段
 * @param {Object} options - 可选配置 { retry: 是否重试(默认true), maxRetries: 最大重试次数(默认1) }
 * @returns {Promise<Object>} 云函数返回结果
 */
const call = (name, data = {}, options = {}) => {
  const app = getApp()

  // Mock 模式：走本地数据
  if (app && app.globalData && app.globalData.mockMode) {
    return mockCall(name, data)
  }

  const { retry = true, maxRetries = 1, timeout = 30000 } = options

  return new Promise((resolve, reject) => {
    let retryCount = 0
    let timeoutTimer = null

    const doCall = () => {
      // 清除之前的超时定时器
      if (timeoutTimer) {
        clearTimeout(timeoutTimer)
        timeoutTimer = null
      }

      // 设置超时定时器
      timeoutTimer = setTimeout(() => {
        console.error(`[cloud] ${name} timeout`)
        if (retry && retryCount < maxRetries) {
          retryCount++
          console.log(`[cloud] ${name} 超时重试第${retryCount}次...`)
          doCall()
        } else {
          reject({ code: -1, message: '请求超时，请重试', detail: { errMsg: 'timeout' } })
        }
      }, timeout)

      wx.cloud.callFunction({
        name,
        data,
        success: (res) => {
          clearTimeout(timeoutTimer)
          const result = res.result
          if (result && result.code === 0) {
            resolve(result.data !== undefined ? result.data : result)
          } else {
            const errMsg = (result && result.message) || '请求失败'
            // 业务错误不重试
            reject(result || { code: -1, message: errMsg })
          }
        },
        fail: (err) => {
          clearTimeout(timeoutTimer)
          console.error(`[cloud] ${name} error:`, err)
          // 超时/网络错误重试一次（应对冷启动）
          if (retry && retryCount < maxRetries) {
            retryCount++
            console.log(`[cloud] ${name} 重试第${retryCount}次...`)
            setTimeout(doCall, 1000)
          } else {
            reject({ code: -1, message: '网络错误，请重试', detail: err })
          }
        }
      })
    }

    doCall()
  })
}

/**
 * 上传文件到云存储（Mock 模式下返回本地路径）
 */
const uploadFile = (cloudPath, filePath) => {
  const app = getApp()

  if (app && app.globalData && app.globalData.mockMode) {
    // Mock 模式：直接返回本地路径作为 fileID
    return Promise.resolve({ fileID: filePath, statusCode: 200 })
  }

  return new Promise((resolve, reject) => {
    wx.cloud.uploadFile({
      cloudPath,
      filePath,
      success: (res) => resolve(res),
      fail: (err) => reject(err)
    })
  })
}

/**
 * 批量调用工具
 */
const batch = async (calls) => {
  const results = await Promise.allSettled(calls)
  return results.map(r => {
    if (r.status === 'fulfilled') return { success: true, data: r.value }
    return { success: false, error: r.reason }
  })
}

/**
 * 请求订阅消息授权
 * @param {string[]} tmplIds - 模板 ID 数组
 * @returns {Promise<Object>} wx.requestSubscribeMessage 结果
 */
// 微信 wx.requestSubscribeMessage 限制：
// ① 单次最多 3 个模板 ID；② 必须在用户点击手势的【同步栈】里调用，
//    绝不能被 Promise.then / setTimeout 等异步包裹（否则报
//    "can only be invoked by user TAP gesture"）。
// 因此第一组（≤3）同步发起；若超过 3 个，剩余分片只能异步补发（可能失败，静默处理）。
// 返回 { granted: boolean, result: Object } —— granted 表示用户至少接受 1 个模板。

// ── 跨登录周期的「已授权」持久化标记 ──
// 只要用户曾经成功授权过任意订阅模板，就不再在登录时重复弹窗提醒。
const NOTIFY_GRANTED_KEY = 'notification_granted'

const isNotificationGranted = () => {
  try {
    return !!wx.getStorageSync(NOTIFY_GRANTED_KEY)
  } catch (e) {
    return false
  }
}

const markNotificationGranted = () => {
  try {
    wx.setStorageSync(NOTIFY_GRANTED_KEY, true)
  } catch (e) {}
}

const requestSubscribeMessage = (tmplIds = []) => {
  // 去重：部分模板 ID 复用（如 CLAIMED/SUBMITTED 同 ID），避免重复传同一 ID
  const ids = [...new Set(tmplIds.filter(Boolean))]
  if (!ids.length) return Promise.resolve({ granted: false, result: {} })

  return new Promise((resolve) => {
    const first = ids.slice(0, 3)
    const rest = ids.slice(3)
    const merged = {}

    const finish = () => {
      const granted = Object.values(merged).some(v => v === 'accept')
      if (granted) markNotificationGranted()
      resolve({ granted, result: merged })
    }

    const handleRest = () => {
      if (!rest.length) return finish()
      // 剩余分片无法保证在手势栈中，fail 静默，不阻断流程
      setTimeout(() => {
        wx.requestSubscribeMessage({
          tmplIds: rest,
          success: (r) => Object.assign(merged, r),
          fail: (e) => console.warn('[requestSubscribeMessage] 后续分片未授权（非致命）:', e),
          complete: () => finish()
        })
      }, 0)
    }

    // 同步调用：必须在 bindtap 等用户手势的同步栈里执行
    wx.requestSubscribeMessage({
      tmplIds: first,
      success: (res) => { Object.assign(merged, res); handleRest() },
      fail: (err) => {
        console.error('[requestSubscribeMessage] error:', err)
        handleRest()
      }
    })
  })
}

module.exports = { call, uploadFile, batch, requestSubscribeMessage, isNotificationGranted, markNotificationGranted }
