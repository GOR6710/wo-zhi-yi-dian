const { checkLogin, getCurrentUser } = require('../../utils/auth')
const { taskApi } = require('../../services/api')
const { requestSubscribeMessage } = require('../../utils/cloud')
const { TEMPLATE_REJECTED, TEMPLATE_DEADLINE } = require('../../config/notification')

Page({
  data: {
    taskId: '',
    task: null,
    loading: true,
    stars: '',
    statusInfo: {},
    deadlineText: '',
    statusText: {
      pending: '待认证',
      rejected: '已驳回',
      accepted: '已通过',
      completed: '已完成'
    },
    // 权限控制
    showActions: false,
    canClaim: false,
    canSubmit: false,
    canUnclaim: false,
    canCertify: false,
    canResubmit: false,
    canEdit: false,
    canCancel: false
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
    let canResubmit = false, canEdit = false, canCancel = false

    if (task.status === 'open' && !isPublisher) {
      canClaim = true
    }
    if (task.status === 'in_progress' && isClaimer) {
      if (task.rejectedCount > 0) {
        canResubmit = true
      } else {
        canSubmit = true
      }
      canUnclaim = true
    }
    if (task.status === 'pending' && isPublisher) {
      canCertify = true
    }
    // 领导可编辑未认领任务
    if (task.status === 'open' && isPublisher) {
      canEdit = true
    }
    // 领导可撤销未完成的任务
    if (['open', 'in_progress', 'pending'].includes(task.status) && isPublisher) {
      canCancel = true
    }

    this.setData({
      showActions: canClaim || canSubmit || canUnclaim || canCertify || canResubmit || canEdit || canCancel,
      canClaim, canSubmit, canUnclaim, canCertify, canResubmit, canEdit, canCancel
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
          // 员工认领任务时引导开启任务状态变更提醒
          requestSubscribeMessage([TEMPLATE_REJECTED, TEMPLATE_DEADLINE].filter(Boolean))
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

  goResubmit() {
    wx.navigateTo({ url: `/pages/task-submit/task-submit?id=${this.data.taskId}&resubmit=1` })
  },

  goCertify() {
    wx.navigateTo({ url: `/pages/task-certify/task-certify?mode=certify&id=${this.data.taskId}` })
  },

  goEdit() {
    wx.navigateTo({ url: `/pages/task-create/task-create?mode=edit&id=${this.data.taskId}` })
  },

  handleCancel() {
    wx.showModal({
      title: '撤销任务',
      editable: true,
      placeholderText: '请输入撤销原因（可选）',
      success: async (res) => {
        if (!res.confirm) return
        try {
          wx.showLoading({ title: '处理中...' })
          await taskApi.cancel(this.data.taskId, res.content || '')
          wx.hideLoading()
          wx.showToast({ title: '已撤销', icon: 'success' })
          this.loadTask()
        } catch (err) {
          wx.hideLoading()
        }
      }
    })
  },

  previewImage(e) {
    const url = e.currentTarget.dataset.url
    const submission = this.data.task.submission
    wx.previewImage({
      current: url,
      urls: submission ? submission.images : []
    })
  },

  previewHistoryImage(e) {
    const { index, seq } = e.currentTarget.dataset
    const history = this.data.task.submissionHistory || []
    const item = history.find(h => String(h.sequence) === String(seq))
    if (!item) return
    wx.previewImage({
      current: item.images[index],
      urls: item.images
    })
  },

  onPullDownRefresh() {
    this.loadTask().then(() => wx.stopPullDownRefresh())
  }
})
