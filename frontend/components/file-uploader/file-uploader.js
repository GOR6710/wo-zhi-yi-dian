// components/file-uploader/file-uploader.js —— 统一混合上传组件（图片 + 文档）
// 解决每个页面重复写 chooseImage / chooseMessageFile / 上传进度 / 预览 / 删除 的问题
// 对外 props：scene、maxImages、maxDocuments、required
// 对外事件：bind:change（每次文件变更传出完整列表）、bind:error（格式/大小/权限错误）

const {
  FILE_TYPE_CONFIG,
  extractSafeExt,
  compressImageIfNeeded,
  uploadFile,
  formatBytes,
  detectKindByExt,
  showPermissionGuide,
  detectAndShowPrivacyDeclare
} = require('../../utils/cloud')

// 场景 → 默认配置（props 覆盖默认）
const SCENE_PRESETS = {
  'task-submit':  { maxImages: 3, maxDocuments: 2, totalSizeLimit: 25 * 1024 * 1024 },
  'checkin-note': { maxImages: 3, maxDocuments: 1, totalSizeLimit: 20 * 1024 * 1024 },
  'note':         { maxImages: 3, maxDocuments: 0, totalSizeLimit: 15 * 1024 * 1024 },
  'pvp':          { maxImages: 3, maxDocuments: 0, totalSizeLimit: 15 * 1024 * 1024 }
}

Component({
  /**
   * 组件属性
   */
  properties: {
    // 场景名：决定默认值（task-submit / checkin-note / note / pvp）
    scene: { type: String, value: 'task-submit' },
    // 图片上限（0 表示禁止图片
    maxImages: { type: Number, value: -1 },
    // 文档上限（0 表示禁止文档
    maxDocuments: { type: Number, value: -1 },
    // 是否至少需要 1 个附件（UI 上展示「必传
    required: { type: Boolean, value: false }
  },

  /**
   * 组件内部数据
   */
  data: {
    // 文件统一模型：{ id, kind, status, progress, name, size, sizeText, ext, localPath, fileID, errorMsg }
    fileList: [],
    // 用于 UI 上的计数：已用图片 / 剩余图片
    usedImages: 0,
    remainImages: 0,
    // 用于 UI 上的计数：已用文档 / 剩余文档
    usedDocuments: 0,
    remainDocuments: 0,
    // 最终生效的限制（scene 预设 + props 覆盖后
    effMaxImages: 3,
    effMaxDocuments: 2,
    effTotalSizeLimit: 25 * 1024 * 1024
  },

  lifetimes: {
    // 组件挂载时计算最终生效的限制值
    attached() {
      const preset = SCENE_PRESETS[this.properties.scene] || SCENE_PRESETS['task-submit']
      const effMaxImages = this.properties.maxImages >= 0 ? this.properties.maxImages : preset.maxImages
      const effMaxDocuments = this.properties.maxDocuments >= 0 ? this.properties.maxDocuments : preset.maxDocuments
      const effTotalSizeLimit = preset.totalSizeLimit
      this.setData({ effMaxImages, effMaxDocuments, effTotalSizeLimit })
      this._refreshCounts()
    }
  },

  methods: {
    /**
     * 重新计算已用/剩余数量，同步给父组件 change 事件
     */
    _refreshCounts() {
      const list = this.data.fileList
      const usedImages = list.filter(f => f.kind === 'image').length
      const usedDocuments = list.filter(f => f.kind === 'document').length
      this.setData({
        usedImages,
        remainImages: Math.max(0, this.data.effMaxImages - usedImages),
        usedDocuments,
        remainDocuments: Math.max(0, this.data.effMaxDocuments - usedDocuments)
      })
      // 对外同步：传出剔除 pending / error 的有效文件
      const cleanList = list.filter(f => f.status !== 'error')
      this.triggerEvent('change', { fileList: cleanList })
    },

    /**
     * 生成本地唯一 id（8 位随机串 + 时间戳末 4 位
     */
    _genId() {
      return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
    },

    /**
     * 点击「添加图片」按钮 → wx.chooseMedia（相册 + 相机）
     */
    handleChooseImage() {
      const remain = this.data.remainImages
      if (remain <= 0) return
      wx.chooseMedia({
        count: remain,
        mediaType: ['image'],
        // 强制压缩：安卓/鸿蒙默认返回原图 5-12MB，先让微信压一轮再压
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: (res) => this._handleChosenImages(res.tempFiles || []),
        fail: (err) => {
          const msg = (err && err.errMsg) || ''
          if (msg.indexOf('cancel') > -1) return
          // 优先识别 errno 112（后台隐私指引未声明接口）
          if (detectAndShowPrivacyDeclare(err, 'chooseMedia')) return
          if (msg.indexOf('auth') > -1 || msg.indexOf('permission') > -1 || msg.indexOf('deny') > -1) {
            showPermissionGuide({ type: 'album' })
          } else {
            this.triggerEvent('error', { message: '选择图片失败，请重试' })
            wx.showToast({ title: '选择图片失败', icon: 'none' })
          }
        }
      })
    },

    /**
     * 处理 chooseMedia 选到的图片数组（校验 + 入库 + 自动开始上传
     */
    _handleChosenImages(tempFiles) {
      const cfg = FILE_TYPE_CONFIG.image
      const pending = []
      let rejectedSize = 0
      let rejectedType = 0

      for (const f of tempFiles) {
        const path = f.tempFilePath
        const size = Number(f.size) || 0
        if (!path) continue
        // —— 类型白名单校验
        const ext = extractSafeExt(path, cfg.allowedExt, 'jpg')
        if (cfg.allowedExt.indexOf(ext) === -1) { rejectedType++; continue }
        // —— 大小硬上限（超过立刻拒绝，避免上传必然超时
        if (size > cfg.maxSize) { rejectedSize++; continue }
        // —— 超出张数上限的直接跳过（理论上 count=remain 已限制，这里兜底
        if (this.data.usedImages + pending.filter(p => p.kind === 'image').length >= this.data.effMaxImages) break
        pending.push({
          id: this._genId(),
          kind: 'image',
          status: 'pending',
          progress: 0,
          name: `图片${this.data.usedImages + pending.length + 1}.${ext}`,
          size,
          sizeText: formatBytes(size),
          ext,
          localPath: path,
          fileID: '',
          errorMsg: ''
        })
      }

      if (rejectedSize + rejectedType > 0) {
        const tips = []
        if (rejectedSize > 0) tips.push(`${rejectedSize} 张超过 10MB`)
        if (rejectedType > 0) tips.push(`${rejectedType} 张格式不支持`)
        wx.showToast({ title: tips.join('，') + ' 已跳过', icon: 'none', duration: 2500 })
      }
      if (pending.length === 0) return

      // —— 总体积硬顶（超过直接拒绝 + 提示
      const currentTotal = this.data.fileList.reduce((s, f) => s + (f.size || 0), 0)
      const addTotal = pending.reduce((s, f) => s + (f.size || 0), 0)
      if (currentTotal + addTotal > this.data.effTotalSizeLimit) {
        wx.showToast({ title: `附件总体积超过 ${Math.round(this.data.effTotalSizeLimit/1024/1024)}MB`, icon: 'none' })
        return
      }

      // —— 加入列表并立刻启动上传
      this.setData({ fileList: this.data.fileList.concat(pending) }, () => {
        this._refreshCounts()
        pending.forEach(item => this._uploadOne(item.id))
      })
    },

    /**
     * 点击「添加文档」按钮 → wx.chooseMessageFile（从聊天/文件中选）
     */
    handleChooseDocument() {
      const remain = this.data.remainDocuments
      if (remain <= 0) return
      const cfg = FILE_TYPE_CONFIG.document
      wx.chooseMessageFile({
        count: remain,
        type: 'file',
        // 扩展名白名单：防止用户传 exe / dll 等可执行文件（即使能上传，安全风险低，但要防
        extension: cfg.allowedExt,
        success: (res) => this._handleChosenDocuments(res.tempFiles || []),
        fail: (err) => {
          const msg = (err && err.errMsg) || ''
          if (msg.indexOf('cancel') > -1) return
          // 优先识别 errno 112（后台隐私指引未声明 chooseMessageFile 接口）
          if (detectAndShowPrivacyDeclare(err, 'chooseMessageFile')) return
          if (msg.indexOf('auth') > -1 || msg.indexOf('permission') > -1 || msg.indexOf('deny') > -1) {
            showPermissionGuide({ type: 'album' }) // chooseMessageFile 走的也是文件读取权限，用相册引导即可
          } else {
            this.triggerEvent('error', { message: '选择文件失败，请重试' })
            wx.showToast({ title: '选择文件失败', icon: 'none' })
          }
        }
      })
    },

    /**
     * 处理 chooseMessageFile 选到的文档数组
     */
    _handleChosenDocuments(tempFiles) {
      const cfg = FILE_TYPE_CONFIG.document
      const pending = []
      let rejectedSize = 0
      let rejectedType = 0

      for (const f of tempFiles) {
        const path = f.path
        const rawName = f.name || '未命名文件'
        const size = Number(f.size) || 0
        if (!path) continue
        // —— 类型白名单（先从文件名取扩展名，取不到再从路径取
        const nameExt = extractSafeExt(rawName, cfg.allowedExt, '')
        const pathExt = extractSafeExt(path, cfg.allowedExt, '')
        const ext = nameExt || pathExt
        if (!ext || cfg.allowedExt.indexOf(ext) === -1) { rejectedType++; continue }
        // —— 大小硬上限 10MB
        if (size > cfg.maxSize) { rejectedSize++; continue }
        // —— 数量兜底
        if (this.data.usedDocuments + pending.filter(p => p.kind === 'document').length >= this.data.effMaxDocuments) break
        pending.push({
          id: this._genId(),
          kind: 'document',
          status: 'pending',
          progress: 0,
          // 文件名展示用原文件名（含扩展名），截断到 50 字符，防超长撑爆 UI
          name: String(rawName).slice(0, 50) || `文档.${ext}`,
          size,
          sizeText: formatBytes(size),
          ext,
          localPath: path,
          fileID: '',
          errorMsg: ''
        })
      }

      if (rejectedSize + rejectedType > 0) {
        const tips = []
        if (rejectedSize > 0) tips.push(`${rejectedSize} 个超过 10MB`)
        if (rejectedType > 0) tips.push(`${rejectedType} 个格式不支持`)
        wx.showToast({ title: tips.join('，') + ' 已跳过', icon: 'none', duration: 2500 })
      }
      if (pending.length === 0) return

      const currentTotal = this.data.fileList.reduce((s, f) => s + (f.size || 0), 0)
      const addTotal = pending.reduce((s, f) => s + (f.size || 0), 0)
      if (currentTotal + addTotal > this.data.effTotalSizeLimit) {
        wx.showToast({ title: `附件总体积超过 ${Math.round(this.data.effTotalSizeLimit/1024/1024)}MB`, icon: 'none' })
        return
      }

      this.setData({ fileList: this.data.fileList.concat(pending) }, () => {
        this._refreshCounts()
        pending.forEach(item => this._uploadOne(item.id))
      })
    },

    /**
     * 单个文件上传：图片先二次压缩，再调 cloud.uploadFile，带 onProgress 进度
     */
    async _uploadOne(id) {
      // 先找到这一项
      const idx = this.data.fileList.findIndex(f => f.id === id)
      if (idx < 0) return
      const item = this.data.fileList[idx]
      if (!item) return

      // 置为 uploading，进度 0
      const keyState = `fileList[${idx}].status`
      const keyProg = `fileList[${idx}].progress`
      this.setData({ [keyState]: 'uploading', [keyProg]: 0 })

      try {
        // —— 1. 图片类：超过 1.5MB 二次压缩
        let uploadPath = item.localPath
        if (item.kind === 'image' && FILE_TYPE_CONFIG.image.compressible) {
          uploadPath = await compressImageIfNeeded(item.localPath, item.size)
        }

        // —— 2. 构造云存储路径：submissions / checkins 分层
        const preset = SCENE_PRESETS[this.properties.scene] || SCENE_PRESETS['task-submit']
        const prefixFolder =
          this.properties.scene === 'checkin-note' ? 'checkins'
          : this.properties.scene === 'note' ? 'notes'
          : this.properties.scene === 'pvp' ? 'pvp'
          : 'submissions'
        const date = new Date()
        const ymd = `${date.getFullYear()}${String(date.getMonth()+1).padStart(2,'0')}${String(date.getDate()).padStart(2,'0')}`
        const rand = Math.random().toString(36).slice(2, 10)
        const cloudPath = `${prefixFolder}/${ymd}/${Date.now()}_${rand}.${item.ext}`

        // —— 3. 调统一上传封装（带超时 + 重试 + 进度
        const { fileID } = await uploadFile(cloudPath, uploadPath, {
          timeout: 60000,
          fileLabel: FILE_TYPE_CONFIG[item.kind].label,
          onProgress: (p) => {
            if (this.data.fileList[idx] && this.data.fileList[idx].status === 'uploading') {
              this.setData({ [`fileList[${idx}].progress`]: p })
            }
          }
        })

        // —— 4. 上传成功：标记 done，保留 fileID
        this.setData({
          [`fileList[${idx}].status`]: 'done',
          [`fileList[${idx}].progress`]: 100,
          [`fileList[${idx}].fileID`]: fileID,
          // 上传完本地路径清掉（释放内存，但图片预览仍可用 fileID 读取
          [`fileList[${idx}].localPath`]: item.kind === 'image' ? '' : item.localPath
        })
        this._refreshCounts()
      } catch (err) {
        const errMsg = (err && (err.message || err.errMsg)) || '上传失败'
        console.error('[file-uploader] upload fail:', id, err)
        this.setData({
          [`fileList[${idx}].status`]: 'error',
          [`fileList[${idx}].errorMsg`]: errMsg
        })
        this._refreshCounts()
        wx.showToast({ title: errMsg.length > 12 ? '上传失败，点重试' : errMsg, icon: 'none', duration: 2500 })
        this.triggerEvent('error', { message: errMsg, fileId: id })
      }
    },

    /**
     * 删除某一项（done / error / uploading 三种状态都允许删：uploading 直接从列表移除，上传完成回调即使回来因 id 找不到也会无事
     */
    handleRemove(e) {
      const id = e.currentTarget.dataset.id
      if (!id) return
      const list = this.data.fileList.filter(f => f.id !== id)
      this.setData({ fileList: list }, () => this._refreshCounts())
    },

    /**
     * 预览某一项：图片 → wx.previewImage，文档 → wx.downloadFile + wx.openDocument
     */
    handlePreview(e) {
      const id = e.currentTarget.dataset.id
      const item = this.data.fileList.find(f => f.id === id)
      if (!item) return

      // —— 上传失败的项：点击 = 重传
      if (item.status === 'error') {
        this._uploadOne(id)
        return
      }

      // —— 上传中 / 待定 不给预览
      if (item.status !== 'done') return

      if (item.kind === 'image') {
        // 图片预览：取当前所有 done 图片作为数组，点击那一张作为 current
        const allImages = this.data.fileList.filter(f => f.kind === 'image' && f.status === 'done')
        const urls = allImages.map(f => f.fileID || f.localPath)
        const current = (item.fileID || item.localPath)
        wx.previewImage({ current, urls })
      } else if (item.kind === 'document') {
        const fileID = item.fileID
        if (!fileID) { wx.showToast({ title: '文件未上传完成', icon: 'none' }); return }
        wx.showLoading({ title: '加载中…', mask: true })
        // 先下载到本地临时路径再 openDocument（fileID 云存储路径需要先下载
        wx.downloadFile({
          url: fileID,
          success: (res) => {
            wx.hideLoading()
            if (res.statusCode !== 200) { wx.showToast({ title: '文件下载失败', icon: 'none' }); return }
            wx.openDocument({
              filePath: res.tempFilePath,
              showMenu: true,
              fail: () => wx.showToast({ title: '暂不支持预览该格式，可用其他应用打开', icon: 'none' })
            })
          },
          fail: () => {
            wx.hideLoading()
            wx.showToast({ title: '文件下载失败', icon: 'none' })
          }
        })
      }
    },

    /**
     * 对外方法：父组件可以调 this.selectComponent('#uploader').validateAndGet() 拿到纯净数据
     * @returns { ok:true, images:[fileID], files:[{name,fileID,size}] } 或 { ok:false, message:'...' }
     */
    validateAndGet() {
      const list = this.data.fileList
      const doing = list.find(f => f.status === 'uploading' || f.status === 'pending')
      if (doing) return { ok: false, message: '附件正在上传中，请稍候' }
      const errItem = list.find(f => f.status === 'error')
      if (errItem) return { ok: false, message: `「${errItem.name}」上传失败，点击可重试` }
      const images = list.filter(f => f.kind === 'image').map(f => f.fileID)
      const files = list.filter(f => f.kind === 'document').map(f => ({ name: f.name, fileID: f.fileID, size: f.size }))
      if (this.properties.required && images.length + files.length === 0) {
        return { ok: false, message: '请上传至少一份凭证' }
      }
      const totalSize = list.reduce((s,f) => s + (f.size|0), 0)
      if (totalSize > this.data.effTotalSizeLimit) {
        return { ok: false, message: `附件总体积超过 ${Math.round(this.data.effTotalSizeLimit/1024/1024)}MB` }
      }
      return { ok: true, images, files, totalSize }
    }
  }
})
