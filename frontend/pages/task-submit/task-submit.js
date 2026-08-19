const { checkLogin, requireLogin } = require('../../utils/auth')
const { call, uploadFile, extractSafeExt, compressImageIfNeeded } = require('../../utils/cloud')
const { taskApi } = require('../../services/api')

// 上传相关可调参数（对齐 note-publish 的 V1.1 加固策略）
const UPLOAD_CONFIG = {
  MAX_IMAGES: 3,
  // 单图体积硬上限，超过直接拒绝（避免必然超时的无效上传）
  MAX_IMAGE_SIZE: 10 * 1024 * 1024,
  // 单张上传超时（毫秒）
  UPLOAD_TIMEOUT: 60000,
  ALLOWED_EXT: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic']
}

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
    // 图片元信息（体积/扩展名）挂在实例上，不进 data，避免无谓的 setData 开销
    this.imageMetaMap = {}
    this.loadTask()
  },

  async loadTask() {
    try {
      const task = await taskApi.getDetail(this.data.taskId)
      const stars = '★'.repeat(task.starLevel || 0) + '☆'.repeat(5 - (task.starLevel || 0))
      const update = { task, stars }

      // 重新提交时，预填最近一次被驳回的提交内容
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
    // 受控 input 须 return 值，否则部分安卓机型中文输入法组合被打断（吞字）
    return e.detail.value
  },

  chooseImage() {
    const remaining = UPLOAD_CONFIG.MAX_IMAGES - this.data.images.length
    if (remaining <= 0) return

    wx.chooseMedia({
      count: remaining,
      mediaType: ['image'],
      // 关键：强制微信先压一轮。安卓/鸿蒙默认返回原图（单张 5-12MB），
      // 弱网下串行上传极易超时挂起 → 用户表现为「上传不上去」
      sizeType: ['compressed'],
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
          if (size > UPLOAD_CONFIG.MAX_IMAGE_SIZE) {
            rejected++
            return
          }
          this.imageMetaMap[path] = { size, ext: extractSafeExt(path, UPLOAD_CONFIG.ALLOWED_EXT, 'jpg') }
          accepted.push(path)
        })

        if (rejected > 0) {
          wx.showToast({ title: `${rejected} 张图片超过 10MB 已跳过`, icon: 'none' })
        }
        if (accepted.length) {
          this.setData({ images: [...this.data.images, ...accepted] })
        }
      },
      fail: (err) => {
        // 用户取消不提示；权限被拒时给出可操作指引
        const msg = (err && err.errMsg) || ''
        if (msg.indexOf('cancel') > -1) return
        console.error('[chooseImage] error:', err)
        if (msg.indexOf('auth') > -1 || msg.indexOf('permission') > -1) {
          wx.showModal({
            title: '需要相册权限',
            content: '请在「设置 - 隐私」中允许访问相册后重试',
            showCancel: false
          })
        } else {
          wx.showToast({ title: '选择图片失败，请重试', icon: 'none' })
        }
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

    // 提交前收起键盘：安卓/鸿蒙上 textarea 聚焦时的首次 tap 常被用于失焦，
    // 主动收起可避免用户误以为「点了没反应」
    try { wx.hideKeyboard && wx.hideKeyboard() } catch (e) {}

    this.setData({ submitting: true })

    try {
      // 先上传图片到云存储
      let cloudImages = []
      if (this.data.images.length > 0) {
        cloudImages = await this.uploadImages()
      }

      // 提交任务
      wx.showLoading({ title: '提交中...', mask: true })
      await taskApi.submit(this.data.taskId, this.data.content, cloudImages)
      wx.hideLoading()
      // 通知任务广场/成长中心强制刷新（任务状态已变为待认证）
      wx.setStorageSync('tasksDirty', Date.now())
      wx.showToast({ title: '提交成功', icon: 'success' })
      setTimeout(() => wx.navigateBack(), 1500)
    } catch (err) {
      wx.hideLoading()
      // 关键修复：原来这里只 console.error，上传失败后界面毫无反馈，
      // 用户看到的就是「图片传不上去、点提交没反应」
      console.error('[handleSubmit] error:', err)
      const msg = (err && (err.message || err.errMsg)) || '提交失败，请重试'
      if (msg.length > 12) {
        wx.showModal({
          title: '提交失败',
          content: `${msg}\n\n如反复失败，可尝试：减少图片数量、切换 Wi-Fi 后重试。`,
          confirmText: '知道了',
          showCancel: false
        })
      } else {
        wx.showToast({ title: msg, icon: 'none', duration: 2500 })
      }
    } finally {
      this.setData({ submitting: false })
    }
  },

  // 并发上传图片（最多 3 张），带进度提示与大图二次压缩
  async uploadImages() {
    const paths = this.data.images
    let finished = 0
    const total = paths.length
    const updateTip = () => {
      wx.showLoading({ title: `上传图片 ${finished}/${total}`, mask: true })
    }
    updateTip()

    const tasks = paths.map(async (localPath, i) => {
      // 已上传的云文件 ID 直接复用
      if (typeof localPath === 'string' && (localPath.startsWith('cloud://') || localPath.startsWith('http'))) {
        finished++
        updateTip()
        return localPath
      }
      const meta = this.imageMetaMap[localPath] || { size: 0, ext: extractSafeExt(localPath, UPLOAD_CONFIG.ALLOWED_EXT, 'jpg') }
      // 超过阈值的大图二次压缩，显著缩短弱网上传耗时
      const finalPath = await compressImageIfNeeded(localPath, meta.size)
      const rand = Math.random().toString(36).slice(2, 8)
      const cloudPath = `submissions/${this.data.taskId}/${Date.now()}_${i}_${rand}.${meta.ext}`
      const { fileID } = await uploadFile(cloudPath, finalPath, {
        timeout: UPLOAD_CONFIG.UPLOAD_TIMEOUT,
        fileLabel: '图片'
      })
      finished++
      updateTip()
      return fileID
    })

    // 并发上传，任一失败则整体失败并带出具体原因（err.message 已为用户可读文案）
    return Promise.all(tasks)
  }
})
