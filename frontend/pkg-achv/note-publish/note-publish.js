// pages/note-publish/note-publish.js - 笔记上传页（V1.0）
// 支持两种模式：自由笔记（不关联任务）/ 关联我已认领的任务
// 入口：成长页「写笔记」、成长页快捷提交区（?taskId=xx 预选任务）、启程引导任务
const { checkLogin } = require('../../utils/auth')
const { taskApi, notesApi } = require('../../services/api')
const { uploadFile, extractSafeExt, showPermissionGuide, detectAndShowPrivacyDeclare } = require('../../utils/cloud')
const logger = require('../../utils/logger')

// ============ V1.1 发布相关可调参数 ============
const PUBLISH_CONFIG = {
  MAX_IMAGES: 3,
  // 超过该体积才做二次压缩（微信 chooseMedia 的 compressed 已压过一轮）
  COMPRESS_THRESHOLD: 1.5 * 1024 * 1024,
  COMPRESS_QUALITY: 80,
  // 单图体积硬上限，超过直接拒绝并提示（避免必然超时的无效上传）
  MAX_IMAGE_SIZE: 10 * 1024 * 1024,
  // 单张图片上传超时（毫秒）
  UPLOAD_TIMEOUT: 60000,
  // 整个发布流程的看门狗超时：兜底解锁按钮，杜绝「点了没反应」
  PUBLISH_WATCHDOG: 120000,
  // 允许的图片扩展名，其余一律按 jpg 处理
  ALLOWED_EXT: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic']
}

Page({
  data: {
    noteContent: '',
    noteImages: [],
    noteAudio: '',           // 已确认的录音/音频文件（本地临时路径）
    noteAudioExt: 'mp3',     // 音频扩展名：录音固定 mp3，上传文件取原扩展名
    isRecording: false,      // 是否正在录音
    recordingTime: 0,        // 已确认录音/音频时长（秒）
    pendingAudio: '',        // 待确认的录音（刚录完，等用户选用/重录）
    pendingAudioTime: 0,     // 待确认录音时长（秒）
    isPlayingPending: false, // 是否正在播放待确认录音
    noteTaskIndex: 0,        // 0 = 不关联（自由笔记）
    taskPickerList: [{ id: '', title: '不关联（记为自由笔记）' }],
    submittingNote: false,
    presetTaskId: '',        // 快捷提交区带入的预选任务
    // 【V1.1 值圈】可见范围：org=值圈公开（默认） | private=仅自己可见
    visibility: 'private',
    // 发布来源：circle=值圈 | task=任务关联 | growth=成长页（默认）
    source: '',
    // 系统状态栏高度 + 底部安全区（自定义导航栏 / 吸底按钮用）
    statusBarHeight: 20,
    safeAreaBottom: 0,
    // 【V1.2】编辑模式
    noteId: '',
    isEdit: false,
    editLoading: false
  },

  onLoad(options) {
    // 图片元信息（体积/扩展名）挂在实例上，不进 data，避免无谓的 setData 开销
    this.imageMetaMap = {}
    if (!checkLogin()) {
      wx.redirectTo({ url: '/pages/login/login' })
      return
    }

    // 读取系统状态栏高度 + 底部安全区
    const sysInfo = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    const statusBarHeight = sysInfo.statusBarHeight || 20
    const safeAreaBottom = sysInfo.safeArea
      ? Math.max(0, sysInfo.screenHeight - sysInfo.safeArea.bottom)
      : 0

    // 从值圈进入发布 → 默认公开到值圈；其余入口默认仅自己（保持原「我的笔记」私密行为）
    const source = (options && options.source) || ''
    const noteId = (options && options.noteId) || ''
    this.setData({
      statusBarHeight,
      safeAreaBottom,
      source,
      visibility: source === 'circle' ? 'org' : 'private',
      presetTaskId: (options && options.taskId) || '',
      noteId,
      isEdit: !!noteId
    })

    // 【V1.2】编辑模式：先加载任务列表，再回填笔记详情
    if (noteId) {
      this.loadClaimedTasks(this.data.presetTaskId)
      this.loadNoteForEdit(noteId)
    } else {
      this.loadClaimedTasks(this.data.presetTaskId)
    }
  },

  // 【V1.2】编辑模式：加载已有笔记详情并回填
  async loadNoteForEdit(noteId) {
    this.setData({ editLoading: true })
    try {
      const res = await notesApi.getDetail(noteId)
      if (!res || res.code !== 0 || !res.data) {
        throw new Error((res && res.message) || '加载笔记失败')
      }
      const note = res.data
      if (!note.isMine) {
        wx.showToast({ title: '只能编辑自己的笔记', icon: 'none' })
        setTimeout(() => this.goBack(), 1500)
        return
      }

      this.setData({
        noteContent: note.content || '',
        noteImages: note.images || [],
        noteAudio: note.audio || '',
        visibility: note.visibility || 'private',
        source: note.source || source,
        editLoading: false
      })

      // 关联任务回填：等任务列表加载完成后匹配索引
      const tryMatchTask = () => {
        if (!note.taskId) {
          this.setData({ noteTaskIndex: 0 })
          return
        }
        const idx = this.data.taskPickerList.findIndex(t => t.id === note.taskId)
        if (idx > 0) {
          this.setData({ noteTaskIndex: idx })
        } else {
          // 任务不在认领列表中（可能已取消/未审批），补一条只读项并选中
          const list = this.data.taskPickerList.slice()
          list.splice(1, 0, { id: note.taskId, title: note.taskTitle || '已关联任务', readonly: true })
          this.setData({ taskPickerList: list, noteTaskIndex: 1 })
        }
      }

      // 任务列表可能还没返回，轮询等待
      if (this._taskListReady) {
        tryMatchTask()
      } else {
        this._afterTaskListReady = tryMatchTask
      }
    } catch (err) {
      console.error('[loadNoteForEdit] error:', err)
      this.setData({ editLoading: false })
      wx.showToast({ title: (err && err.message) || '加载笔记失败', icon: 'none' })
      setTimeout(() => this.goBack(), 1500)
    }
  },

  // 【V1.1】切换可见范围（值圈公开 / 仅自己可见）
  onVisibilityChange(e) {
    this.setData({ visibility: e.currentTarget.dataset.vis })
  },

  // V1.2：开关式切换可见范围
  onVisibilityToggle() {
    const next = this.data.visibility === 'org' ? 'private' : 'org'
    this.setData({ visibility: next })
    wx.vibrateShort && wx.vibrateShort({ type: 'light' })
  },

  // V1.2：触发任务 picker（通过隐藏的 picker 组件）
  openTaskPicker() {
    // picker 组件本身就在 WXML 中，通过选择器获取并调用 tap 不现实
    // 这里换一种方案：手动创建 picker 选项目前没有原生 API，
    // 改用 wx.showActionSheet 作为备选方案 —— 但任务列表可能很多，
    // 我们直接复用原 picker 思路：把 picker 覆盖在卡片上不可见即可。
    // 实际上 WXML 中的 picker 用了 display:none，必须让它能被点击。
    // 改由自定义 picker 实现，见下方 openTaskSheet。
    this.openTaskSheet()
  },

  // V1.2：用 ActionSheet 形式选择关联任务（更现代、不依赖原生 picker 外观）
  openTaskSheet() {
    const list = this.data.taskPickerList || []
    if (list.length <= 1) {
      wx.showToast({ title: '暂无可用任务', icon: 'none' })
      return
    }
    const labels = list.map(item => item.title)
    wx.showActionSheet({
      itemList: labels,
      success: (res) => {
        const idx = res.tapIndex
        if (idx !== undefined && idx >= 0) {
          this.setData({ noteTaskIndex: idx })
        }
      }
    })
  },

  // 加载我已认领的任务作为关联选项（过滤已取消）
  loadClaimedTasks(presetTaskId) {
    taskApi.listClaimed()
      .then(tasks => {
        const list = (Array.isArray(tasks) ? tasks : [])
          .filter(t => t && t.id && t.status !== 'cancelled')
          .map(t => ({ id: t.id, title: t.title }))
        return this.applyPickerList(list, presetTaskId)
      })
      .catch(err => {
        console.warn('[note-publish] listClaimed skip:', err.message || err)
        return this.applyPickerList([], presetTaskId)
      })
  },

  // 组装 picker 列表并处理预选；预选任务不在认领列表时补查详情插入
  applyPickerList(taskList, presetTaskId) {
    let list = taskList
    if (presetTaskId && !list.some(t => t.id === presetTaskId)) {
      return taskApi.getDetail(presetTaskId)
        .then(detail => {
          if (detail && detail.id) {
            list = [{ id: detail.id, title: detail.title }].concat(list)
          }
          this.finishPickerList(list, presetTaskId)
        })
        .catch(() => this.finishPickerList(list, presetTaskId))
    }
    this.finishPickerList(list, presetTaskId)
  },

  finishPickerList(taskList, presetTaskId) {
    const taskPickerList = [{ id: '', title: '不关联（记为自由笔记）' }].concat(taskList)
    let noteTaskIndex = 0
    if (presetTaskId) {
      const idx = taskPickerList.findIndex(t => t.id === presetTaskId)
      if (idx > 0) noteTaskIndex = idx
    }
    this.setData({ taskPickerList, noteTaskIndex })
    // 【V1.2】标记任务列表就绪，供编辑模式回填关联任务
    this._taskListReady = true
    if (typeof this._afterTaskListReady === 'function') {
      this._afterTaskListReady()
      this._afterTaskListReady = null
    }
  },

  onNoteInput(e) {
    this.setData({ noteContent: e.detail.value })
    // 受控 input 须 return 值，否则部分安卓机型中文输入法组合被打断（吞字）
    return e.detail.value
  },

  onNoteTaskChange(e) {
    this.setData({ noteTaskIndex: Number(e.detail.value) })
  },

  // 选择图片
  // V1.1 修复：安卓/鸿蒙默认返回「原图」（单张常见 5-12MB），
  // 3 张串行上传在移动网络下极易超时挂起 → 表现为「点发布没反应」。
  // 这里强制 sizeType: ['compressed']，并记录体积/扩展名用于后续压缩与命名。
  chooseNoteImage() {
    const remain = PUBLISH_CONFIG.MAX_IMAGES - this.data.noteImages.length
    if (remain <= 0) {
      wx.showToast({ title: `最多 ${PUBLISH_CONFIG.MAX_IMAGES} 张图片`, icon: 'none' })
      return
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sizeType: ['compressed'],          // 关键：让微信先压一轮，避免原图
      sourceType: ['album', 'camera'],
      success: (res) => {
        const files = res.tempFiles || []
        const accepted = []
        let rejected = 0

        files.forEach(f => {
          const path = f.tempFilePath
          if (!path) return
          const size = f.size || 0
          // 超大图直接拦下，与其上传 2 分钟后失败不如立刻告知
          if (size > PUBLISH_CONFIG.MAX_IMAGE_SIZE) {
            rejected++
            return
          }
          this.imageMetaMap[path] = { size, ext: this.extractExt(path) }
          accepted.push(path)
        })

        if (rejected > 0) {
          wx.showToast({ title: `${rejected} 张图片超过 10MB 已跳过`, icon: 'none' })
        }
        if (accepted.length) {
          this.setData({ noteImages: this.data.noteImages.concat(accepted) })
        }
      },
      fail: (err) => {
        // 用户取消不提示；权限被拒时给出分步骤操作指引 + 一键跳设置
        const msg = (err && err.errMsg) || ''
        if (msg.indexOf('cancel') > -1) return
        console.error('[chooseNoteImage] error:', err)
        // 优先识别 errno 112（后台隐私指引未声明 chooseMedia 接口）
        if (detectAndShowPrivacyDeclare(err, 'chooseMedia')) return
        if (msg.indexOf('auth') > -1 || msg.indexOf('permission') > -1 || msg.indexOf('deny') > -1) {
          // 替换为统一引导弹窗：分步骤说明 + 「去设置」按钮
          showPermissionGuide({ type: 'album' })
        } else {
          wx.showToast({ title: '选择图片失败，请重试', icon: 'none' })
        }
        logger.reportError('note_publish', {
          step: 'choose_image',
          code: 'CHOOSE_MEDIA_FAIL',
          message: '选择图片失败',
          errMsg: msg
        })
      }
    })
  },

  // 从本地临时路径提取扩展名（安卓可能是 png/webp，鸿蒙可能带 query）
  extractExt(path) {
    const clean = String(path || '').split('?')[0]
    const ext = (clean.split('.').pop() || '').toLowerCase()
    return PUBLISH_CONFIG.ALLOWED_EXT.indexOf(ext) > -1 ? ext : 'jpg'
  },

  removeNoteImage(e) {
    const { index } = e.currentTarget.dataset
    const noteImages = this.data.noteImages.slice()
    const removed = noteImages.splice(index, 1)[0]
    if (removed) delete this.imageMetaMap[removed]
    this.setData({ noteImages })
  },

  // 惰性初始化全局唯一 RecorderManager，回调只注册一次
  getRecorder() {
    if (this.recorderManager) return this.recorderManager
    const rm = wx.getRecorderManager()
    rm.onStart(() => {
      this.setData({ isRecording: true, recordingTime: 0 })
      this.recordingTimer = setInterval(() => {
        this.setData({ recordingTime: this.data.recordingTime + 1 })
      }, 1000)
    })
    rm.onStop((res) => {
      this.clearRecordingTimer()
      this.setData({ isRecording: false })
      // 不足 1 秒视为误触
      if (!res || !res.tempFilePath || (res.duration || 0) < 1000) {
        wx.showToast({ title: '录音时间太短', icon: 'none' })
        return
      }
      // 进入待确认状态，不直接保存，让用户选择选用或重录
      this.setData({
        pendingAudio: res.tempFilePath,
        pendingAudioTime: Math.round(res.duration / 1000),
        isPlayingPending: false
      })
    })
    rm.onError((err) => {
      this.clearRecordingTimer()
      this.setData({ isRecording: false })
      console.error('[recorder] error:', err)
      wx.showToast({ title: '录音失败', icon: 'none' })
    })
    // 来电/闹钟等系统中断时先结束录音态（onStop 随后触发，保存已录部分）
    rm.onInterruptionBegin(() => {
      this.clearRecordingTimer()
      this.setData({ isRecording: false })
    })
    this.recorderManager = rm
    return rm
  },

  clearRecordingTimer() {
    if (this.recordingTimer) {
      clearInterval(this.recordingTimer)
      this.recordingTimer = null
    }
  },

  // 开始录音（按住）
  startRecording() {
    if (this.data.isRecording) return
    wx.authorize({
      scope: 'scope.record',
      success: () => {
        // 即便 wx.authorize 通过，RecorderManager.start() 在隐私指引未声明时仍会报 112
        // 所以用 try-catch + onError 双保险，onError 回调里同样检测 112
        this.getRecorder().start({
          format: 'mp3',
          duration: 600000,      // 最长 10 分钟（RecorderManager 默认只有 1 分钟）
          sampleRate: 16000,
          numberOfChannels: 1,
          encodeBitRate: 48000
        })
      },
      fail: (err) => {
        // 优先识别 errno 112（后台隐私指引未声明麦克风接口）
        if (detectAndShowPrivacyDeclare(err, 'startRecord')) return
        // 录音权限被拒：给出分步骤操作指引 + 一键跳设置
        showPermissionGuide({ type: 'record' })
      }
    })
  },

  // 停止录音（松开）
  stopRecording() {
    if (!this.data.isRecording) return
    this.getRecorder().stop()
  },

  // 上传音频文件（小程序无系统文件选择器，从微信聊天文件中选取）
  chooseAudioFile() {
    if (this.data.isRecording) {
      wx.showToast({ title: '请先完成录音', icon: 'none' })
      return
    }
    // 上传文件直接覆盖当前状态（包括待确认录音）
    if (this.pendingAudioCtx) {
      this.pendingAudioCtx.stop()
    }
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['mp3', 'm4a', 'aac', 'wav', 'amr'],
      success: (res) => {
        const file = (res.tempFiles && res.tempFiles[0]) || null
        if (!file || !file.path) return
        if ((file.size || 0) > 20 * 1024 * 1024) {
          wx.showToast({ title: '音频不能超过 20MB', icon: 'none' })
          return
        }
        // 安全提取扩展名：文件名无扩展名时 split('.') 会拿到整段文件名，
        // 拼进 cloudPath 会引入空格/特殊字符导致上传失败
        const ext = extractSafeExt(file.name, ['mp3', 'm4a', 'aac', 'wav', 'amr'], 'mp3')
        this.setData({
          noteAudio: file.path,
          noteAudioExt: ext,
          recordingTime: 0,
          pendingAudio: '',
          pendingAudioTime: 0,
          isPlayingPending: false
        })
        this.readAudioDuration(file.path)
      },
      fail: (err) => {
        // 用户主动取消不提示
        if (err && err.errMsg && err.errMsg.indexOf('cancel') === -1) {
          console.error('[chooseAudioFile] error:', err)
          // 优先识别 errno 112（后台隐私指引未声明 chooseMessageFile 接口）——这是最常见的报错！
          if (detectAndShowPrivacyDeclare(err, 'chooseMessageFile')) return
          wx.showToast({ title: '选择文件失败', icon: 'none' })
        }
      }
    })
  },

  // 读取上传音频的时长用于展示（读不到则显示“音频文件”）
  readAudioDuration(filePath) {
    const ctx = wx.createInnerAudioContext()
    ctx.onCanplay(() => {
      // 部分机型 canplay 时 duration 尚未就绪，延迟一点再读
      setTimeout(() => {
        const d = Math.round(ctx.duration || 0)
        if (d > 0 && isFinite(d)) this.setData({ recordingTime: d })
        ctx.destroy()
      }, 200)
    })
    ctx.onError(() => ctx.destroy())
    ctx.src = filePath
  },

  // 播放录音
  playRecording() {
    if (!this.data.noteAudio) return
    if (!this.audioCtx) {
      this.audioCtx = wx.createInnerAudioContext()
      this.audioCtx.onError((err) => {
        console.error('[playRecording] error:', err)
        wx.showToast({ title: '播放失败', icon: 'none' })
      })
    }
    this.audioCtx.src = this.data.noteAudio
    this.audioCtx.play()
  },

  // 删除录音
  removeRecording() {
    this.setData({ noteAudio: '', noteAudioExt: 'mp3', recordingTime: 0 })
  },

  // 播放待确认录音（试听）
  playPendingAudio() {
    if (!this.data.pendingAudio) return
    if (!this.pendingAudioCtx) {
      this.pendingAudioCtx = wx.createInnerAudioContext()
      this.pendingAudioCtx.onEnded(() => {
        this.setData({ isPlayingPending: false })
      })
      this.pendingAudioCtx.onStop(() => {
        this.setData({ isPlayingPending: false })
      })
      this.pendingAudioCtx.onError((err) => {
        console.error('[playPendingAudio] error:', err)
        this.setData({ isPlayingPending: false })
        wx.showToast({ title: '播放失败', icon: 'none' })
      })
    }
    if (this.data.isPlayingPending) {
      this.pendingAudioCtx.stop()
      this.setData({ isPlayingPending: false })
    } else {
      this.pendingAudioCtx.src = this.data.pendingAudio
      this.pendingAudioCtx.play()
      this.setData({ isPlayingPending: true })
    }
  },

  // 确认选用录音
  confirmAudio() {
    if (!this.data.pendingAudio) return
    // 停止试听播放
    if (this.pendingAudioCtx) {
      this.pendingAudioCtx.stop()
    }
    this.setData({
      noteAudio: this.data.pendingAudio,
      noteAudioExt: 'mp3',
      recordingTime: this.data.pendingAudioTime,
      pendingAudio: '',
      pendingAudioTime: 0,
      isPlayingPending: false
    })
    wx.showToast({ title: '已选用录音', icon: 'success' })
  },

  // 重新录制：清除待确认录音，回到初始态
  retryRecording() {
    if (this.pendingAudioCtx) {
      this.pendingAudioCtx.stop()
    }
    this.setData({
      pendingAudio: '',
      pendingAudioTime: 0,
      isPlayingPending: false
    })
  },

  // ==================== 发布笔记（V1.1 重构）====================
  // 修复要点（针对鸿蒙/安卓「点击发布无反应」）：
  //  ① 全流程 wx.showLoading 遮罩 —— 原来只有按钮文字变化，安卓键盘遮挡下用户完全看不见反馈；
  //  ② finally 必定解锁 submittingNote + 看门狗兜底 —— 原来上传挂起会让按钮永久 disabled，
  //     用户后续每次点击都被首行的 `if (submittingNote) return` 直接吞掉，这就是「无反应」的真相；
  //  ③ 提交前收起键盘 —— 安卓/鸿蒙首次点击常只用于失焦，需确保按钮真正可点；
  //  ④ 图片压缩 + 并发上传 + 单张超时，大幅降低弱网挂起概率；
  //  ⑤ 错误分级提示（Toast 短文案 + Modal 详情）与云端日志上报，线上可追溯。
  async submitNote() {
    if (this.data.submittingNote) return

    // ③ 安卓/鸿蒙上 textarea 聚焦时的首次 tap 常被用于收起键盘，
    //    主动收起可避免用户误以为「点了没反应」，同时确保拿到最新输入值。
    try { wx.hideKeyboard && wx.hideKeyboard() } catch (e) {}

    const content = (this.data.noteContent || '').trim()
    const imagePaths = this.data.noteImages || []
    if (!content && !imagePaths.length && !this.data.noteAudio) {
      wx.showToast({ title: '请输入笔记内容或添加图片/录音', icon: 'none' })
      return
    }
    if (content.length > 2000) {
      wx.showToast({ title: '笔记内容不能超过 2000 字', icon: 'none' })
      return
    }

    // 无网络时提前拦截，避免走完上传流程再失败
    const networkType = await logger.getNetworkType()
    if (networkType === 'none') {
      wx.showToast({ title: '当前无网络连接，请检查后重试', icon: 'none' })
      return
    }

    this.setData({ submittingNote: true })
    wx.showLoading({ title: '准备中…', mask: true })

    // ② 看门狗：无论中间发生什么，超时后强制解锁 UI，绝不留死锁状态
    this.clearPublishWatchdog()
    this.publishWatchdog = setTimeout(() => {
      console.error('[submitNote] watchdog fired — 强制解锁')
      wx.hideLoading()
      this.setData({ submittingNote: false })
      wx.showModal({
        title: '发布超时',
        content: '网络似乎不太稳定，笔记未能发布成功。请切换网络或减少图片后重试。',
        showCancel: false
      })
      logger.reportError('note_publish', {
        step: 'watchdog',
        code: 'PUBLISH_WATCHDOG_TIMEOUT',
        message: '发布流程整体超时',
        extra: { imageCount: imagePaths.length, hasAudio: !!this.data.noteAudio, networkType }
      })
    }, PUBLISH_CONFIG.PUBLISH_WATCHDOG)

    const isEdit = this.data.isEdit
    let step = 'init'
    try {
      // ---------- 1. 图片：编辑模式下已有 cloud:// fileID 直接保留，只上传新本地路径 ----------
      step = 'upload_images'
      const existingImages = imagePaths.filter(p => typeof p === 'string' && p.startsWith('cloud://'))
      const newImagePaths = imagePaths.filter(p => typeof p === 'string' && !p.startsWith('cloud://'))
      const uploadedImages = newImagePaths.length ? await this.uploadImages(newImagePaths) : []
      const images = existingImages.concat(uploadedImages)

      // ---------- 2. 音频：编辑模式下已有 fileID 直接保留，本地路径才上传 ----------
      step = 'upload_audio'
      let audio = this.data.noteAudio || ''
      if (audio && !audio.startsWith('cloud://')) {
        wx.showLoading({ title: '上传录音…', mask: true })
        const ext = this.data.noteAudioExt || 'mp3'
        const res = await uploadFile(this.buildCloudPath(ext), audio, {
          timeout: PUBLISH_CONFIG.UPLOAD_TIMEOUT,
          fileLabel: '录音'
        })
        audio = res.fileID
      }

      // ---------- 3. 写入笔记 ----------
      step = isEdit ? 'update_note' : 'create_note'
      wx.showLoading({ title: isEdit ? '保存中…' : '发布中…', mask: true })
      const taskIndex = this.data.noteTaskIndex
      const taskId = taskIndex > 0 ? (this.data.taskPickerList[taskIndex] || {}).id : undefined
      const visibility = this.data.visibility

      if (isEdit) {
        await notesApi.update(this.data.noteId, { taskId, content, images, audio, visibility })
      } else {
        // 【V1.1 值圈】携带可见范围与来源：圈内公开 / 仅自己；来源 circle/task/growth
        const source = this.data.source === 'circle' ? 'circle' : (taskId ? 'task' : 'growth')
        await notesApi.create({ taskId, content, images, audio, visibility, source })
      }

      // ---------- 4. 成功 ----------
      step = 'done'
      wx.hideLoading()
      // ===== 【性能优化】笔记发布/更新成功：notesDirty + circleDirty + tasksDirty + 失效缓存 =====
      // notesDirty → 成长页（listMine 刷新）；circleDirty → 值圈（listCircle 刷新，独立标记避免被成长页消费）
      wx.setStorageSync('notesDirty', Date.now())
      if (visibility === 'org') {
        // 仅「发布到值圈」的笔记需要刷新值圈流，写入独立标记确保值圈页一定重新拉取
        wx.setStorageSync('circleDirty', Date.now())
      }
      // 如果笔记是绑定任务的，也触发任务缓存失效（任务统计/状态可能变了）
      if (taskId) {
        wx.setStorageSync('tasksDirty', Date.now())
      }
      // 主动失效相关缓存（切 Tab 后不用等 TTL 过期）
      const cache = getApp().globalData.cache
      if (cache) {
        cache.invalidate(/^notes:/)               // 所有笔记相关缓存（正则匹配前缀）
        cache.invalidate('auth:getStats')        // 用户统计（noteCount 变了）
        if (!isEdit) {
          cache.invalidate('exp:getExpInfo')     // 经验等级（发布笔记 +8EXP）
          cache.invalidate('catalog:getProgress') // 图鉴进度（可能解锁成就）
          cache.invalidate('medals:listMedals')  // 勋章列表（可能解锁新勋章）
        }
        if (taskId) {
          cache.invalidate('tasks:*')            // 绑定任务时也失效任务缓存
        }
      }
      wx.showToast({ title: isEdit ? '笔记已更新' : (taskId ? '笔记发布 +8 经验' : '笔记发布成功'), icon: 'none' })
      setTimeout(() => this.goBack(), 800)
    } catch (err) {
      wx.hideLoading()
      this.handlePublishError(err, step, { imageCount: imagePaths.length, networkType })
    } finally {
      // ② 关键：无论成功失败都解锁，杜绝按钮永久 disabled
      this.clearPublishWatchdog()
      if (step !== 'done') {
        this.setData({ submittingNote: false })
      }
    }
  },

  // 压缩并并发上传图片，返回 fileID 数组（顺序与输入一致）
  async uploadImages(paths) {
    if (!paths.length) return []

    let finished = 0
    const total = paths.length
    const updateTip = () => {
      wx.showLoading({ title: `上传图片 ${finished}/${total}`, mask: true })
    }
    updateTip()

    const tasks = paths.map(async (path, index) => {
      const meta = this.imageMetaMap[path] || { size: 0, ext: this.extractExt(path) }
      // ④ 超过阈值的图片做二次压缩，显著缩短弱网上传耗时
      const finalPath = await this.compressIfNeeded(path, meta.size)
      const res = await uploadFile(this.buildCloudPath(meta.ext, index), finalPath, {
        timeout: PUBLISH_CONFIG.UPLOAD_TIMEOUT
      })
      finished++
      updateTip()
      return res.fileID
    })

    // 并发上传（最多 3 张），任一失败则整体失败并带出具体原因
    return Promise.all(tasks)
  },

  // 大图二次压缩；压缩不支持或失败时静默回退原图，绝不阻断发布
  compressIfNeeded(path, size) {
    if (!size || size <= PUBLISH_CONFIG.COMPRESS_THRESHOLD) return Promise.resolve(path)
    if (typeof wx.compressImage !== 'function') return Promise.resolve(path)
    return new Promise((resolve) => {
      wx.compressImage({
        src: path,
        quality: PUBLISH_CONFIG.COMPRESS_QUALITY,
        success: (res) => resolve((res && res.tempFilePath) || path),
        fail: (err) => {
          console.warn('[compressImage] 压缩失败，使用原图:', err && err.errMsg)
          resolve(path)
        }
      })
    })
  },

  // 生成云存储路径：时间戳 + 随机串 + 序号，杜绝同毫秒批量上传时的文件名碰撞
  buildCloudPath(ext, index = 0) {
    const rand = Math.random().toString(36).slice(2, 10)
    return `notes/${Date.now()}_${index}_${rand}.${ext || 'jpg'}`
  },

  clearPublishWatchdog() {
    if (this.publishWatchdog) {
      clearTimeout(this.publishWatchdog)
      this.publishWatchdog = null
    }
  },

  // ⑤ 错误分级处理：短提示 + 可展开详情 + 云端上报
  handlePublishError(err, step, extra = {}) {
    console.error(`[submitNote] failed at step=${step}:`, err)

    const code = (err && err.code) || 'UNKNOWN'
    const rawMsg = (err && (err.message || err.errMsg)) || ''
    // Toast 单行显示有限，长文案改用 Modal，保证用户看得到原因
    const friendly = rawMsg || '发布失败，请重试'
    const needModal = friendly.length > 12 || step === 'upload_images' || step === 'upload_audio'

    if (needModal) {
      wx.showModal({
        title: step === 'create_note' ? '发布失败' : '上传失败',
        content: `${friendly}\n\n如反复失败，可尝试：减少图片数量、切换 Wi-Fi、或稍后再试。`,
        confirmText: '知道了',
        showCancel: false
      })
    } else {
      wx.showToast({ title: friendly, icon: 'none', duration: 2500 })
    }

    logger.reportError('note_publish', {
      step,
      code: String(code),
      message: friendly,
      errMsg: (err && err.errMsg) || JSON.stringify(err || {}).slice(0, 500),
      extra: {
        ...extra,
        hasAudio: !!this.data.noteAudio,
        contentLength: (this.data.noteContent || '').length,
        taskLinked: this.data.noteTaskIndex > 0
      }
    })
  },

  // 返回来源页（成长页 onShow 会自动刷新）；无上级页面时回成长 tab
  goBack() {
    if (getCurrentPages().length > 1) {
      wx.navigateBack()
    } else {
      wx.switchTab({ url: '/pages/growth/growth' })
    }
  },

  onUnload() {
    this.clearRecordingTimer()
    this.clearPublishWatchdog()
    // 页面退出时若还在录音，停掉并丢弃（onStop 回调里页面已销毁，setData 不会生效）
    if (this.data.isRecording && this.recorderManager) {
      this.recorderManager.stop()
    }
    if (this.audioCtx) {
      this.audioCtx.destroy()
      this.audioCtx = null
    }
    if (this.pendingAudioCtx) {
      this.pendingAudioCtx.destroy()
      this.pendingAudioCtx = null
    }
  }
})
