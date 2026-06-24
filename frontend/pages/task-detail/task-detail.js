const { checkLogin, getCurrentUser } = require('../../utils/auth')
const { taskApi } = require('../../services/api')

Page({
  data: {
    taskId: '',
    task: null,
    loading: true,
    stars: '',
    statusInfo: {},
    deadlineText: '',
    // 权限控制
    showActions: false,
    canClaim: false,
    canSubmit: false,
    canUnclaim: false,
    canCertify: false
  },

  onLoad(options) {
    if (!checkLogin()) return
    this.setData({ taskId: options.id })
    this.loadTask()
  },

  async loadTask() {
    this.setData({ loading: true })
    try {
      const task = await taskApi.getDetail(this.data.taskId)
      this.updateTaskDisplay(task)
      this.checkPermissions(task)
      this.setData({ task, loading: false })
    } catch (err) {
      console.error('[loadTask] error:', err)
      this.setData({ loading: false })
    }
  },

  updateTaskDisplay(task) {
    const STATUS_MAP = {
      open: { label: '开放认领', tagClass: 'tag-open' },
      in_progress: { label: '进行中', tagClass: 'tag-progress' },
      pending: { label: '待认证', tagClass: 'tag-pending' },
      completed: { label: '已完成', tagClass: 'tag-completed' },
      cancelled: { label: '已取消', tagClass: '' }
    }

    const stars = '\u2605'.repeat(task.starLevel || 0) + '\u2606'.repeat(5 - (task.starLevel || 0))
    const statusInfo = STATUS_MAP[task.status] || { label: task.status, tagClass: '' }

    let deadlineText = ''
    if (task.deadline) {
      const d = new Date(task.deadline)
      if (!isNaN(d.getTime())) {
        deadlineText = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      }
    }

    this.setData({ stars, statusInfo, deadlineText })
  },

  checkPermissions(task) {
    const user = getCurrentUser()
    const isPublisher = task.publisherId === user.userId
    const isClaimer = task.claimerId === user.userId

    let canClaim = false, canSubmit = false, canUnclaim = false, canCertify = false

    if (task.status === 'open' && !isPublisher) {
      canClaim = true
    }
    if (task.status === 'in_progress' && isClaimer) {
      canSubmit = true
      canUnclaim = true
    }
    if (task.status === 'pending' && isPublisher) {
      canCertify = true
    }

    this.setData({
      showActions: canClaim || canSubmit || canUnclaim || canCertify,
      canClaim, canSubmit, canUnclaim, canCertify
    })
  },

  async handleClaim() {
    wx.showModal({
      title: '确认认领',
      content: '认领后请在截止时间内完成并提交凭证',
      success: async (res) => {
        if (!res.confirm) return
        try {
          wx.showLoading({ title: '认领中...' })
          await taskApi.claim(this.data.taskId)
          wx.hideLoading()
          wx.showToast({ title: '认领成功', icon: 'success' })
          this.loadTask()
        } catch (err) {
          wx.hideLoading()
        }
      }
    })
  },

  async handleUnclaim() {
    wx.showModal({
      title: '取消认领',
      content: '取消后任务将重新开放给其他人认领',
      success: async (res) => {
        if (!res.confirm) return
        try {
          wx.showLoading({ title: '处理中...' })
          await taskApi.unclaim(this.data.taskId)
          wx.hideLoading()
          wx.showToast({ title: '已取消认领', icon: 'success' })
          this.loadTask()
        } catch (err) {
          wx.hideLoading()
        }
      }
    })
  },

  goSubmit() {
    wx.navigateTo({ url: `/pages/task-submit/task-submit?id=${this.data.taskId}` })
  },

  goCertify() {
    wx.navigateTo({ url: `/pages/task-certify/task-certify?mode=certify&id=${this.data.taskId}` })
  },

  previewImage(e) {
    const url = e.currentTarget.dataset.url
    wx.previewImage({
      current: url,
      urls: this.data.task.submission.images
    })
  },

  onPullDownRefresh() {
    this.loadTask().then(() => wx.stopPullDownRefresh())
  }
})
