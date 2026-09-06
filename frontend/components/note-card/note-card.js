// components/note-card/note-card.js - 值圈笔记卡片（V1.1 新增）
// 值圈动态流与任务详情页笔记列表共用，保证同一份笔记在各处呈现一致。
Component({
  options: {
    // 多个卡片同时渲染时启用样式隔离，避免宿主页样式串味
    addGlobalClass: true,
    virtualHost: true
  },

  properties: {
    note: {
      type: Object,
      value: {}
    },
    // 是否展示「删除」等作者操作
    showActions: {
      type: Boolean,
      value: true
    }
  },

  data: {
    expanded: false        // 长文本展开态
  },

  observers: {
    // 内容超过阈值时折叠，避免动态流被单条长笔记占满
    'note.content': function (content) {
      this.setData({ needFold: (content || '').length > 120 })
    }
  },

  methods: {
    // 点赞：先本地乐观更新，再交由父页调接口；失败时父页负责回滚
    onLike() {
      const note = this.data.note || {}
      if (!note.id) return
      this.triggerEvent('like', { id: note.id, liked: !note.liked })
    },

    onComment() {
      const note = this.data.note || {}
      if (!note.id) return
      this.triggerEvent('comment', { id: note.id })
    },

    // 转发：交由父页处理（分享给好友 / 朋友圈）
    onShare() {
      const note = this.data.note || {}
      if (!note.id) return
      this.triggerEvent('share', { id: note.id, note })
    },

    onEdit() {
      const note = this.data.note || {}
      if (!note.id) return
      this.triggerEvent('edit', { id: note.id })
    },

    onDelete() {
      const note = this.data.note || {}
      if (!note.id) return
      this.triggerEvent('delete', { id: note.id })
    },

    // 关联任务：跳转任务详情
    onTaskTap() {
      const note = this.data.note || {}
      if (!note.taskId) return
      wx.navigateTo({ url: `/pkg-task/task-detail/task-detail?id=${note.taskId}` })
    },

    // 音频点击：交由父页播放（父页持有 InnerAudioContext，避免组件内销毁问题）
    onAudioTap() {
      const note = this.data.note || {}
      if (!note.audio) return
      this.triggerEvent('audio', { id: note.id, audio: note.audio })
    },

    toggleFold() {
      this.setData({ expanded: !this.data.expanded })
    },

    // 图片预览：传全部图片，支持左右滑动
    previewImage(e) {
      const { index } = e.currentTarget.dataset
      const images = (this.data.note && this.data.note.images) || []
      if (!images.length) return
      wx.previewImage({
        current: images[index],
        urls: images
      })
    }
  }
})
