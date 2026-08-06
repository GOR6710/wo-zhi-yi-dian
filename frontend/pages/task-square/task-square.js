const { checkLogin, getCurrentUser, requireLogin } = require('../../utils/auth')
const { taskApi, authApi, expApi, notesApi } = require('../../services/api')
const { TASK_CATEGORIES } = require('../../config/categories')
const { STARTER_TASKS } = require('../../config/growth')

// V10 分类分组：展示顺序 + 副标题
const SECTION_ORDER = ['flash', 'sale', 'biz', 'project', 'learn', 'life', 'basic']
const SECTION_SUBTITLES = {
  flash: '多领多涨，单日最高 500',
  sale: '冲刺业绩 · 完成得激励',
  biz: '完成得激励',
  project: '协作交付 · 里程碑验证',
  learn: '读书/笔记/成长',
  life: '健身/阅读/陪伴家人',
  basic: '新人上手 · 日常必做'
}

// 按 V10 分组组装任务区块
function buildSections(tasks) {
  const groups = {}
  ;(tasks || []).forEach(t => {
    const code = t.category || 'basic'
    if (!groups[code]) groups[code] = []
    groups[code].push(t)
  })
  return SECTION_ORDER
    .filter(code => groups[code] && groups[code].length > 0)
    .map(code => {
      const info = TASK_CATEGORIES.find(c => c.code === code) || {}
      return {
        code,
        name: info.name || code,
        emoji: info.emoji || '📋',
        subtitle: SECTION_SUBTITLES[code] || '',
        tasks: groups[code]
      }
    })
}

Page({
  data: {
    tasks: [],
    taskSections: [],        // V10 分类分组（全部分类下展示）
    categories: TASK_CATEGORIES,
    activeCategory: 'all',
    loading: true,
    isGuest: true,
    role: '',
    orgName: '',
    greeting: '',
    roleText: '',
    pendingCount: 0,
    myPublishedCount: 0,
    myClaimedCount: 0,
    openCount: 0,
    // V10 Header 统计
    nickname: '',
    avatarChar: '值',
    level: 1,
    totalSignIns: 0,
    achievementCount: 0,
    points: 0,
    totalExp: 0,
    // V0.1.0 启程任务（新手引导，自成就页迁入）
    starterTasks: [],
    starterDoneCount: 0,
    loadedAt: 0,
    // 签到状态
    signedToday: false,
    signingIn: false
  },

  onLoad() {
    this.initForCurrentUser()
    this.loadPublicTasks()
  },

  onShow() {
    // 自定义 tabBar 选中态同步（V10 底栏：任务=0）
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 })
    }
    // 每次显示时重新判断登录状态（从登录页返回后可能是已登录状态）
    this.initForCurrentUser()
    this.refreshData()
  },

  /**
   * 根据当前登录状态初始化界面
   */
  initForCurrentUser() {
    const loggedIn = checkLogin()
    if (!loggedIn) {
      this.setData({ isGuest: true, role: '', orgName: '', roleText: '', greeting: '' })
      return
    }

    const user = getCurrentUser()
    const hour = new Date().getHours()
    let greeting = '你好'
    if (hour < 6) greeting = '凌晨好'
    else if (hour < 12) greeting = '早上好'
    else if (hour < 14) greeting = '中午好'
    else if (hour < 18) greeting = '下午好'
    else greeting = '晚上好'

    this.setData({
      isGuest: false,
      role: user.role,
      orgName: user.orgName || '我值一点',
      greeting: `${greeting}，${user.nickname || '同学'}`,
      roleText: user.role === 'leader' ? '管理者' : '员工',
      nickname: user.nickname || '同学',
      avatarChar: (user.nickname || '值').charAt(0)
    })
  },

  /**
   * V10 Header 统计（等级/签到/成就/积分/值分）
   */
  loadHeaderStats() {
    authApi.getStats()
      .then(stats => {
        if (!stats) return
        this.setData({
          level: stats.level || 1,
          totalSignIns: stats.totalSignIns || 0,
          achievementCount: stats.achievementCount || 0,
          points: stats.points || 0,
          totalExp: stats.totalExp || 0
        })
      })
      .catch(err => console.warn('[loadHeaderStats] skip:', err.message || err))
  },

  /**
   * 分类筛选切换（V0.1.0）
   */
  onCategoryTap(e) {
    const category = e.currentTarget.dataset.code
    if (!category || category === this.data.activeCategory) return
    this.setData({ activeCategory: category })
    this.loadPublicTasks()
  },

  /**
   * 按当前分类取任务列表
   * 登录用户：'all' 用 listOpen（兼容旧行为），具体分类用 listByCategory
   * 游客：listOpen 后客户端筛选（游客调用失败时保持空态）
   */
  fetchTasksByCategory() {
    const category = this.data.activeCategory
    console.log('fetchTasksByCategory, category:', category, 'isGuest:', this.data.isGuest)
    if (!this.data.isGuest && category !== 'all') {
      return taskApi.listByCategory(category).then(data => {
        console.log('listByCategory returned:', data)
        return data
      })
    }
    return taskApi.listOpen().then(tasks => {
      console.log('listOpen returned:', tasks)
      if (category === 'all') return tasks
      const filtered = (tasks || []).filter(t => (t.category || 'basic') === category)
      console.log('filtered tasks:', filtered)
      return filtered
    })
  },

  /**
   * 加载公开任务列表（登录/未登录均可）
   */
  loadPublicTasks() {
    this.setData({ loading: true })
    console.log('loadPublicTasks, activeCategory:', this.data.activeCategory)
    this.fetchTasksByCategory()
      .then(tasks => {
        console.log('fetchTasksByCategory returned:', tasks)
        tasks = tasks || []
        // 全部分类下按 V10 分组展示；单分类平铺
        const taskSections = this.data.activeCategory === 'all' ? buildSections(tasks) : []
        console.log('taskSections:', taskSections)
        console.log('准备设置 data.tasks，数量:', tasks.length)
        console.log('tasks 数组内容:', tasks)
        this.setData({
          tasks: this.data.activeCategory === 'all' ? [] : tasks,
          taskSections,
          openCount: tasks.filter(t => t.status === 'open').length,
          loadedAt: Date.now(),
          loading: false
        })
      })
      .catch(err => {
        console.error('[loadPublicTasks] error:', err)
        this.setData({ loading: false })
      })
  },

  /**
   * 刷新数据：公开任务 + 登录用户专属数据
   */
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

  refreshData() {
    const now = Date.now()
    const stale = !this.data.loadedAt || now - this.data.loadedAt > 30000
    const empty = this.data.tasks.length === 0 && this.data.taskSections.length === 0

    // 游客模式只刷新公开任务
    if (this.data.isGuest) {
      if (empty || stale) this.loadPublicTasks()
      return
    }

    if (!stale && !empty) return

    this.loadHeaderStats()
    this.loadSignInData() // 添加加载签到状态
    this.loadStarterTasks() // 启程引导任务
    this.setData({ loading: true })

    const mainPromise = this.fetchTasksByCategory()
    const pendingPromise = (this.data.role === 'leader' ? taskApi.listPending() : Promise.resolve(null)).catch(err => {
      console.warn('[refreshData] listPending skip:', err.message || err)
      return null
    })
    const minePromise = taskApi.listMine().catch(err => {
      console.warn('[refreshData] listMine skip:', err.message || err)
      return []
    })
    const claimedPromise = taskApi.listClaimed().catch(err => {
      console.warn('[refreshData] listClaimed skip:', err.message || err)
      return []
    })

    Promise.all([mainPromise, pendingPromise, minePromise, claimedPromise])
      .then(([tasks, pending, mine, claimed]) => {
        tasks = tasks || []
        const taskSections = this.data.activeCategory === 'all' ? buildSections(tasks) : []
        const update = {
          tasks: this.data.activeCategory === 'all' ? [] : tasks,
          taskSections,
          loadedAt: now,
          loading: false
        }
        if (pending !== null && Array.isArray(pending)) update.pendingCount = pending.length
        update.myPublishedCount = (mine || []).length
        update.myClaimedCount = (claimed || []).length
        update.openCount = tasks.filter(t => t.status === 'open').length
        this.setData(update)
      })
      .catch(err => {
        console.error('[refreshData] fail:', err)
        this.setData({ loading: false })
      })
  },

  /**
   * 启程引导任务（自成就页迁入）：本地配置 + 用户统计计算完成态
   * 全部完成后 wxml 自动隐藏
   */
  loadStarterTasks() {
    if (this.data.isGuest) return
    Promise.all([
      authApi.getStats().catch(err => { console.warn('[loadStarterTasks] getStats:', err.message || err); return null }),
      notesApi.listMine(1, 1).catch(err => { console.warn('[loadStarterTasks] notes:', err.message || err); return { total: 0 } })
    ]).then(([stats, notesRes]) => {
      if (!stats) return
      const user = getCurrentUser() || {}
      const condStats = {
        totalSignIns: stats.totalSignIns || 0,
        achievementCount: stats.achievementCount || 0,
        claimedCount: stats.claimedCount || 0,
        noteCount: (notesRes && notesRes.total) || 0,
        hasProfile: (user.nickname && user.nickname !== '新用户' && user.nickname !== '未设置昵称') ? 1 : 0
      }
      const starterTasks = STARTER_TASKS.map(t => ({
        ...t,
        done: (condStats[t.condition.type] || 0) >= t.condition.value
      }))
      this.setData({
        starterTasks,
        starterDoneCount: starterTasks.filter(t => t.done).length
      })
    })
  },

  onStarterTaskTap(e) {
    const { item } = e.currentTarget.dataset
    if (!item) return
    if (item.done) {
      wx.showToast({ title: `已完成，勋章「${item.medalName}」已解锁`, icon: 'none' })
      return
    }
    if (item.navType === 'tab') {
      wx.switchTab({ url: item.page })
    } else {
      wx.navigateTo({ url: item.page })
    }
  },

  onTaskTap(e) {
    const task = e.detail && e.detail.task
    if (!task || !task.id) {
      console.warn('[onTaskTap] invalid task:', e.detail)
      return
    }
    wx.navigateTo({ url: `/pages/task-detail/task-detail?id=${task.id}` })
  },

  goCreateTask() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pages/task-create/task-create' })
  },

  goPending() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pages/task-certify/task-certify?mode=list' })
  },

  goMyTasks() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pages/profile/profile' })
  },

  goClaimedTasks() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pages/profile/profile' })
  },

  /**
   * 员工点击"开放任务"卡片 → 滚动到任务列表
   */
  goBrowseTasks() {
    wx.pageScrollTo({ selector: '#taskList', duration: 300 })
  },

  goProfile() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pages/profile/profile' })
  },

  /**
   * 游客点击"登录体验完整功能"按钮
   */
  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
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
    const { expApi } = require('../../services/api')
    this.setData({ signingIn: true })
    expApi.signIn()
      .then(data => {
        // 由于 cloud.js 的处理，成功时直接返回 data，失败时 reject
        wx.showToast({
          title: '签到成功',
          icon: 'success',
          duration: 1500
        })
        // 更新签到状态
        this.setData({
          signedToday: true,
          signingIn: false
        })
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
