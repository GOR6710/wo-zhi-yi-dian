const { checkLogin, requireLogin } = require('../../utils/auth')
const { taskApi, achievementApi } = require('../../services/api')

Page({
  data: {
    mode: 'list',      // 'list' 或 'certify'
    taskId: '',
    task: null,
    pendingTasks: [],
    loading: true,
    score: 5,
    comment: '',
    submitting: false,
    rejecting: false,
    stars: '',
    showRejectModal: false,
    rejectReason: ''
  },

  onLoad(options) {
    if (!requireLogin(() => {})) { wx.navigateBack(); return }
    const mode = options.mode || 'list'
    this.setData({ mode })

    if (mode === 'list') {
      wx.setNavigationBarTitle({ title: '待认证任务' })
      this.loadPendingList()
    } else if (mode === 'certify') {
      wx.setNavigationBarTitle({ title: '认证任务' })
      this.setData({ taskId: options.id })
      this.loadTask()
    }
  },

  onShow() {
    if (this.data.mode === 'list') {
      this.loadPendingList()
    }
  },

  async loadPendingList() {
    this.setData({ loading: true })
    try {
      const tasks = await taskApi.listPending()
      this.setData({ pendingTasks: tasks, loading: false })
    } catch (err) {
      console.error('[loadPendingList] error:', err)
      this.setData({ loading: false })
    }
  },

  onPendingTap(e) {
    const { id } = e.detail.task
    wx.navigateTo({ url: `/pages/task-certify/task-certify?mode=certify&id=${id}` })
  },

  async loadTask() {
    try {
      const task = await taskApi.getDetail(this.data.taskId)
      const stars = '\u2605'.repeat(task.starLevel || 0) + '\u2606'.repeat(5 - (task.starLevel || 0))
      this.setData({ task, stars })
    } catch (err) {
      console.error('[loadTask] error:', err)
    }
  },

  onScoreChange(e) {
    this.setData({ score: e.detail.value })
  },

  onCommentInput(e) {
    this.setData({ comment: e.detail.value })
    // 受控 input 须 return 值，否则部分安卓机型中文输入法组合被打断（吞字）
    return e.detail.value
  },

  previewImage(e) {
    const url = e.currentTarget.dataset.url
    wx.previewImage({
      current: url,
      urls: this.data.task.submission.images
    })
  },

  async handleCertify() {
    if (!this.data.comment.trim()) {
      return wx.showToast({ title: '请填写评语', icon: 'none' })
    }

    this.setData({ submitting: true })
    try {
      await achievementApi.certify(this.data.taskId, this.data.score, this.data.comment)
      wx.showToast({ title: '认证成功', icon: 'success' })
      setTimeout(() => wx.navigateBack(), 1500)
    } catch (err) {
      console.error('[handleCertify] error:', err)
    } finally {
      this.setData({ submitting: false })
    }
  },

  openRejectModal() {
    this.setData({ showRejectModal: true, rejectReason: '' })
  },

  closeRejectModal() {
    this.setData({ showRejectModal: false })
  },

  stopModalClose() {
    // 阻止冒泡关闭弹窗
  },

  onRejectReasonInput(e) {
    this.setData({ rejectReason: e.detail.value })
    return e.detail.value
  },

  handleReject() {
    this.openRejectModal()
  },

  async confirmReject() {
    const reason = this.data.rejectReason.trim()
    if (!reason) {
      return wx.showToast({ title: '请填写驳回原因', icon: 'none' })
    }
    if (reason.length < 10 || reason.length > 200) {
      return wx.showToast({ title: '驳回原因需在10-200字之间', icon: 'none' })
    }

    this.setData({ rejecting: true })
    try {
      await achievementApi.reject(this.data.taskId, reason)
      wx.showToast({ title: '驳回成功', icon: 'success' })
      this.closeRejectModal()
      setTimeout(() => wx.navigateBack(), 1500)
    } catch (err) {
      console.error('[confirmReject] error:', err)
    } finally {
      this.setData({ rejecting: false })
    }
  }
})
