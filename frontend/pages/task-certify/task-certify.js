const { checkLogin } = require('../../utils/auth')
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
    stars: ''
  },

  onLoad(options) {
    if (!checkLogin()) return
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
  }
})
