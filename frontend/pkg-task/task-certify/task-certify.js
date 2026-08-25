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
    rejectReason: '',
    // V2.0：被认证人的三段完成条件进度（认证前先看清单）
    beneficiaryProgress: null,
    beneficiaryChecklist: []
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
    wx.navigateTo({ url: `/pkg-task/task-certify/task-certify?mode=certify&id=${id}` })
  },

  async loadTask() {
    try {
      const task = await taskApi.getDetail(this.data.taskId)
      const stars = '\u2605'.repeat(task.starLevel || 0) + '\u2606'.repeat(5 - (task.starLevel || 0))
      this.setData({ task, stars })
      // V2.0\uff1a\u62c9\u53d6\u88ab\u8ba4\u8bc1\u4eba\u7684\u4e09\u6bb5\u5b8c\u6210\u6761\u4ef6\u8fdb\u5ea6\uff0c\u8ba4\u8bc1\u524d\u5148\u770b\u6e05\u5355
      this.loadBeneficiaryProgress(task)
    } catch (err) {
      console.error('[loadTask] error:', err)
    }
  },

  // \u88ab\u8ba4\u8bc1\u4eba = \u5f53\u524d\u63d0\u4ea4\u8005\uff08\u7f3a\u5931\u65f6\u56de\u9000\u5230\u9996\u4f4d\u8ba4\u9886\u8005\uff09\uff1b\u65e0\u6743\u9650\u67e5\u770b\u65f6\u9759\u9ed8\u964d\u7ea7\uff08\u4e0d\u5c55\u793a\u6e05\u5355\uff09
  async loadBeneficiaryProgress(task) {
    const beneficiaryId = (task.submission && task.submission.submitterId) || task.claimerId
    if (!beneficiaryId) return
    try {
      const progress = await taskApi.getMyProgress(this.data.taskId, beneficiaryId)
      this.setData({
        beneficiaryProgress: progress,
        beneficiaryChecklist: this.buildChecklist(progress)
      })
    } catch (err) {
      console.error('[loadBeneficiaryProgress] error:', err)
    }
  },

  // \u4e09\u6bb5\u53e0\u52a0\u5b8c\u6210\u6761\u4ef6 \u2192 condition-checklist items\uff08\u4e0e task-complete \u9875\u540c\u53e3\u5f84\uff09
  buildChecklist(progress) {
    const items = []
    if (!progress) return items
    if (progress.checkin) {
      const c = progress.checkin
      items.push({
        key: 'checkin',
        label: '\u6253\u5361\u8fbe\u6807',
        desc: `\u5df2\u901a\u8fc7\u6253\u5361 ${c.approvedCount}/${c.required} \u6b21`,
        state: c.met ? 'met' : (c.approvedCount > 0 ? 'pending' : 'unmet')
      })
    }
    if (!progress.legacyMilestones && Array.isArray(progress.milestones) && progress.milestones.length > 0) {
      const approvedCount = progress.milestones.filter(m => m.status === 'approved').length
      const unmetNames = progress.milestones
        .filter(m => m.status !== 'approved')
        .map(m => m.title)
        .slice(0, 3)
        .join('\u3001')
      items.push({
        key: 'milestone',
        label: '\u91cc\u7a0b\u7891\u8282\u70b9',
        desc: approvedCount >= progress.milestones.length
          ? `\u8282\u70b9 ${approvedCount}/${progress.milestones.length} \u5df2\u901a\u8fc7\u5ba1\u6838`
          : `\u8282\u70b9 ${approvedCount}/${progress.milestones.length} \u5df2\u901a\u8fc7\uff08\u672a\u901a\u8fc7\uff1a${unmetNames}\uff09`,
        state: approvedCount >= progress.milestones.length ? 'met' : (approvedCount > 0 ? 'pending' : 'unmet')
      })
    }
    const finalStatus = progress.finalStatus
    items.push({
      key: 'final',
      label: '\u6700\u7ec8\u51ed\u8bc1',
      desc: finalStatus === 'pending' ? '\u5df2\u63d0\u4ea4\uff0c\u5f85\u8ba4\u8bc1'
        : (finalStatus === 'accepted' || finalStatus === 'approved') ? '\u5df2\u8ba4\u8bc1\u901a\u8fc7'
        : finalStatus === 'rejected' ? '\u5df2\u88ab\u9a73\u56de'
        : '\u672a\u63d0\u4ea4',
      state: (finalStatus === 'accepted' || finalStatus === 'approved') ? 'met'
        : finalStatus === 'pending' ? 'pending'
        : 'unmet'
    })
    return items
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
      // 后端完成条件门槛（打卡未达标/里程碑未全过）的拒绝原因必须让认证者看到
      wx.showModal({
        title: '认证失败',
        content: (err && err.message) || '操作失败，请重试',
        confirmText: '知道了',
        showCancel: false
      })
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
      wx.showModal({
        title: '驳回失败',
        content: (err && err.message) || '操作失败，请重试',
        confirmText: '知道了',
        showCancel: false
      })
    } finally {
      this.setData({ rejecting: false })
    }
  }
})
