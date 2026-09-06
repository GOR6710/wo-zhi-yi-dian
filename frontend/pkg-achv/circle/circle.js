// pages/circle/circle.js - 值圈社交板块（V1.1 新增）
// 公司内公开笔记社交流（参照得到「知识城邦」）：圈内 = 同公司公开笔记；圈外 = 灰度预留。
// 入口：底部中央 FAB「值圈」。右下角悬浮「写笔记」仅本页显示。
const { checkLogin, requireLogin, getCurrentUser } = require('../../utils/auth')
const { notesApi } = require('../../services/api')
const { uploadFile } = require('../../utils/cloud')

Page({
  data: {
    scope: 'inner',          // 'inner' 圈内 | 'outer' 圈外（灰度）
    list: [],                // 笔记卡片视图模型列表
    loading: false,
    loadingMore: false,
    hasMore: false,
    page: 1,
    pageSize: 10,
    orgName: '公司',
    isGuest: true,
    // 【P4】圈内顶部内联发布框（对齐原型发布器）
    composerContent: '',
    composerImages: [],
    composerSubmitting: false
  },

  onLoad() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn })
    // 开启分享菜单：朋友圈走右上角 ···，内容取当前选中的笔记
    wx.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] })
    if (loggedIn) {
      const user = getCurrentUser()
      this.setData({ orgName: (user && user.orgName) || '公司' })
    }
  },

  onShow() {
    // 同步底部 tabBar 选中态：手动嵌入的自定义 tabBar 实例（非 tab 页 getTabBar() 为 null）
    const tab = this.selectComponent('#appTabBar')
    if (tab) tab.setData({ selected: -1, circleActive: true })

    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn })
    if (!loggedIn) return

    // 从笔记发布/删除页回跳（circleDirty 标记）→ 强制刷新动态流
    // 注意：必须用独立的 circleDirty，不能与成长页共用的 notesDirty 混淆，
    // 否则成长页 onShow 消费掉 notesDirty 后，值圈再也收不到刷新信号。
    const dirty = wx.getStorageSync('circleDirty')
    if (dirty) wx.removeStorageSync('circleDirty')
    if (dirty || this.data.list.length === 0) {
      this.loadCircle(true)
    }
  },

  onPullDownRefresh() {
    if (this.data.scope === 'inner') {
      this.loadCircle(true).then(() => wx.stopPullDownRefresh())
    } else {
      wx.stopPullDownRefresh()
    }
  },

  onReachBottom() {
    if (this.data.scope !== 'inner') return
    if (this.data.loadingMore || !this.data.hasMore || this.data.loading) return
    this.loadMore()
  },

  // 顶部圈内/圈外切换
  onScopeChange(e) {
    const scope = e.currentTarget.dataset.scope
    if (scope === this.data.scope) return
    // outer 由 wxml 占位展示，后端也直接返回 enabled:false，无需发请求
    this.setData({ scope, list: [], page: 1, hasMore: false, loading: false })
    if (scope === 'inner') this.loadCircle(true)
  },

  // 加载圈内动态流（reset=true 时从第 1 页开始）
  async loadCircle(reset = true) {
    if (reset && this.data.loading) return
    this.setData({ loading: true })
    const page = reset ? 1 : this.data.page
    try {
      const res = await notesApi.listCircle('inner', page, this.data.pageSize)
      const raw = (res && res.list) || []
      const formatted = raw.map((n, i) => this.toCard(n, i))
      this.setData({
        list: reset ? formatted : this.data.list.concat(formatted),
        page,
        hasMore: !!(res && res.hasMore),
        loading: false
      })
    } catch (err) {
      console.error('[circle] loadCircle error:', err)
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  loadMore() {
    this.setData({ loadingMore: true })
    notesApi.listCircle('inner', this.data.page + 1, this.data.pageSize)
      .then(res => {
        const more = ((res && res.list) || []).map((n, i) => this.toCard(n, this.data.list.length + i))
        this.setData({
          list: this.data.list.concat(more),
          page: this.data.page + 1,
          hasMore: !!(res && res.hasMore),
          loadingMore: false
        })
      })
      .catch(err => {
        console.error('[circle] loadMore error:', err)
        this.setData({ loadingMore: false })
        wx.showToast({ title: '加载失败', icon: 'none' })
      })
  },

  // 后端 formatNote 返回 -> 卡片视图模型（补充前端展示字段）
  toCard(n, idx) {
    // 企业徽章（借鉴原型「华胜科技 · 销售部」紫色 pill）：优先用 org/dept，其次 company
    const company = [n.orgName, n.deptName].filter(Boolean).join(' · ') || (n.company || '')
    return {
      ...n,
      index: idx,
      company,
      timeText: this.fmtTime(n.createdAt),
      commentCount: n.commentCount || 0
    }
  },

  // 相对时间格式化（后端 createdAt 为 ISO 字符串或 Date）
  fmtTime(ts) {
    if (!ts) return ''
    try {
      const d = (ts instanceof Date) ? ts : new Date(ts)
      const diff = (Date.now() - d.getTime()) / 1000
      if (diff < 60) return '刚刚'
      if (diff < 3600) return Math.floor(diff / 60) + '分钟前'
      if (diff < 86400) return Math.floor(diff / 3600) + '小时前'
      return `${d.getMonth() + 1}月${d.getDate()}日`
    } catch (e) { return '' }
  },

  // 右下角悬浮「写笔记」→ 以值圈来源打开发布页（完整编辑：图文/录音/关联任务）
  onPublishTap() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pkg-achv/note-publish/note-publish?source=circle' })
  },

  // ==================== 【P4】圈内内联发布框 ====================
  onComposerInput(e) {
    this.setData({ composerContent: e.detail.value })
    return e.detail.value
  },

  onComposerChooseImage() {
    const remain = 3 - this.data.composerImages.length
    if (remain <= 0) {
      wx.showToast({ title: '最多 3 张图片', icon: 'none' })
      return
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const paths = (res.tempFiles || []).map(f => f.tempFilePath).filter(Boolean)
        if (paths.length) {
          this.setData({ composerImages: this.data.composerImages.concat(paths) })
        }
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || ''
        if (msg.indexOf('cancel') === -1) {
          wx.showToast({ title: '选择图片失败', icon: 'none' })
        }
      }
    })
  },

  onComposerRemoveImage(e) {
    const { index } = e.currentTarget.dataset
    const arr = this.data.composerImages.slice()
    arr.splice(index, 1)
    this.setData({ composerImages: arr })
  },

  async onComposerPublish() {
    if (this.data.composerSubmitting) return
    const content = (this.data.composerContent || '').trim()
    const images = this.data.composerImages || []
    if (!content && !images.length) {
      wx.showToast({ title: '写点什么吧～', icon: 'none' })
      return
    }
    if (content.length > 2000) {
      wx.showToast({ title: '内容不能超过 2000 字', icon: 'none' })
      return
    }
    this.setData({ composerSubmitting: true })
    wx.showLoading({ title: '发布中…', mask: true })
    try {
      let uploaded = []
      if (images.length) {
        uploaded = await Promise.all(images.map((p, i) =>
          uploadFile(`notes/${Date.now()}_${i}_${Math.random().toString(36).slice(2, 8)}.jpg`, p, { timeout: 60000 })
            .then(r => r.fileID)
        ))
      }
      await notesApi.create({ content, images: uploaded, visibility: 'org', source: 'circle' })
      // 通知值圈/成长页刷新（circleDirty 独立标记，确保值圈页 onShow 一定重新拉取）
      wx.setStorageSync('notesDirty', Date.now())
      wx.setStorageSync('circleDirty', Date.now())
      const cache = getApp().globalData.cache
      if (cache) {
        cache.invalidate(/^notes:/)
        cache.invalidate('auth:getStats')
      }
      wx.hideLoading()
      wx.showToast({ title: '已发布', icon: 'success' })
      this.setData({ composerContent: '', composerImages: [], composerSubmitting: false })
      this.loadCircle(true)
    } catch (err) {
      wx.hideLoading()
      this.setData({ composerSubmitting: false })
      wx.showToast({ title: (err && err.message) || '发布失败', icon: 'none' })
    }
  },

  // ===== 卡片事件（由 note-card 组件 triggerEvent 透传）=====
  onNoteLike(e) {
    const { id, liked } = e.detail
    const index = this.findIndex(id)
    if (index < 0) return
    const cur = this.data.list[index]
    // 乐观更新点赞态，失败回滚
    this.setData({
      [`list[${index}].likes`]: cur.likes + (liked ? 1 : -1),
      [`list[${index}].liked`]: liked
    })
    notesApi.like(id).catch(err => {
      this.setData({
        [`list[${index}].likes`]: cur.likes,
        [`list[${index}].liked`]: !liked
      })
      wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' })
    })
  },

  onNoteComment(e) {
    const { id } = e.detail
    wx.showModal({
      title: '发表评论',
      editable: true,
      placeholderText: '说点什么…',
      success: (res) => {
        if (!res.confirm) return
        const content = (res.content || '').trim()
        if (!content) return
        notesApi.comment(id, content)
          .then(() => {
            wx.showToast({ title: '评论成功', icon: 'success' })
            const index = this.findIndex(id)
            if (index > -1) {
              this.setData({ [`list[${index}].commentCount`]: this.data.list[index].commentCount + 1 })
            }
          })
          .catch(err => wx.showToast({ title: (err && err.message) || '评论失败', icon: 'none' }))
      }
    })
  },

  // 编辑：跳转发布页（携带 noteId）
  onNoteEdit(e) {
    const { id } = e.detail
    if (!id) return
    wx.navigateTo({ url: `/pkg-achv/note-publish/note-publish?noteId=${id}&source=circle` })
  },

  // 播放语音笔记（组件内不持有音频上下文，由页面统一管理）
  onNoteAudio(e) {
    const { audio } = e.detail
    if (!audio) return
    if (!this.audioCtx) {
      this.audioCtx = wx.createInnerAudioContext()
      this.audioCtx.onError((err) => {
        console.error('[circle] play audio error:', err)
        wx.showToast({ title: '播放失败', icon: 'none' })
      })
    }
    this.audioCtx.stop()
    this.audioCtx.src = audio
    this.audioCtx.play()
  },

  onNoteDelete(e) {
    const { id } = e.detail
    wx.showModal({
      title: '删除笔记',
      content: '确定删除这条笔记吗？删除后值圈内将不再展示。',
      confirmColor: '#ef4444',
      success: (res) => {
        if (!res.confirm) return
        notesApi.delete(id)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            const index = this.findIndex(id)
            if (index > -1) {
              const list = this.data.list.slice()
              list.splice(index, 1)
              this.setData({ list })
            }
          })
          .catch(err => wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' }))
      }
    })
  },

  // ========== 笔记分享 ==========
  // 「分享」按钮是 <button open-type="share">：点击先暂存当前笔记，再拉起「转发给朋友」面板。
  // 朋友圈分享走右上角 ··· 菜单（onShareTimeline），已在 onLoad 通过 showShareMenu 开启。
  onNoteShare(e) {
    const { note } = e.detail || {}
    if (!note || !note.id) return
    this._shareNote = note
  },

  buildNoteShareData(note) {
    const user = getCurrentUser() || {}
    const name = note.nickname || user.nickname || '我'
    const content = (note.content || '').replace(/\s+/g, ' ').trim()
    const title = content
      ? `${name} 的成长笔记：${content.slice(0, 30)}${content.length > 30 ? '…' : ''}`
      : `${name} 在「我值一点」分享了一条成长笔记`
    return {
      title,
      path: '/pkg-achv/circle/circle',
      imageUrl: (note.images && note.images[0]) || ''
    }
  },

  onShareAppMessage() {
    const note = this._shareNote
    if (note) return this.buildNoteShareData(note)
    const user = getCurrentUser() || {}
    return {
      title: `${user.nickname || '我'} 的成长笔记 · 我值一点`,
      path: '/pkg-achv/circle/circle'
    }
  },

  onShareTimeline() {
    const note = this._shareNote
    const user = getCurrentUser() || {}
    const content = (note && note.content || '').replace(/\s+/g, ' ').trim()
    const title = content
      ? `${user.nickname || '我'} 的成长笔记：${content.slice(0, 30)}${content.length > 30 ? '…' : ''}`
      : '我值一点 · 成长笔记'
    return {
      title,
      query: note ? `noteId=${note.id}` : '',
      imageUrl: (note && note.images && note.images[0]) || ''
    }
  },

  findIndex(id) {
    return this.data.list.findIndex(n => n.id === id)
  },

  onUnload() {
    if (this.audioCtx) {
      this.audioCtx.destroy()
      this.audioCtx = null
    }
  }
})
