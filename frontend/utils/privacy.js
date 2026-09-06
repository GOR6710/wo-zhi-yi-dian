// utils/privacy.js
// ============================================================
// 微信小程序《用户隐私保护指引》统一处理工具
// ============================================================
// 背景：
//   getPhoneNumber / chooseMedia / saveImageToPhotosAlbum 等都属于「隐私接口」，
//   用户必须先同意《用户隐私保护指引》才能调用，否则微信直接返回失败：
//     - errno 112：「api scope is not declared in the privacy agreement」
//                 未在 MP 后台声明该隐私类型，或用户还没同步过同意状态
//     - errno 104：「privacy permission is not authorized or buttonId is wrong」
//                 微信要求 resolve({ buttonId: <同意按钮的真实 id>, event: 'agree' })，
//                 若传入的 buttonId 在页面上找不到对应按钮，就会报这个错
//
// 本模块把「错误判断 + 主动弹窗 + resolve 约定」收敛到一处，页面只管调用，
// 避免各页面各自复制一套判断逻辑导致 buttonId 不一致引发 errno 104。

/**
 * 隐私弹窗组件里「同意并继续」按钮的 id
 * ⚠️ 必须与 components/privacy-popup/privacy-popup.wxml 中按钮的 id 完全一致，
 *    否则微信 resolve 时找不到按钮 → errno 104（授权手机号必然失败）
 */
const AGREE_BUTTON_ID = 'agree-btn'

/**
 * 取当前页面/组件实例上的隐私弹窗实例
 * @param {Object} scope - 页面 this 或组件 this（需支持 selectComponent）
 * @returns {Object|null} 弹窗实例，找不到返回 null
 */
function getPopup(scope) {
  if (!scope || typeof scope.selectComponent !== 'function') return null
  let popup = null
  try {
    popup = scope.selectComponent('#privacy-popup')
  } catch (e) {
    popup = null
  }
  if (!popup || typeof popup.ask !== 'function') return null
  return popup
}

/**
 * 判断一次微信接口回调是否属于「隐私协议」类错误
 * @param {Object} detail - 微信回调的 e.detail
 * @returns {boolean}
 */
function isPrivacyError(detail) {
  const d = detail || {}
  const errMsg = d.errMsg || ''
  // 112 = 未声明/未同步；104 = 未同意或 buttonId 错误
  return d.errno === 112
    || d.errno === 104
    || errMsg.indexOf('scope is not declared') !== -1
    || errMsg.indexOf('privacy') !== -1
}

/**
 * 【主动路径】确保用户已同意隐私协议
 *
 * 设计动机：
 *   被动路径（wx.onNeedPrivacyAuthorize）会在用户点授权按钮的同一帧被打断，
 *   用户必须先去弹窗点「同意」，再回来点第二次授权按钮，体验割裂且容易卡住。
 *   主动路径在「进入授权步骤 / 打开绑定菜单」时就先查 wx.getPrivacySetting，
 *   若尚未同意就先弹指引，用户点完「同意并继续」后，
 *   再点授权按钮就能一次成功，无需两段式操作。
 *
 * @param {Object} scope - 页面/组件实例
 * @returns {Promise<boolean>} true=已同意（或本次同意成功）；false=用户拒绝/弹窗不可用
 */
function ensurePrivacyAgreed(scope) {
  return new Promise((resolve) => {
    // 低版本基础库无此接口：视为已同意，不阻塞业务（由微信侧兜底）
    if (typeof wx.getPrivacySetting !== 'function') {
      resolve(true)
      return
    }
    wx.getPrivacySetting({
      success: (res) => {
        // needAuthorization 为 true = 用户还没同步过同意状态
        if (!res || !res.needAuthorization) {
          resolve(true)
          return
        }
        const popup = getPopup(scope)
        if (!popup) {
          // 当前页面没挂 privacy-popup：交给微信官方弹窗兜底，这里不拦业务
          resolve(true)
          return
        }
        popup.ask()
          .then((agreed) => resolve(!!agreed))
          .catch(() => resolve(false))
      },
      fail: () => {
        // 查询失败一律放行，绝不能因为隐私查询异常阻断业务
        resolve(true)
      }
    })
  })
}

/**
 * 【被动兜底】直接弹隐私指引并等待用户选择
 * 用于接口已经报了 112/104，需要用户补一次同意的场景
 *
 * @param {Object} scope - 页面/组件实例
 * @returns {Promise<boolean>} true=用户点了同意；false=拒绝或弹窗不可用
 */
function askPrivacy(scope) {
  const popup = getPopup(scope)
  if (!popup) return Promise.resolve(false)
  return popup.ask()
}

module.exports = {
  AGREE_BUTTON_ID,
  getPopup,
  isPrivacyError,
  ensurePrivacyAgreed,
  askPrivacy
}
