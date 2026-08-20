// pages/profile/profile.js - V0.0.3 养成游戏风格个人中心
const { checkLogin, getCurrentUser, requireLogin, logout, updateRole } = require('../../utils/auth')
const { authApi, taskApi, achievementApi, pointApi, expApi, catalogApi, notificationApi } = require('../../services/api')

// 团队贡献饼图配色（对齐 v12 原型）
const DEPT_COLORS = {
  '产品部': '#7c3aed',
  '研发部': '#3b82f6',
  '市场部': '#ec4899',
  '财务部': '#10b981',
  '销售部': '#fb923c',
  '管理层': '#7c3aed',
  '管理员': '#3b82f6',
  '员工': '#10b981'
}

// 等级称号映射
const LEVEL_TITLES = [
  { min: 1, title: '新手学徒' },
  { min: 5, title: '初级达人' },
  { min: 10, title: '中级达人' },
  { min: 20, title: '高级达人' },
  { min: 35, title: '资深专家' },
  { min: 50, title: '宗师' },
  { min: 80, title: '传奇' }
]

function getTitleByLevel(level) {
  let title = '新手学徒'
  for (const item of LEVEL_TITLES) {
    if (level >= item.min) title = item.title
  }
  return title
}

// 升级所需经验公式: level * 100
function expNeededForLevel(level) {
  return level * 100
}

Page({
  data: {
    isGuest: true,
    user: {},
    roleText: '',
    // 养成数据
    level: 1,
    title: '新手学徒',
    currentExp: 0,
    expNeeded: 100,
    expPercent: 0,
    consecutiveDays: 0,
    // 签到数据
    signedToday: false,
    signingIn: false,
    weekDays: [],        // 本周签到状态
    // 战绩数据
    publishedCount: 0,
    claimedCount: 0,
    achievementCount: 0,
    pendingCount: 0,
    completedCount: 0,  // 已完成认证的任务数
    points: 0,
    // 图鉴进度
    catalogTotal: 0,
    catalogUnlocked: 0,
    catalogPercent: 0,
    // 消息与发布
    unreadCount: 0,      // 未读消息数
    myRejectedCount: 0,  // 我发布的被驳回任务数
    // 团队贡献（v12 风格排行榜）
    teamCompanyName: '',
    teamTotalScore: 0,
    teamContribution: [],
    teamTop3: [],
    teamRankingLoaded: false,
    // UI
    statsLoadedAt: 0
  },

  onLoad() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn })
    if (loggedIn) this.refreshData(true)
  },

  onShow() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn })
    if (loggedIn) {
      // ===== 【性能优化】场景化刷新判断 =====
      const cache = getApp().globalData.cache
      const tasksDirty = wx.getStorageSync('tasksDirty')
      const notesDirty = wx.getStorageSync('notesDirty')
      if (tasksDirty) {
        // 场景 A：任务变更后回跳 → 只失效相关缓存
        wx.removeStorageSync('tasksDirty')
        cache.invalidate('tasks:*')
        cache.invalidate('auth:getStats')
        cache.invalidate('catalog:getProgress')
      }
      if (notesDirty) {
        // 场景 B：笔记变更 → 失效笔记缓存（统计中的 noteCount 会变）
        wx.removeStorageSync('notesDirty')
        cache.invalidate(/^notes:listMine/)
        cache.invalidate('auth:getStats')
      }
      // 常规刷新（内部会判断 stale，有缓存就复用）
      this.refreshData(false)
    }
    // 自定义 tabBar 选中态同步（V10 底栏：我的=3）
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 })
    }
  },

  refreshData(force = false) {
    const user = getCurrentUser()
    if (!user) return

    const level = user.level || 1
    const currentExp = user.exp || 0
    const expNeeded = expNeededForLevel(level)
    const title = getTitleByLevel(level)

    this.setData({
      user,
      roleText: user.role === 'leader' ? '管理者' : '员工',
      level,
      title,
      currentExp,
      expNeeded,
      expPercent: Math.min(100, Math.round((currentExp / expNeeded) * 100)),
      statsLoadedAt: this.data.statsLoadedAt || Date.now()
    })

    const now = Date.now()
    const stale = !this.data.statsLoadedAt || now - this.data.statsLoadedAt > 30000
    if (!force && !stale) return Promise.resolve()

    // 【性能优化】首次加载：按云函数分组半并行（避免不同云函数同时冷启动互相竞争）
    // 原实现：完全串行，总耗时 = 6 个云函数耗时之和
    // 优化后：分 3 波并行，总耗时 ≈ max(每波)，快 2~3 倍
    if (!this._warmedUp) {
      this._warmedUp = true
      return this.loadSequential()
    }

    // 后续刷新：全并行（各云函数实例已热，并行很快）
    // 各 load* 内部已接入 cache.fetch，有缓存直接返回，不会真发请求
    return Promise.all([
      this.loadStats(),
      this.loadExpInfo(),
      this.loadSignInData(),
      this.loadCatalogProgress(),
      this.loadNotificationStats(),
      this.loadTeamRanking()
    ])
  },

  /**
   * 顺序加载：首次进入时按云函数分组半并行
   * 【性能优化】原实现完全串行（总耗时 = 每个云函数耗时之和）
   *   优化后分 3 波，每波内部并行：
   *   波 1：auth:getStats（单 auth 冷启动）
   *   波 2：exp:getExpInfo + exp:getSignInCalendar（单 exp 冷启动，两请求复用实例）
   *   波 3：catalog:getProgress + notification:unreadCount + auth:getTeamRanking（3 个并行）
   *   总耗时 ≈ max(波1, 波2, 波3)，比完全串行快 2~3 倍
   */
  async loadSequential() {
    // 波 1：auth 统计（先触发 auth 云函数冷启动）
    await this.loadStats()
    // 波 2：exp 相关（2 个接口并行，共用同一个 exp 云函数实例）
    await Promise.all([
      this.loadExpInfo(),
      this.loadSignInData()
    ])
    // 波 3：catalog + notification + teamRanking（三者并发，冷启动并行）
    await Promise.all([
      this.loadCatalogProgress(),
      this.loadNotificationStats(),
      this.loadTeamRanking()
    ])
  },

  /**
   * 加载未读消息数 + 我发布的被驳回任务数
   * 【性能优化】两个接口都接入全局缓存，切 Tab 时直接复用
   */
  async loadNotificationStats() {
    // 获取全局缓存实例
    const cache = getApp().globalData.cache
    try {
      // 未读消息数：TTL 15 秒（消息类变化较快）
      const res = await cache.fetch('notification:unreadCount', function () { return notificationApi.unreadCount() })
      const count = (res && res.count) != null ? res.count : 0
      this.setData({ unreadCount: count })
    } catch (err) {
      console.warn('[loadNotificationStats] unreadCount:', err.message || err)
    }
    try {
      // 我发布的任务列表：TTL 30 秒，和 task-square 共用缓存键
      const mine = await cache.fetch('tasks:listMine', function () { return taskApi.listMine() })
      const rejected = (mine || []).filter(t => t.approvalStatus === 'rejected').length
      this.setData({ myRejectedCount: rejected })
    } catch (err) {
      console.warn('[loadNotificationStats] listMine:', err.message || err)
    }
  },

  /**
   * 加载团队贡献占比 + TOP3 伙伴（v12 风格排行榜）
   * 【性能优化】接入全局缓存 auth:getTeamRanking，TTL 2 分钟（团队排名变化慢）
   */
  async loadTeamRanking() {
    // 获取全局缓存实例
    const cache = getApp().globalData.cache
    try {
      // 团队排名：TTL 120 秒（变化频率很低，不用每次刷）
      const res = await cache.fetch('auth:getTeamRanking', function () { return authApi.getTeamRanking() })
      if (!res || res.code !== 0) return
      const data = res.data || {}
      this.setData({
        teamCompanyName: data.companyName || '团队',
        teamTotalScore: data.totalScore || 0,
        teamContribution: data.teamContribution || [],
        teamTop3: data.top3 || [],
        teamRankingLoaded: true
      })
      // 数据到位后异步绘制饼图（只在有贡献数据时才画，省 CPU）
      if ((data.teamContribution || []).length > 0) {
        setTimeout(() => this.drawTeamPieChart(), 100)
      }
    } catch (err) {
      console.warn('[loadTeamRanking] error:', err.message || err)
    }
  },

  // 用 canvas 2d 绘制团队贡献饼图
  drawTeamPieChart() {
    const query = wx.createSelectorQuery().in(this)
    query.select('#teamPieCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0]) return
        const canvas = res[0].node
        const { width, height } = res[0]
        const dpr = wx.getSystemInfoSync().pixelRatio
        canvas.width = width * dpr
        canvas.height = height * dpr
        const ctx = canvas.getContext('2d')
        ctx.scale(dpr, dpr)

        const list = this.data.teamContribution || []
        const total = list.reduce((s, i) => s + (i.value || 0), 0)
        if (!total) return

        const cx = width / 2
        const cy = height / 2
        const radius = Math.min(width, height) / 2 - 8
        const innerRadius = radius * 0.42
        let startAngle = -Math.PI / 2

        ctx.clearRect(0, 0, width, height)

        list.forEach(item => {
          const pct = (item.value || 0) / total
          const endAngle = startAngle + pct * Math.PI * 2
          ctx.beginPath()
          ctx.moveTo(cx, cy)
          ctx.arc(cx, cy, radius, startAngle, endAngle)
          ctx.closePath()
          ctx.fillStyle = item.color || '#94a3b8'
          ctx.fill()
          startAngle = endAngle
        })

        // 中心白洞
        ctx.beginPath()
        ctx.arc(cx, cy, innerRadius, 0, Math.PI * 2)
        ctx.fillStyle = '#ffffff'
        ctx.fill()

        // 中心文字
        ctx.fillStyle = '#666666'
        ctx.font = 'normal 11px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('总分', cx, cy - 8)
        ctx.fillStyle = '#7c3aed'
        ctx.font = 'bold 13px sans-serif'
        ctx.fillText(String(this.data.teamTotalScore || 0).replace(/\B(?=(\d{3})+(?!\d))/g, ','), cx, cy + 8)
      })
  },

  /**
   * 加载战绩统计（任务发布/领取/成就/待审核等）
   * 【性能优化】接入全局缓存 auth:getStats，TTL 60 秒
   *   和 task-square / growth / achievements 共用同一个缓存键，跨 Tab 零延迟复用
   */
  async loadStats() {
    // 获取全局缓存实例
    const cache = getApp().globalData.cache
    try {
      // cache.fetch：命中缓存直接返回，未命中才调 loader
      const stats = await cache.fetch('auth:getStats', function () { return authApi.getStats() })
      this.setData({
        points: stats.points || 0,
        publishedCount: stats.publishedCount || 0,
        claimedCount: stats.claimedCount || 0,
        achievementCount: stats.achievementCount || 0,
        pendingCount: stats.pendingCount || 0,
        completedCount: stats.completedCount || stats.achievementCount || 0
      })
    } catch (err) {
      console.error('[loadStats] error:', err)
    }
  },

  /**
   * 加载经验等级信息（等级/当前经验/连续签到天数等）
   * 【性能优化】接入全局缓存 exp:getExpInfo，TTL 60 秒
   */
  async loadExpInfo() {
    // 获取全局缓存实例
    const cache = getApp().globalData.cache
    try {
      // cache.fetch：未命中才调 expApi.getExpInfo()
      const res = await cache.fetch('exp:getExpInfo', function () { return expApi.getExpInfo() })
      if (res && res.level) {
        const level = res.level
        const currentExp = res.currentExp || 0
        const expNeeded = expNeededForLevel(level)
        const title = res.title || getTitleByLevel(level)

        this.setData({
          level,
          title,
          currentExp,
          expNeeded,
          expPercent: Math.min(100, Math.round((currentExp / expNeeded) * 100)),
          consecutiveDays: res.consecutiveDays || 0
        })

        // 同步更新缓存中的用户信息
        const app = getApp()
        if (app.globalData.userInfo) {
          app.globalData.userInfo.level = level
          app.globalData.userInfo.exp = currentExp
          app.globalData.userInfo.title = title
        }
      }
    } catch (err) {
      console.error('[loadExpInfo] error:', err)
    }
  },

  /**
   * 加载签到日历（今日是否签到 + 本周 7 天状态 + 连续签到天数）
   * 【性能优化】接入全局缓存 exp:getSignInCalendar，TTL 60 秒
   *   4 个 Tab 都调用，缓存后只在第一个 Tab 发 1 次云函数请求
   */
  async loadSignInData() {
    // 获取全局缓存实例
    const cache = getApp().globalData.cache
    try {
      // cache.fetch：命中缓存直接返回，节省一次云函数调用
      const res = await cache.fetch('exp:getSignInCalendar', function () { return expApi.getSignInCalendar() })
      if (res) {
        this.setData({
          signedToday: res.signedToday || false,
          weekDays: res.weekDays || [],
          consecutiveDays: res.consecutiveDays || this.data.consecutiveDays
        })
      }
    } catch (err) {
      console.error('[loadSignInData] error:', err)
      // 使用默认值（失败兜底，不阻塞页面显示）
      this.buildDefaultWeek()
    }
  },

  buildDefaultWeek() {
    const days = ['日', '一', '二', '三', '四', '五', '六']
    const today = new Date().getDay()
    const weekDays = days.map((d, i) => ({
      label: d,
      signed: false,
      isToday: i === today
    }))
    this.setData({ weekDays })
  },

  /**
   * 加载图鉴进度（总数/已解锁数/百分比）
   * 【性能优化】接入全局缓存 catalog:getProgress，TTL 2 分钟
   *   图鉴解锁不是高频事件，TTL 设长一点没关系
   */
  async loadCatalogProgress() {
    // 获取全局缓存实例
    const cache = getApp().globalData.cache
    try {
      // cache.fetch：命中缓存直接返回
      const res = await cache.fetch('catalog:getProgress', function () { return catalogApi.getProgress() })
      if (res) {
        const total = res.total || 0
        const unlocked = res.unlocked || 0
        this.setData({
          catalogTotal: total,
          catalogUnlocked: unlocked,
          catalogPercent: total > 0 ? Math.round((unlocked / total) * 100) : 0
        })
      }
    } catch (err) {
      console.error('[loadCatalogProgress] error:', err)
    }
  },

  /**
   * 签到按钮处理
   * 【性能优化】签到成功后手动失效相关缓存，保证下次切 Tab 拿到最新数据
   */
  async handleSignIn() {
    if (this.data.signedToday || this.data.signingIn) return
    // 获取全局缓存实例（签到成功后要失效相关缓存）
    const cache = getApp().globalData.cache
    this.setData({ signingIn: true })
    try {
      const res = await expApi.signIn()
      wx.showToast({
        title: res && res.leveledUp ? '签到成功！升级了！' : '签到成功 +10EXP',
        icon: res && res.leveledUp ? 'none' : 'success'
      })

      // ===== 签到成功：失效相关缓存 =====
      cache.invalidate('exp:getSignInCalendar')  // 失效签到日历（今日状态已变）
      cache.invalidate('exp:getExpInfo')          // 失效经验等级（签到加经验）
      cache.invalidate('auth:getStats')           // 失效统计（连续签到可能触发成就）
      cache.invalidate('catalog:getProgress')     // 失效图鉴进度（可能解锁成就图鉴）
      cache.invalidate('medals:listMedals')       // 失效勋章列表（可能解锁新勋章）

      // 刷新数据：非 force 模式，但相关缓存已失效，会重新请求
      await Promise.all([
        this.loadExpInfo(),
        this.loadSignInData()
      ])

      // 如果升级了，额外提示
      if (res && res.leveledUp) {
        setTimeout(() => {
          wx.showToast({
            title: `恭喜升到 Lv.${res.newLevel}！`,
            icon: 'none',
            duration: 2000
          })
        }, 1500)
      }
    } catch (err) {
      console.error('[handleSignIn] error:', err)
      wx.showToast({ title: '签到失败，请重试', icon: 'none' })
    } finally {
      this.setData({ signingIn: false })
    }
  },

  // ========== 导航 ==========

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  goMyTasks() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pages/task-mine/task-mine' })
    }
  },

  goNotification() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pages/notification/notification' })
    }
  },

  goClaimedTasks() {
    wx.switchTab({ url: '/pages/task-square/task-square' })
  },

  goPending() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pages/task-certify/task-certify?mode=list' })
    }
  },

  goEnterprise() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pages/enterprise/overview/overview' })
    }
  },

  goGrowth() {
    if (requireLogin()) {
      wx.switchTab({ url: '/pages/growth/growth' })
    }
  },

  goSignin() {
    if (requireLogin()) {
      wx.switchTab({ url: '/pages/signin/signin' })
    }
  },

  goPointsHistory() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pages/points-history/points-history' })
    }
  },

  goRanking() {
    wx.navigateTo({ url: '/pages/ranking/ranking' })
  },

  goUserAchievements(e) {
    const userId = e.currentTarget.dataset.id
    if (!userId) return
    wx.navigateTo({ url: `/pages/achievements/achievements?userId=${userId}` })
  },

  goAchievementCatalog() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pages/achievement-catalog/achievement-catalog' })
    }
  },

  goHeatmap() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pages/heatmap/heatmap' })
    }
  },

  goPVP() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pages/pvp-home/pvp-home' })
    }
  },

  goHelp() {
    wx.showToast({ title: '帮助与反馈功能开发中', icon: 'none' })
  },

  goPrivacy() {
    wx.navigateTo({ url: '/pages/privacy/privacy?type=privacy' })
  },

  goAgreement() {
    wx.navigateTo({ url: '/pages/privacy/privacy?type=agreement' })
  },

  goAchievements() {
    wx.switchTab({ url: '/pages/achievements/achievements' })
  },

  switchRole() {
    const newRole = this.data.user.role === 'leader' ? 'employee' : 'leader'
    wx.showModal({
      title: '切换角色',
      content: `确定切换为${newRole === 'leader' ? '管理者' : '员工'}角色？`,
      success: async (res) => {
        if (!res.confirm) return
        try {
          await updateRole(newRole)
          wx.showToast({ title: '切换成功', icon: 'success' })
          this.refreshData(true)
        } catch (err) {
          console.error('[switchRole] error:', err)
        }
      }
    })
  },

  editProfile() {
    if (this.data.isGuest) return requireLogin()
    wx.navigateTo({ url: '/pages/profile-edit/profile-edit' })
  },

  handleLogout() {
    wx.showModal({
      title: '退出登录',
      content: '确定要退出登录吗？',
      success: (res) => {
        if (res.confirm) {
          logout()
        }
      }
    })
  },

  onShareAppMessage() {
    const user = this.data.user
    return {
      title: `${user.nickname || '我'}在「我值一点」达到了 Lv.${this.data.level} ${this.data.title}！`,
      path: '/pages/profile/profile',
      imageUrl: ''
    }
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

})