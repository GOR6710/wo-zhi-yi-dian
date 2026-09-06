// pages/growth/growth.js - V1.0 成长中心
// 成长分数（雷达 + 本周值分）+ 快捷提交区 + 个人笔记 + 成长报告入口 + 勋章摘要
const { checkLogin, requireLogin, getCurrentUser } = require('../../utils/auth')
const { authApi, expApi, taskApi, notesApi, zhiScoreApi, reportApi } = require('../../services/api')
const { timeAgo } = require('../../utils/format')
const {
  getStageByScore, scoreToGrade, buildRadarScores,
  RADAR_DIMENSIONS, MEDALS, withUnlockState,
  ZHI_SCORE_STAGES, getZhiStage, buildZhiRail
} = require('../../config/growth')

// 我的任务卡片视图模型：按任务类型（结果认证/时间打卡）与当前状态生成主按钮
function mapMyTask(t) {
  const base = {
    id: t.id,
    title: t.title,
    starsText: '★'.repeat(t.starLevel || 1),
    rewardExp: t.rewardExp || 0,
    rewardPoints: t.rewardPoints || t.pointsReward || 0,
    status: t.status,
    primaryText: '',
    primaryAction: '',     // 'submit'（提交成果）| 'checkin'（去打卡）| ''（禁用态）
    primaryResubmit: false,
    primaryDisabled: true
  }

  // 兜底：老任务/异常任务可能缺失 taskType，用 checkinConfig 或标题关键词推断
  const taskType = t.taskType
    || (t.checkinConfig ? 'checkin' : '')
    || (/打卡|签到/.test(t.title || '') ? 'checkin' : 'normal')

  if (t.status === 'completed') {
    base.primaryText = '已完成'
    return base
  }
  if (t.status === 'pending') {
    base.primaryText = '待认证'
    return base
  }
  // 可行动状态：进行中 / 多人任务未招满时仍 open
  const isWorking = ['open', 'in_progress'].includes(t.status)
  if (!isWorking) {
    base.primaryText = '不可操作'
    return base
  }

  if (taskType === 'checkin') {
    // V2.0 组合打卡：多方式拼接（老数据只有 checkinMethod → 单方式）
    const methodMap = { photo: '拍照', location: '定位', note: '文字' }
    const methods = (t.checkinConfig && Array.isArray(t.checkinConfig.checkinMethods) && t.checkinConfig.checkinMethods.length > 0)
      ? t.checkinConfig.checkinMethods
      : [(t.checkinConfig && t.checkinConfig.checkinMethod) || 'photo']
    base.primaryText = `打卡 · ${methods.map(m => methodMap[m] || m).join('+')}`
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
    // 值分（胜任评估，周更）
    zhiScore: 30,          // 新用户初始值分（新种期起点，依据《调和》文档"新种·注册即得"）
    zhiLevelName: '新种',
    zhiLdm: 0.75,
    zhiPointsBonus: 1.0,
    // 成长轨迹 6 段位（值分驱动，决定成就树本体形态）
    zhiStage: getZhiStage(30),   // 当前段位进度详情 {name,form,progress,toNext,nextName}
    zhiRail: buildZhiRail(30),   // 6 节点轨道 {index,name,key,min,state}
    zhiSeedPhase: true,          // 是否处于新种孵化期（加速成长）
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
    // 开启分享菜单：允许「转发给朋友」+「分享到朋友圈」（朋友圈走右上角 ···）
    wx.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] })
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
      // ===== 【性能优化】场景化刷新判断 =====
      const cache = getApp().globalData.cache
      const notesDirty = wx.getStorageSync('notesDirty')
      const tasksDirty = wx.getStorageSync('tasksDirty')

      if (wx.getStorageSync('signinDirty')) {
        // 场景 A2：从每日签到页签到后回跳 → 失效签到/经验/统计/图鉴/勋章缓存
        wx.removeStorageSync('signinDirty')
        cache.invalidate('exp:getSignInCalendar')
        cache.invalidate('exp:getExpInfo')
        cache.invalidate('auth:getStats')
        cache.invalidate('catalog:getProgress')
        cache.invalidate('medals:listMedals')
        this.refreshData(true)
      } else if (notesDirty) {
        // 场景 A：笔记发布/删除后回跳 → 只失效笔记相关缓存
        wx.removeStorageSync('notesDirty')
        cache.invalidate('notes:listMine')
        // 统计数据（noteCount 字段）可能也变了，但 getStats TTL 只有 60s，先不强制失效
        this.refreshData(false)
      } else if (tasksDirty) {
        // 场景 B：任务认领/提交后回跳 → 只失效任务类缓存
        wx.removeStorageSync('tasksDirty')
        cache.invalidate('tasks:*')
        cache.invalidate('catalog:getProgress')
        this.refreshData(false)
      } else {
        // 场景 C：从其他 Tab 切回或首次进入 → 常规刷新
        this.refreshData(false)
      }
    } else if (!loggedIn && !wasGuest) {
      this.setData({ notes: [], myTasksActive: [], myTasksDone: [], weekExp: [], totalExp: 0 })
    }
  },

  /**
   * 加载签到状态
   * 【性能优化】接入全局缓存 exp:getSignInCalendar（TTL 60 秒）
   *   4 个 Tab 页都调用了此接口，缓存后只在第一个 Tab 发 1 次云函数请求
   */
  loadSignInData() {
    // 获取全局缓存实例
    const cache = getApp().globalData.cache
    // 箭头函数 this 自动绑定外层 loadSignInData 的 this（Page 实例），无需额外 .bind(this)
    cache.fetch('exp:getSignInCalendar', function () { return expApi.getSignInCalendar() })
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
    this.loadSignInData() // 添加加载签到状态（走缓存）

    // 获取全局缓存实例
    const cache = getApp().globalData.cache

    // ===== 【性能优化】6 个接口全接入 cache.fetch =====
    // 每个接口都加在途去重 + TTL，跨 Tab 复用缓存
    // 核心：用户统计（雷达 + 阶段 + 勋章）
    const statsP = cache.fetch('auth:getStats', function () { return authApi.getStats() })
      .catch(err => {
        console.error('[growth] getStats error:', err)
        return null
      })
    // 本周值分（热力图近 7 天）——年度热力图 TTL 5 分钟
    const heatmapP = cache.fetch('exp:getHeatmap', function () { return expApi.getHeatmap(new Date().getFullYear()) })
      .catch(err => {
        console.warn('[growth] getHeatmap skip:', err.message || err)
        return null
      })
    // 我已认领的任务（快捷提交区 + 笔记任务标题映射）——TTL 30 秒
    const claimedP = cache.fetch('tasks:listClaimed', function () { return taskApi.listClaimed() })
      .catch(err => {
        console.warn('[growth] listClaimed skip:', err.message || err)
        return []
      })
    // 值分（胜任评估，周更）——TTL 10 分钟
    const zhiP = cache.fetch('zhiScore:getZhiScore', function () { return zhiScoreApi.getZhiScore() })
      .catch(err => {
        console.warn('[growth] getZhiScore skip:', err.message || err)
        return null
      })
    // 学习笔记（第 1 页，支持加载更多）——TTL 30 秒
    // 注意：成长页加载的是 1-5 条，启程任务用的是 1-1 条，缓存键要区分开
    const notesP = cache.fetch('notes:listMine:page1:size5', function () { return notesApi.listMine(1, 5) })
      .catch(err => {
        console.warn('[growth] listMine skip:', err.message || err)
        return { list: [], total: 0 }
      })
    // 我的成长报告（v12 内联卡片，真实数据）——周报 TTL 5 分钟
    const reportP = cache.fetch('report:get:week', function () { return reportApi.get('week') })
      .catch(err => {
        console.warn('[growth] getReport skip:', err.message || err)
        return null
      })

    return Promise.all([statsP, heatmapP, claimedP, notesP, zhiP, reportP]).then(([stats, heatmap, claimed, notesRes, zhi, reportRes]) => {
      const update = { loadedAt: now, loading: false }

      // ---- 快捷提交区 & 笔记 ----
      const tasks = Array.isArray(claimed) ? claimed : []
      const noteTaskTitleMap = {}
      tasks.forEach(t => { if (t && t.id) noteTaskTitleMap[t.id] = t.title })

      const user = getCurrentUser() || {}
      const notes = ((notesRes && notesRes.list) || []).map(n => ({
        ...n,
        isMine: true,
        nickname: user.nickname || '我',
        avatar: user.avatar || '',
        company: [user.orgName, user.deptName].filter(Boolean).join(' · ') || '',
        taskTitle: n.taskTitle || noteTaskTitleMap[n.taskId] || '',
        timeText: timeAgo(n.createdAt),
        commentCount: (n.comments || []).length,
        liked: false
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
        // 成长轨迹 6 段位（值分驱动，决定成就树本体形态）
        const stages = (zhi.data.stages && zhi.data.stages.length === 6) ? zhi.data.stages : ZHI_SCORE_STAGES
        update.zhiStage = zhi.data.stage || getZhiStage(zhi.data.zhiScore)
        update.zhiRail = buildZhiRail(zhi.data.zhiScore, zhi.data.level, stages)
        update.zhiSeedPhase = !!zhi.data.seedPhase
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
    wx.navigateTo({ url: `/pkg-task/task-detail/task-detail?id=${id}` })
  },

  // 主按钮：提交节点成果 / 上传照片 / 上传定位 / 上传文件
  // V2.0：两个分支统一进 task-complete 完成页（按任务类型/打卡方式自动分流模块）
  onMyTaskPrimary(e) {
    const { id, action, disabled, resubmit } = e.currentTarget.dataset
    if (!id || disabled) return
    if (action === 'submit') {
      wx.navigateTo({ url: `/pkg-task/task-complete/task-complete?id=${id}${resubmit ? '&resubmit=1' : ''}` })
    } else if (action === 'checkin') {
      wx.navigateTo({ url: `/pkg-task/task-complete/task-complete?id=${id}` })
    }
  },

  // 记笔记 → 写笔记页（预选该任务，每个任务可写多条）
  onMyTaskNote(e) {
    const { id } = e.currentTarget.dataset
    if (!id) return
    wx.navigateTo({ url: `/pkg-achv/note-publish/note-publish?taskId=${id}` })
  },

  goTaskSquare() {
    wx.switchTab({ url: '/pages/task-square/task-square' })
  },

  // ========== 学习笔记 ==========
  goNotePublish() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pkg-achv/note-publish/note-publish' })
  },

  loadMoreNotes() {
    if (this.data.notesLoadingMore || !this.data.notesHasMore) return
    const nextPage = this.data.notePage + 1
    this.setData({ notesLoadingMore: true })
    const user = getCurrentUser() || {}
    notesApi.listMine(nextPage, 5).then(res => {
      const more = ((res && res.list) || []).map(n => ({
        ...n,
        isMine: true,
        nickname: user.nickname || '我',
        avatar: user.avatar || '',
        company: [user.orgName, user.deptName].filter(Boolean).join(' · ') || '',
        taskTitle: n.taskTitle || this.data.noteTaskTitleMap[n.taskId] || '',
        timeText: timeAgo(n.createdAt),
        commentCount: (n.comments || []).length,
        liked: false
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

  // 播放笔记音频（组件 audio 事件透传）
  onNoteAudio(e) {
    const { audio } = e.detail
    if (!audio) return
    if (!this.audioCtx) {
      this.audioCtx = wx.createInnerAudioContext()
      this.audioCtx.onError((err) => {
        console.error('[growth] play audio error:', err)
        wx.showToast({ title: '音频播放失败', icon: 'none' })
      })
    }
    this.audioCtx.stop()
    this.audioCtx.src = audio
    this.audioCtx.play()
  },

  onUnload() {
    if (this.audioCtx) {
      this.audioCtx.destroy()
      this.audioCtx = null
    }
  },

  findNoteIndex(id) {
    return this.data.notes.findIndex(n => n.id === id)
  },

  onNoteLike(e) {
    const { id, liked } = e.detail
    if (!requireLogin()) return
    const index = this.findNoteIndex(id)
    if (index < 0) return
    const cur = this.data.notes[index]
    // 乐观更新
    this.setData({
      [`notes[${index}].likes`]: cur.likes + (liked ? 1 : -1),
      [`notes[${index}].liked`]: liked
    })
    notesApi.like(id).then(res => {
      this.setData({
        [`notes[${index}].likes`]: res.likes,
        [`notes[${index}].liked`]: res.liked
      })
    }).catch(err => {
      // 失败回滚
      this.setData({
        [`notes[${index}].likes`]: cur.likes,
        [`notes[${index}].liked`]: cur.liked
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
            const index = this.findNoteIndex(id)
            if (index > -1) {
              this.setData({ [`notes[${index}].commentCount`]: this.data.notes[index].commentCount + 1 })
            }
          })
          .catch(err => wx.showToast({ title: (err && err.message) || '评论失败', icon: 'none' }))
      }
    })
  },

  onNoteEdit(e) {
    const { id } = e.detail
    if (!id) return
    wx.navigateTo({ url: `/pkg-achv/note-publish/note-publish?noteId=${id}&source=growth` })
  },

  onNoteDelete(e) {
    const { id } = e.detail
    wx.showModal({
      title: '删除笔记',
      content: '确定删除这条学习笔记吗？',
      confirmColor: '#ef4444',
      success: (res) => {
        if (!res.confirm) return
        notesApi.delete(id).then(() => {
          wx.showToast({ title: '已删除', icon: 'success' })
          // ===== 【性能优化】删除笔记后只失效笔记缓存，不用全量 force=true =====
          const cache = getApp().globalData.cache
          cache.invalidate(/^notes:listMine/) // 正则：所有 notes:listMine 前缀的缓存键都失效（含 :page1:size5 等）
          cache.invalidate('auth:getStats')   // 成就统计里有 noteCount
          this.refreshData(false)
        }).catch(err => {
          wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' })
        })
      }
    })
  },

  // ========== 笔记分享 ==========
  // 「分享」按钮是 <button open-type="share">：点击会先触发本方法暂存当前笔记，
  // 再触发页面 onShareAppMessage 拉起「转发给朋友」面板（小程序无 wx.shareAppMessage 命令式 API）。
  // 朋友圈分享走右上角 ··· 菜单（onShareTimeline），已在 onLoad 通过 showShareMenu 开启。
  onNoteShare(e) {
    const { note } = e.detail || {}
    if (!note || !note.id) return
    this._shareNote = note
  },

  // 组装笔记转发数据（好友会话卡片）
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

  // 页面级转发：由「分享」按钮（open-type="share"）触发，返回暂存笔记的卡片数据
  onShareAppMessage() {
    const note = this._shareNote
    if (note) return this.buildNoteShareData(note)
    const user = getCurrentUser() || {}
    return {
      title: `${user.nickname || '我'} 的成长笔记 · 我值一点`,
      path: '/pkg-achv/circle/circle'
    }
  },

  // 朋友圈分享（从右上角 ··· 触发，data 由 onNoteShare 暂存）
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

  // ========== 入口跳转 ==========
  goGrowthReport() {
    wx.navigateTo({ url: '/pkg-mine/growth-report/growth-report' })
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
    wx.navigateTo({ url: '/pkg-mine/signin/signin' })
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
   * 右上角绿色签到按钮：跳转到每日签到页（pkg-mine/signin）
   * 【变更】不再在本页直接调 expApi.signIn() 静默自动签到，
   * 改为进入完整签到页，让用户看到本周日历 / 连续奖励 / 历史记录后再主动签到。
   * 签到成功后签到页会写 signinDirty 标记，本页 onShow 读到即失效缓存并刷新。
   */
  handleSignIn() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pkg-mine/signin/signin' })
  }
})
