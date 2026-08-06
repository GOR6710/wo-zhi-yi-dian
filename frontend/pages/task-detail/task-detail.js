const { checkLogin, getCurrentUser, requireLogin } = require('../../utils/auth')
const { taskApi } = require('../../services/api')
const { requestSubscribeMessage } = require('../../utils/cloud')
const { TEMPLATE_REJECTED, TEMPLATE_DEADLINE, TEMPLATE_SUBMITTED, TEMPLATE_CHECKIN_SUBMITTED, TEMPLATE_CHECKIN_APPROVED, TEMPLATE_CHECKIN_REJECTED } = require('../../config/notification')

Page({
  data: {
    taskId: '',
    task: null,
    loading: true,
    isGuest: true,
    stars: '',
    statusInfo: {},
    deadlineText: '',
    statusText: {
      pending: '待认证',
      rejected: '已驳回',
      accepted: '已通过',
      completed: '已完成'
    },
    // 打卡任务相关
    checkinRecords: [],
    showCheckinForm: false,
    checkinContent: '',
    checkinImages: [],
    // 权限控制
    showActions: false,
    canClaim: false,
    canSubmit: false,
    canUnclaim: false,
    canCertify: false,
    canResubmit: false,
    canEdit: false,
    canCancel: false,
    canCheckin: false,
    canReviewCheckin: false
  },

  onLoad(options) {
    this.setData({
      taskId: options.id,
      isGuest: !checkLogin()
    })
    this.loadTask()
  },

  onShow() {
    // 从登录页返回后刷新登录状态和权限
    const wasGuest = this.data.isGuest
    const nowGuest = !checkLogin()
    if (wasGuest !== nowGuest) {
      this.setData({ isGuest: nowGuest })
      this.loadTask()
    }
  },

  async loadTask() {
    this.setData({ loading: true })
    try {
      const task = await taskApi.getDetail(this.data.taskId)
      this.updateTaskDisplay(task)
      if (!this.data.isGuest) {
        this.checkPermissions(task)
        // 加载打卡记录（如果是打卡任务）
        if (task.taskType === 'checkin') {
          const records = await taskApi.listCheckinRecordsByTask(this.data.taskId)
          this.setData({ checkinRecords: records })
        }
      } else {
        this.setData({ showActions: false })
      }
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

    // 处理打卡频率显示文本
    let checkinFrequencyText = ''
    if (task.taskType === 'checkin' && task.checkinConfig) {
      const frequency = task.checkinConfig.frequency
      if (frequency === 'daily') {
        checkinFrequencyText = '每日打卡'
      } else if (frequency === 'weekly') {
        checkinFrequencyText = '每周打卡'
      } else if (frequency === 'custom' && task.checkinConfig.customFrequency) {
        checkinFrequencyText = `每${task.checkinConfig.customFrequency}天打卡`
      }
    }

    // 里程碑进度（展示用，completed 由后端里程碑完成状态驱动）
    let milestoneProgress = null
    if (task.milestones && task.milestones.length > 0) {
      const total = task.milestones.length
      const completed = task.milestones.filter(m => m.completed).length
      milestoneProgress = {
        total,
        completed,
        percent: total > 0 ? Math.round((completed / total) * 100) : 0
      }
    }

    this.setData({
      stars,
      statusInfo,
      deadlineText,
      checkinFrequencyText,
      milestoneProgress
    })
  },

  checkPermissions(task) {
    const user = getCurrentUser()
    if (!user) return

    const isPublisher = task.publisherId === user.userId
    const isClaimer = task.claimerId === user.userId

    let canClaim = false, canSubmit = false, canUnclaim = false, canCertify = false
    let canResubmit = false, canEdit = false, canCancel = false
    let canCheckin = false, canReviewCheckin = false

    const isApprover = ['leader', 'admin'].includes(user.role)
    // 修改逻辑：允许用户认领自己发布的任务（只要审批通过），管理者可以认领所有任务
    if (task.status === 'open') {
      if (isApprover) {
        canClaim = true // 管理者可以认领所有开放任务
      } else if (!isPublisher) {
        canClaim = true // 员工可以认领他人发布的任务
      } else if (task.approval_status === 'approved') {
        canClaim = true // 员工可以认领自己发布且审批通过的任务
      }
    }

    if (task.taskType === 'checkin') {
      // 打卡任务的特殊权限判断
      if (task.status === 'in_progress' && isClaimer) {
        canCheckin = true // 员工可以打卡
        canUnclaim = true
      }
      if (task.status === 'in_progress' && isPublisher) {
        canReviewCheckin = true // 领导可以审核打卡
      }
    } else {
      // 结果认证任务的权限判断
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
    }

    if (task.status === 'open' && isPublisher) {
      canEdit = true
    }
    if (['open', 'in_progress', 'pending'].includes(task.status) && isPublisher) {
      canCancel = true
    }

    this.setData({
      showActions: canClaim || canSubmit || canUnclaim || canCertify || canResubmit || canEdit || canCancel || canCheckin || canReviewCheckin,
      canClaim, canSubmit, canUnclaim, canCertify, canResubmit, canEdit, canCancel,
      canCheckin, canReviewCheckin
    })
  },

  /** 游客点击操作按钮 → 引导登录 */
  guestRequireLogin() {
    requireLogin(() => {
      this.setData({ isGuest: false })
      this.loadTask()
    })
  },

  handleClaim() {
    if (this.data.isGuest) return this.guestRequireLogin()

    if (!this.data.task) return

    // 认领任务：在点击手势同步栈内请求「截止提醒/被驳回/提交凭证」订阅
    const tmplIds = [TEMPLATE_DEADLINE, TEMPLATE_REJECTED, TEMPLATE_SUBMITTED].filter(Boolean)
    if (tmplIds.length) requestSubscribeMessage(tmplIds)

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
          // 由于微信小程序限制，requestSubscribeMessage 只能通过用户点击手势直接调用
          // 因此这里不直接调用授权接口，需要用户在其他页面主动点击按钮授权
          this.loadTask()
        } catch (err) {
          wx.hideLoading()
          console.error('[handleClaim] error:', err)
          const message = err && err.message ? err.message : '认领失败，请重试'
          wx.showModal({
            title: '认领失败',
            content: message,
            showCancel: false
          })
        }
      }
    })
  },

  handleUnclaim() {
    if (this.data.isGuest) return this.guestRequireLogin()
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
    if (this.data.isGuest) return this.guestRequireLogin()
    wx.navigateTo({ url: `/pages/task-submit/task-submit?id=${this.data.taskId}` })
  },

  goResubmit() {
    if (this.data.isGuest) return this.guestRequireLogin()
    wx.navigateTo({ url: `/pages/task-submit/task-submit?id=${this.data.taskId}&resubmit=1` })
  },

  goCertify() {
    if (this.data.isGuest) return this.guestRequireLogin()
    wx.navigateTo({ url: `/pages/task-certify/task-certify?mode=certify&id=${this.data.taskId}` })
  },

  goEdit() {
    if (this.data.isGuest) return this.guestRequireLogin()
    wx.navigateTo({ url: `/pages/task-create/task-create?mode=edit&id=${this.data.taskId}` })
  },

  handleCancel() {
    if (this.data.isGuest) return this.guestRequireLogin()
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

  // ========== 打卡相关方法 ==========
  toggleCheckinForm() {
    this.setData({ showCheckinForm: !this.data.showCheckinForm })
  },

  onCheckinContentInput(e) {
    this.setData({ checkinContent: e.detail.value })
  },

  chooseImage() {
    wx.chooseMedia({
      count: 3,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const images = res.tempFiles.map(file => file.tempFilePath)
        this.setData({ checkinImages: images })
      }
    })
  },

  async submitCheckin() {
    if (!this.data.checkinContent.trim() && this.data.checkinImages.length === 0) {
      wx.showToast({ title: '请填写打卡内容', icon: 'none' })
      return
    }

    // 打卡提交：在点击手势同步栈内请求「打卡提交/驳回/截止」订阅
    const tmplIds = [TEMPLATE_CHECKIN_SUBMITTED, TEMPLATE_CHECKIN_REJECTED, TEMPLATE_DEADLINE].filter(Boolean)
    if (tmplIds.length) requestSubscribeMessage(tmplIds)

    try {
      wx.showLoading({ title: '打卡中...' })
      await taskApi.createCheckin(this.data.taskId, this.data.checkinContent, this.data.checkinImages)
      wx.hideLoading()
      wx.showToast({ title: '打卡成功', icon: 'success' })
      this.setData({
        showCheckinForm: false,
        checkinContent: '',
        checkinImages: []
      })
      // 重新加载任务和打卡记录
      this.loadTask()
    } catch (err) {
      wx.hideLoading()
      console.error('[submitCheckin] error:', err)
      wx.showToast({ title: '打卡失败', icon: 'none' })
    }
  },

  async approveCheckin(recordId, comment) {
    try {
      wx.showLoading({ title: '审核中...' })
      await taskApi.approveCheckin(recordId, comment)
      wx.hideLoading()
      wx.showToast({ title: '审核通过', icon: 'success' })
      // 重新加载任务和打卡记录
      this.loadTask()
    } catch (err) {
      wx.hideLoading()
      console.error('[approveCheckin] error:', err)
      wx.showToast({ title: '审核失败', icon: 'none' })
    }
  },

  async rejectCheckin(recordId, comment) {
    try {
      wx.showLoading({ title: '审核中...' })
      await taskApi.rejectCheckin(recordId, comment)
      wx.hideLoading()
      wx.showToast({ title: '已驳回', icon: 'success' })
      // 重新加载任务和打卡记录
      this.loadTask()
    } catch (err) {
      wx.hideLoading()
      console.error('[rejectCheckin] error:', err)
      wx.showToast({ title: '审核失败', icon: 'none' })
    }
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
