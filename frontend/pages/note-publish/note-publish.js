// pages/note-publish/note-publish.js - 笔记上传页（V1.0）
// 支持两种模式：自由笔记（不关联任务）/ 关联我已认领的任务
// 入口：成长页「写笔记」、成长页快捷提交区（?taskId=xx 预选任务）、启程引导任务
const { checkLogin } = require('../../utils/auth')
const { taskApi, notesApi } = require('../../services/api')
const { uploadFile } = require('../../utils/cloud')

Page({
  data: {
    noteContent: '',
    noteImages: [],
    noteAudio: '',           // 录音文件
    isRecording: false,      // 是否正在录音
    recordingTime: 0,        // 录音时长
    noteTaskIndex: 0,        // 0 = 不关联（自由笔记）
    taskPickerList: [{ id: '', title: '不关联（记为自由笔记）' }],
    submittingNote: false,
    presetTaskId: ''         // 快捷提交区带入的预选任务
  },

  onLoad(options) {
    if (!checkLogin()) {
      wx.redirectTo({ url: '/pages/login/login' })
      return
    }
    const presetTaskId = (options && options.taskId) || ''
    this.setData({ presetTaskId })
    this.loadClaimedTasks(presetTaskId)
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
  },

  onNoteInput(e) {
    this.setData({ noteContent: e.detail.value })
  },

  onNoteTaskChange(e) {
    this.setData({ noteTaskIndex: Number(e.detail.value) })
  },

  chooseNoteImage() {
    const remain = 3 - this.data.noteImages.length
    if (remain <= 0) {
      wx.showToast({ title: '最多 3 张图片', icon: 'none' })
      return
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      success: (res) => {
        const paths = (res.tempFiles || []).map(f => f.tempFilePath)
        this.setData({ noteImages: this.data.noteImages.concat(paths) })
      }
    })
  },

  removeNoteImage(e) {
    const { index } = e.currentTarget.dataset
    const noteImages = this.data.noteImages.slice()
    noteImages.splice(index, 1)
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
      this.setData({
        noteAudio: res.tempFilePath,
        recordingTime: Math.round(res.duration / 1000)
      })
      wx.showToast({ title: '录音完成', icon: 'success' })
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
        this.getRecorder().start({
          format: 'mp3',
          duration: 600000,      // 最长 10 分钟（RecorderManager 默认只有 1 分钟）
          sampleRate: 16000,
          numberOfChannels: 1,
          encodeBitRate: 48000
        })
      },
      fail: () => {
        wx.showModal({
          title: '需要录音权限',
          content: '请在设置中开启录音权限',
          showCancel: false
        })
      }
    })
  },

  // 停止录音（松开）
  stopRecording() {
    if (!this.data.isRecording) return
    this.getRecorder().stop()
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
    this.setData({ noteAudio: '', recordingTime: 0 })
  },

  async submitNote() {
    if (this.data.submittingNote) return
    const content = (this.data.noteContent || '').trim()
    if (!content && !this.data.noteImages.length && !this.data.noteAudio) {
      wx.showToast({ title: '请输入笔记内容或添加图片/录音', icon: 'none' })
      return
    }

    this.setData({ submittingNote: true })
    try {
      // 上传图片
      const images = []
      for (const path of this.data.noteImages) {
        const cloudPath = `notes/${Date.now()}_${Math.random().toString(36).substr(2, 6)}.jpg`
        const res = await uploadFile(cloudPath, path)
        images.push(res.fileID)
      }

      // 上传音频
      let audio = ''
      if (this.data.noteAudio) {
        const cloudPath = `notes/${Date.now()}_${Math.random().toString(36).substr(2, 6)}.mp3`
        const res = await uploadFile(cloudPath, this.data.noteAudio)
        audio = res.fileID
      }

      const taskIndex = this.data.noteTaskIndex
      const taskId = taskIndex > 0 ? (this.data.taskPickerList[taskIndex] || {}).id : undefined

      await notesApi.create({ taskId, content, images, audio })

      // 通知成长页强制刷新（其 onShow 有 30s 缓存节流）
      wx.setStorageSync('notesDirty', Date.now())
      wx.showToast({ title: taskId ? '笔记发布 +8 成长值' : '笔记发布成功', icon: 'none' })
      setTimeout(() => this.goBack(), 800)
    } catch (err) {
      console.error('[submitNote] error:', err)
      wx.showToast({ title: (err && err.message) || '发布失败，请重试', icon: 'none' })
      this.setData({ submittingNote: false })
    }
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
    // 页面退出时若还在录音，停掉并丢弃（onStop 回调里页面已销毁，setData 不会生效）
    if (this.data.isRecording && this.recorderManager) {
      this.recorderManager.stop()
    }
    if (this.audioCtx) {
      this.audioCtx.destroy()
      this.audioCtx = null
    }
  }
})
