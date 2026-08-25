// components/milestone-panel/milestone-panel.js —— 里程碑节点面板
// 能力：逐节点展示状态徽标（未提交/审核中/已通过/已驳回），
//       未提交/已驳回节点可展开提交区（文字说明 + 附件），驳回原因可见
// 事件：submitMilestone {milestoneOrder, content, images, files} / error {message}
// 页面提交成功后请调用 resetForm() 收起并重置表单
Component({
  properties: {
    // getMyProgress 返回的带状态节点数组：[{order, title, status, submissionId, reviewComment}]
    milestones: { type: Array, value: [] },
    locked: { type: Boolean, value: false } // 任务已完成/已取消 → 禁止提交
  },

  data: {
    expandedOrder: 0,  // 当前展开的节点 order（0 = 全部收起）
    submitContent: ''
  },

  methods: {
    toggleNode(e) {
      const order = Number(e.currentTarget.dataset.order)
      const node = (this.data.milestones || []).find(m => m.order === order)
      if (!node) return
      // 仅未提交/已驳回且未锁定的节点可展开
      if (this.data.locked || (node.status !== 'none' && node.status !== 'rejected')) return
      this.setData({
        expandedOrder: this.data.expandedOrder === order ? 0 : order,
        submitContent: ''
      })
    },

    // 受控输入必须 return 值，否则安卓中文输入法吞字
    onContentInput(e) {
      this.setData({ submitContent: e.detail.value })
      return e.detail.value
    },

    onUploaderChange(e) {
      this._fileList = e.detail.fileList || []
    },

    onUploaderError(e) {
      const message = (e.detail && e.detail.message) || '上传失败，请重试'
      this.triggerEvent('error', { message })
    },

    handleNodeSubmit(e) {
      if (this.data.locked) return
      const order = Number(e.currentTarget.dataset.order)
      if (!this.data.submitContent.trim()) {
        this.triggerEvent('error', { message: '请填写节点完成说明' })
        return
      }
      const uploader = this.selectComponent('#nodeUploader')
      if (!uploader) {
        this.triggerEvent('error', { message: '上传组件未就绪，请重试' })
        return
      }
      const v = uploader.validateAndGet()
      if (!v.ok) {
        this.triggerEvent('error', { message: v.message })
        return
      }
      this.triggerEvent('submitMilestone', {
        milestoneOrder: order,
        content: this.data.submitContent.trim(),
        images: v.images,
        files: v.files
      })
    },

    // 页面提交成功后调用：收起并重置表单（进度刷新由页面重新拉取驱动）
    resetForm() {
      this.setData({ expandedOrder: 0, submitContent: '' })
      this._fileList = []
    }
  }
})
