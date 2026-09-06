// utils/orgCert.js - 企业认证补件（营业执照上传）公共入口
//
// 使用场景（两处共用同一段逻辑，避免重复实现）：
//   1. 任务广场 onShow 的试用提醒弹窗 →「去认证」
//   2. 通知中心点击带 action:'org_cert' 的提醒 → 直接拉起认证
//
// 流程：选图 → 压缩 → 上传云存储 licenses/{userKey}/{ts}.{ext} → auth.submitOrgLicense
const { getCurrentUser, submitOrgLicense } = require('./auth')
const { uploadFile, extractSafeExt, compressImageIfNeeded, detectAndShowPrivacyDeclare, showPermissionGuide } = require('./cloud')

// 模块级并发锁：网络慢时用户连点会重复开 chooseMedia
let _uploading = false

/**
 * 拉起营业执照上传并提交认证
 * @param {Object} opts
 * @param {string} [opts.orgId] 指定企业 ID，默认取当前登录用户的 orgId
 * @param {Function} [opts.onSuccess] 成功回调，收到 { certStatus }
 * @param {Function} [opts.onFail] 失败回调，收到 Error
 * @returns {void}
 */
function uploadLicense(opts = {}) {
  if (_uploading) return
  const user = getCurrentUser() || {}
  const orgId = opts.orgId || user.orgId
  if (!orgId) {
    wx.showToast({ title: '当前未加入公司', icon: 'none' })
    return
  }

  wx.chooseMedia({
    count: 1,
    mediaType: ['image'],
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success: (res) => {
      const file = res.tempFiles && res.tempFiles[0]
      if (!file) return
      _uploading = true
      wx.showLoading({ title: '上传中…', mask: true })
      Promise.resolve()
        .then(async () => {
          const ext = extractSafeExt(file.tempFilePath, ['jpg', 'jpeg', 'png', 'webp'], 'jpg')
          const finalPath = await compressImageIfNeeded(file.tempFilePath, file.size || 0)
          const userKey = user.userId || user._id || 'guest'
          const { fileID } = await uploadFile(`licenses/${userKey}/${Date.now()}.${ext}`, finalPath, { fileLabel: '营业执照' })
          // call() 已解包，成功返回 { certStatus }；非 0 会直接 reject 走 catch
          return await submitOrgLicense(orgId, fileID)
        })
        .then((result) => {
          wx.hideLoading()
          const verified = result && result.certStatus === 'verified'
          wx.showToast({
            title: verified ? '✅ 企业认证完成' : '认证材料已提交，审核中',
            icon: 'none',
            duration: 2500
          })
          if (typeof opts.onSuccess === 'function') opts.onSuccess(result || {})
        })
        .catch((err) => {
          wx.hideLoading()
          console.error('[orgCert.uploadLicense]', err)
          const msg = (err && err.message) || '提交失败，请重试'
          wx.showToast({ title: msg, icon: 'none', duration: 2500 })
          if (typeof opts.onFail === 'function') opts.onFail(err)
        })
        .finally(() => { _uploading = false })
    },
    fail: (err) => {
      if (detectAndShowPrivacyDeclare(err, 'chooseMedia')) return
      // 用户主动取消不提示；相册权限被拒则引导去设置页
      if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) return
      if (err && err.errMsg && (err.errMsg.indexOf('authorize') >= 0 || err.errMsg.indexOf('deny') >= 0)) {
        showPermissionGuide({ type: 'album' })
        return
      }
      wx.showToast({ title: '未选择图片', icon: 'none' })
    }
  })
}

/**
 * 渲染一条试用提醒：优先用后端下发的 title/content（后端按剩余天数生成文案），
 * 前端只负责兜底与按钮。
 * @param {Object} notice checkOrgTrial 返回的 notice
 * @param {Function} onSuccess 认证提交成功的回调，收到 { certStatus }
 */
function showTrialNoticeModal(notice, onSuccess) {
  const n = notice || {}
  if (n.type === 'expired') {
    wx.showModal({
      title: n.title || '⏰ 试用期已结束',
      content: n.content || '公司试用期已结束，公司与部门信息已移除。可重新加入公司或创建公司。',
      confirmText: '我知道了',
      showCancel: false
    })
    return
  }
  wx.showModal({
    title: n.title || '🔔 认证提醒',
    content: n.content || '上传营业执照完成认证，即可永久保留公司与部门信息。',
    confirmText: '去认证',
    cancelText: '今日不再提醒',
    success: (res) => {
      if (!res.confirm) return
      uploadLicense({ orgId: n.orgId, onSuccess })
    }
  })
}

module.exports = {
  uploadLicense,
  showTrialNoticeModal
}
