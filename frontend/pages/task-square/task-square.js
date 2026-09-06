const { checkLogin, getCurrentUser, requireLogin, checkOrgTrial } = require('../../utils/auth')
const { uploadLicense, showTrialNoticeModal } = require('../../utils/orgCert')
const { taskApi, authApi, expApi, notesApi } = require('../../services/api')
const { TASK_CATEGORIES } = require('../../config/categories')
const { STARTER_TASKS } = require('../../config/growth')

// V10 分类分组：展示顺序 + 副标题
// V1.3 追加 dream（梦想规划）：点亮的梦想任务只对自己可见，故排序在最后
const SECTION_ORDER = ['flash', 'sale', 'biz', 'project', 'learn', 'life', 'basic', 'dream']
const SECTION_SUBTITLES = {
  flash: '多领多涨，单日最高 500',
  sale: '冲刺业绩 · 完成得激励',
  biz: '完成得激励',
  project: '协作交付 · 里程碑验证',
  learn: '读书/笔记/成长',
  life: '健身/阅读/陪伴家人',
  basic: '新人上手 · 日常必做',
  dream: '点亮即启程 · 每达成一道，彩虹亮一分'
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
    userAvatar: '',           // 真实头像（CloudBase fileID，使用 <image> 渲染；为空回退首字）
    avatarChar: '值',
    level: 1,
    title: '新手学徒',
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
    // 个人卡片 Popup
    showProfileCard: false,
    // 我的任务 · 底部弹窗（全部/进行中/已完成 筛选）
    showClaimedPopup: false,
    claimedTasksAll: [],      // 已认领任务（已富化，按时间倒序）
    claimedTasksView: [],     // 当前筛选后的展示列表
    claimedFilter: 'all',     // all / active / completed
    claimedFilterTabs: [
      { code: 'all', label: '全部', count: 0 },
      { code: 'active', label: '进行中', count: 0 },
      { code: 'completed', label: '已完成', count: 0 }
    ],
    claimedTotal: 0,
    claimedEmptyText: '你还没有认领任何任务',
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

    // 【V1.6】企业认证/试用期检查（每天最多一次；第 5/7 天提醒、超期处理）
    this.checkOrgTrialNotice()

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

    // ===== 场景 A2：从每日签到页签到后返回（signinDirty）=====
    // 右上角签到按钮改为跳转签到页，签到成功后签到页会写这个标记。
    // 签到会改变：今日签到态、累计签到天数、经验/等级、积分、成就/勋章进度
    if (wx.getStorageSync('signinDirty')) {
      wx.removeStorageSync('signinDirty')
      cache.invalidate('exp:getSignInCalendar')  // 签到日历/今日状态
      cache.invalidate('exp:getExpInfo')          // 经验等级（签到加经验）
      cache.invalidate('auth:getStats')           // 统计（累计签到天数/积分/等级）
      cache.invalidate('catalog:getProgress')     // 图鉴进度（连续签到成就）
      cache.invalidate('medals:listMedals')       // 勋章（可能解锁新勋章）
      // force=true 强制刷新，绕过 30 秒 stale 判断，让头像区的「累计签到 N 天」立刻更新
      this.refreshData(true)
      return
    }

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
      roleText: user.role === 'leader' ? '管理者' : (user.role === 'admin' ? '管理员' : '员工'),
      nickname: user.nickname || '同学',
      // 真实头像：getCurrentUser() 来自 app.setLogin → buildUserResponse，含 user.avatar
      // 为空（默认新用户没设置过）时回退到 avatarChar 首字
      userAvatar: user.avatar || '',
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
        const user = getCurrentUser() || {}
        this.setData({
          level: stats.level || 1,
          title: stats.title || '新手学徒',
          totalSignIns: stats.totalSignIns || 0,
          achievementCount: stats.achievementCount || 0,
          points: stats.points || 0,
          totalExp: stats.totalExp || 0,
          claimedCount: stats.claimedCount || 0,
          taskCreateUsed: stats.taskCreateUsed || 0,
          taskCreateLimit: stats.taskCreateLimit || 10,
          taskCreateRemaining: stats.taskCreateRemaining || 10,
          taskCreateUnlimited: stats.taskCreateUnlimited || false,
          // 真实头像兜底：getStats 不返回 avatar，从 currentUser 拿
          userAvatar: user.avatar || this.data.userAvatar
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
    // 「我的发布」查看任务审批与认领进度（任务管理专用子包，与「个人中心」profile 区分）
    wx.navigateTo({ url: '/pkg-task/task-mine/task-mine' })
  },

  goClaimedTasks() {
    if (!requireLogin()) return
    // 打开「我的任务」底部弹窗
    this.openClaimedPopup()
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
   * 点击 Banner 头像/用户信息区 → 弹出个人卡片 Popup
   * 复用 v32 userCenterModal 思路（钉钉式），但用 bottom-sheet 避免多层 modal 堆叠
   */
  onAvatarTap() {
    if (!requireLogin()) return
    this.setData({ showProfileCard: true })
  },

  /**
   * 关闭个人卡片 Popup
   */
  onProfileCardClose() {
    this.setData({ showProfileCard: false })
  },

  /**
   * 个人卡片内部点击 → 关闭弹窗再跳转
   *  data-key: edit / profile / tasks-mine / tasks-published / points / signin / growth
   */
  onProfileCardNav(e) {
    const { key } = e.currentTarget.dataset || {}
    if (!key) return
    // 立即关闭，避免弹窗动画和跳转冲突
    this.setData({ showProfileCard: false })
    // switchTab 必须是同步调用，不能在 setData 回调里，所以用 setTimeout 异步套壳
    setTimeout(() => {
      switch (key) {
        case 'org':
          // 【V1.4】我的企业/团队：打开企业-部门切换面板
          this.openOrgSwitcher()
          break
        case 'edit':
          // 编辑资料：现有 /pkg-mine/profile-edit/profile-edit（昵称/头像/手机号绑定）
          wx.navigateTo({ url: '/pkg-mine/profile-edit/profile-edit' })
          break
        case 'profile':
          // 个人中心：我值一点个人页（4 宫格战绩 + 团队贡献 + 月度排行）
          wx.navigateTo({ url: '/pages/profile/profile' })
          break
        case 'tasks-mine':
          // 我认领的：弹出底部卡片（带 全部/进行中/已完成 筛选）
          this.openClaimedPopup()
          break
        case 'tasks-published':
          // 我发布的：管理者视角，看任务审批状态
          this.goMyTasks()
          break
        case 'points':
          // 积分明细
          this.goPointsHistory()
          break
        case 'signin':
          // 每日签到
          this.goSignin()
          break
        case 'growth':
          // 成长中心：tab switchTab 跳 Tab
          wx.switchTab({ url: '/pages/growth/growth' })
          break
        default:
          break
      }
    }, 80)
  },

  /**
   * 【V1.4 新增】打开「我的企业 / 团队」切换面板
   * 入口：① 头像弹窗「我的企业/团队」 ② 顶部用户行公司名
   * @param {string} tab - 'org' = 切换企业 | 'dept' = 部门与岗位
   */
  _openSwitcher(tab) {
    if (!requireLogin()) return
    const sw = this.orgSwitcher || this.selectComponent('#org-switcher')
    if (!sw || typeof sw.open !== 'function') {
      wx.showToast({ title: '面板未就绪，请重试', icon: 'none' })
      return
    }
    this.orgSwitcher = sw
    sw.open(tab)
  },

  openOrgSwitcher() {
    this._openSwitcher('org')
  },

  openDeptSwitcher() {
    this._openSwitcher('dept')
  },

  /**
   * 【V1.4 新增】企业 / 部门 / 岗位变更回调
   * 切换企业后任务广场的结果集完全不同，必须失效缓存并重新拉取
   */
  onOrgChanged(e) {
    const cache = getApp().globalData.cache
    // 企业一变，任务广场结果集完全换了一批，相关缓存全部失效
    cache.invalidate('tasks:*')
    cache.invalidate('auth:getStats')
    cache.invalidate('catalog:getProgress')
    cache.invalidate(/^notes:/)
    // 刷新顶部 Banner（公司名 / 角色 / 等级都取自 globalData）
    this.initForCurrentUser()
    // 重新拉取任务列表与头部统计（force=true 绕过 30 秒 stale 判断）
    this.setData({ loading: true })
    this.loadPublicTasks()
    this.refreshData(true)
    console.log('[task-square] 组织信息已变更:', (e && e.detail && e.detail.type) || 'unknown')
  },

  /**
   * Banner 4 个统计格统一跳转
   *  data-key: claimed / create / progress / points
   */
  onStatTap(e) {
    if (!requireLogin()) return
    const { key } = e.currentTarget.dataset || {}
    if (!key) return
    switch (key) {
      case 'claimed':
        // ① 我的任务：弹出底部卡片，展示我认领的任务（支持 全部/进行中/已完成 筛选）
        this.openClaimedPopup()
        break
      case 'create':
        // ② 可创建任务：跳发布页；员工剩余 0 时给提示（仍允许进，鼓励规划下周发布）
        if (!this.data.taskCreateUnlimited && this.data.taskCreateRemaining <= 0) {
          wx.showToast({ title: `本周发布名额已用完（${this.data.taskCreateUsed}/${this.data.taskCreateLimit}），下周再来`, icon: 'none', duration: 2500 })
          // 1.5s 后仍允许进入（点击查看如何规划下周任务）
          setTimeout(() => this.goCreateTask(), 1500)
        } else {
          this.goCreateTask()
        }
        break
      case 'progress':
        // ③ 任务进度：跳「我的发布」看每个任务的认领进度
        this.goMyTasks()
        break
      case 'points':
        // ④ 积分 · Q3赛季：跳积分明细
        this.goPointsHistory()
        break
      default:
        break
    }
  },

  /**
   * 头像图片加载失败时回退（cloud:// 失效 / fileID 不存在 / 网络问题）
   * 静默回退到首字 Avatar，避免一片空白
   */
  onAvatarErr() {
    console.warn('[task-square] 头像加载失败，回退首字 avatar')
    this.setData({ userAvatar: '' })
  },

  /**
   * 打开「我的任务」底部弹窗
   * 从缓存/后端拉取我认领的任务（已排除已取消），富化后按时间倒序展示
   * 支持 全部 / 进行中 / 已完成 筛选
   */
  openClaimedPopup() {
    if (!requireLogin()) return
    // 立即弹出（先渲染空态/旧数据，拉取完成后刷新）
    this.setData({ showClaimedPopup: true })
    const cache = getApp().globalData.cache
    cache.fetch('tasks:listClaimed', function () { return taskApi.listClaimed() })
      .then(claimed => {
        const raw = (claimed || []).filter(t => t && t.status !== 'cancelled')
        const enriched = raw
          .map(t => this.enrichClaimedTask(t))
          .sort((a, b) => (b.sortKey || 0) - (a.sortKey || 0))
        this._claimedAll = enriched
        // 每次打开重置为「全部」筛选项
        this.setData({ claimedFilter: 'all' })
        this.applyClaimedFilter()
      })
      .catch(err => {
        console.warn('[openClaimedPopup] listClaimed skip:', err.message || err)
        this._claimedAll = []
        this.applyClaimedFilter()
      })
  },

  /**
   * 富化单条已认领任务，供弹窗渲染
   * 统一输出：标题 / 状态标签 / 分类 emoji / 奖励文案 / 排序键
   */
  enrichClaimedTask(t) {
    const CATEGORY_MAP = {
      flash: { emoji: '⚡' }, sale: { emoji: '💼' }, biz: { emoji: '🎯' },
      project: { emoji: '📁' }, learn: { emoji: '📚' }, life: { emoji: '🏠' },
      basic: { emoji: '📌' }, dream: { emoji: '🌈' }
    }
    const STATUS_MAP = {
      open: { label: '开放认领', tagClass: 'tag-open' },
      in_progress: { label: '进行中', tagClass: 'tag-progress' },
      pending: { label: '待认证', tagClass: 'tag-pending' },
      completed: { label: '已完成', tagClass: 'tag-completed' },
      cancelled: { label: '已取消', tagClass: '' }
    }
    const cat = CATEGORY_MAP[t.category] || { emoji: '📌' }
    const st = STATUS_MAP[t.status] || { label: t.status, tagClass: '' }
    const parts = []
    if ((t.rewardAmount || 0) > 0) parts.push(`¥${t.rewardAmount}`)
    if ((t.rewardExp || 0) > 0) parts.push(`+${t.rewardExp} 经验`)
    if ((t.pointsReward || 0) > 0) parts.push(`${t.pointsReward} 积分`)
    const updated = t.updatedAt || t.updated_at || t.createdAt || t.created_at || 0
    const sortKey = (updated && typeof updated.getTime === 'function') ? updated.getTime() : (updated || 0)
    return {
      id: t.id,
      title: t.title || '未命名任务',
      status: t.status,
      categoryEmoji: cat.emoji,
      statusLabel: st.label,
      statusTagClass: st.tagClass,
      rewardText: parts.join(' · ') || '无奖励',
      sortKey
    }
  },

  /**
   * 根据当前筛选（全部 / 进行中 / 已完成）计算展示列表 + Tab 计数 + 空态文案
   */
  applyClaimedFilter() {
    const all = this._claimedAll || []
    const filter = this.data.claimedFilter
    let view = all
    if (filter === 'active') {
      view = all.filter(t => ['in_progress', 'pending'].includes(t.status))
    } else if (filter === 'completed') {
      view = all.filter(t => t.status === 'completed')
    }
    const total = all.length
    const activeCount = all.filter(t => ['in_progress', 'pending'].includes(t.status)).length
    const completedCount = all.filter(t => t.status === 'completed').length
    const tabs = [
      { code: 'all', label: '全部', count: total },
      { code: 'active', label: '进行中', count: activeCount },
      { code: 'completed', label: '已完成', count: completedCount }
    ]
    let emptyText = '你还没有认领任何任务'
    if (filter === 'active') emptyText = '没有进行中的任务'
    else if (filter === 'completed') emptyText = '还没有已完成的任务'
    this.setData({
      claimedTasksView: view,
      claimedTotal: total,
      claimedFilterTabs: tabs,
      claimedEmptyText: emptyText
    })
  },

  /**
   * 切换「我的任务」弹窗的筛选 Tab
   */
  onClaimedFilterTap(e) {
    const filter = e.currentTarget.dataset.filter
    if (!filter || filter === this.data.claimedFilter) return
    this.setData({ claimedFilter: filter })
    this.applyClaimedFilter()
  },

  /**
   * 点击弹窗内任务 → 关闭弹窗并跳任务详情
   */
  onClaimedTaskTap(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    this.setData({ showClaimedPopup: false })
    wx.navigateTo({ url: `/pkg-task/task-detail/task-detail?id=${id}` })
  },

  /**
   * 关闭「我的任务」底部弹窗
   */
  closeClaimedPopup() {
    this.setData({ showClaimedPopup: false })
  },

  /**
   * 阻止弹窗内部点击冒泡到遮罩
   */
  noop() {},

  /**
   * 跳到积分明细（pkg-mine/points-history）
   */
  goPointsHistory() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pkg-mine/points-history/points-history' })
  },

  /**
   * 跳到每日签到页（pkg-mine/signin）
   */
  goSignin() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pkg-mine/signin/signin' })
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
   * 右上角绿色签到按钮：跳转到每日签到页（pkg-mine/signin）
   * 【变更】不再在本页直接调 expApi.signIn() 静默自动签到，
   * 改为进入完整签到页，让用户看到本周日历 / 连续奖励 / 历史记录后再主动签到。
   * 签到成功后签到页会写 signinDirty 标记，本页 onShow 读到即失效缓存并刷新。
   */
  handleSignIn() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pkg-mine/signin/signin' })
  },

  // ================================================================
  //  【V1.6】企业认证 / 7 天试用：到期与提醒
  // ================================================================

  /**
   * 首页 onShow 触发，每天最多调一次后端 checkOrgTrial：
   *   【V1.6.1】试用期第 1~7 天【每天】弹一次提醒（后端同时写一条通知中心消息，双保险）
   *   弹窗按钮「去认证」直接拉起营业执照上传；「今日不再提醒」当天不再打断（但通知仍在）
   *   - 试用超期 → 后端当场解除企业绑定，弹窗告知
   */
  async checkOrgTrialNotice() {
    try {
      const user = getCurrentUser()
      if (!user || !user.orgId) return
      // 每天只检查一次（后端本身也幂等，这里省流量）
      const today = new Date().toISOString().slice(0, 10)
      if (wx.getStorageSync('orgTrialCheckedDate') === today) return
      wx.setStorageSync('orgTrialCheckedDate', today)

      const info = await checkOrgTrial()
      if (!info || !info.hasOrg || !info.notice) return

      showTrialNoticeModal(info.notice, () => {
        // 认证提交成功：刷新首页企业状态，让「试用中」徽标及时更新
        this.refreshData && this.refreshData(true)
      })
    } catch (e) {
      console.warn('[checkOrgTrialNotice]', e)
    }
  },

  /**
   * 补认证入口（保留为页面方法，便于后续在页面上挂常驻按钮）
   * 实际实现已抽到 utils/orgCert.js，通知中心复用同一段逻辑
   */
  startLicenseUpload() {
    const user = getCurrentUser() || {}
    uploadLicense({
      orgId: user.orgId,
      onSuccess: () => { this.refreshData && this.refreshData(true) }
    })
  }
})
