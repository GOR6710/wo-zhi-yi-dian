// pages/growth/growth.js - V0.1.0 成长中心（对齐 V10 设计）
// 雷达图 + 本周值分 + 学习任务 + 学习笔记 + 成长报告入口 + 勋章摘要
const { checkLogin, requireLogin } = require('../../utils/auth')
const { authApi, expApi, taskApi, notesApi } = require('../../services/api')
const { uploadFile } = require('../../utils/cloud')
const { timeAgo } = require('../../utils/format')
const {
  getStageByScore, scoreToGrade, buildRadarScores,
  RADAR_DIMENSIONS, MEDALS, withUnlockState
} = require('../../config/growth')

Page({
  data: {
    isGuest: true,
    loading: true,
    expanded: true,          // 雷达区折叠状态
    totalExp: 0,             // 值分
    level: 1,
    title: '',
    stageName: '启程',
    stageDesc: '',
    radarAvgGrade: 'C',
    // 本周值分柱状图
    weekExp: [],
    weekExpTotal: 0,
    // 学习任务
    learnTasks: [],
    // 学习笔记
    notes: [],
    noteTotal: 0,
    noteTaskTitleMap: {},
    // 勋章摘要
    medalUnlocked: 0,
    medalTotal: MEDALS.length,
    // 写笔记弹层
    showNoteModal: false,
    noteContent: '',
    noteImages: [],
    noteTaskIndex: 0,        // 0 = 不关联
    learnTaskPickerList: [{ id: '', title: '不关联（记为自由笔记）' }],
    submittingNote: false,
    loadedAt: 0,
    // 签到状态
    signedToday: false,
    signingIn: false
  },

  onLoad() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn, loading: false })
    if (loggedIn) this.refreshData(true)
  },

  onShow() {
    // 自定义 tabBar 选中态同步（V10 底栏：成长=1）
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 })
    }
    const loggedIn = checkLogin()
    const wasGuest = this.data.isGuest
    this.setData({ isGuest: !loggedIn })
    if (loggedIn) {
      this.refreshData()
    } else if (!loggedIn && !wasGuest) {
      this.setData({ notes: [], learnTasks: [], weekExp: [], totalExp: 0 })
    }
  },

  // 加载签到状态
  loadSignInData() {
    expApi.getSignInCalendar()
      .then(res => {
        if (res) {
          this.setData({
            signedToday: res.signedToday || false
          })
        }
      })
      .catch(err => {
        console.warn('[loadSignInData] skip:', err.message || err)
      })
  },

  refreshData(force = false) {
    const now = Date.now()
    const stale = !this.data.loadedAt || now - this.data.loadedAt > 30000
    if (!force && !stale) return Promise.resolve()

    this.setData({ loading: true })
    this.loadSignInData() // 添加加载签到状态

    // 核心：用户统计（雷达 + 阶段 + 勋章）
    const statsP = authApi.getStats().catch(err => {
      console.error('[growth] getStats error:', err)
      return null
    })
    // 本周值分（热力图近 7 天）
    const heatmapP = expApi.getHeatmap(new Date().getFullYear()).catch(err => {
      console.warn('[growth] getHeatmap skip:', err.message || err)
      return null
    })
    // 学习任务
    const learnP = taskApi.listByCategory('learn', 1, 3).catch(err => {
      console.warn('[growth] listByCategory skip:', err.message || err)
      return []
    })
    // 学习笔记（最近 3 条）
    const notesP = notesApi.listMine(1, 3).catch(err => {
      console.warn('[growth] listMine skip:', err.message || err)
      return { list: [], total: 0 }
    })

    return Promise.all([statsP, heatmapP, learnP, notesP]).then(([stats, heatmap, learnTasks, notesRes]) => {
      const update = { loadedAt: now, loading: false }

      // ---- 学习任务 & 笔记 ----
      const tasks = Array.isArray(learnTasks) ? learnTasks : []
      const noteTaskTitleMap = {}
      tasks.forEach(t => { if (t && t.id) noteTaskTitleMap[t.id] = t.title })

      const notes = ((notesRes && notesRes.list) || []).map(n => ({
        ...n,
        timeText: timeAgo(n.createdAt),
        commentCount: (n.comments || []).length
      }))

      update.learnTasks = tasks.map(t => ({
        id: t.id,
        title: t.title,
        description: t.description,
        starLevel: t.starLevel || 1,
        starsText: '★'.repeat(t.starLevel || 1),
        rewardExp: t.rewardExp || 0,
        rewardPoints: t.rewardPoints || t.pointsReward || 0
      }))
      update.learnTaskPickerList = [{ id: '', title: '不关联（记为自由笔记）' }].concat(update.learnTasks)
      update.notes = notes
      update.noteTotal = (notesRes && notesRes.total) || 0
      update.noteTaskTitleMap = noteTaskTitleMap

      // ---- 统计：阶段 + 雷达 + 勋章 ----
      if (stats) {
        const totalExp = stats.totalExp || 0
        const stage = getStageByScore(totalExp)
        const radarStats = {
          totalSignIns: stats.totalSignIns || 0,
          consecutiveDays: stats.consecutiveDays || 0,
          achievementCount: stats.achievementCount || 0,
          noteCount: update.noteTotal,
          pvpWins: stats.pvpWins || 0,
          highStarCount: 0
        }
        const scores = buildRadarScores(radarStats)
        const grades = RADAR_DIMENSIONS.map(d => scoreToGrade(scores[d.key]))
        const avgScore = Math.round(RADAR_DIMENSIONS.reduce((s, d) => s + scores[d.key], 0) / RADAR_DIMENSIONS.length)
        const medals = withUnlockState(MEDALS, {
          ...radarStats,
          level: stats.level || 1,
          points: stats.points || 0
        })

        update.totalExp = totalExp
        update.level = stats.level || 1
        update.title = stats.title || ''
        update.stageName = stage.name
        update.radarAvgGrade = scoreToGrade(avgScore)
        update.medalUnlocked = medals.filter(m => m.unlocked).length

        this._radarScores = scores
        this._radarGrades = grades
        if (this.data.expanded) this.drawRadar()
      }

      // ---- 本周值分柱状图 ----
      if (heatmap && Array.isArray(heatmap.days)) {
        const weekExp = this.buildWeekExp(heatmap.days)
        update.weekExp = weekExp
        update.weekExpTotal = weekExp.reduce((s, d) => s + d.value, 0)
      }

      this.setData(update)
    })
  },

  // 从热力图 days 构建近 7 天值分（每日活动数）
  buildWeekExp(days) {
    const map = {}
    days.forEach(d => {
      map[d.date] = (d.activities || []).reduce((s, a) => s + (a.count || 0), 0)
    })
    const labels = ['日', '一', '二', '三', '四', '五', '六']
    const result = []
    for (let i = 6; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      result.push({
        label: i === 0 ? '今天' : labels[d.getDay()],
        value: map[dateStr] || 0
      })
    }
    const max = result.reduce((m, it) => Math.max(m, it.value), 0)
    return result.map(it => ({ ...it, pct: max > 0 ? Math.max(6, Math.round(it.value / max * 100)) : 6 }))
  },

  // ========== 雷达图（canvas 2d） ==========
  toggleExpand() {
    const expanded = !this.data.expanded
    this.setData({ expanded })
    if (expanded && this._radarScores) {
      // 展开后重绘（canvas 从隐藏变为可见）
      setTimeout(() => this.drawRadar(), 50)
    }
  },

  drawRadar() {
    const scores = this._radarScores
    if (!scores) return

    this.createSelectorQuery()
      .select('#radarCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) return
        const canvas = res[0].node
        const ctx = canvas.getContext('2d')
        let dpr = 2
        try {
          dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2
        } catch (e) {}

        const W = res[0].width
        const H = res[0].height
        canvas.width = W * dpr
        canvas.height = H * dpr
        ctx.scale(dpr, dpr)
        ctx.clearRect(0, 0, W, H)

        const cx = W / 2
        const cy = H / 2 + 6
        const R = Math.min(W, H) / 2 - 46
        const N = RADAR_DIMENSIONS.length
        // 顶点角度：从正上方开始，顺时针
        const angleOf = (i) => -Math.PI / 2 + i * (Math.PI * 2 / N)
        const pointOf = (i, r) => ({ x: cx + r * Math.cos(angleOf(i)), y: cy + r * Math.sin(angleOf(i)) })

        // 1. 网格（4 层五边形）
        for (let level = 4; level >= 1; level--) {
          const r = R * level / 4
          ctx.beginPath()
          for (let i = 0; i <= N; i++) {
            const p = pointOf(i % N, r)
            if (i === 0) ctx.moveTo(p.x, p.y)
            else ctx.lineTo(p.x, p.y)
          }
          ctx.strokeStyle = 'rgba(167,139,250,0.2)'
          ctx.lineWidth = 1
          ctx.stroke()
        }

        // 2. 轴线
        for (let i = 0; i < N; i++) {
          const p = pointOf(i, R)
          ctx.beginPath()
          ctx.moveTo(cx, cy)
          ctx.lineTo(p.x, p.y)
          ctx.strokeStyle = 'rgba(167,139,250,0.25)'
          ctx.stroke()
        }

        // 3. 数据多边形
        const values = RADAR_DIMENSIONS.map(d => Math.max(8, Math.min(100, scores[d.key] || 0)))
        ctx.beginPath()
        for (let i = 0; i <= N; i++) {
          const idx = i % N
          const p = pointOf(idx, R * values[idx] / 100)
          if (i === 0) ctx.moveTo(p.x, p.y)
          else ctx.lineTo(p.x, p.y)
        }
        ctx.closePath()
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, R)
        grad.addColorStop(0, 'rgba(167,139,250,0.65)')
        grad.addColorStop(1, 'rgba(124,58,237,0.25)')
        ctx.fillStyle = grad
        ctx.fill()
        ctx.strokeStyle = '#a78bfa'
        ctx.lineWidth = 2.5
        ctx.stroke()

        // 4. 顶点圆点
        for (let i = 0; i < N; i++) {
          const p = pointOf(i, R * values[i] / 100)
          ctx.beginPath()
          ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2)
          ctx.fillStyle = '#a78bfa'
          ctx.fill()
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 1.5
          ctx.stroke()
        }

        // 5. 维度标签 + 等级
        const grades = this._radarGrades || []
        ctx.textAlign = 'center'
        for (let i = 0; i < N; i++) {
          const lp = pointOf(i, R + 24)
          ctx.font = '600 11px sans-serif'
          ctx.fillStyle = '#ffffff'
          ctx.fillText(RADAR_DIMENSIONS[i].label, lp.x, lp.y)
          ctx.font = '700 12px sans-serif'
          ctx.fillStyle = '#c4b5fd'
          ctx.fillText(grades[i] || '', lp.x, lp.y + 14)
        }
      })
  },

  // ========== 学习任务 ==========
  onLearnTaskTap(e) {
    const { id } = e.currentTarget.dataset
    if (!id) return
    wx.navigateTo({ url: `/pages/task-detail/task-detail?id=${id}` })
  },

  // ========== 学习笔记 ==========
  openNoteModal() {
    if (!requireLogin()) return
    this.setData({ showNoteModal: true, noteContent: '', noteImages: [], noteTaskIndex: 0 })
  },

  closeNoteModal() {
    this.setData({ showNoteModal: false })
  },

  onNoteInput(e) {
    this.setData({ noteContent: e.detail.value })
  },

  onNoteTaskChange(e) {
    this.setData({ noteTaskIndex: Number(e.detail.value) })
  },

  chooseNoteImage() {
    const remain = 3 - this.data.noteImages.length
    if (remain <= 0) {
      wx.showToast({ title: '最多 3 张图片', icon: 'none' })
      return
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      success: (res) => {
        const paths = (res.tempFiles || []).map(f => f.tempFilePath)
        this.setData({ noteImages: this.data.noteImages.concat(paths) })
      }
    })
  },

  removeNoteImage(e) {
    const { index } = e.currentTarget.dataset
    const noteImages = this.data.noteImages.slice()
    noteImages.splice(index, 1)
    this.setData({ noteImages })
  },

  async submitNote() {
    if (this.data.submittingNote) return
    const content = (this.data.noteContent || '').trim()
    if (!content) {
      wx.showToast({ title: '请输入笔记内容', icon: 'none' })
      return
    }

    this.setData({ submittingNote: true })
    try {
      // 上传图片（mock 模式直接返回本地路径）
      const images = []
      for (const path of this.data.noteImages) {
        const cloudPath = `notes/${Date.now()}_${Math.random().toString(36).substr(2, 6)}.jpg`
        const res = await uploadFile(cloudPath, path)
        images.push(res.fileID)
      }

      const taskIndex = this.data.noteTaskIndex
      const taskId = taskIndex > 0 ? (this.data.learnTasks[taskIndex - 1] || {}).id : undefined

      await notesApi.create({ taskId, content, images })

      this.setData({ showNoteModal: false, noteContent: '', noteImages: [] })
      wx.showToast({ title: taskId ? '笔记发布 +8 成长值' : '笔记发布成功', icon: 'none' })
      this.refreshData(true)
    } catch (err) {
      console.error('[submitNote] error:', err)
      wx.showToast({ title: (err && err.message) || '发布失败，请重试', icon: 'none' })
    } finally {
      this.setData({ submittingNote: false })
    }
  },

  onNoteLike(e) {
    const { id, index } = e.currentTarget.dataset
    if (!requireLogin()) return
    notesApi.like(id).then(res => {
      const key = `notes[${index}].likes`
      this.setData({ [key]: res.likes })
    }).catch(err => {
      wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' })
    })
  },

  onNoteDelete(e) {
    const { id } = e.currentTarget.dataset
    wx.showModal({
      title: '删除笔记',
      content: '确定删除这条学习笔记吗？',
      confirmColor: '#ef4444',
      success: (res) => {
        if (!res.confirm) return
        notesApi.delete(id).then(() => {
          wx.showToast({ title: '已删除', icon: 'success' })
          this.refreshData(true)
        }).catch(err => {
          wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' })
        })
      }
    })
  },

  previewNoteImage(e) {
    const { urls, current } = e.currentTarget.dataset
    wx.previewImage({ urls, current })
  },

  // ========== 入口跳转 ==========
  goGrowthReport() {
    wx.navigateTo({ url: '/pages/growth-report/growth-report' })
  },

  goAchievements() {
    wx.switchTab({ url: '/pages/achievements/achievements' })
  },

  goSignin() {
    wx.switchTab({ url: '/pages/signin/signin' })
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  onPullDownRefresh() {
    if (this.data.isGuest) {
      wx.stopPullDownRefresh()
      return
    }
    this.refreshData(true).then(() => wx.stopPullDownRefresh())
  },

  // 搜索结果点击事件
  onSearchResultTap(e) {
    const user = e.detail.user
    if (user) {
      // 跳转到用户成就页面
      wx.navigateTo({
        url: `/pages/achievements/achievements?userId=${user.id}`
      })
    }
  },

  /**
   * 签到按钮点击事件（V10）
   */
  handleSignIn() {
    this.setData({ signingIn: true })
    expApi.signIn()
      .then(res => {
        // 由于 cloud.js 的处理，成功时直接返回 data，失败时 reject
        wx.showToast({
          title: '签到成功',
          icon: 'success'
        })
        this.setData({
          signedToday: true,
          signingIn: false
        })
        this.refreshData()
      })
      .catch(err => {
        console.error('[handleSignIn] error:', err)
        wx.showToast({
          title: err.message || '签到失败',
          icon: 'none'
        })
        this.setData({ signingIn: false })
      })
  }
})
