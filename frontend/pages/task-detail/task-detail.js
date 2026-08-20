const { checkLogin, getCurrentUser, requireLogin } = require('../../utils/auth')
const { taskApi } = require('../../services/api')
const { requestSubscribeMessage, uploadFile, extractSafeExt, compressImageIfNeeded, showPermissionGuide, detectAndShowPrivacyDeclare } = require('../../utils/cloud')
const { TEMPLATE_REJECTED, TEMPLATE_DEADLINE, TEMPLATE_SUBMITTED, TEMPLATE_CHECKIN_SUBMITTED, TEMPLATE_CHECKIN_APPROVED, TEMPLATE_CHECKIN_REJECTED, TEMPLATE_CHECKIN_REMINDER } = require('../../config/notification')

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
    // 打卡方式适配（photo 拍照 / location 定位 / note 文字记录）
    checkinMethod: 'photo',
    checkinLocation: null,   // {latitude, longitude, name, address}
    checkinFile: null,       // {name, path, size, sizeText}
    locating: false,
    checkedInToday: false,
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
    // V1.1 任务5：认领名额
    isMultiClaim: false,   // 是否多人任务
    maxClaimants: 1,       // 认领上限
    claimedCount: 0,       // 已认领人数
    remainingSlots: 0,     // 剩余名额
    isFull: false,         // 是否满员
    isClaimer: false,      // 当前用户是否已认领
    showFullTip: false     // 是否展示「名额已满」提示
  },

  onLoad(options) {
    this.setData({
      taskId: options.id,
      isGuest: !checkLogin()
    })
    // 成长中心「上传照片/上传定位/上传文件」按钮入口：?action=checkin 自动展开打卡面板
    this._autoCheckin = options.action === 'checkin'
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
          this.setData({ checkinRecords: this.decorateCheckinRecords(records) })
        }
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

  // 打卡方式 + 今日是否已打卡；处理 ?action=checkin 的自动展开
  updateCheckinState() {
    const task = this.data.task
    if (!task || task.taskType !== 'checkin') return
    const user = getCurrentUser()
    const checkinMethod = (task.checkinConfig && task.checkinConfig.checkinMethod) || 'photo'
    const now = new Date()
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const checkedInToday = !!user && (this.data.checkinRecords || [])
      .some(r => r.userId === user.userId && r.checkinDate === todayStr)

    this.setData({ checkinMethod, checkedInToday }, () => {
      if (!this._autoCheckin) return
      this._autoCheckin = false
      if (this.data.canCheckin && !checkedInToday) {
        this.setData({ showCheckinForm: true }, () => {
          wx.pageScrollTo({ selector: '.checkin-form', duration: 300 })
        })
      }
    })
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

    // 编辑/撤销：员工仅限自己发布的任务，管理者（leader/admin）不限
    const canManage = isPublisher || isApprover
    if (task.status === 'open' && canManage) {
      canEdit = true
    }
    if (['open', 'in_progress', 'pending'].includes(task.status) && canManage) {
      canCancel = true
    }

    this.setData({
      showActions: canClaim || canSubmit || canUnclaim || canCertify || canResubmit || canEdit || canCancel || canCheckin || canReviewCheckin,
      canClaim, canSubmit, canUnclaim, canCertify, canResubmit, canEdit, canCancel,
      canCheckin, canReviewCheckin,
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
    // 受控 input 须 return 值，否则部分安卓机型中文输入法组合被打断（吞字）
    return e.detail.value
  },

  // ========== 打卡附件上传（V1.2 接入 file-uploader 新组件，替代原 chooseImage + chooseMessageFile 两套逻辑）==========

  /**
   * 组件每次文件变更时：同步到 this._checkinUploaderList（不进 data，避免不必要的重渲染
   */
  onCheckinUploaderChange(e) {
    this._checkinUploaderList = e.detail.fileList || []
  },

  /**
   * 组件抛出的错误：统一 Toast 提示
   */
  onCheckinUploaderError(e) {
    const msg = (e.detail && e.detail.message) || '上传失败，请重试'
    wx.showToast({ title: msg, icon: 'none', duration: 2500 })
  },

  // ========== 定位打卡 ==========

  // 获取当前位置（wx.getLocation，gcj02 与腾讯地图坐标系一致）
  getCheckinLocation() {
    this.setData({ locating: true })
    wx.getLocation({
      type: 'gcj02',
      isHighAccuracy: true,
      success: (res) => {
        this.setData({
          locating: false,
          checkinLocation: {
            latitude: res.latitude,
            longitude: res.longitude,
            name: '',
            address: `${res.latitude.toFixed(6)}, ${res.longitude.toFixed(6)}`
          }
        })
      },
      fail: (err) => {
        this.setData({ locating: false })
        console.error('[getCheckinLocation] error:', err)
        const errMsg = (err && err.errMsg) || ''
        // 优先识别 errno 112（后台隐私指引未声明 getLocation 接口）
        if (detectAndShowPrivacyDeclare(err, 'getLocation')) return
        if (errMsg.includes('auth deny') || errMsg.includes('authorize') || errMsg.includes('deny')) {
          // 位置权限被拒：分步骤引导 + 一键跳设置（复用统一弹窗
          showPermissionGuide({ type: 'location' })
        } else {
          wx.showToast({ title: '定位失败，可改用地图选点', icon: 'none' })
        }
      }
    })
  },

  // 在地图上选择位置（自动定位不准时的备用入口）
  chooseCheckinLocation() {
    wx.chooseLocation({
      success: (res) => {
        this.setData({
          checkinLocation: {
            latitude: res.latitude,
            longitude: res.longitude,
            name: res.name || '',
            address: res.address || ''
          }
        })
      },
      fail: (err) => {
        const errMsg = (err && err.errMsg) || ''
        // 优先识别 errno 112（后台隐私指引未声明 chooseLocation 接口，复用 getLocation 文案
        if (detectAndShowPrivacyDeclare(err, 'getLocation')) return
        if (errMsg.includes('auth deny') || errMsg.includes('authorize') || errMsg.includes('deny')) {
          // 位置权限被拒：分步骤引导 + 一键跳设置
          showPermissionGuide({ type: 'location' })
        }
        // 用户取消选点：静默
      }
    })
  },

  clearCheckinLocation() {
    this.setData({ checkinLocation: null })
  },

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

  /**
   * 按当前打卡方式取对应的 file-uploader 组件实例
   * photo 方式 → checkinPhotoUploader
   * note  方式 → checkinNoteUploader
   * location 方式 → 返回 null（仅定位+文字）
   */
  _getCurrentUploader() {
    const method = this.data.checkinMethod
    if (method === 'photo') return this.selectComponent('#checkinPhotoUploader')
    if (method === 'note')  return this.selectComponent('#checkinNoteUploader')
    return null
  },

  async submitCheckin() {
    const { checkinMethod, checkinContent, checkinLocation } = this.data

    // —— 1. 非附件类校验（定位/文字）
    if (checkinMethod === 'location' && !checkinLocation) {
      wx.showToast({ title: '请先获取打卡位置', icon: 'none' })
      return
    }

    // —— 2. 通过组件拿到纯净的 images + files（组件已完成上传、状态校验
    let v = { ok: true, images: [], files: [] }
    const uploader = this._getCurrentUploader()
    if (uploader) {
      v = uploader.validateAndGet()
      // 组件内已校验 required：photo 要求至少 1 张图；note 不 required 但至少内容或附件要有
      if (!v.ok) {
        wx.showToast({ title: v.message, icon: 'none', duration: 2500 })
        return
      }
      // note 方式特殊：文字 + 附件 至少一项
      if (checkinMethod === 'note' && !checkinContent.trim() && v.images.length + v.files.length === 0) {
        wx.showToast({ title: '请填写打卡内容或上传文件', icon: 'none' })
        return
      }
    }

    // 打卡提交：在点击手势同步栈内请求「打卡提交/驳回/截止」订阅
    // 注：TEMPLATE_CHECKIN_SUBMITTED 与 TEMPLATE_CHECKIN_REMINDER 共用同一模板 ID，
    // 每次打卡授权同时也在为「每日打卡提醒」补充 1 条发送额度
    const tmplIds = [TEMPLATE_CHECKIN_SUBMITTED, TEMPLATE_CHECKIN_REJECTED, TEMPLATE_DEADLINE].filter(Boolean)
    if (tmplIds.length) requestSubscribeMessage(tmplIds)

    try {
      // 组件内部选择完成后自动异步上传（组件内有进度条，这里不需要额外 Loading 附件
      wx.showLoading({ title: '打卡中...', mask: true })
      await taskApi.createCheckin(this.data.taskId, {
        content: checkinContent,
        images: v.images,
        location: checkinMethod === 'location' ? checkinLocation : null,
        files:  v.files
      })
      wx.hideLoading()
      // ===== 【性能优化】打卡成功：tasksDirty + 失效缓存 =====
      wx.setStorageSync('tasksDirty', Date.now())
      const cache = getApp().globalData.cache
      if (cache) {
        cache.invalidate('tasks:*')
        cache.invalidate('auth:getStats')
        cache.invalidate('catalog:getProgress') // 连续打卡可能解锁成就
      }
      wx.showToast({ title: '打卡成功', icon: 'success' })
      this.setData({
        showCheckinForm: false,
        checkinContent: '',
        checkinLocation: null
        // checkinImages / checkinFile 由组件内部维护，无需再清
      })
      this._checkinUploaderList = []
      // 重新加载任务和打卡记录
      this.loadTask()
    } catch (err) {
      wx.hideLoading()
      console.error('[submitCheckin] error:', err)
      wx.showToast({ title: (err && err.message) || '打卡失败', icon: 'none' })
    }
  },

  async approveCheckin(recordId, comment) {
    try {
      wx.showLoading({ title: '审核中...' })
      await taskApi.approveCheckin(recordId, comment)
      wx.hideLoading()
      // ===== 【性能优化】审核通过：tasksDirty + 失效缓存 =====
      wx.setStorageSync('tasksDirty', Date.now())
      const cache = getApp().globalData.cache
      if (cache) {
        cache.invalidate('tasks:*')
        cache.invalidate('auth:getStats')
        cache.invalidate('catalog:getProgress') // 审核通过可能解锁成就
      }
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
      // ===== 【性能优化】驳回：tasksDirty + 失效缓存 =====
      wx.setStorageSync('tasksDirty', Date.now())
      const cache = getApp().globalData.cache
      if (cache) {
        cache.invalidate('tasks:*')
        cache.invalidate('auth:getStats')
      }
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
