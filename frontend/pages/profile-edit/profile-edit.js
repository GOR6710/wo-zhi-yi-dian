// pages/profile-edit/profile-edit.js - 编辑个人资料（昵称 + 头像）
const { checkLogin, getCurrentUser, setProfile } = require('../../utils/auth')
const { uploadFile, extractSafeExt, compressImageIfNeeded, showPermissionGuide, detectAndShowPrivacyDeclare } = require('../../utils/cloud')

Page({
  data: {
    nickname: '',
    avatarUrl: '',       // 用于页面展示（本地临时路径或云端 fileID）
    avatarFileID: '',    // 已上传的云端 fileID
    isGuest: true,
    saving: false
  },

  onLoad() {
    if (!checkLogin()) {
      wx.showToast({ title: '请先登录', icon: 'none' })
      setTimeout(() => wx.navigateBack(), 1200)
      return
    }
    const user = getCurrentUser() || {}
    this.setData({
      isGuest: false,
      nickname: user.nickname || '',
      avatarUrl: user.avatar || '',
      avatarFileID: user.avatar || ''
    })
  },

  onNicknameInput(e) {
    this.setData({ nickname: e.detail.value })
    // 受控 input 须 return 值，否则部分安卓机型中文输入法组合被打断（吞字）
    return e.detail.value
  },

  chooseAvatar() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      // 强制压缩：安卓/鸿蒙默认返回原图，头像场景完全不需要
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const file = res.tempFiles[0]
        const tempPath = file.tempFilePath
        // 先展示本地预览，随后异步上传
        this.setData({ avatarUrl: tempPath })
        this.uploadAvatar(tempPath, file.size || 0)
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || ''
        if (msg.indexOf('cancel') > -1) return
        console.error('[chooseAvatar] error:', err)
        // 优先识别 errno 112（后台隐私指引未声明 chooseMedia 接口）
        if (detectAndShowPrivacyDeclare(err, 'chooseMedia')) return
        if (msg.indexOf('auth') > -1 || msg.indexOf('permission') > -1 || msg.indexOf('deny') > -1) {
          // 相册权限被拒：分步骤引导 + 一键跳设置
          showPermissionGuide({ type: 'album' })
        } else {
          wx.showToast({ title: '选择图片失败，请重试', icon: 'none' })
        }
      }
    })
  },

  async uploadAvatar(filePath, fileSize) {
    const prevAvatar = this.data.avatarFileID
    try {
      wx.showLoading({ title: '上传头像...', mask: true })
      // 安全扩展名：部分机型临时路径无扩展名，直接 split('.') 会把整段路径
      // 拼进 cloudPath（含 : / 等非法字符）导致上传必然失败
      const ext = extractSafeExt(filePath, ['jpg', 'jpeg', 'png', 'gif', 'webp'], 'jpg')
      const finalPath = await compressImageIfNeeded(filePath, fileSize || 0)
      const user = getCurrentUser()
      const cloudPath = `avatars/${user.userId}/${Date.now()}.${ext}`
      const { fileID } = await uploadFile(cloudPath, finalPath, { fileLabel: '头像' })
      wx.hideLoading()
      this.setData({ avatarFileID: fileID })
    } catch (err) {
      wx.hideLoading()
      // 失败时回退预览到旧头像，避免「看着换好了其实没传上」
      this.setData({ avatarUrl: prevAvatar })
      const msg = (err && err.message) || '头像上传失败'
      wx.showToast({ title: msg, icon: 'none', duration: 2500 })
      console.error('[uploadAvatar] error:', err)
    }
  },

  async handleSave() {
    const nickname = (this.data.nickname || '').trim()
    if (!nickname) {
      wx.showToast({ title: '昵称不能为空', icon: 'none' })
      return
    }
    if (this.data.saving) return
    this.setData({ saving: true })

    try {
      wx.showLoading({ title: '保存中...' })
      const origUser = getCurrentUser() || {}
      const nicknameChanged = nickname !== (origUser.nickname || '')
      const avatarChanged = this.data.avatarFileID && this.data.avatarFileID !== (origUser.avatar || '')

      // 只提交变化的字段
      await setProfile(
        nicknameChanged ? nickname : null,
        avatarChanged ? this.data.avatarFileID : null
      )
      wx.hideLoading()
      wx.showToast({ title: '保存成功', icon: 'success' })
      setTimeout(() => wx.navigateBack(), 800)
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: '保存失败，请重试', icon: 'none' })
      console.error('[handleSave] error:', err)
    } finally {
      this.setData({ saving: false })
    }
  }
})
