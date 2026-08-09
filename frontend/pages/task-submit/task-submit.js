const { checkLogin, requireLogin } = require('../../utils/auth')
const { call, uploadFile } = require('../../utils/cloud')
const { taskApi } = require('../../services/api')

Page({
  data: {
    taskId: '',
    task: null,
    content: '',
    images: [],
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

  async loadTask() {
    try {
      const task = await taskApi.getDetail(this.data.taskId)
      const stars = '\u2605'.repeat(task.starLevel || 0) + '\u2606'.repeat(5 - (task.starLevel || 0))
      const update = { task, stars }

      // \u91cd\u65b0\u63d0\u4ea4\u65f6\uff0c\u9884\u586b\u6700\u8fd1\u4e00\u6b21\u88ab\u9a73\u56de\u7684\u63d0\u4ea4\u5185\u5bb9
      if (this.data.isResubmit) {
        const history = task.submissionHistory || []
        const lastRejected = history.find(item => item.status === 'rejected')
          || (task.submission && task.submission.status === 'rejected' ? task.submission : null)
        if (lastRejected) {
          update.content = lastRejected.content || ''
          update.images = lastRejected.images || []
        }
      }

      this.setData(update)
    } catch (err) {
      console.error('[loadTask] error:', err)
    }
  },

  onContentInput(e) {
    this.setData({ content: e.detail.value })
  },

  chooseImage() {
    const remaining = 3 - this.data.images.length
    if (remaining <= 0) return

    wx.chooseMedia({
      count: remaining,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const newImages = res.tempFiles.map(f => f.tempFilePath)
        this.setData({ images: [...this.data.images, ...newImages] })
      }
    })
  },

  previewImage(e) {
    const index = e.currentTarget.dataset.index
    wx.previewImage({
      current: this.data.images[index],
      urls: this.data.images
    })
  },

  async handleSubmit() {
    if (!this.data.content.trim()) {
      return wx.showToast({ title: '请填写完成说明', icon: 'none' })
    }

    this.setData({ submitting: true })

    try {
      // 先上传图片到云存储
      let cloudImages = []
      if (this.data.images.length > 0) {
        wx.showLoading({ title: '上传图片中...' })
        cloudImages = await this.uploadImages()
      }

      // 提交任务
      wx.showLoading({ title: '提交中...' })
      await taskApi.submit(this.data.taskId, this.data.content, cloudImages)
      wx.hideLoading()
      // 通知任务广场/成长中心强制刷新（任务状态已变为待认证）
      wx.setStorageSync('tasksDirty', Date.now())
      wx.showToast({ title: '提交成功', icon: 'success' })
      setTimeout(() => wx.navigateBack(), 1500)
    } catch (err) {
      wx.hideLoading()
      console.error('[handleSubmit] error:', err)
    } finally {
      this.setData({ submitting: false })
    }
  },

  async uploadImages() {
    const results = []
    for (let i = 0; i < this.data.images.length; i++) {
      const localPath = this.data.images[i]
      // 已上传的云文件 ID 直接复用
      if (typeof localPath === 'string' && (localPath.startsWith('cloud://') || localPath.startsWith('http'))) {
        results.push(localPath)
        continue
      }
      const ext = localPath.split('.').pop() || 'png'
      const cloudPath = `submissions/${this.data.taskId}/${Date.now()}_${i}.${ext}`
      const { fileID } = await uploadFile(cloudPath, localPath)
      results.push(fileID)
    }
    return results
  }
})
