// pages/growth/growth.js - V1.0 成长中心
// 成长分数（雷达 + 本周值分）+ 快捷提交区 + 个人笔记 + 成长报告入口 + 勋章摘要
const { checkLogin, requireLogin } = require('../../utils/auth')
const { authApi, expApi, taskApi, notesApi, zhiScoreApi, reportApi } = require('../../services/api')
const { timeAgo } = require('../../utils/format')
const {
  getStageByScore, scoreToGrade, buildRadarScores,
  RADAR_DIMENSIONS, MEDALS, withUnlockState
} = require('../../config/growth')

// 我的任务卡片视图模型：按任务类型（结果认证/时间打卡）与打卡方式生成主按钮
function mapMyTask(t) {
  const base = {
    id: t.id,
    title: t.title,
    starsText: '★'.repeat(t.starLevel || 1),
    rewardExp: t.rewardExp || 0,
    rewardPoints: t.rewardPoints || t.pointsReward || 0,
    status: t.status,
    primaryText: '',
    primaryAction: '',     // 'submit'（提交成果）| 'checkin'（去打卡）
    primaryResubmit: false,
    primaryDisabled: true
  }
  if (t.status === 'completed') {
    base.primaryText = '已完成'
    return base
  }
  if (t.status === 'pending') {
    base.primaryText = '待认证'
    return base
  }
  // in_progress：进行中
  if (t.taskType === 'checkin') {
    const method = (t.checkinConfig && t.checkinConfig.checkinMethod) || 'photo'
    base.primaryText = method === 'photo' ? '上传照片' : method === 'location' ? '上传定位' : '上传文件'
    base.primaryAction = 'checkin'
  } else {
    base.primaryResubmit = (t.rejectedCount || 0) > 0
    base.primaryText = base.primaryResubmit ? '重新提交成果' : '提交节点成果'
    base.primaryAction = 'submit'
  }
  base.primaryDisabled = false
  return base
}

Page({
  data: {
    isGuest: true,
    loading: true,
    expanded: false,          // 雷达区折叠状态（默认折叠）
    totalExp: 0,             // 累计经验（驱动等级/皮肤阶段）
    level: 1,
    title: '',
    stageName: '种子',
    stageDesc: '',
    // 成长轨迹：成就树 8 阶段皮肤（借鉴原型「8 阶段皮肤」）
    growthStages: ['种子', '幼苗', '小树', '青树', '繁花', '金叶', '星辉', '万象'],
    // 值分（胜任评估，周更）
    zhiScore: 100,
    zhiLevelName: '萌芽',
    zhiLdm: 0.85,
    zhiPointsBonus: 1.0,
    radarAvgGrade: 'C',
    // 本周值分柱状图
    weekExp: [],
    weekExpTotal: 0,
    // 我的任务（我认领的：进行中/待认证 + 已完成）
    myTasksActive: [],
    myTasksDone: [],
    // 学习笔记
    notes: [],
    noteTotal: 0,
    notePage: 1,
    notesHasMore: false,
    notesLoadingMore: false,
    noteTaskTitleMap: {},
    // 勋章摘要
    medalUnlocked: 0,
    medalTotal: MEDALS.length,
    loadedAt: 0,
    // 签到状态
    signedToday: false,
    signingIn: false,
    // 我的成长报告（v12 风格内联卡片，接 report 云函数真实数据）
    reportConsecutiveDays: 0,
    reportDoneCount: 0,
    reportBeatPercent: 0,
    reportImportantProgress: 0,
    reportPeriodPoints: 0,
    reportAiSummary: '',
    reportAiTips: [],
    reportLoading: false,
    // 值分构成弹窗
    showZhiFenIntro: false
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
      // 笔记发布页回跳（notesDirty）或任务认领/提交后回跳（tasksDirty）时强制刷新
      const notesDirty = wx.getStorageSync('notesDirty')
      const tasksDirty = wx.getStorageSync('tasksDirty')
      if (notesDirty) wx.removeStorageSync('notesDirty')
      if (tasksDirty) wx.removeStorageSync('tasksDirty')
      if (notesDirty || tasksDirty) {
        this.refreshData(true)
      } else {
        this.refreshData()
      }
    } else if (!loggedIn && !wasGuest) {
      this.setData({ notes: [], myTasksActive: [], myTasksDone: [], weekExp: [], totalExp: 0 })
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
    // 我已认领的任务（快捷提交区 + 笔记任务标题映射）
    const claimedP = taskApi.listClaimed().catch(err => {
      console.warn('[growth] listClaimed skip:', err.message || err)
      return []
    })
    // 值分（胜任评估，周更；失败不阻塞页面）
    const zhiP = zhiScoreApi.getZhiScore().catch(err => {
      console.warn('[growth] getZhiScore skip:', err.message || err)
      return null
    })
    // 学习笔记（第 1 页，支持加载更多）
    const notesP = notesApi.listMine(1, 5).catch(err => {
      console.warn('[growth] listMine skip:', err.message || err)
      return { list: [], total: 0 }
    })
    // 我的成长报告（v12 内联卡片，真实数据）
    const reportP = reportApi.get('week').catch(err => {
      console.warn('[growth] getReport skip:', err.message || err)
      return null
    })

    return Promise.all([statsP, heatmapP, claimedP, notesP, zhiP, reportP]).then(([stats, heatmap, claimed, notesRes, zhi, reportRes]) => {
      const update = { loadedAt: now, loading: false }

      // ---- 快捷提交区 & 笔记 ----
      const tasks = Array.isArray(claimed) ? claimed : []
      const noteTaskTitleMap = {}
      tasks.forEach(t => { if (t && t.id) noteTaskTitleMap[t.id] = t.title })

      const notes = ((notesRes && notesRes.list) || []).map(n => ({
        ...n,
        timeText: timeAgo(n.createdAt),
        commentCount: (n.comments || []).length
      }))

      // 我的任务：未完成（进行中/待认证）+ 已完成（暗淡展示）
      const myTasks = tasks.filter(t => t && t.status && t.status !== 'cancelled')
      update.myTasksActive = myTasks
        .filter(t => ['in_progress', 'pending'].includes(t.status))
        .map(mapMyTask)
      update.myTasksDone = myTasks
        .filter(t => t.status === 'completed')
        .map(mapMyTask)
      const noteTotal = (notesRes && notesRes.total) || 0
      update.notes = notes
      update.noteTotal = noteTotal
      update.notePage = 1
      update.notesHasMore = notes.length < noteTotal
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

      // ---- 值分（胜任评估，周更） ----
      if (zhi && zhi.code === 0 && zhi.data) {
        update.zhiScore = zhi.data.zhiScore
        update.zhiLevelName = zhi.data.levelName
        update.zhiLdm = zhi.data.ldm
        update.zhiPointsBonus = zhi.data.pointsBonus
      }

      // ---- 我的成长报告（v12 内联卡片） ----
      const reportData = (reportRes && reportRes.data) || {}
      update.reportConsecutiveDays = reportData.consecutiveDays || 0
      update.reportDoneCount = reportData.doneCount || 0
      update.reportBeatPercent = reportData.beatPercent || 0
      update.reportPeriodPoints = reportData.periodPoints || 0
      update.reportAiSummary = reportRes && reportRes.aiSummary ? reportRes.aiSummary : ''
      update.reportAiTips = reportRes && reportRes.aiTips ? reportRes.aiTips : []
      // 重要任务推进：后端暂无直接字段，用本地认领任务完成率兜底
      const totalMyTasks = (update.myTasksActive || []).length + (update.myTasksDone || []).length
      const completedMyTasks = (update.myTasksDone || []).length
      update.reportImportantProgress = totalMyTasks > 0
        ? Math.round(completedMyTasks / totalMyTasks * 100)
        : 0

      this.setData(update)
    })
  },

  // 从热力图 days 构建近 7 天值分（每日活跃值，综合评判）
  buildWeekExp(days) {
    const map = {}
    days.forEach(d => {
      // 优先使用加权活跃值 value，其次用活动次数 count，兼容旧格式 activities 数组
      if (d.value !== undefined) {
        map[d.date] = d.value
      } else if (d.count !== undefined) {
        map[d.date] = d.count
      } else {
        map[d.date] = (d.activities || []).reduce((s, a) => s + (a.count || 0), 0)
      }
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
    this.setData({ expanded }, () => {
      // 展开后 wx:if 渲染完成，重绘雷达图
      if (expanded && this._radarScores) {
        setTimeout(() => this.drawRadar(), 100)
      }
    })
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

  // ========== 我的任务 ==========
  // 整卡点击 → 任务详情
  onMyTaskCardTap(e) {
    const { id } = e.currentTarget.dataset
    if (!id) return
    wx.navigateTo({ url: `/pages/task-detail/task-detail?id=${id}` })
  },

  // 主按钮：提交节点成果 / 上传照片 / 上传定位 / 上传文件
  onMyTaskPrimary(e) {
    const { id, action, disabled, resubmit } = e.currentTarget.dataset
    if (!id || disabled) return
    if (action === 'submit') {
      wx.navigateTo({ url: `/pages/task-submit/task-submit?id=${id}${resubmit ? '&resubmit=1' : ''}` })
    } else if (action === 'checkin') {
      wx.navigateTo({ url: `/pages/task-detail/task-detail?id=${id}&action=checkin` })
    }
  },

  // 记笔记 → 写笔记页（预选该任务，每个任务可写多条）
  onMyTaskNote(e) {
    const { id } = e.currentTarget.dataset
    if (!id) return
    wx.navigateTo({ url: `/pages/note-publish/note-publish?taskId=${id}` })
  },

  goTaskSquare() {
    wx.switchTab({ url: '/pages/task-square/task-square' })
  },

  // ========== 学习笔记 ==========
  goNotePublish() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pages/note-publish/note-publish' })
  },

  loadMoreNotes() {
    if (this.data.notesLoadingMore || !this.data.notesHasMore) return
    const nextPage = this.data.notePage + 1
    this.setData({ notesLoadingMore: true })
    notesApi.listMine(nextPage, 5).then(res => {
      const more = ((res && res.list) || []).map(n => ({
        ...n,
        timeText: timeAgo(n.createdAt),
        commentCount: (n.comments || []).length
      }))
      const notes = this.data.notes.concat(more)
      const total = (res && res.total) || this.data.noteTotal
      this.setData({
        notes,
        notePage: nextPage,
        noteTotal: total,
        notesHasMore: notes.length < total,
        notesLoadingMore: false
      })
    }).catch(err => {
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' })
      this.setData({ notesLoadingMore: false })
    })
  },

  // 播放笔记音频（InnerAudioContext 的 src 支持云存储 fileID，无需先下载）
  playNoteAudio(e) {
    const audioUrl = e.currentTarget.dataset.audio
    if (!audioUrl) return
    if (!this.audioCtx) {
      this.audioCtx = wx.createInnerAudioContext()
      this.audioCtx.onError((err) => {
        console.error('[playNoteAudio] error:', err)
        wx.showToast({ title: '音频播放失败', icon: 'none' })
      })
    }
    // 先停掉上一段，再播放本次点击的录音
    this.audioCtx.stop()
    this.audioCtx.src = audioUrl
    this.audioCtx.play()
  },

  onUnload() {
    if (this.audioCtx) {
      this.audioCtx.destroy()
      this.audioCtx = null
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

  // 分享成长报告（复制链接占位）
  onShareReport() {
    wx.setClipboardData({
      data: '我值一点 · 我的成长报告',
      success: () => wx.showToast({ title: '报告链接已复制', icon: 'none' })
    })
  },

  // 常见问题（暂用 toast 提示，后续接 FAQ 页）
  goFaq() {
    wx.showToast({ title: '常见问题整理中，敬请期待', icon: 'none' })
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

  // 值分构成弹窗（v12 风格）
  openZhiFenIntro() {
    this.setData({ showZhiFenIntro: true })
  },

  closeZhiFenIntro() {
    this.setData({ showZhiFenIntro: false })
  },

  // 阻止弹窗内容点击冒泡
  noop() {},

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
