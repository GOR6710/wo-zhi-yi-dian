// pkg-task/task-complete/task-complete.js —— 统一任务完成页（V2.0 三段叠加完成条件）
//
// 按 task.taskType + checkinConfig.checkinMethod 加载方式专属模块：
// - checkin + photo/location/note → checkin-photo / checkin-location / checkin-note（每日打卡）
// - normal，或 checkin 达标后的终提 → proof-submit（最终凭证）
// - 含 milestones → milestone-panel（逐节点提交 + 状态徽标）
// - 顶部 condition-checklist：三段叠加完成条件实时进度
// - 发布者/leader：待审核节点凭证列表（内联通过/驳回）

const { requireLogin, getCurrentUser } = require('../../utils/auth')
const { requestSubscribeMessage } = require('../../utils/cloud')
const { taskApi } = require('../../services/api')
const {
  TEMPLATE_REJECTED,
  TEMPLATE_DEADLINE,
  TEMPLATE_SUBMITTED,
  TEMPLATE_CHECKIN_SUBMITTED,
  TEMPLATE_CHECKIN_REJECTED
} = require('../../config/notification')

const METHOD_LABEL = {
  photo: '📷 拍照上传',
  location: '📍 定位打卡',
  note: '📝 文字记录'
}
const METHOD_HINT = {
  photo: '请拍摄能证明本次打卡的现场照片',
  location: '请授权定位以证明到达打卡位置',
  note: '请用文字或附件记录本次打卡内容'
}
const NAV_TITLE = { photo: '拍照打卡', location: '定位打卡', note: '文字打卡' }

Page({
  data: {
    taskId: '',
    task: null,
    progress: null,          // getMyProgress 聚合结果
    isResubmit: false,
    mode: 'normal',          // 'normal' | 'checkin'
    checkinMethod: 'photo',
    checkinMethods: [],      // V2.0 组合打卡：多方式数组
    isCompound: false,       // 是否组合打卡（≥2 种方式）
    checkinMethodName: '',
    checkinMethodHint: '',
    checklistItems: [],      // condition-checklist 输入
    initialProofContent: '', // 驳回重提回填
    finalDisabledHint: '',
    showFinalProof: false,
    isClaimerActionable: false,
    submitting: false,
    // 发布者/leader 视角：待审核节点凭证
    canReview: false,
    milestoneReviews: []
  },

  onLoad(options) {
    if (!requireLogin(() => {})) { wx.navigateBack(); return }
    const isResubmit = options.resubmit === '1'
    this.setData({ taskId: options.id, isResubmit })
    this.loadAll()
  },

  async loadAll() {
    try {
      const [task, progress] = await Promise.all([
        taskApi.getDetail(this.data.taskId),
        // 进度拉取失败（如后端云函数未更新、网络异常）时降级为本地合成进度，
        // 保证打卡/里程碑/最终凭证各模块始终可渲染可操作，页面绝不进入死胡同
        taskApi.getMyProgress(this.data.taskId).catch(() => null)
      ])
      this.applyViewModel(task, progress || this._fallbackProgress(task))
      this.loadMilestoneReviews()
    } catch (err) {
      console.error('[task-complete] loadAll error:', err)
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' })
    }
  },

  // 进度接口不可用时的本地兜底合成（仅依赖任务详情与当前登录态）
  _fallbackProgress(task) {
    const user = getCurrentUser() || {}
    const claimerList = Array.isArray(task.claimers) ? task.claimers : []
    const isClaimer = !!user.userId && (
      task.claimerId === user.userId || claimerList.some(c => c.userId === user.userId)
    )
    const milestones = Array.isArray(task.milestones) ? task.milestones : []
    const isCheckin = task.taskType === 'checkin'
    return {
      taskId: task.id,
      taskType: task.taskType || 'normal',
      taskStatus: task.status,
      checkinMethod: (task.checkinConfig && task.checkinConfig.checkinMethod) || null,
      checkinMethods: (task.checkinConfig && task.checkinConfig.checkinMethods) || null,
      isClaimer,
      todayCheckedIn: false, // 未知按未打卡处理；重复打卡由后端「今天已经打卡过了」兜底
      checkin: isCheckin
        ? { required: (task.checkinConfig && task.checkinConfig.requiredCheckins) || 1, approvedCount: 0, met: false }
        : null,
      milestones: milestones.map(m => ({
        order: m.order, title: m.title, status: 'none', submissionId: '', reviewComment: ''
      })),
      milestonesMet: milestones.length === 0,
      legacyMilestones: false,
      finalStatus: 'none',
      finalProofMet: false,
      // 保守口径：无门槛的 normal 任务可直提，其余等真实进度刷新后解锁
      canSubmitFinal: !isCheckin && milestones.length === 0,
      canCertify: false,
      _fallback: true // 标记：真实进度刷新后被覆盖
    }
  },

  // 进度局部刷新（提交/审核动作后调用，不重拉任务详情）
  async refreshProgress() {
    try {
      const progress = await taskApi.getMyProgress(this.data.taskId)
      this.applyViewModel(this.data.task, progress)
    } catch (err) {
      console.error('[task-complete] refreshProgress error:', err)
    }
  },

  applyViewModel(task, progress) {
    const mode = task.taskType === 'checkin' ? 'checkin' : 'normal'
    const method = (task.checkinConfig && task.checkinConfig.checkinMethod) || 'photo'
    // V2.0 组合打卡：checkinMethods 多方式时一次提交需同时提供所有方式凭证
    const cfgMethods = (task.checkinConfig && task.checkinConfig.checkinMethods)
    const progressMethods = progress && progress.checkinMethods
    const checkinMethods = (Array.isArray(progressMethods) && progressMethods.length > 0)
      ? progressMethods
      : (Array.isArray(cfgMethods) && cfgMethods.length > 0 ? cfgMethods : [method])
    const isCompound = checkinMethods.length > 1
    const methodName = isCompound
      ? checkinMethods.map(m => METHOD_LABEL[m] || m).join(' + ')
      : (METHOD_LABEL[method] || METHOD_LABEL.photo)
    const methodHint = isCompound
      ? '组合打卡：一次提交需同时提供以上所有方式的凭证'
      : (METHOD_HINT[method] || METHOD_HINT.photo)

    // 导航标题 + 模式徽章
    wx.setNavigationBarTitle({
      title: mode === 'checkin'
        ? (isCompound ? '组合打卡' : (NAV_TITLE[method] || '任务打卡'))
        : '提交完成凭证'
    })

    // 当前用户与任务的操作关系
    const user = getCurrentUser() || {}
    const statusActionable = ['open', 'in_progress', 'pending'].includes(task.status)
    const isClaimer = progress ? progress.isClaimer : false
    const canReview = !!progress && (
      task.publisherId === user.userId || ['leader', 'admin'].includes(user.role)
    )

    // 驳回重提回填（仅 finalStatus=rejected 时有意义）
    let initialProofContent = ''
    if (this.data.isResubmit || (progress && progress.finalStatus === 'rejected')) {
      const history = task.submissionHistory || []
      const lastRejected = history.find(item => item.status === 'rejected')
      if (lastRejected) initialProofContent = lastRejected.content || ''
    }

    // 队长机制（MVP）：多人任务仅队长可统一提交最终凭证
    const isMultiClaim = task.maxClaimants > 1
    const isCaptain = isMultiClaim && !!task.captainId && task.captainId === user.userId

    const update = {
      task,
      progress,
      mode,
      checkinMethod: method,
      checkinMethods,
      isCompound,
      checkinMethodName: methodName,
      checkinMethodHint: methodHint,
      checklistItems: this.buildChecklist(task, progress),
      initialProofContent,
      isClaimerActionable: mode === 'checkin' && isClaimer && statusActionable,
      // 多人任务仅队长（且已加入队伍）可终提；单人/老多人任务保持原逻辑
      showFinalProof: isClaimer && statusActionable && (!isMultiClaim || isCaptain),
      isMultiClaim,
      isCaptain,
      finalDisabledHint: this.buildFinalDisabledHint(progress, isMultiClaim, isCaptain),
      canReview
    }
    this.setData(update)
  },

  // 三段叠加完成条件 → condition-checklist items（仅展示存在的段）
  buildChecklist(task, progress) {
    const items = []
    if (progress && progress.checkin) {
      const c = progress.checkin
      items.push({
        key: 'checkin',
        label: '打卡达标',
        desc: `已通过打卡 ${c.approvedCount}/${c.required} 次`,
        state: c.met ? 'met' : (c.approvedCount > 0 ? 'pending' : 'unmet')
      })
    }
    const milestoneTotal = (task.milestones || []).length
    if (milestoneTotal > 0 && !(progress && progress.legacyMilestones)) {
      const approvedCount = progress
        ? (progress.milestones || []).filter(m => m.status === 'approved').length
        : 0
      items.push({
        key: 'milestone',
        label: '里程碑节点',
        desc: `节点 ${approvedCount}/${milestoneTotal} 已通过审核`,
        state: approvedCount >= milestoneTotal ? 'met' : (approvedCount > 0 ? 'pending' : 'unmet')
      })
    }
    const finalStatus = progress ? progress.finalStatus : 'none'
    items.push({
      key: 'final',
      label: '最终凭证认证',
      desc: finalStatus === 'pending' ? '已提交，等待认证'
        : (finalStatus === 'accepted' || finalStatus === 'approved') ? '已认证通过'
        : finalStatus === 'rejected' ? '被驳回，请补充材料重新提交'
        : (progress && progress.canSubmitFinal) ? '已解锁，可提交最终凭证'
        : '完成上述条件后解锁',
      state: (finalStatus === 'accepted' || finalStatus === 'approved') ? 'met'
        : finalStatus === 'pending' ? 'pending'
        : 'unmet'
    })
    return items
  },

  // 最终凭证置灰时的提示文案
  buildFinalDisabledHint(progress, isMultiClaim, isCaptain) {
    // 队长机制：多人任务非队长不可终提
    if (isMultiClaim && !isCaptain) return '多人任务仅队长可统一提交成果'
    if (!progress) return ''
    if (progress.finalStatus === 'pending') return '最终凭证已提交，正在等待认证'
    if (progress.finalStatus === 'accepted' || progress.finalStatus === 'approved') return '最终凭证已认证通过'
    if (progress.checkin && !progress.checkin.met) {
      return `打卡达标（已通过 ${progress.checkin.approvedCount}/${progress.checkin.required} 次）并通过全部里程碑后，可提交最终凭证`
    }
    if (!progress.milestonesMet) return '通过全部里程碑节点审核后，可提交最终凭证'
    return ''
  },

  // ========== 发布者/leader：待审核节点凭证列表 ==========
  async loadMilestoneReviews() {
    if (!this.data.canReview) return
    try {
      const list = await taskApi.listMilestoneSubmissions(this.data.taskId, 'pending')
      this.setData({ milestoneReviews: list || [] })
    } catch (err) {
      console.error('[task-complete] loadMilestoneReviews error:', err)
    }
  },

  // ========== 各模块提交汇聚 ==========

  // 每日打卡提交（三种方式共用入口，e.detail 结构由方式组件保证）
  async onCheckinSubmit(e) {
    if (this.data.submitting) return
    // 订阅消息请求必须在点击手势同步栈内
    const tmplIds = [TEMPLATE_CHECKIN_SUBMITTED, TEMPLATE_CHECKIN_REJECTED, TEMPLATE_DEADLINE].filter(Boolean)
    if (tmplIds.length) requestSubscribeMessage(tmplIds)

    this.setData({ submitting: true })
    try {
      wx.showLoading({ title: '打卡中...', mask: true })
      await taskApi.createCheckin(this.data.taskId, {
        content: e.detail.content || '',
        images: e.detail.images || [],
        location: e.detail.location || null,
        files: e.detail.files || []
      })
      wx.hideLoading()
      this.markDirty()
      wx.showToast({ title: '打卡成功', icon: 'success' })
      await this.refreshProgress()
    } catch (err) {
      wx.hideLoading()
      this.showError(err, '打卡失败')
    } finally {
      this.setData({ submitting: false })
    }
  },

  // 最终凭证提交（normal 直提 / checkin 达标后终提）
  async onProofSubmit(e) {
    if (this.data.submitting) return
    // 队长机制：多人任务仅队长可统一提交（前端预拦截，后端为最终防线）
    if (this.data.isMultiClaim && !this.data.isCaptain) {
      this.showError({ message: '多人任务仅队长可统一提交成果' }, '提交失败')
      return
    }
    const tmplIds = [TEMPLATE_DEADLINE, TEMPLATE_REJECTED, TEMPLATE_SUBMITTED].filter(Boolean)
    if (tmplIds.length) requestSubscribeMessage(tmplIds)

    this.setData({ submitting: true })
    try {
      wx.showLoading({ title: '提交中...', mask: true })
      await taskApi.submit(this.data.taskId, e.detail.content, e.detail.images, e.detail.files)
      wx.hideLoading()
      this.markDirty()
      wx.showToast({ title: '提交成功', icon: 'success' })
      setTimeout(() => wx.navigateBack(), 1500)
    } catch (err) {
      wx.hideLoading()
      this.showError(err, '提交失败')
    } finally {
      this.setData({ submitting: false })
    }
  },

  // 里程碑节点凭证提交
  async onMilestoneSubmit(e) {
    if (this.data.submitting) return
    const tmplIds = [TEMPLATE_SUBMITTED, TEMPLATE_REJECTED, TEMPLATE_DEADLINE].filter(Boolean)
    if (tmplIds.length) requestSubscribeMessage(tmplIds)

    this.setData({ submitting: true })
    try {
      wx.showLoading({ title: '提交中...', mask: true })
      await taskApi.submitMilestone(this.data.taskId, {
        milestoneOrder: e.detail.milestoneOrder,
        content: e.detail.content,
        images: e.detail.images,
        files: e.detail.files
      })
      wx.hideLoading()
      this.markDirty()
      wx.showToast({ title: '节点凭证已提交', icon: 'success' })
      const panel = this.selectComponent('#milestonePanel')
      if (panel && panel.resetForm) panel.resetForm()
      await this.refreshProgress()
    } catch (err) {
      wx.hideLoading()
      this.showError(err, '提交失败')
    } finally {
      this.setData({ submitting: false })
    }
  },

  // 发布者/leader：通过节点凭证（弹窗可填审核意见）
  onApproveMilestone(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '通过节点凭证',
      editable: true,
      placeholderText: '审核意见（可选）',
      confirmText: '确认通过',
      success: async (res) => {
        if (!res.confirm) return
        try {
          await taskApi.approveMilestone(id, (res.content || '').trim())
          wx.showToast({ title: '已通过', icon: 'success' })
          this.markDirty()
          await this.refreshProgress()
          this.loadMilestoneReviews()
        } catch (err) {
          this.showError(err, '操作失败')
        }
      }
    })
  },

  // 发布者/leader：驳回节点凭证（弹窗必填原因）
  onRejectMilestone(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '驳回节点凭证',
      editable: true,
      placeholderText: '驳回原因（必填）',
      confirmText: '确认驳回',
      success: async (res) => {
        if (!res.confirm) return
        const comment = (res.content || '').trim()
        if (!comment) {
          wx.showToast({ title: '请填写驳回原因', icon: 'none' })
          return
        }
        try {
          await taskApi.rejectMilestone(id, comment)
          wx.showToast({ title: '已驳回', icon: 'success' })
          this.markDirty()
          await this.refreshProgress()
          this.loadMilestoneReviews()
        } catch (err) {
          this.showError(err, '操作失败')
        }
      }
    })
  },

  // ========== 附件查看 ==========
  previewImage(e) {
    const { urls, current } = e.currentTarget.dataset
    if (!urls || !urls.length) return
    wx.previewImage({ urls, current })
  },

  // 文档附件：先下载临时文件再调起系统预览
  openFile(e) {
    const fileID = e.currentTarget.dataset.fileid
    if (!fileID) return
    wx.showLoading({ title: '打开中...', mask: true })
    wx.cloud.downloadFile({
      fileID,
      success: (res) => {
        wx.openDocument({
          filePath: res.tempFilePath,
          showMenu: true,
          fail: () => wx.showToast({ title: '该格式暂不支持预览', icon: 'none' })
        })
      },
      fail: () => wx.showToast({ title: '文件下载失败', icon: 'none' }),
      complete: () => wx.hideLoading()
    })
  },

  // ========== 通用 ==========
  onComponentError(e) {
    const msg = (e.detail && e.detail.message) || '操作失败，请重试'
    wx.showToast({ title: msg, icon: 'none', duration: 2500 })
  },

  // 通知任务广场/成长中心强制刷新
  markDirty() {
    wx.setStorageSync('tasksDirty', Date.now())
    const cache = getApp().globalData.cache
    if (cache) {
      cache.invalidate('tasks:*')
      cache.invalidate('auth:getStats')
      cache.invalidate('catalog:getProgress')
      cache.invalidate('medals:listMedals')
    }
  },

  showError(err, fallback) {
    console.error('[task-complete] error:', err)
    let msg = (err && (err.message || err.errMsg)) || `${fallback}，请重试`
    // 后端云函数未更新时给出可操作的指引（新 action 在旧后端返回「未知 action」）
    if (msg.indexOf('未知 action') >= 0) {
      msg = `${msg}（后端云函数未更新，请部署最新版本）`
    }
    if (msg.length > 12) {
      wx.showModal({
        title: fallback,
        content: `${msg}\n\n如反复失败，可尝试：减少附件数量、切换 Wi-Fi 后重试。`,
        confirmText: '知道了',
        showCancel: false
      })
    } else {
      wx.showToast({ title: msg, icon: 'none', duration: 2500 })
    }
  }
})
