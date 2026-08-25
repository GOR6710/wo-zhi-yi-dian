// pages/circle/circle.js - 值圈社交板块（V1.1 新增）
// 公司内公开笔记社交流（参照得到「知识城邦」）：圈内 = 同公司公开笔记；圈外 = 灰度预留。
// 入口：底部中央 FAB「值圈」。右下角悬浮「写笔记」仅本页显示。
const { checkLogin, requireLogin, getCurrentUser } = require('../../utils/auth')
const { notesApi } = require('../../services/api')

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
    isGuest: true
  },

  onLoad() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn })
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

    // 从笔记发布/删除页回跳（notesDirty 标记）→ 强制刷新动态流
    const dirty = wx.getStorageSync('notesDirty')
    if (dirty) wx.removeStorageSync('notesDirty')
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

  // 右下角悬浮「写笔记」→ 以值圈来源打开发布页
  onPublishTap() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pkg-achv/note-publish/note-publish?source=circle' })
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
