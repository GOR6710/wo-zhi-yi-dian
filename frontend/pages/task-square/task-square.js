const { checkLogin, getCurrentUser, requireLogin } = require('../../utils/auth')
const { taskApi } = require('../../services/api')

Page({
  data: {
    tasks: [],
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
    loadedAt: 0
  },

  onLoad() {
    this.initForCurrentUser()
    this.loadPublicTasks()
  },

  onShow() {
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
      roleText: user.role === 'leader' ? '领导' : '员工'
    })
  },

  /**
   * 加载公开任务列表（登录/未登录均可）
   */
  loadPublicTasks() {
    this.setData({ loading: true })
    taskApi.listOpen()
      .then(tasks => {
        this.setData({
          tasks,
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
  refreshData() {
    const now = Date.now()
    const stale = !this.data.loadedAt || now - this.data.loadedAt > 30000
    const empty = this.data.tasks.length === 0

    // 游客模式只刷新公开任务
    if (this.data.isGuest) {
      if (empty || stale) this.loadPublicTasks()
      return
    }

    if (!stale && !empty) return

    this.setData({ loading: true })

    const mainPromise = taskApi.listOpen()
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
        const update = { tasks, loadedAt: now, loading: false }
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
    wx.switchTab({ url: '/pages/profile/profile' })
  },

  goClaimedTasks() {
    if (!requireLogin()) return
    wx.switchTab({ url: '/pages/profile/profile' })
  },

  /**
   * 员工点击"开放任务"卡片 → 滚动到任务列表
   */
  goBrowseTasks() {
    wx.pageScrollTo({ selector: '#taskList', duration: 300 })
  },

  /**
   * 游客点击"登录体验完整功能"按钮
   */
  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  }
})
