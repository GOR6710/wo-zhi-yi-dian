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
    // 领取状态筛选：全部 / 未领取 / 我领取的
    claimFilter: 'all',
    claimFilters: [
      { code: 'all', label: '全部' },
      { code: 'unclaimed', label: '未领取' },
      { code: 'mine', label: '我领取的' }
    ],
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
    claimedCount: 0,
    taskCreateUsed: 0,
    taskCreateLimit: 10,
    taskCreateRemaining: 10,
    taskCreateUnlimited: false,
    taskProgress: 0,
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

    // ===== 【性能优化】场景化刷新判断 =====
    // 区分三种「回到本页」的场景，分别处理：
    //   场景 A：任务变更标记 tasksDirty = true（从任务详情/认领页返回）
    //            → 只失效 tasks:* 类缓存，不刷统计类（统计类用缓存，延迟 60 秒再刷）
    //   场景 B：从其他 Tab 切回本页
    //            → 完全不强制刷新，让 cache.fetch 自己判断 TTL
    //   场景 C：首次进入（loadedAt 为 0）或从登录/邀请门禁等页回来
    //            → 走常规 refreshData(false) 逻辑
    const cache = getApp().globalData.cache
    const tasksDirty = wx.getStorageSync('tasksDirty')

    if (tasksDirty) {
      // ===== 场景 A：有任务变更标记（从认领/取消/提交页面返回）=====
      wx.removeStorageSync('tasksDirty')
      // 只失效任务相关缓存（用通配符 tasks:* 一次清空所有 tasks 前缀的缓存）
      // 统计类（auth:getStats、exp:getSignInCalendar）不动，它们有 60 秒 TTL 自然过期
      cache.invalidate('tasks:*')
      // 另外也失效图鉴进度缓存（完成任务可能解锁新成就）
      cache.invalidate('catalog:getProgress')
      // 只重新加载任务列表（不调 loadHeaderStats/loadSignInData，节省 2 个云函数）
      this.setData({ loading: true })
      this.loadPublicTasks()
      // 启程任务单独重新计算（可能完成了新的启程任务）——getStats 走缓存，不发请求
      this.loadStarterTasks()
      return
    }

    // ===== 场景 B/C：交给 refreshData(force=false)，它内部会根据 loadedAt/缓存 判断 =====
    this.refreshData(false)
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
   * 【性能优化】接入全局缓存：cache.fetch('auth:getStats', loader)
   *   - 缓存命中时直接返回，跳过云函数调用
   *   - 同一时刻多个调用复用同一个 Promise（在途去重）
   *   - TTL 60 秒（由 dataCache.js DEFAULT_TTL 配置）
   */
  loadHeaderStats() {
    // 从 app 实例拿到全局缓存对象（dataCache.js 的导出 API）
    const cache = getApp().globalData.cache
    // 使用 cache.fetch：命中缓存 → 直接返回，未命中 → 调 loader 并写入缓存
    // 注意：这里用箭头函数，this 天然继承 loadHeaderStats 的 Page 实例，无需 .bind(this)
    cache.fetch('auth:getStats', function () { return authApi.getStats() })
      .then(stats => {
        if (!stats) return
        this.setData({
          level: stats.level || 1,
          totalSignIns: stats.totalSignIns || 0,
          achievementCount: stats.achievementCount || 0,
          points: stats.points || 0,
          totalExp: stats.totalExp || 0,
          claimedCount: stats.claimedCount || 0,
          taskCreateUsed: stats.taskCreateUsed || 0,
          taskCreateLimit: stats.taskCreateLimit || 10,
          taskCreateRemaining: stats.taskCreateRemaining || 10,
          taskCreateUnlimited: stats.taskCreateUnlimited || false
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
   * 领取状态筛选切换（全部 / 未领取 / 我领取的）
   */
  onClaimFilterTap(e) {
    const code = e.currentTarget.dataset.code
    if (!code || code === this.data.claimFilter) return
    this.setData({ claimFilter: code })
    this.applyFiltersAndRender()
  },

  /**
   * 领取状态筛选 + 分类筛选 → 唯一渲染出口
   * 数据源：_openTasks（当前分类下的开放任务）+ _claimedTasks（我认领的，未取消）
   */
  applyFiltersAndRender() {
    const open = this._openTasks || []
    const claimed = this._claimedTasks || []
    const { claimFilter, activeCategory } = this.data

    // 开放任务已按分类过滤（服务端/listByCategory），我认领的需客户端按分类过滤
    const claimedInCategory = activeCategory === 'all'
      ? claimed
      : claimed.filter(t => (t.category || 'basic') === activeCategory)

    // 合并且按 id 去重（开放任务优先）
    let merged = open.concat(claimedInCategory.filter(c => !open.some(o => o.id === c.id)))

    // 领取状态筛选
    if (claimFilter === 'unclaimed') {
      merged = merged.filter(t => t.status === 'open')
    } else if (claimFilter === 'mine') {
      merged = merged.filter(t => t.status !== 'open')
    }

    // 全部分类下按 V10 分组展示；单分类平铺
    const taskSections = activeCategory === 'all' ? buildSections(merged) : []
    this.setData({
      tasks: activeCategory === 'all' ? [] : merged,
      taskSections,
      // 「可认领任务」统计口径不变：只统计开放任务
      openCount: open.filter(t => t.status === 'open').length,
      loadedAt: Date.now(),
      loading: false
    })
  },

  /**
   * 按当前分类取任务列表
   * 登录用户：'all' 用 listOpen（兼容旧行为），具体分类用 listByCategory
   * 游客：listOpen 后客户端筛选（游客调用失败时保持空态）
   * 【性能优化】listOpen / listByCategory 接入缓存（TTL 15 秒）
   *   - 任务列表变化快，TTL 较短；但切 Tab 时仍能复用
   *   - 不同分类用不同缓存键，避免覆盖
   */
  fetchTasksByCategory() {
    // 获取全局缓存实例
    const cache = getApp().globalData.cache
    const category = this.data.activeCategory
    console.log('fetchTasksByCategory, category:', category, 'isGuest:', this.data.isGuest)
    if (!this.data.isGuest && category !== 'all') {
      // 具体分类：缓存键 tasks:listByCategory:{categoryCode}
      const cacheKey = 'tasks:listByCategory:' + category
      return cache.fetch(cacheKey, function () {
        return taskApi.listByCategory(category).then(data => {
          console.log('listByCategory returned:', data)
          return data
        })
      })
    }
    // 全部分类（或游客）：缓存键 tasks:listOpen
    return cache.fetch('tasks:listOpen', function () {
      return taskApi.listOpen().then(tasks => {
        console.log('listOpen returned:', tasks)
        if (category === 'all') return tasks
        const filtered = (tasks || []).filter(t => (t.category || 'basic') === category)
        console.log('filtered tasks:', filtered)
        return filtered
      })
    })
  },

  /**
   * 加载公开任务列表（登录/未登录均可）
   * 登录用户额外合并「我认领的」任务，支撑领取状态筛选
   * 【性能优化】taskApi.listClaimed 接入缓存（TTL 30 秒）
   */
  loadPublicTasks() {
    this.setData({ loading: true })
    // 获取全局缓存实例
    const cache = getApp().globalData.cache
    this.fetchTasksByCategory()
      .then(tasks => {
        this._openTasks = tasks || []
        if (this.data.isGuest) {
          this._claimedTasks = []
          this.applyFiltersAndRender()
          return null
        }
        // listClaimed 接入缓存，切 Tab 时不再重复请求
        return cache.fetch('tasks:listClaimed', function () {
          return taskApi.listClaimed()
        })
          .catch(err => {
            console.warn('[loadPublicTasks] listClaimed skip:', err.message || err)
            return []
          })
          .then(claimed => {
            this._claimedTasks = (claimed || []).filter(t => t && t.status !== 'cancelled')
            this.applyFiltersAndRender()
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
  /**
   * 加载签到状态
   * 【性能优化】接入全局缓存：exp:getSignInCalendar（TTL 60 秒）
   *   4 个 Tab 页都调用了此接口，缓存后只在第一个 Tab 发一次云函数请求
   */
  loadSignInData() {
    // 获取全局缓存实例
    const cache = getApp().globalData.cache
    // cache.fetch：先查缓存，未命中才调用 loader
    // 箭头函数 this 自动绑定 Page 实例，无需额外 .bind(this)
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
    const stale = force || !this.data.loadedAt || now - this.data.loadedAt > 30000
    const empty = (this._openTasks || []).length === 0 && this.data.taskSections.length === 0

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

    // 获取全局缓存实例
    const cache = getApp().globalData.cache

    const mainPromise = this.fetchTasksByCategory()
    // 【性能优化】listPending 接入缓存（TTL 15 秒）——管理者视角
    const pendingPromise = (this.data.role === 'leader'
      ? cache.fetch('tasks:listPending', function () { return taskApi.listPending() })
      : Promise.resolve(null)).catch(err => {
        console.warn('[refreshData] listPending skip:', err.message || err)
        return null
      })
    // 【性能优化】listMine 接入缓存（TTL 30 秒）——我发布的任务
    const minePromise = cache.fetch('tasks:listMine', function () { return taskApi.listMine() })
      .catch(err => {
        console.warn('[refreshData] listMine skip:', err.message || err)
        return []
      })
    // 【性能优化】listClaimed 接入缓存（TTL 30 秒）——我领取的任务
    // 注意：loadPublicTasks 里也调了这个，但由于在途去重，同一时刻只发 1 次请求
    const claimedPromise = cache.fetch('tasks:listClaimed', function () { return taskApi.listClaimed() })
      .catch(err => {
        console.warn('[refreshData] listClaimed skip:', err.message || err)
        return []
      })

    Promise.all([mainPromise, pendingPromise, minePromise, claimedPromise])
      .then(([tasks, pending, mine, claimed]) => {
        this._openTasks = tasks || []
        this._claimedTasks = (claimed || []).filter(t => t && t.status !== 'cancelled')
        const completedCount = this._claimedTasks.filter(t => t.status === 'completed').length
        const taskProgress = this._claimedTasks.length > 0
          ? Math.round((completedCount / this._claimedTasks.length) * 100)
          : 0
        const update = {
          taskProgress,
          completedCount
        }
        if (pending !== null && Array.isArray(pending)) update.pendingCount = pending.length
        update.myPublishedCount = (mine || []).length
        update.myClaimedCount = this._claimedTasks.length
        this.setData(update)
        this.applyFiltersAndRender()
      })
      .catch(err => {
        console.error('[refreshData] fail:', err)
        this.setData({ loading: false })
      })
  },

  /**
   * 启程引导任务（自成就页迁入）：本地配置 + 用户统计计算完成态
   * 全部完成后 wxml 自动隐藏
   * 【性能优化】authApi.getStats 走缓存（与 loadHeaderStats 复用同一个 Promise/缓存）
   *   notesApi.listMine 也接入缓存，避免重复请求
   */
  loadStarterTasks() {
    if (this.data.isGuest) return
    // 获取全局缓存实例
    const cache = getApp().globalData.cache
    Promise.all([
      // 走 cache.fetch，而不是直接调用 authApi.getStats()
      // 这样会和 loadHeaderStats() 里的调用复用同一个 Promise（在途去重）或缓存值
      cache.fetch('auth:getStats', function () { return authApi.getStats() })
        .catch(err => { console.warn('[loadStarterTasks] getStats:', err.message || err); return null }),
      // 笔记列表也接入缓存（TTL 30 秒）——启程任务只查第 1 页的 1 条，看有没有发布过
      cache.fetch('notes:listMine', function () { return notesApi.listMine(1, 1) })
        .catch(err => { console.warn('[loadStarterTasks] notes:', err.message || err); return { total: 0 } })
    ]).then(([stats, notesRes]) => {
      // 箭头函数 this 自动绑定 loadStarterTasks 外层（Page 实例），无需 .bind(this)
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
    wx.navigateTo({ url: `/pkg-task/task-detail/task-detail?id=${task.id}` })
  },

  goCreateTask() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pkg-task/task-create/task-create' })
  },

  goPending() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pkg-task/task-certify/task-certify?mode=list' })
  },

  goMyTasks() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pages/profile/profile' })
  },

  goClaimedTasks() {
    if (!requireLogin()) return
    // 直接切换到「我领取的」筛选并滚动到任务列表
    this.setData({ claimFilter: 'mine' })
    this.applyFiltersAndRender()
    wx.pageScrollTo({ selector: '#claimFilterAnchor', duration: 300 })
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
   * 【性能优化】签到成功后手动失效相关缓存：
   *   - 签到日历（下次获取会重新拉取）
   *   - 用户统计（totalSignIns / points / level 可能都变了）
   *   - 成就进度（连续签到可能解锁新成就）
   */
  handleSignIn() {
    const { expApi } = require('../../services/api')
    // 获取全局缓存实例（签到成功后要失效相关缓存）
    const cache = getApp().globalData.cache
    this.setData({ signingIn: true })
    expApi.signIn()
      .then(data => {
        // 由于 cloud.js 的处理，成功时直接返回 data，失败时 reject
        wx.showToast({
          title: '签到成功',
          icon: 'success',
          duration: 1500
        })
        // ===== 签到成功：失效相关缓存，保证下次访问拿最新数据 =====
        // 精确失效签到日历
        cache.invalidate('exp:getSignInCalendar')
        // 精确失效用户统计（签到会影响 totalSignIns / points / level）
        cache.invalidate('auth:getStats')
        // 精确失效成就进度（可能解锁连续签到成就）
        cache.invalidate('catalog:getProgress')
        // 更新签到状态（此处直接写入本地 UI，下次切 Tab 时用缓存即可）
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
