// pages/profile-edit/profile-edit.js - 编辑个人资料（昵称 + 头像）
const { checkLogin, getCurrentUser, setProfile } = require('../../utils/auth')
const { uploadFile } = require('../../utils/cloud')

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
  },

  chooseAvatar() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const tempPath = res.tempFiles[0].tempFilePath
        // 先展示本地预览，随后异步上传
        this.setData({ avatarUrl: tempPath })
        this.uploadAvatar(tempPath)
      }
    })
  },

  async uploadAvatar(filePath) {
    try {
      wx.showLoading({ title: '上传头像...' })
      const ext = filePath.split('.').pop() || 'png'
      const user = getCurrentUser()
      const cloudPath = `avatars/${user.userId}/${Date.now()}.${ext}`
      const { fileID } = await uploadFile(cloudPath, filePath)
      wx.hideLoading()
      this.setData({ avatarFileID: fileID })
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: '头像上传失败', icon: 'none' })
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
