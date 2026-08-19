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
      this.refreshData()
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

    // 首次加载顺序执行（避免多函数同时冷启动超时），后续并行
    if (!this._warmedUp) {
      this._warmedUp = true
      return this.loadSequential()
    }

    return Promise.all([
      this.loadStats(),
      this.loadExpInfo(),
      this.loadSignInData(),
      this.loadCatalogProgress(),
      this.loadNotificationStats(),
      this.loadTeamRanking()
    ])
  },

  // 顺序加载：先加载核心数据，再加载次要数据
  async loadSequential() {
    // 1. 先加载统计（auth 函数，通常已热）
    await this.loadStats()
    // 2. 加载经验信息（exp 函数，触发冷启动）
    await this.loadExpInfo()
    // 3. 加载签到（exp 函数已热，快速返回）
    await this.loadSignInData()
    // 4. 加载图鉴进度（catalog 函数，触发冷启动）
    await this.loadCatalogProgress()
    // 5. 加载未读消息与被驳回数
    await this.loadNotificationStats()
    // 6. 加载团队贡献与 TOP3（个人中心「我的」页面）
    await this.loadTeamRanking()
  },

  // 加载未读消息数 + 我发布的被驳回任务数
  async loadNotificationStats() {
    try {
      const { count } = await notificationApi.unreadCount()
      this.setData({ unreadCount: count || 0 })
    } catch (err) {
      console.warn('[loadNotificationStats] unreadCount:', err.message || err)
    }
    try {
      const mine = await taskApi.listMine()
      const rejected = (mine || []).filter(t => t.approvalStatus === 'rejected').length
      this.setData({ myRejectedCount: rejected })
    } catch (err) {
      console.warn('[loadNotificationStats] listMine:', err.message || err)
    }
  },

  // 加载团队贡献占比 + TOP3 伙伴（v12 风格排行榜）
  async loadTeamRanking() {
    try {
      const res = await authApi.getTeamRanking()
      if (!res || res.code !== 0) return
      const data = res.data || {}
      this.setData({
        teamCompanyName: data.companyName || '团队',
        teamTotalScore: data.totalScore || 0,
        teamContribution: data.teamContribution || [],
        teamTop3: data.top3 || [],
        teamRankingLoaded: true
      })
      // 数据到位后异步绘制饼图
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

  async loadStats() {
    try {
      const stats = await authApi.getStats()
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

  async loadExpInfo() {
    try {
      const res = await expApi.getExpInfo()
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

  async loadSignInData() {
    try {
      const res = await expApi.getSignInCalendar()
      if (res) {
        this.setData({
          signedToday: res.signedToday || false,
          weekDays: res.weekDays || [],
          consecutiveDays: res.consecutiveDays || this.data.consecutiveDays
        })
      }
    } catch (err) {
      console.error('[loadSignInData] error:', err)
      // 使用默认值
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

  async loadCatalogProgress() {
    try {
      const res = await catalogApi.getProgress()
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

  async handleSignIn() {
    if (this.data.signedToday || this.data.signingIn) return
    this.setData({ signingIn: true })
    try {
      const res = await expApi.signIn()
      wx.showToast({
        title: res && res.leveledUp ? '签到成功！升级了！' : '签到成功 +10EXP',
        icon: res && res.leveledUp ? 'none' : 'success'
      })

      // 刷新数据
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