// utils/cloud.js - 云函数调用统一封装
// 所有后端请求都通过 wx.cloud.callFunction 发送到 CloudBase 云函数
// 当 mockMode 开启时，自动走本地 Mock 数据，无需云开发环境

const { mockCall } = require('./mock-data')

/**
 * 调用云函数（或 Mock）
 * @param {string} name - 云函数名 (auth / tasks / achievements / points)
 * @param {Object} data - 传入参数，必须包含 action 字段
 * @returns {Promise<Object>} 云函数返回结果
 */
const call = (name, data = {}) => {
  const app = getApp()

  // Mock 模式：走本地数据
  if (app && app.globalData && app.globalData.mockMode) {
    return mockCall(name, data)
  }

  // 正式模式：走云函数
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name,
      data,
      success: (res) => {
        const result = res.result
        if (result && result.code === 0) {
          resolve(result.data !== undefined ? result.data : result)
        } else {
          const errMsg = (result && result.message) || '请求失败'
          wx.showToast({
            title: errMsg,
            icon: 'none',
            duration: 2500
          })
          reject(result || { code: -1, message: errMsg })
        }
      },
      fail: (err) => {
        console.error(`[cloud] ${name} error:`, err)
        wx.showToast({
          title: '网络错误，请重试',
          icon: 'none'
        })
        reject({ code: -1, message: '网络错误', detail: err })
      }
    })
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
const requestSubscribeMessage = (tmplIds = []) => {
  if (!tmplIds.length) return Promise.resolve({})
  return new Promise((resolve, reject) => {
    wx.requestSubscribeMessage({
      tmplIds,
      success: resolve,
      fail: (err) => {
        console.error('[requestSubscribeMessage] error:', err)
        resolve(err)
      }
    })
  })
}

module.exports = { call, uploadFile, batch, requestSubscribeMessage }
