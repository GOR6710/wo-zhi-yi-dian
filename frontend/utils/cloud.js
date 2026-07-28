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

  const { retry = true, maxRetries = 1 } = options

  return new Promise((resolve, reject) => {
    let retryCount = 0

    const doCall = () => {
      wx.cloud.callFunction({
        name,
        data,
        success: (res) => {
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
// 微信 wx.requestSubscribeMessage 单次最多 3 个模板 ID，超过会被忽略/报错。
// 这里自动按 3 个一组分片顺序请求，合并结果，调用方无需关心数量。
const requestSubscribeMessage = (tmplIds = []) => {
  const ids = tmplIds.filter(Boolean)
  if (!ids.length) return Promise.resolve([])
  const chunks = []
  for (let i = 0; i < ids.length; i += 3) chunks.push(ids.slice(i, i + 3))
  return chunks.reduce((p, chunk) => p.then((results) =>
    new Promise((resolve) => {
      wx.requestSubscribeMessage({
        tmplIds: chunk,
        success: (res) => resolve([...results, res]),
        fail: (err) => {
          console.error('[requestSubscribeMessage] error:', err)
          resolve([...results, err])
        }
      })
    })
  ), Promise.resolve([]))
}

module.exports = { call, uploadFile, batch, requestSubscribeMessage }
