const { checkLogin, getCurrentUser, requireLogin } = require('../../utils/auth')
const { taskApi } = require('../../services/api')
const { requestSubscribeMessage } = require('../../utils/cloud')
const { TEMPLATE_REJECTED, TEMPLATE_DEADLINE, TEMPLATE_SUBMITTED, TEMPLATE_CHECKIN_REMINDER } = require('../../config/notification')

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
    // 打卡方式适配（photo 拍照 / location 定位 / note 文字记录）
    checkinMethod: 'photo',
    checkedInToday: false,
    // V2.0 三段叠加完成条件：进度聚合 + 条件清单 + 里程碑待审核列表
    myProgress: null,
    checklistItems: [],
    milestoneReviews: [],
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
    canReviewCheckin: false,
    canReviewMilestone: false,
    // 队长机制（MVP）：标识 + 权限 + 踢人申请
    isCaptain: false,
    canKick: false,
    canReviewKick: false,
    kickRequests: [],
    pendingKickRequests: [],
    // V1.1 任务5：认领名额
    isMultiClaim: false,   // 是否多人任务
    maxClaimants: 1,       // 认领上限
    claimedCount: 0,       // 已认领人数
    remainingSlots: 0,     // 剩余名额
    isFull: false,         // 是否满员
    isClaimer: false,      // 当前用户是否已认领
    showFullTip: false,     // 是否展示「名额已满」提示
    // V1.3 梦想规划：来源标识（source='dream_plan' 的任务由规划图点亮生成，免审批、零积分）
    isDreamTask: false,
    dreamCategoryName: ''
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
      return
    }
    // 从编辑页返回：若本任务刚被编辑过，则自动重载以展示最新分类/配置
    const app = getApp()
    if (app.globalData._taskEdited && app.globalData._taskEdited === this.data.taskId) {
      app.globalData._taskEdited = null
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
          this.setData({ checkinRecords: this.decorateCheckinRecords(records) })
        }
        // V2.0：完成条件进度（认领者进度卡 + 里程碑真实进度）与待审核节点凭证
        this.loadProgress()
        this.loadMilestoneReviews()
      } else {
        this.setData({ showActions: false })
      }
      this.setData({ task, loading: false })
      this.updateCheckinState()
    } catch (err) {
      console.error('[loadTask] error:', err)
      this.setData({ loading: false })
    }
  },

  // 打卡方式 + 今日是否已打卡（按钮文案态用）
  updateCheckinState() {
    const task = this.data.task
    if (!task || task.taskType !== 'checkin') return
    const user = getCurrentUser()
    const checkinMethod = (task.checkinConfig && task.checkinConfig.checkinMethod) || 'photo'
    const now = new Date()
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const checkedInToday = !!user && (this.data.checkinRecords || [])
      .some(r => r.userId === user.userId && r.checkinDate === todayStr)

    this.setData({ checkinMethod, checkedInToday })
  },

  // V2.0 完成条件进度（三段叠加）：认领者看自己的进度；里程碑进度条改由节点审核状态驱动
  async loadProgress() {
    try {
      const progress = await taskApi.getMyProgress(this.data.taskId)
      const update = {
        myProgress: progress,
        checklistItems: this.buildChecklist(progress)
      }
      // 里程碑进度条：改用节点审核状态（原 milestones[].completed 后端从未写入，恒为 0）
      if (progress && !progress.legacyMilestones
        && Array.isArray(progress.milestones) && progress.milestones.length > 0) {
        const total = progress.milestones.length
        const completed = progress.milestones.filter(m => m.status === 'approved').length
        update.milestoneProgress = { total, completed, percent: total > 0 ? Math.round((completed / total) * 100) : 0 }
        // 节点审核状态回填到任务里程碑定义上（列表徽标展示用）
        if (this.data.task && Array.isArray(this.data.task.milestones)) {
          const statusMap = {}
          progress.milestones.forEach(m => { statusMap[m.order] = m.status })
          update['task.milestones'] = this.data.task.milestones.map(m => ({
            ...m,
            status: statusMap[m.order] || 'none'
          }))
        }
      }
      this.setData(update)
    } catch (err) {
      console.error('[loadProgress] error:', err)
    }
  },

  // 三段叠加完成条件 → condition-checklist items（与 task-complete 页同口径）
  buildChecklist(progress) {
    const items = []
    if (!progress) return items
    if (progress.checkin) {
      const c = progress.checkin
      items.push({
        key: 'checkin',
        label: '打卡达标',
        desc: `已通过打卡 ${c.approvedCount}/${c.required} 次`,
        state: c.met ? 'met' : (c.approvedCount > 0 ? 'pending' : 'unmet')
      })
    }
    if (!progress.legacyMilestones && Array.isArray(progress.milestones) && progress.milestones.length > 0) {
      const approvedCount = progress.milestones.filter(m => m.status === 'approved').length
      items.push({
        key: 'milestone',
        label: '里程碑节点',
        desc: `节点 ${approvedCount}/${progress.milestones.length} 已通过审核`,
        state: approvedCount >= progress.milestones.length ? 'met' : (approvedCount > 0 ? 'pending' : 'unmet')
      })
    }
    const finalStatus = progress.finalStatus
    items.push({
      key: 'final',
      label: '最终凭证认证',
      desc: finalStatus === 'pending' ? '已提交，等待认证'
        : (finalStatus === 'accepted' || finalStatus === 'approved') ? '已认证通过'
        : finalStatus === 'rejected' ? '被驳回，请补充材料重新提交'
        : progress.canSubmitFinal ? '已解锁，可提交最终凭证'
        : '完成上述条件后解锁',
      state: (finalStatus === 'accepted' || finalStatus === 'approved') ? 'met'
        : finalStatus === 'pending' ? 'pending'
        : 'unmet'
    })
    return items
  },

  // 发布者/leader：待审核里程碑节点凭证
  async loadMilestoneReviews() {
    if (!this.data.canReviewMilestone) return
    try {
      const list = await taskApi.listMilestoneSubmissions(this.data.taskId, 'pending')
      this.setData({ milestoneReviews: list || [] })
    } catch (err) {
      console.error('[loadMilestoneReviews] error:', err)
    }
  },

  // 给打卡记录补充展示字段（定位文案 / 附件大小）
  decorateCheckinRecords(records) {
    return (records || []).map(r => {
      const out = { ...r }
      if (r.location) {
        const { latitude, longitude } = r.location
        out.locationText = r.location.name || r.location.address
          || `${Number(latitude).toFixed(5)}, ${Number(longitude).toFixed(5)}`
      }
      if (r.files && r.files.length > 0) {
        out.files = r.files.map(f => {
          // 取出文件大小的数字值，空值或非数字时兜底为 0，保证后续比较安全
          const size = Number(f.size) || 0
          // 定义 1MB 对应的字节数常量，便于阅读和后续维护
          const ONE_MB = 1024 * 1024
          // 定义 1KB 对应的字节数常量
          const ONE_KB = 1024
          // 按大小区间生成对应的人类可读文本：
          //   - 大于 1MB：除以 1MB 后保留 1 位小数 + "MB" 后缀
          //   - 大于 1KB 但不足 1MB：向上取整除以 1KB，最小显示 1KB（避免显示 0KB） + "KB" 后缀
          //   - 不足 1KB：直接输出原始字节数 + "B" 后缀
          let sizeText
          if (size > ONE_MB) {
            sizeText = (size / ONE_MB).toFixed(1) + 'MB'
          } else if (size > ONE_KB) {
            sizeText = Math.max(1, Math.ceil(size / ONE_KB)) + 'KB'
          } else {
            sizeText = size + 'B'
          }
          // 返回合并了 sizeText 字段的新对象，保持原文件信息不变
          return {
            ...f,
            sizeText
          }
        })
      }
      return out
    })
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
    let checkinMethodText = ''
    if (task.taskType === 'checkin' && task.checkinConfig) {
      const frequency = task.checkinConfig.frequency
      if (frequency === 'daily') {
        checkinFrequencyText = '每日打卡'
      } else if (frequency === 'weekly') {
        checkinFrequencyText = '每周打卡'
      } else if (frequency === 'custom' && task.checkinConfig.customFrequency) {
        checkinFrequencyText = `每${task.checkinConfig.customFrequency}天打卡`
      }
      // V2.0 组合打卡：多方式拼接展示（老数据只有 checkinMethod → 单方式）
      const METHOD_LABEL = { photo: '拍照上传', location: '定位打卡', note: '文字记录' }
      const methods = Array.isArray(task.checkinConfig.checkinMethods) && task.checkinConfig.checkinMethods.length > 0
        ? task.checkinConfig.checkinMethods
        : [task.checkinConfig.checkinMethod || 'photo']
      checkinMethodText = methods.map(m => METHOD_LABEL[m] || m).join(' + ')
    }

    // 里程碑进度（兜底值：游客或未拉到进度时按原 m.completed 字段——该字段后端从未写入恒 0；
    // 登录用户会由 loadProgress 用节点审核状态覆盖为真实进度）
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

    // V1.3 梦想规划：来源标识
    const isDreamTask = task.source === 'dream_plan' || task.category === 'dream'
    const DREAM_CATEGORY_NAMES = { biz: '事业', life: '生活', social: '社会' }
    const dreamCategoryName = isDreamTask
      ? (DREAM_CATEGORY_NAMES[task.dreamCategoryKey] || '我的梦想规划图')
      : ''

    this.setData({
      stars,
      statusInfo,
      deadlineText,
      checkinFrequencyText,
      checkinMethodText,
      milestoneProgress,
      isDreamTask,
      dreamCategoryName
    })
  },

  checkPermissions(task) {
    const user = getCurrentUser()
    if (!user) return

    const isPublisher = task.publisherId === user.userId
    // V1.1 任务5：多人任务的认领者在 claimers 数组里，claimerId 只是首位，需一并判断
    const claimerList = Array.isArray(task.claimers) ? task.claimers : []
    const isClaimer = task.claimerId === user.userId
      || claimerList.some(c => c.userId === user.userId)

    // V1.1 任务5：名额信息（历史任务无字段时降级为单人任务）
    const maxClaimants = task.maxClaimants || 1
    const isMultiClaim = maxClaimants > 1
    const claimedCount = typeof task.claimedCount === 'number'
      ? task.claimedCount
      : (task.claimerId ? 1 : 0)
    const isFull = claimedCount >= maxClaimants

    let canClaim = false, canSubmit = false, canUnclaim = false, canCertify = false
    let canResubmit = false, canEdit = false, canCancel = false
    let canCheckin = false, canReviewCheckin = false

    const isApprover = ['leader', 'admin'].includes(user.role)
    // 修改逻辑：允许用户认领自己发布的任务（只要审批通过），管理者可以认领所有任务
    // V1.1：已认领者不可重复认领；多人任务满员后不可认领
    if (task.status === 'open' && !isClaimer && !isFull) {
      if (isApprover) {
        canClaim = true // 管理者可以认领所有开放任务
      } else if (!isPublisher) {
        canClaim = true // 员工可以认领他人发布的任务
      } else if (task.approvalStatus === 'approved') {
        canClaim = true // 员工可以认领自己发布且审批通过的任务
      }
    }

    // V1.1：多人任务未满员时 status 仍是 open，此时认领者同样应能提交/打卡/放弃
    const workingStatus = isMultiClaim ? ['open', 'in_progress'] : ['in_progress']
    const isWorking = workingStatus.includes(task.status)

    if (task.taskType === 'checkin') {
      // 打卡任务的特殊权限判断
      if (isWorking && isClaimer) {
        canCheckin = true // 员工可以打卡
        canUnclaim = true
      }
      if (task.status === 'in_progress' && isPublisher) {
        canReviewCheckin = true // 领导可以审核打卡
      }
    } else {
      // 结果认证任务的权限判断
      if (isWorking && isClaimer) {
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

    // 编辑：仅限自己发布、且尚未有人认领的任务
    // （多人任务被认领后 status 仍是 open，必须按认领人数拦截，不能只看 status）
    if (task.status === 'open' && isPublisher && claimedCount === 0) {
      canEdit = true
    }
    // 撤销：员工仅限自己发布的任务，管理者（leader/admin）不限
    const canManage = isPublisher || isApprover
    if (['open', 'in_progress', 'pending'].includes(task.status) && canManage) {
      canCancel = true
    }

    // V2.0：里程碑节点凭证审核权限（与后端 isMilestoneReviewer 同口径：
    // 发布者本人 或 leader/admin；任何任务类型都可能含里程碑）
    const canReviewMilestone = canManage && Array.isArray(task.milestones) && task.milestones.length > 0

    // ===== 队长机制（MVP）=====
    const isCaptain = isMultiClaim && task.captainId === user.userId
    const isCompleted = ['completed', 'cancelled'].includes(task.status)
    // 队长可发起移出成员（多人任务 + 自己是队长 + 任务未完成）
    const canKick = isCaptain && !isCompleted
    // 发布者/管理者可审核移出申请（存在 pending 且任务未完成）
    const kickRequests = Array.isArray(task.kickRequests) ? task.kickRequests : []
    const pendingKickRequests = kickRequests.filter(k => k.status === 'pending')
    const canReviewKick = (isPublisher || isApprover) && pendingKickRequests.length > 0 && !isCompleted
    // 多人「结果认证」任务：仅队长（且已加入队伍）可提交/重新提交最终凭证
    if (isMultiClaim && task.taskType !== 'checkin') {
      const allowSubmit = isCaptain && isClaimer
      canSubmit = canSubmit && allowSubmit
      canResubmit = canResubmit && allowSubmit
    }

    this.setData({
      showActions: canClaim || canSubmit || canUnclaim || canCertify || canResubmit || canEdit || canCancel || canCheckin || canReviewCheckin,
      canClaim, canSubmit, canUnclaim, canCertify, canResubmit, canEdit, canCancel,
      canCheckin, canReviewCheckin, canReviewMilestone,
      // 队长机制：标识 + 权限
      isCaptain, canKick, canReviewKick, kickRequests, pendingKickRequests,
      // V1.1 任务5：名额展示数据
      isMultiClaim,
      maxClaimants,
      claimedCount,
      remainingSlots: Math.max(0, maxClaimants - claimedCount),
      isFull,
      isClaimer,
      // 满员且自己不是认领者 → 按钮区展示「名额已满」的置灰提示
      showFullTip: isMultiClaim && isFull && !isClaimer && task.status !== 'completed' && task.status !== 'cancelled'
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
    // 时间打卡任务替换为「每日打卡提醒/截止提醒/被驳回」：订阅消息额度是消耗品
    // （一次授权只能发一条），认领时先补 1 条，之后每天到点才能收到服务通知
    const isCheckinTask = this.data.task && this.data.task.taskType === 'checkin'
    const claimTmplIds = (isCheckinTask
      ? [TEMPLATE_CHECKIN_REMINDER, TEMPLATE_DEADLINE, TEMPLATE_REJECTED]
      : [TEMPLATE_DEADLINE, TEMPLATE_REJECTED, TEMPLATE_SUBMITTED]
    ).filter(Boolean)
    if (claimTmplIds.length) requestSubscribeMessage(claimTmplIds)

    // V1.1 任务5：多人任务在确认弹窗里明示剩余名额，降低「抢不到」的心理落差
    const { isMultiClaim, remainingSlots, maxClaimants } = this.data
    const claimContent = isMultiClaim
      ? `该任务限 ${maxClaimants} 人认领，当前剩余 ${remainingSlots} 个名额。认领后请在截止时间内完成并提交凭证`
      : '认领后请在截止时间内完成并提交凭证'

    wx.showModal({
      title: '确认认领',
      content: claimContent,
      success: async (res) => {
        if (!res.confirm) return
        try {
          wx.showLoading({ title: '认领中...' })
          const claimRes = await taskApi.claim(this.data.taskId)
          wx.hideLoading()
          // ===== 【性能优化】认领成功：同时写 tasksDirty + 失效缓存 =====
          // 通知任务广场/成长中心强制刷新（任务已变为「我领取的」）
          wx.setStorageSync('tasksDirty', Date.now())
          // 主动失效相关缓存（切 Tab 后不用等 TTL 过期）
          const cache = getApp().globalData.cache
          if (cache) {
            cache.invalidate('tasks:*')               // 所有任务相关缓存（开放任务/我领取/我发布）
            cache.invalidate('auth:getStats')        // 用户统计（claimedCount 变了）
            cache.invalidate('catalog:getProgress') // 图鉴进度（可能解锁新成就）
          }
          // 多人任务给出剩余名额反馈
          const rest = claimRes && typeof claimRes.remainingSlots === 'number' ? claimRes.remainingSlots : null
          wx.showToast({
            title: (isMultiClaim && rest !== null)
              ? (rest > 0 ? `认领成功，剩 ${rest} 个名额` : '认领成功，名额已满')
              : '认领成功',
            icon: rest === null ? 'success' : 'none'
          })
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
    // V1.1 任务5：多人任务放弃后名额立即回收给他人
    const unclaimContent = this.data.isMultiClaim
      ? '取消后你的名额将释放给其他同事，已提交的凭证不会删除'
      : '取消后任务将重新开放给其他人认领'
    wx.showModal({
      title: '取消认领',
      content: unclaimContent,
      success: async (res) => {
        if (!res.confirm) return
        try {
          wx.showLoading({ title: '处理中...' })
          await taskApi.unclaim(this.data.taskId)
          wx.hideLoading()
          // ===== 【性能优化】取消认领成功：tasksDirty + 失效缓存
          wx.setStorageSync('tasksDirty', Date.now())
          const cache = getApp().globalData.cache
          if (cache) {
            cache.invalidate('tasks:*')
            cache.invalidate('auth:getStats')
          }
          wx.showToast({ title: '已取消认领', icon: 'success' })
          this.loadTask()
        } catch (err) {
          wx.hideLoading()
          // 原实现吞掉了错误，多人任务下「名额/状态冲突」需要让用户看到原因
          wx.showToast({ title: (err && err.message) || '取消失败，请重试', icon: 'none' })
        }
      }
    })
  },

  goSubmit() {
    if (this.data.isGuest) return this.guestRequireLogin()
    wx.navigateTo({ url: `/pkg-task/task-complete/task-complete?id=${this.data.taskId}` })
  },

  // V1.3 梦想规划：从梦想任务跳回「我的梦想规划图」
  goDreamPlan() {
    if (this.data.isGuest) return this.guestRequireLogin()
    wx.navigateTo({ url: '/pkg-mine/dream-plan/dream-plan' })
  },

  goResubmit() {
    if (this.data.isGuest) return this.guestRequireLogin()
    wx.navigateTo({ url: `/pkg-task/task-complete/task-complete?id=${this.data.taskId}&resubmit=1` })
  },

  // V2.0 打卡任务主入口：统一完成页（每日打卡 + 里程碑 + 最终凭证）
  goComplete() {
    if (this.data.isGuest) return this.guestRequireLogin()
    wx.navigateTo({ url: `/pkg-task/task-complete/task-complete?id=${this.data.taskId}` })
  },

  goCertify() {
    if (this.data.isGuest) return this.guestRequireLogin()
    wx.navigateTo({ url: `/pkg-task/task-certify/task-certify?mode=certify&id=${this.data.taskId}` })
  },

  goEdit() {
    if (this.data.isGuest) return this.guestRequireLogin()
    wx.navigateTo({ url: `/pkg-task/task-create/task-create?mode=edit&id=${this.data.taskId}` })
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
          // ===== 【性能优化】撤销任务：tasksDirty + 失效缓存 =====
          wx.setStorageSync('tasksDirty', Date.now())
          const cache = getApp().globalData.cache
          if (cache) {
            cache.invalidate('tasks:*')
            cache.invalidate('auth:getStats')
          }
          wx.showToast({ title: '已撤销', icon: 'success' })
          this.loadTask()
        } catch (err) {
          wx.hideLoading()
        }
      }
    })
  },

  // ========== 队长机制（MVP）：队长发起移出成员 ==========
  handleKick(e) {
    if (this.data.isGuest) return this.guestRequireLogin()
    const targetId = e.currentTarget.dataset.userId
    const targetName = e.currentTarget.dataset.userName || '该成员'
    if (!targetId) return
    wx.showModal({
      title: '移出成员',
      content: `确定将「${targetName}」移出本任务吗？\n（队长发起后需发布者审核通过才生效；若你本人就是发布者则立即生效）`,
      confirmText: '申请移出',
      success: async (res) => {
        if (!res.confirm) return
        try {
          wx.showLoading({ title: '处理中...' })
          const r = await taskApi.kickMember(this.data.taskId, targetId)
          wx.hideLoading()
          wx.showToast({ title: (r && r.message) || '已提交', icon: 'none' })
          this.loadTask()
        } catch (err) {
          wx.hideLoading()
          wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' })
        }
      }
    })
  },

  // ========== 队长机制（MVP）：发布者审核移出申请 ==========
  handleReviewKick(e) {
    if (this.data.isGuest) return this.guestRequireLogin()
    const requestId = e.currentTarget.dataset.requestId
    const approve = e.currentTarget.dataset.approve === '1' || e.currentTarget.dataset.approve === true
    if (!requestId) return
    wx.showModal({
      title: approve ? '通过移出' : '驳回申请',
      content: approve ? '确定将该成员移出任务吗？\n（其已获得的积分不会扣回）' : '确定驳回该移出申请吗？',
      confirmText: approve ? '通过' : '驳回',
      success: async (res) => {
        if (!res.confirm) return
        try {
          wx.showLoading({ title: '处理中...' })
          const r = await taskApi.reviewKick(this.data.taskId, requestId, approve)
          wx.hideLoading()
          wx.showToast({ title: (r && r.message) || '已处理', icon: 'none' })
          this.loadTask()
        } catch (err) {
          wx.hideLoading()
          wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' })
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

  // ========== 打卡记录查看（打卡表单已迁移至 task-complete 统一完成页）==========

  // 在地图上查看打卡记录的位置
  viewCheckinLocation(e) {
    const loc = e.currentTarget.dataset.location
    if (!loc || !loc.latitude || !loc.longitude) return
    wx.openLocation({
      latitude: Number(loc.latitude),
      longitude: Number(loc.longitude),
      name: loc.name || '打卡位置',
      address: loc.address || ''
    })
  },

  // 打开打卡记录附件（wx.openDocument 仅支持 doc/xls/ppt/pdf 等办公格式）
  openCheckinFile(e) {
    const { fileid } = e.currentTarget.dataset
    if (!fileid) return
    wx.showLoading({ title: '下载中...' })
    wx.downloadFile({
      url: fileid,
      success: (res) => {
        wx.hideLoading()
        if (res.statusCode !== 200) {
          wx.showToast({ title: '文件下载失败', icon: 'none' })
          return
        }
        wx.openDocument({
          filePath: res.tempFilePath,
          showMenu: true,
          fail: () => wx.showToast({ title: '暂不支持预览该格式', icon: 'none' })
        })
      },
      fail: () => {
        wx.hideLoading()
        wx.showToast({ title: '文件下载失败', icon: 'none' })
      }
    })
  },

  // ========== 打卡审核（发布者/leader，弹窗填写审核意见）==========
  // 注意：wxml 按钮 bindtap 直接绑定这两个 handler，必须从 dataset 取 recordId
  // （旧实现签名是 (recordId, comment)，bindtap 传入的是事件对象，审核一直失败）

  onApproveCheckin(e) {
    const recordId = e.currentTarget.dataset.recordId
    if (!recordId) return
    wx.showModal({
      title: '通过打卡',
      editable: true,
      placeholderText: '审核意见（可选）',
      confirmText: '确认通过',
      success: (res) => {
        if (!res.confirm) return
        this._reviewCheckin('approve', recordId, (res.content || '').trim())
      }
    })
  },

  onRejectCheckin(e) {
    const recordId = e.currentTarget.dataset.recordId
    if (!recordId) return
    wx.showModal({
      title: '驳回打卡',
      editable: true,
      placeholderText: '驳回原因（必填）',
      confirmText: '确认驳回',
      success: (res) => {
        if (!res.confirm) return
        const comment = (res.content || '').trim()
        if (!comment) {
          wx.showToast({ title: '请填写驳回原因', icon: 'none' })
          return
        }
        this._reviewCheckin('reject', recordId, comment)
      }
    })
  },

  async _reviewCheckin(action, recordId, comment) {
    try {
      wx.showLoading({ title: '审核中...' })
      if (action === 'approve') {
        await taskApi.approveCheckin(recordId, comment)
      } else {
        await taskApi.rejectCheckin(recordId, comment)
      }
      wx.hideLoading()
      wx.setStorageSync('tasksDirty', Date.now())
      const cache = getApp().globalData.cache
      if (cache) {
        cache.invalidate('tasks:*')
        cache.invalidate('auth:getStats')
        cache.invalidate('catalog:getProgress')
      }
      wx.showToast({ title: action === 'approve' ? '审核通过' : '已驳回', icon: 'success' })
      this.loadTask()
    } catch (err) {
      wx.hideLoading()
      console.error('[_reviewCheckin] error:', err)
      wx.showToast({ title: (err && err.message) || '审核失败', icon: 'none' })
    }
  },

  // ========== 里程碑节点凭证审核（发布者/leader）==========

  onApproveMilestone(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.showModal({
      title: '通过节点凭证',
      editable: true,
      placeholderText: '审核意见（可选）',
      confirmText: '确认通过',
      success: (res) => {
        if (!res.confirm) return
        this._reviewMilestone('approve', id, (res.content || '').trim())
      }
    })
  },

  onRejectMilestone(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.showModal({
      title: '驳回节点凭证',
      editable: true,
      placeholderText: '驳回原因（必填）',
      confirmText: '确认驳回',
      success: (res) => {
        if (!res.confirm) return
        const comment = (res.content || '').trim()
        if (!comment) {
          wx.showToast({ title: '请填写驳回原因', icon: 'none' })
          return
        }
        this._reviewMilestone('reject', id, comment)
      }
    })
  },

  async _reviewMilestone(action, submissionId, comment) {
    try {
      wx.showLoading({ title: '审核中...' })
      if (action === 'approve') {
        await taskApi.approveMilestone(submissionId, comment)
      } else {
        await taskApi.rejectMilestone(submissionId, comment)
      }
      wx.hideLoading()
      wx.setStorageSync('tasksDirty', Date.now())
      const cache = getApp().globalData.cache
      if (cache) {
        cache.invalidate('tasks:*')
        cache.invalidate('auth:getStats')
      }
      wx.showToast({ title: action === 'approve' ? '已通过' : '已驳回', icon: 'success' })
      this.loadTask()
    } catch (err) {
      wx.hideLoading()
      console.error('[_reviewMilestone] error:', err)
      wx.showToast({ title: (err && err.message) || '审核失败', icon: 'none' })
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

  // 里程碑待审核凭证的图片预览
  previewMilestoneImage(e) {
    const { urls, current } = e.currentTarget.dataset
    if (!urls || !urls.length) return
    wx.previewImage({ urls, current })
  },

  onPullDownRefresh() {
    this.loadTask().then(() => wx.stopPullDownRefresh())
  }
})
