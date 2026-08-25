// pages/pvp-detail/pvp-detail.js - 对战详情（接受/提交/裁判/结算）
const { checkLogin } = require('../../utils/auth')
const { pvpApi } = require('../../services/api')
const { uploadFile, extractSafeExt, compressImageIfNeeded, detectAndShowPrivacyDeclare } = require('../../utils/cloud')

Page({
  data: {
    battleId: '',
    battle: null,
    loading: true,
    // 提交表单
    showSubmit: false,
    submitContent: '',
    submitImages: [],
    submitting: false
  },

  onLoad(options) {
    if (!checkLogin()) {
      wx.navigateBack()
      return
    }
    this.setData({ battleId: options.id || '' })
    this.loadBattle()
  },

  onShow() {
    if (this.data.battleId) this.loadBattle(true)
  },

  async loadBattle(silent) {
    if (!silent) this.setData({ loading: true })
    try {
      const b = await pvpApi.getBattle(this.data.battleId)
      this.setData({ battle: b, loading: false })
    } catch (err) {
      console.error('[pvp-detail] loadBattle error:', err)
      this.setData({ loading: false })
      wx.showToast({ title: '加载失败', icon: 'none' })
    }
  },

  // 接受 / 拒绝
  async onAccept() {
    wx.showLoading({ title: '处理中...' })
    try {
      await pvpApi.accept(this.data.battleId)
      wx.hideLoading()
      wx.showToast({ title: '已接受，开始冲刺！', icon: 'success' })
      this.loadBattle()
    } catch (err) {
      wx.hideLoading()
      this.handleErr(err)
    }
  },

  async onDecline() {
    const res = await wx.showModal({ title: '拒绝对战', content: '确定拒绝这场对战吗？' })
    if (!res.confirm) return
    wx.showLoading({ title: '处理中...' })
    try {
      await pvpApi.decline(this.data.battleId)
      wx.hideLoading()
      wx.showToast({ title: '已拒绝', icon: 'success' })
      this.loadBattle()
    } catch (err) {
      wx.hideLoading()
      this.handleErr(err)
    }
  },

  async onCancel() {
    const res = await wx.showModal({ title: '取消对战', content: '对方尚未接受，确定取消吗？' })
    if (!res.confirm) return
    wx.showLoading({ title: '处理中...' })
    try {
      await pvpApi.cancel(this.data.battleId)
      wx.hideLoading()
      wx.showToast({ title: '已取消', icon: 'success' })
      this.loadBattle()
    } catch (err) {
      wx.hideLoading()
      this.handleErr(err)
    }
  },

  // 提交凭证
  openSubmit() {
    this.setData({ showSubmit: true, submitContent: '', submitImages: [] })
  },
  closeSubmit() {
    this.setData({ showSubmit: false })
  },
  onContentInput(e) {
    this.setData({ submitContent: e.detail.value })
    // 受控 input 须 return 值，否则部分安卓机型中文输入法组合被打断（吞字）
    return e.detail.value
  },
  async onChooseImage() {
    const remaining = 3 - this.data.submitImages.length
    if (remaining <= 0) return
    // sizeType: ['compressed'] —— 安卓/鸿蒙默认返回原图（单张 5-12MB），弱网必超时
    // V1.2 改造：await 模式下 try/catch 识别 errno 112（后台未声明接口）
    let tempFiles = []
    try {
      const res = await wx.chooseMedia({
        count: remaining,
        mediaType: ['image'],
        sizeType: ['compressed']
      })
      tempFiles = (res && res.tempFiles) || []
    } catch (err) {
      // 优先检测 errno 112：后台未声明 chooseMedia 接口
      detectAndShowPrivacyDeclare(err, 'chooseMedia')
      return
    }
    if (!tempFiles || tempFiles.length === 0) return

    let finished = 0
    const total = tempFiles.length
    const updateTip = () => wx.showLoading({ title: `上传图片 ${finished}/${total}`, mask: true })
    updateTip()

    try {
      // 并发上传 + 大图二次压缩 + 安全扩展名（部分机型临时路径无扩展名，
      // 直接 split('.') 会把整段路径拼进 cloudPath 导致上传必然失败）
      const uploaded = await Promise.all(tempFiles.map(async (f) => {
        const path = f.tempFilePath
        const ext = extractSafeExt(path, ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic'], 'jpg')
        const finalPath = await compressImageIfNeeded(path, f.size || 0)
        const cloudPath = `pvp/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`
        const r = await uploadFile(cloudPath, finalPath, { fileLabel: '图片' })
        finished++
        updateTip()
        return r.fileID
      }))
      this.setData({ submitImages: [...this.data.submitImages, ...uploaded] })
      wx.hideLoading()
    } catch (err) {
      wx.hideLoading()
      console.error('[pvp-detail] upload error:', err)
      // 展示具体原因（超时/过大/网络），不再是笼统的「上传失败」
      const msg = (err && err.message) || '图片上传失败，请重试'
      wx.showToast({ title: msg, icon: 'none', duration: 2500 })
    }
  },
  removeImage(e) {
    const idx = e.currentTarget.dataset.idx
    const imgs = this.data.submitImages.slice()
    imgs.splice(idx, 1)
    this.setData({ submitImages: imgs })
  },
  async onSubmitProof() {
    if (this.data.submitting) return
    if (!this.data.submitContent.trim()) {
      wx.showToast({ title: '请填写完成说明', icon: 'none' })
      return
    }
    this.setData({ submitting: true })
    wx.showLoading({ title: '提交中...' })
    try {
      await pvpApi.submit(this.data.battleId, this.data.submitContent, this.data.submitImages)
      wx.hideLoading()
      this.setData({ showSubmit: false, submitting: false })
      wx.showToast({ title: '提交成功', icon: 'success' })
      this.loadBattle()
    } catch (err) {
      wx.hideLoading()
      this.setData({ submitting: false })
      this.handleErr(err)
    }
  },

  // 裁判判定
  async onCertify(e) {
    const winnerSide = e.currentTarget.dataset.side
    const label = winnerSide === 'draw' ? '平局' : (winnerSide === 'challenger' ? '挑战者获胜' : '对手获胜')
    const res = await wx.showModal({ title: '判定结果', content: `确认判定为：${label}？` })
    if (!res.confirm) return
    wx.showLoading({ title: '结算中...' })
    try {
      await pvpApi.certify(this.data.battleId, winnerSide)
      wx.hideLoading()
      wx.showToast({ title: '判定完成', icon: 'success' })
      this.loadBattle()
    } catch (err) {
      wx.hideLoading()
      this.handleErr(err)
    }
  },

  handleErr(err) {
    const msg = err && err.message ? err.message : '操作失败，请重试'
    wx.showModal({ title: '提示', content: msg, showCancel: false })
  },

  onShareAppMessage() {
    return {
      title: '来跟我来一场任务竞速对战！',
      path: `/pkg-pvp/pvp-detail/pvp-detail?id=${this.data.battleId}`
    }
  }
})
