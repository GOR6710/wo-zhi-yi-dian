// utils/cloud.js - 云函数调用统一封装
// 所有后端请求都通过 wx.cloud.callFunction 发送到 CloudBase 云函数

/**
 * 调用云函数
 * @param {string} name - 云函数名 (auth / tasks / achievements / points)
 * @param {Object} data - 传入参数，必须包含 action 字段
 * @returns {Promise<Object>} 云函数返回结果
 */
const call = (name, data = {}) => {
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name,
      data,
      success: (res) => {
        const result = res.result
        if (result && result.code === 0) {
          resolve(result.data !== undefined ? result.data : result)
        } else {
          // 业务错误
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
 * 批量调用工具
 */
const batch = async (calls) => {
  const results = await Promise.allSettled(calls)
  return results.map(r => {
    if (r.status === 'fulfilled') return { success: true, data: r.value }
    return { success: false, error: r.reason }
  })
}

module.exports = { call, batch }
