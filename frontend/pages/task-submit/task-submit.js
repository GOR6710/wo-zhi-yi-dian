// pages/task-submit/task-submit.js —— 任务提交完成凭证（V1.2 接入 file-uploader 混合上传组件）
// 功能：提交完成说明 + 图片（≤3）+ 文档（≤2）总共最多 4 个附件
// 组件：file-uploader（负责选、校验、上传、进度、预览、删除；本页面只关心提交

const { checkLogin, requireLogin } = require('../../utils/auth')
const { call } = require('../../utils/cloud')
const { taskApi } = require('../../services/api')

Page({
  data: {
    taskId: '',
    task: null,
    content: '',
    // 组件同步过来的完整文件列表（仅用于 onShow 展示/调试；真实提交走组件 validateAndGet
    fileList: [],
    submitting: false,
    stars: '',
    isResubmit: false
  },

  onLoad(options) {
    if (!requireLogin(() => {})) { wx.navigateBack(); return }
    const isResubmit = options.resubmit === '1'
    this.setData({ taskId: options.id, isResubmit })
    this.loadTask()
  },

  /**
   * 从后端拉取任务详情（用于关联任务摘要、星级、重新提交时回填内容
   */
  async loadTask() {
    try {
      const task = await taskApi.getDetail(this.data.taskId)
      const stars = '★'.repeat(task.starLevel || 0) + '☆'.repeat(5 - (task.starLevel || 0))
      const update = { task, stars }

      // 重新提交时：回填最近一次被驳回的提交内容（文字）
      if (this.data.isResubmit) {
        const history = task.submissionHistory || []
        const lastRejected = history.find(item => item.status === 'rejected')
          || (task.submission && task.submission.status === 'rejected' ? task.submission : null)
        if (lastRejected) {
          update.content = lastRejected.content || ''
          // 旧数据只有 images（纯数组字符串），回填到组件需要 setImages 接口——但组件是受控列表，这里不做回填（避免 fileID 重复上传）
          // 只在 page 上提示用户
          if (Array.isArray(lastRejected.images) && lastRejected.images.length > 0) {
            wx.showToast({ title: '请重新上传凭证图片', icon: 'none', duration: 2000 })
          }
        }
      }
      this.setData(update)
    } catch (err) {
      console.error('[loadTask] error:', err)
    }
  },

  /**
   * textarea 受控输入（安卓中文输入法组合不被打断）
   */
  onContentInput(e) {
    this.setData({ content: e.detail.value })
    return e.detail.value
  },

  /**
   * 组件每次文件变更（添加/删除/上传完成）同步一份到页面 data
   */
  onFilesChange(e) {
    this.setData({ fileList: e.detail.fileList || [] })
  },

  /**
   * 组件发生格式/大小/权限/上传失败等错误时统一提示
   */
  onFilesError(e) {
    const msg = (e.detail && e.detail.message) || '上传失败，请重试'
    wx.showToast({ title: msg, icon: 'none', duration: 2500 })
  },

  /**
   * 提交按钮：先通过组件拿到纯净的 images + files，再调用 taskApi.submit
   */
  async handleSubmit() {
    if (this.data.submitting) return
    if (!this.data.content.trim()) {
      return wx.showToast({ title: '请填写完成说明', icon: 'none' })
    }

    // —— 提交前主动失焦键盘（安卓/鸿蒙首次 tap 常被用于收起键盘，避免“点了没反应”）
    try { wx.hideKeyboard && wx.hideKeyboard() } catch (e) {}

    // —— 1. 调组件校验并拿到纯净数据
    const uploader = this.selectComponent('#uploader')
    if (!uploader) {
      return wx.showToast({ title: '上传组件未就绪，请重试', icon: 'none' })
    }
    const v = uploader.validateAndGet()
    if (!v.ok) {
      return wx.showToast({ title: v.message, icon: 'none', duration: 2500 })
    }

    this.setData({ submitting: true })

    try {
      wx.showLoading({ title: '提交中...', mask: true })
      // —— 2. taskApi.submit 新增第 4 个参数 files: [{name,fileID,size}]
      await taskApi.submit(this.data.taskId, this.data.content, v.images, v.files)
      wx.hideLoading()
      // ===== 【性能优化】提交成功：tasksDirty + 失效缓存 =====
      // —— 3. 通知任务广场/成长中心强制刷新（状态已变为待认证）
      wx.setStorageSync('tasksDirty', Date.now())
      // 主动失效相关缓存（切 Tab 后不用等 TTL 过期）
      const cache = getApp().globalData.cache
      if (cache) {
        cache.invalidate('tasks:*')               // 所有任务列表状态变了
        cache.invalidate('auth:getStats')        // 用户统计（pending/completed 计数变了）
        cache.invalidate('catalog:getProgress') // 图鉴进度（任务完成可能解锁成就）
        cache.invalidate('medals:listMedals')   // 勋章列表（可能解锁新勋章）
      }
      wx.showToast({ title: '提交成功', icon: 'success' })
      setTimeout(() => wx.navigateBack(), 1500)
    } catch (err) {
      wx.hideLoading()
      console.error('[handleSubmit] error:', err)
      const msg = (err && (err.message || err.errMsg)) || '提交失败，请重试'
      if (msg.length > 12) {
        wx.showModal({
          title: '提交失败',
          content: `${msg}\n\n如反复失败，可尝试：减少附件数量、切换 Wi-Fi 后重试。`,
          confirmText: '知道了',
          showCancel: false
        })
      } else {
        wx.showToast({ title: msg, icon: 'none', duration: 2500 })
      }
    } finally {
      this.setData({ submitting: false })
    }
  }
})
