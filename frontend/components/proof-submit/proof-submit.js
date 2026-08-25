// components/proof-submit/proof-submit.js —— 凭证提交模块
// 能力：file-uploader（图 3 + 文档 2，必传）+ 完成说明（必填，1000 字）
// 用于 normal 任务的完成凭证提交，也用于 checkin 任务达标后的最终凭证提交
// 事件：submit {content, images, files} / error {message}
Component({
  properties: {
    disabled: { type: Boolean, value: false },      // 未达标/已提交待审 → 置灰
    disabledHint: { type: String, value: '' },       // 置灰时的说明文案
    initialContent: { type: String, value: '' },     // 驳回重提时回填被驳回的文字
    submitText: { type: String, value: '提交审核' },
    title: { type: String, value: '完成凭证' }        // 卡标题（如「最终凭证」）
  },

  data: {
    content: ''
  },

  observers: {
    // 异步拉到的回填内容到达时写入（用户已开始输入则不覆盖）
    'initialContent': function (val) {
      if (val && !this.data.content) {
        this.setData({ content: val })
      }
    }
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
      if (!this.data.content.trim()) {
        this.triggerEvent('error', { message: '请填写完成说明' })
        return
      }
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
      this.triggerEvent('submit', {
        content: this.data.content.trim(),
        images: v.images,
        files: v.files
      })
    }
  }
})
