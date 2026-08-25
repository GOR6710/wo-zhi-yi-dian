// components/checkin-note/checkin-note.js —— 文字记录打卡模块
// 能力：文字 + file-uploader（图 3 + 文档 1），文字/附件至少一项
// 事件：submit {content, images, files} / error {message}
Component({
  properties: {
    disabled: { type: Boolean, value: false } // 今日已打卡 → 整体置灰
  },

  data: {
    content: ''
  },

  methods: {
    // 受控输入必须 return 值，否则安卓中文输入法吞字
    onContentInput(e) {
      this.setData({ content: e.detail.value })
      return e.detail.value
    },

    onUploaderChange(e) {
      this._fileList = e.detail.fileList || []
    },

    onUploaderError(e) {
      const message = (e.detail && e.detail.message) || '上传失败，请重试'
      this.triggerEvent('error', { message })
    },

    handleSubmit() {
      if (this.data.disabled) return
      const uploader = this.selectComponent('#uploader')
      if (!uploader) {
        this.triggerEvent('error', { message: '上传组件未就绪，请重试' })
        return
      }
      const v = uploader.validateAndGet()
      if (!v.ok) {
        this.triggerEvent('error', { message: v.message })
        return
      }
      // 文字与附件至少一项（与后端 createCheckinRecord 的 note 校验口径一致）
      if (!this.data.content.trim() && v.images.length + v.files.length === 0) {
        this.triggerEvent('error', { message: '请填写打卡内容或上传文件' })
        return
      }
      this.triggerEvent('submit', {
        content: this.data.content.trim(),
        images: v.images,
        files: v.files
      })
    }
  }
})
