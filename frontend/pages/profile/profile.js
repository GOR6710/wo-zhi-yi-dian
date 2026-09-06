// pages/profile/profile.js - V0.0.3 养成游戏风格个人中心
// V1.3 新增：手机号绑定入口 + 使用时长徽章 + 里程碑激励弹窗
const { checkLogin, getCurrentUser, requireLogin, logout, updateRole, refreshUserInfo,
  requestAdminRole,
  bindPhone, getAnniversaryInfo, isMilestoneAlreadyShown, markMilestoneShown } = require('../../utils/auth')
const { isPrivacyError, askPrivacy } = require('../../utils/privacy')
const { authApi, taskApi, achievementApi, pointApi, expApi, catalogApi, notificationApi, dreamPlanApi } = require('../../services/api')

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

/**
 * 【V1.3 新增】格式化注册时长为「人性化短文案」
 * 用于 hero 卡片徽章展示（10 字以内，一行展示）
 * 示例：
 *   0~6 天    → "已使用 X 天"
 *   7~30 天   → "X 周 X 天"
 *   31~364 天 → "X 个月"
 *   ≥ 365 天  → "X 年 X 个月"
 * @param {{years:number, months:number, days:number, totalDays:number}} diff
 */
function formatTenureShort(diff) {
  const d = diff || {}
  const y = d.years || 0
  const m = d.months || 0
  const td = d.totalDays || 0
  if (y > 0) {
    return `已用 ${y}年${m > 0 ? m + '个月' : ''}`
  }
  if (m > 0) {
    return `已用 ${m} 个月`
  }
  if (td >= 7) {
    const weeks = Math.floor(td / 7)
    const rest = td - weeks * 7
    return `已用 ${weeks} 周${rest > 0 ? rest + '天' : ''}`
  }
  return `已使用 ${td} 天`
}

// 【V1.7】角色文案：管理员 / 管理者 / 员工；管理员申请审批中时追加角标
// 注：企业管理员与创始人默认同时拥有管理员与员工身份，这里只展示"最高身份"
function resolveRoleText(user) {
  const u = user || {}
  let base = '员工'
  if (u.role === 'admin') base = '管理员'
  else if (u.role === 'leader') base = '管理者'
  if (base !== '管理员' && u.adminRequestStatus === 'pending') return base + ' · 管理员审批中'
  return base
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
    // 梦想规划图（顶部横幅用）
    dreamPlanTotal: 14,
    dreamPlanClaimed: 0,
    dreamPlanDone: 0,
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
    statsLoadedAt: 0,
    // ============== 【V1.3 新增】手机号 & 注册时长 ==============
    // --- 手机号 ---
    hasPhone: false,         // 是否已绑定手机号（前端控制 UI，true=显示掩码，false=显示绑定入口）
    phoneMasked: '',         // 已绑定的掩码手机号（如 "138****8000"）
    phoneBinding: false,     // 正在绑定中（loading 态）
    // --- 注册时长（使用时长）---
    tenureLoaded: false,     // 时长数据是否加载完成（首屏骨架屏用）
    tenureYears: 0,          // 年
    tenureMonths: 0,         // 月
    tenureDaysPart: 0,       // 天（年月之外的余数）
    tenureTotalDays: 0,      // 总天数（点击徽章弹窗用）
    tenureTotalWeeks: 0,     // 总周数（备用展示）
    firstRegisteredAt: '',   // 首次注册 ISO 时间（点击徽章 tooltip 用）
    tenureShortLabel: '',    // Hero 卡徽章短文案，格式函数 formatTenureShort 算
    // --- 里程碑 ---
    milestoneInfo: null,     // 原始 getAnniversaryInfo 返回的 milestone 对象（缓存备用）
    milestoneReached: false, // 是否有未展示的里程碑（onShow 时会检查并弹窗）
    nextMilestoneLabel: '',  // 下一个里程碑文字（Hero 卡或使用详情中展示）
    nextMilestoneDaysLeft: 0, // 距下一个里程碑还有几天（可选展示）
    // ============== 【V1.9 新增】个人名片 / 我的二维码 / 个性装扮 / 设置与隐私 ==============
    activeModal: '',          // '' | 'myCard' | 'myQR' | 'cosplay' | 'settings'
    myCard: null,             // 个人名片数据（getMyCard 返回）
    myQR: { qrcodeUrl: '', cardNoText: '', nickname: '', role: '', avatarText: '', frameStyle: '' },
    cosplayGroups: [],        // 个性装扮目录（listDecorations 返回）
    cosplayCurrent: {},       // 当前生效装扮
    cosplayApplying: false    // 装扮切换中（防重复点击）
  },

  /**
   * onReady：页面首次渲染后，取 2 个弹窗组件实例
   * 必须在 onReady 之后调用 this.selectComponent，否则页面未挂载完成可能拿不到
   * - this.milestoneModal：里程碑激励弹窗（#milestone-modal）
   * - this.privacyPopup：隐私协议弹窗（#privacy-popup）
   *   用于手动触发：当 open-type="getPhoneNumber" 报 errno 112（未先同意隐私协议）时，
   *   getPhoneNumber 不会自动触发 wx.onNeedPrivacyAuthorize，需要我们主动调 .show() 弹协议
   */
  onReady() {
    // 里程碑激励弹窗实例
    this.milestoneModal = this.selectComponent('#milestone-modal')
    // 隐私协议弹窗实例：手机号授权失败 errno:112 时需要手动调用 show()
    this.privacyPopup = this.selectComponent('#privacy-popup')
  },

  onLoad() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn })
    // ====== 【V1.3】手机号授权隐私补同意标记（内存态，页面存在期间有效）======
    //   true = 本页已经为「绑定手机号」弹过一次隐私指引
    //   用于区分「第一次隐私报错 = 用户还没同意」和「第二次仍报错 = 平台侧未就绪」
    //   避免用户陷入「点授权 → 同意隐私 → 再点授权 → 还是报错」的死循环
    this._privacyAskedForPhone = false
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
      let forceRefresh = false

      // 场景 A2：从每日签到页签到后回跳 → 签到会改变签到态/经验/统计/图鉴/勋章
      if (wx.getStorageSync('signinDirty')) {
        wx.removeStorageSync('signinDirty')
        cache.invalidate('exp:getSignInCalendar')
        cache.invalidate('exp:getExpInfo')
        cache.invalidate('auth:getStats')
        cache.invalidate('catalog:getProgress')
        cache.invalidate('medals:listMedals')
        forceRefresh = true
      }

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
      this.refreshData(forceRefresh)

      // ===== 【V1.3 新增】切回我的页面，检测里程碑并弹激励弹窗 =====
      // 延迟 500ms 执行，避免和首屏刷新抢云函数资源（auth 云函数已经在冷启动了）
      setTimeout(() => {
        this.checkAndShowMilestone()
      }, 500)
    }
    // 自定义 tabBar 选中态同步（V10 底栏：我的=3）
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 })
    }
  },

  refreshData(force = false) {
    const user = getCurrentUser()
    if (!user) return

    // 加载梦想规划图本地数据（用于顶部横幅显示已领取数）
    this.loadDreamPlanStats()

    const level = user.level || 1
    const currentExp = user.exp || 0
    const expNeeded = expNeededForLevel(level)
    const title = getTitleByLevel(level)

    // ========== 【V1.3 同步刷新】手机号绑定状态 ==========
    // userInfo 是 buildUserResponse 返回的，里面已经包含 hasPhone / phoneMasked
    // 直接从缓存拿，避免等云函数返回才展示绑定状态
    this.setData({
      user,
      roleText: resolveRoleText(user),
      level,
      title,
      currentExp,
      expNeeded,
      expPercent: Math.min(100, Math.round((currentExp / expNeeded) * 100)),
      statsLoadedAt: this.data.statsLoadedAt || Date.now(),
      // 手机号：从缓存用户信息直接拿，首屏就展示（不用等接口）
      hasPhone: !!(user && user.hasPhone),
      phoneMasked: (user && user.phoneMasked) || ''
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
    // 【V1.3 新增】loadAnniversaryInfo：拉注册时长 + 里程碑（随整体刷新一起更新）
    return Promise.all([
      this.loadStats(),
      this.loadExpInfo(),
      this.loadSignInData(),
      this.loadCatalogProgress(),
      this.loadNotificationStats(),
      this.loadTeamRanking(),
      this.loadAnniversaryInfo()
    ])
  },

  /**
   * 顺序加载：首次进入时按云函数分组半并行
   * 【性能优化】原实现完全串行（总耗时 = 每个云函数耗时之和）
   *   优化后分 3 波，每波内部并行：
   *   波 1：auth:getStats（单 auth 冷启动）
   *   波 2：exp:getExpInfo + exp:getSignInCalendar（单 exp 冷启动，两请求复用实例）
   *   波 3：catalog:getProgress + notification:unreadCount + auth:getTeamRanking + auth:getAnniversaryInfo（4 个并行）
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
    // 波 3：catalog + notification + teamRanking + anniversaryInfo（四者并发，冷启动并行）
    await Promise.all([
      this.loadCatalogProgress(),
      this.loadNotificationStats(),
      this.loadTeamRanking(),
      this.loadAnniversaryInfo()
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
    // ... (existing code)
  },

  /**
   * 加载梦想规划图统计（用于顶部横幅）
   * V1.3：数据源从本机 storage 切换为 dreamPlan 云函数（3 章 14 条，与规划图页面同源）
   *   stats.lit      = 已点亮未达成
   *   stats.completed = 已达成
   */
  async loadDreamPlanStats() {
    if (!checkLogin()) {
      this.setData({ dreamPlanTotal: 14, dreamPlanClaimed: 0, dreamPlanDone: 0 })
      return
    }
    try {
      const data = await dreamPlanApi.getPlan()
      const stats = data.stats || {}
      this.setData({
        dreamPlanTotal: stats.total || 14,
        dreamPlanClaimed: (stats.lit || 0) + (stats.completed || 0),
        dreamPlanDone: stats.completed || 0
      })
    } catch (e) {
      // 兜底：云函数未部署或报错时保持默认，不影响页面其它模块
      console.warn('[profile] loadDreamPlanStats skip:', e && e.message)
      this.setData({ dreamPlanTotal: 14, dreamPlanClaimed: 0, dreamPlanDone: 0 })
    }
  },

  /**
   * 加载图鉴进度（总数/已解锁数/百分比）
   * 【性能优化】接入全局缓存 catalog:getProgress，TTL 2 分钟
   *   图鉴解锁不是高频事件，TTL 设长一点没关系
   */
  async loadCatalogProgress() {
    const cache = getApp().globalData.cache
    try {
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
   * 右上角绿色签到按钮：跳转到每日签到页（pkg-mine/signin）
   * 【变更】不再在本页直接调 expApi.signIn() 静默自动签到，
   * 改为进入完整签到页，让用户看到本周日历 / 连续奖励 / 历史记录后再主动签到。
   * 已签到的用户也能进去看连续天数、奖励进度和历史记录。
   * 签到成功后签到页会写 signinDirty 标记，本页 onShow 读到即失效缓存并刷新。
   */
  handleSignIn() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pkg-mine/signin/signin' })
  },

  // ========== 导航 ==========

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  goMyTasks() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pkg-task/task-mine/task-mine' })
    }
  },

  goNotification() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pkg-mine/notification/notification' })
    }
  },

  goClaimedTasks() {
    wx.switchTab({ url: '/pages/task-square/task-square' })
  },

  goPending() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pkg-task/task-certify/task-certify?mode=list' })
    }
  },

  goEnterprise() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pkg-ent/enterprise/overview/overview' })
    }
  },

  goGrowth() {
    if (requireLogin()) {
      wx.switchTab({ url: '/pages/growth/growth' })
    }
  },

  goSignin() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pkg-mine/signin/signin' })
    }
  },

  goPointsHistory() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pkg-mine/points-history/points-history' })
    }
  },

  goRanking() {
    wx.navigateTo({ url: '/pkg-mine/ranking/ranking' })
  },

  goUserAchievements(e) {
    const userId = e.currentTarget.dataset.id
    if (!userId) return
    wx.navigateTo({ url: `/pages/achievements/achievements?userId=${userId}` })
  },

  goAchievementCatalog() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pkg-achv/achievement-catalog/achievement-catalog' })
    }
  },

  goHeatmap() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pkg-mine/heatmap/heatmap' })
    }
  },

  goDreamPlan() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pkg-mine/dream-plan/dream-plan' })
    }
  },

  goMyTeam() {
    // 我的团队：跳转团队贡献详情（或提示开发中）
    wx.showToast({ title: '团队详情开发中', icon: 'none' })
  },

  goMyData() {
    // 我的数据：跳转热力图页查看个人数据
    if (requireLogin()) {
      wx.navigateTo({ url: '/pkg-mine/heatmap/heatmap' })
    }
  },

  goMyCollection() {
    // 我的收藏：跳转成就页
    wx.switchTab({ url: '/pages/achievements/achievements' })
  },

  goPVP() {
    if (requireLogin()) {
      wx.navigateTo({ url: '/pkg-pvp/pvp-home/pvp-home' })
    }
  },

  goHelp() {
    wx.showToast({ title: '帮助与反馈功能开发中', icon: 'none' })
  },

  goPrivacy() {
    wx.navigateTo({ url: '/pkg-mine/privacy/privacy?type=privacy' })
  },

  goAgreement() {
    wx.navigateTo({ url: '/pkg-mine/privacy/privacy?type=agreement' })
  },

  goAchievements() {
    wx.switchTab({ url: '/pages/achievements/achievements' })
  },

  /**
   * 【V1.7】切换角色 —— 员工 ⇄ 管理员
   *
   * 规则：
   *   当前是管理员（admin）→ 可主动降权为普通员工，无需审批
   *   当前是员工（employee/leader）→ 不允许直接改字段，必须提交管理员身份申请，
   *     由企业创始人 / 管理员在通知里审批（后端 updateRole 也做了同样的拦截，双保险）
   *   已有待审批申请 → 提示等待，避免重复提交
   */
  async switchRole() {
    if (this.data.isGuest) return requireLogin()
    const user = getCurrentUser() || this.data.user || {}
    if (!user.orgId) {
      wx.showToast({ title: '请先加入或创建企业', icon: 'none' })
      return
    }

    // 已是管理员 → 降权为普通员工（管理员天然同时拥有员工身份，降权不影响个人数据）
    if (user.role === 'admin') {
      wx.showModal({
        title: '切换为普通员工',
        content: '确定放弃管理员身份，切换为普通员工吗？你仍可继续领取任务，但将失去成员与任务的管理权限。',
        confirmText: '确定切换',
        cancelText: '取消',
        success: async (res) => {
          if (!res.confirm) return
          try {
            await updateRole('employee')
            wx.showToast({ title: '已切换为普通员工', icon: 'success' })
            this.refreshData(true)
          } catch (err) {
            console.error('[switchRole] 降权失败:', err)
            wx.showToast({ title: (err && err.message) || '切换失败', icon: 'none' })
          }
        }
      })
      return
    }

    // 已有待审批申请 → 提示等待
    if (user.adminRequestStatus === 'pending') {
      wx.showModal({
        title: '申请审批中',
        content: '你的管理员身份申请已提交，正在等待企业创始人 / 管理员审批，请耐心等待结果通知。',
        confirmText: '我知道了',
        showCancel: false
      })
      return
    }

    // 员工 → 提交管理员身份申请
    wx.showModal({
      title: '申请管理员身份',
      content: '申请成为「' + (user.orgName || '当前企业') + '」的管理员？提交后需要企业创始人 / 管理员审批，通过后你可管理企业成员与任务，同时保留员工身份。',
      confirmText: '提交申请',
      cancelText: '再想想',
      success: async (res) => {
        if (!res.confirm) return
        wx.showLoading({ title: '提交中…', mask: true })
        try {
          const r = await requestAdminRole()
          wx.hideLoading()
          if (r && r.autoApproved) {
            wx.showToast({ title: '已授予管理员身份', icon: 'success' })
          } else {
            wx.showModal({
              title: '申请已提交',
              content: '已通知企业创始人 / 管理员，审批结果会通过消息通知你。',
              confirmText: '好的',
              showCancel: false
            })
          }
          // 拉取最新用户信息（adminRequestStatus 变了要同步到本地）
          await refreshUserInfo()
          this.refreshData(true)
        } catch (err) {
          wx.hideLoading()
          console.error('[switchRole] 申请失败:', err)
          wx.showToast({ title: (err && err.message) || '提交失败，请重试', icon: 'none' })
        }
      }
    })
  },

  editProfile() {
    if (this.data.isGuest) return requireLogin()
    wx.navigateTo({ url: '/pkg-mine/profile-edit/profile-edit' })
  },

  // ============================================================
  // 【V1.4 新增】企业 / 部门 / 岗位切换
  // 三个入口统一走同一个 org-switcher 组件：
  //   ① 顶部 Hero 卡公司名  ② 我的团队卡片（公司行 / 部门行 / 头部按钮）  ③ 菜单「我的企业/团队」
  // ============================================================

  /**
   * 获取 org-switcher 组件实例（首次调用后缓存到 this.orgSwitcher）
   * @param {string} tab - 要打开的 Tab：'org' | 'dept'
   */
  _openSwitcher(tab) {
    if (this.data.isGuest) return requireLogin()
    const sw = this.orgSwitcher || this.selectComponent('#org-switcher')
    if (!sw || typeof sw.open !== 'function') {
      wx.showToast({ title: '面板未就绪，请重试', icon: 'none' })
      return
    }
    this.orgSwitcher = sw
    sw.open(tab)
  },

  /** 打开面板，默认落在「切换企业」Tab */
  openOrgSwitcher() {
    this._openSwitcher('org')
  },

  /** 打开面板，直接定位到「部门与岗位」Tab */
  openDeptSwitcher() {
    this._openSwitcher('dept')
  },

  /**
   * 企业 / 部门 / 岗位变更回调（组件 triggerEvent('changed') 触发）
   * 组件已把最新用户信息写回 globalData，本页只负责失效缓存 + 重新拉取数据
   * @param {Object} e - e.detail = { type:'org'|'dept'|'position', ... }
   */
  onOrgChanged(e) {
    const detail = (e && e.detail) || {}
    const cache = getApp().globalData.cache
    // 企业/部门一变，所有「同企业可见」的查询结果都变了 → 相关缓存全部失效
    cache.invalidate('auth:getStats')
    cache.invalidate('auth:getTeamRanking')
    cache.invalidate('tasks:*')
    cache.invalidate(/^notes:/)
    cache.invalidate('catalog:getProgress')
    // 通知其它 Tab（任务广场 / 成长 / 成就）下次 onShow 时重新拉取
    wx.setStorageSync('tasksDirty', true)
    wx.setStorageSync('notesDirty', true)

    // 立刻把最新用户（含新 orgName / dept / position）刷到页面
    const user = getCurrentUser() || {}
    this.setData({ user, roleText: resolveRoleText(user) })
    // force=true 强制刷新统计与团队排行榜
    this.refreshData(true)
    console.log('[profile] 组织信息已变更:', detail.type || 'unknown')
  },

  // ============================================================
  // 【V1.3 新增】使用时长徽章 + 里程碑弹窗 + 手机号绑定
  // ============================================================

  /**
   * 加载用户首次注册时长 + 里程碑信息
   * 【接入缓存】：和 stats 一样走全局缓存，TTL 1 小时（时长不会高频变化）
   * 写入 data：
   *   - tenure*：使用时长年/月/日/总天数/总周数 + 短文案徽章
   *   - milestone*：下一个里程碑信息 + 是否有未弹的里程碑
   *   - firstRegisteredAt：首次注册 ISO
   */
  async loadAnniversaryInfo() {
    const cache = getApp().globalData.cache
    try {
      // 接入缓存：'auth:getAnniversaryInfo'，TTL 3600s = 1 小时
      // 时长 + 里程碑每天最多变一次，缓存 1 小时不会错
      const data = await cache.fetch('auth:getAnniversaryInfo', function () {
        return getAnniversaryInfo()
      }, { ttl: 3600 })
      if (!data) return
      const diff = data.diff || {}
      const milestone = data.milestone || {}
      // diff 拆分写入 data（Hero 卡徽章 & 点击弹窗用）
      const diffPatch = {
        tenureYears: diff.years || 0,
        tenureMonths: diff.months || 0,
        tenureDaysPart: diff.days || 0,
        tenureTotalDays: diff.totalDays || 0,
        tenureTotalWeeks: diff.totalWeeks || 0,
        firstRegisteredAt: data.firstRegisteredAt || '',
        tenureShortLabel: formatTenureShort(diff),  // "已使用 3 个月" 等短文案
        tenureLoaded: true,
        // 里程碑信息缓存（未弹的里程碑会被 checkAndShowMilestone 用到）
        milestoneInfo: milestone,
        milestoneReached: !!(milestone && milestone.reached),
        nextMilestoneLabel: (milestone && milestone.nextLabel) || '',
        nextMilestoneDaysLeft: (milestone && milestone.daysUntilNext) || 0
      }
      this.setData(diffPatch)
    } catch (err) {
      console.warn('[loadAnniversaryInfo] error:', err && err.message)
      // 失败兜底：至少显示 tenureLoaded=true，避免一直骨架屏
      this.setData({ tenureLoaded: true })
    }
  },

  /**
   * 检查并弹出里程碑激励弹窗
   * 触发时机：
   *   1. 进入"我的"页面 onShow（延迟 500ms，避免和首屏加载抢资源）
   *   2. 未来可以在 app.onShow 冷启动时也调（但注意可能没有 milestoneModal 实例，建议用页面自己的）
   * 判断条件（缺一不可）：
   *   a. 后端返回 milestone.reached = true（最近 3 天内刚到达里程碑）
   *   b. 本地 storage 没有标记该 milestone.reachedDays 已弹过（幂等）
   */
  async checkAndShowMilestone() {
    // 未登录不处理
    if (this.data.isGuest) return
    try {
      // 如果已经在 setData 里拿到 milestoneInfo 就用缓存的，否则再拉一次（onShow 触发时 cache 可能已经有）
      let ms = this.data.milestoneInfo
      if (!ms) {
        const full = await getAnniversaryInfo()
        ms = (full && full.milestone) || null
      }
      if (!ms || !ms.reached) return
      const reachedDays = Number(ms.reachedDays) || 0
      if (reachedDays <= 0) return
      // 幂等检查：该里程碑天数已经弹过的就不再弹
      if (isMilestoneAlreadyShown(reachedDays)) return

      // —— 满足所有条件，弹出里程碑激励弹窗 ——
      if (this.milestoneModal && typeof this.milestoneModal.show === 'function') {
        // milestoneModal.show(payload)：需要 firstRegisteredAt + diff + milestone
        // 如果前面没取 full，再取一次（仅在第一次弹的时候）
        let fullData = this._lastAnniversaryData
        if (!fullData) {
          fullData = await getAnniversaryInfo()
          this._lastAnniversaryData = fullData
        }
        this.milestoneModal.show(fullData || { milestone: ms })
        // 弹成功后立刻标记已弹，防止用户再次切 Tab 重复弹
        markMilestoneShown(reachedDays)
      }
    } catch (err) {
      console.warn('[checkAndShowMilestone] ignore error:', err && err.message)
    }
  },

  /**
   * 点击 Hero 卡上的"使用时长徽章"处理
   * 不管是否是里程碑到达日，都可以回看完整的里程碑详情弹窗
   * （给用户主动查看自己的成长记录）
   */
  async onTenureBadgeTap() {
    try {
      wx.showLoading({ title: '加载中...', mask: true })
      const data = await getAnniversaryInfo()
      wx.hideLoading()
      if (this.milestoneModal && typeof this.milestoneModal.show === 'function') {
        this.milestoneModal.show(data)
      }
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: '加载失败，请重试', icon: 'none' })
    }
  },

  /**
   * 【手机号绑定】微信 <button open-type="getPhoneNumber"> 回调
   * 触发源：手机号小卡中的「立即绑定」按钮 + 菜单中的「绑定手机号」菜单项
   * 逻辑与 onboarding-welcome 中的保持一致：
   *   - errno 112 隐私协议未同意 → 主动调 privacyPopup.show()，让用户先同意，再提示重點
   *   - 用户拒绝 → Toast 提示，不阻塞
   *   - 用户同意 → 拿 code → 调 bindPhone 云函数 → 更新登录态缓存 + 显示成功态
   */
  async onGetPhoneNumber(e) {
    // ====== 第一步：先解析失败原因，区分「用户主动拒绝」和「隐私协议未同意 112」 ======
    // e.detail 结构：{ errMsg:string, code?:string, errCode?:number, errno?:number }
    const detail = (e && e.detail) || {}
    // errMsg 原始字符串：'getPhoneNumber:ok' 成功；'getPhoneNumber:fail ...' 各种失败
    const errMsg = detail.errMsg || ''
    // errno 112 = 隐私协议未声明/未同意；errno 104 = 未同意或同意按钮 buttonId 不匹配
    const privacyErr = isPrivacyError(detail)
    // 用户主动点系统授权弹窗的「不允许」= deny/cancel
    const isUserCancel = !privacyErr && (
      errMsg.indexOf('deny') !== -1
      || errMsg.indexOf('cancel') !== -1
      || (errMsg.indexOf('fail') !== -1 && errMsg.indexOf('ok') === -1)
    )

    // 【隐私类错误】先让用户补一次同意；仍失败则给出明确说明，绝不把用户卡住
    if (privacyErr) {
      // ===== 场景 A：本页还没为手机号弹过隐私指引 → 弹一次，让用户补同意 =====
      //   ⚠️ 判断：本次 getPhoneNumber 触发时 app.js 的 wx.onNeedPrivacyAuthorize
      //      可能已把隐私弹窗拉起并持有微信的 resolve。若弹窗已在显示，
      //      就不要再调 askPrivacy 覆盖 _resolve，避免「双重弹窗 / resolve 互覆盖 → 104 / 卡死」。
      if (!this._privacyAskedForPhone) {
        this._privacyAskedForPhone = true
        const popupVisible = !!(this.privacyPopup && this.privacyPopup.data && this.privacyPopup.data.visible)
        if (!popupVisible) {
          let agreed = false
          try {
            agreed = await askPrivacy(this)
          } catch (err) {
            agreed = false
          }
          wx.showToast({
            title: agreed ? '已同意隐私协议，请再次点击绑定' : '需先同意隐私协议才能绑定手机号',
            icon: 'none',
            duration: 2600
          })
        }
        // 弹窗已显示（本页拉的或 app.js 拉的），交给弹窗处理，这里直接 return
        return
      }

      // ===== 场景 B：已经补同意过仍报错（平台侧未就绪）=====
      //   profile 场景下用户没有"跳过引导"的需求，
      //   弹 Modal 清晰说明原因 + 建议稍后重试，不留死胡同
      wx.showModal({
        // 标题：温和不焦虑
        title: '授权通道准备中',
        // 正文：透明告诉用户真实情况，不隐瞒，不给错误预期
        content:
          '「手机号授权」功能正在微信平台审核中，暂时无法使用。\n\n请您稍候 1–3 小时，平台审核通过后即可一键授权成功。暂时不绑定也不影响您使用小程序的所有核心功能。',
        // 只有一个确认按钮：不需要让用户再跳，简单关闭即可
        showCancel: false,
        confirmText: '我知道了'
      })
      return
    }

    // 【用户主动点「不允许」】：轻提示，不阻塞使用
    if (isUserCancel || errMsg !== 'getPhoneNumber:ok') {
      wx.showToast({
        title: '已取消授权，可随时在菜单中绑定',
        icon: 'none',
        duration: 2200
      })
      return
    }

    // ====== 第二步：成功返回 ok，校验 code ======
    const code = detail.code
    if (!code) {
      wx.showToast({ title: '授权凭证缺失，请重试', icon: 'none' })
      return
    }
    // loading：防止用户重复点（code 是一次性的）
    this.setData({ phoneBinding: true })
    wx.showLoading({ title: '授权中...', mask: true })
    try {
      const res = await bindPhone(code)
      this.setData({
        hasPhone: !!(res && res.hasPhone),
        phoneMasked: (res && res.phoneMasked) || ''
      })
      wx.showToast({ title: '手机号绑定成功 🎉', icon: 'success' })
    } catch (err) {
      console.warn('[profile][bindPhone] fail:', err && err.message)
      wx.showModal({
        title: '手机号绑定失败',
        content: (err && (err.message || err.msg)) || '请稍后重试',
        showCancel: false
      })
    } finally {
      wx.hideLoading()
      this.setData({ phoneBinding: false })
    }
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

  // ============================================================
  // 【V1.9 新增】个人名片 / 我的二维码 / 个性装扮 / 设置与隐私 弹窗
  // ============================================================

  // 装扮主题 → 卡片渐变（与后端 DECORATION_CATALOG.preview 对齐）
  _themeGradient(themeKey) {
    const MAP = {
      default: 'linear-gradient(135deg,#5b6cff,#8a5bff)',
      violet: 'linear-gradient(135deg,#7c3aed,#4c1d95)',
      sunset: 'linear-gradient(135deg,#fb923c,#ea580c)',
      forest: 'linear-gradient(135deg,#10b981,#047857)',
      midnight: 'linear-gradient(135deg,#1f2937,#b45309)'
    }
    return MAP[themeKey] || MAP.default
  },

  // 头像框 → 头像 ring 样式（紫框/金框等）
  _frameStyle(frameKey) {
    const MAP = {
      none: '',
      starlight: 'box-shadow:0 0 0 4rpx #fcd34d, 0 0 16rpx rgba(252,211,77,.6);',
      glory: 'box-shadow:0 0 0 4rpx #f59e0b, 0 0 16rpx rgba(245,158,11,.6);',
      legend: 'box-shadow:0 0 0 4rpx #ef4444, 0 0 18rpx rgba(239,68,68,.6);'
    }
    return MAP[frameKey] || ''
  },

  /** 打开「个人名片」弹窗：拉取名片数据 */
  async openMyCard() {
    if (this.data.isGuest) return requireLogin()
    this.setData({ activeModal: 'myCard', myCard: null })
    try {
      const res = await authApi.getMyCard()
      if (!res || res.code !== 0) throw new Error((res && res.message) || '加载失败')
      const d = res.data || {}
      const myCard = Object.assign({}, d, {
        avatarText: (d.nickname || '我').slice(0, 1),
        themeGradient: this._themeGradient((d.decoration && d.decoration.theme) || 'default'),
        frameStyle: this._frameStyle((d.decoration && d.decoration.frame) || 'none')
      })
      this.setData({ myCard })
    } catch (err) {
      console.warn('[openMyCard]', err)
      wx.showToast({ title: (err && err.message) || '名片加载失败', icon: 'none' })
      this.setData({ activeModal: '' })
    }
  },

  /** 打开「我的二维码」弹窗：生成/复用小程序码并换取临时访问地址 */
  async openMyQRCode() {
    if (this.data.isGuest) return requireLogin()
    this.setData({ activeModal: 'myQR', myQR: Object.assign({}, this.data.myQR, { qrcodeUrl: '' }) })
    try {
      const res = await authApi.getMyQRCode()
      if (!res || res.code !== 0) throw new Error((res && res.message) || '生成失败')
      const { qrcodeFileId, cardNoText } = res.data || {}
      const user = getCurrentUser() || {}
      // cloud:// 文件 ID → 临时 https 地址（小程序 image 组件可直接显示）
      const url = await this._fileIdToUrl(qrcodeFileId)
      this.setData({
        myQR: {
          qrcodeUrl: url,
          cardNoText: cardNoText || '',
          nickname: user.nickname || '我',
          role: `${user.position || user.title || '职业者'} · ${user.orgName || ''}`,
          avatarText: (user.nickname || '我').slice(0, 1),
          frameStyle: this._frameStyle((user.decoration && user.decoration.frame) || 'none')
        }
      })
    } catch (err) {
      console.warn('[openMyQRCode]', err)
      wx.showToast({ title: (err && err.message) || '二维码生成失败', icon: 'none' })
      this.setData({ activeModal: '' })
    }
  },

  /** 打开「个性装扮」弹窗：拉取装扮目录 + 当前生效装扮 */
  async openCosplay() {
    if (this.data.isGuest) return requireLogin()
    this.setData({ activeModal: 'cosplay', cosplayGroups: [], cosplayCurrent: {} })
    try {
      const res = await authApi.listDecorations()
      if (!res || res.code !== 0) throw new Error((res && res.message) || '加载失败')
      const data = res.data || {}
      this.setData({
        cosplayGroups: data.groups || [],
        cosplayCurrent: data.current || {}
      })
    } catch (err) {
      console.warn('[openCosplay]', err)
      wx.showToast({ title: (err && err.message) || '装扮加载失败', icon: 'none' })
      this.setData({ activeModal: '' })
    }
  },

  /** 打开「设置与隐私」弹窗（纯前端快捷入口，无需请求） */
  openSettings() {
    if (this.data.isGuest) return requireLogin()
    this.setData({ activeModal: 'settings' })
  },

  /** 关闭任意弹窗 */
  closeModal() {
    this.setData({ activeModal: '' })
  },

  /** 切换装扮：调用后端二次校验解锁条件，成功后刷新目录 */
  async applyCosmetic(e) {
    if (this.data.cosplayApplying) return
    const { type, key } = e.currentTarget.dataset
    const cur = this.data.cosplayCurrent || {}
    // 已是当前项 → 取消（恢复到默认 none）
    const isCancel = cur[type] === key
    this.setData({ cosplayApplying: true })
    try {
      const res = await authApi.applyDecoration({ type, key: isCancel ? 'none' : key })
      if (!res || res.code !== 0) throw new Error((res && res.message) || '操作失败')
      wx.showToast({ title: res.message || '已更新', icon: 'success' })
      // 重新拉取目录，刷新 active 高亮 + 当前名片主题
      const listRes = await authApi.listDecorations()
      if (listRes && listRes.code === 0) {
        this.setData({
          cosplayGroups: listRes.data.groups || [],
          cosplayCurrent: listRes.data.current || {}
        })
      }
      // 装扮影响个人名片主题/头像框 → 若名片弹窗开着也同步刷新
      if (this.data.activeModal === 'myCard') {
        const card = this.data.myCard || {}
        const cur2 = (listRes && listRes.data && listRes.data.current) || this.data.cosplayCurrent
        this.setData({
          'myCard.themeGradient': this._themeGradient(cur2.theme || 'default'),
          'myCard.frameStyle': this._frameStyle(cur2.frame || 'none')
        })
      }
      // 同步到全局用户信息（hero 卡头像框/主题后续可复用）
      const u = getCurrentUser() || {}
      u.decoration = (listRes && listRes.data && listRes.data.current) || u.decoration
      if (getApp().globalData) getApp().globalData.userInfo = u
    } catch (err) {
      console.warn('[applyCosmetic]', err)
      wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' })
    } finally {
      this.setData({ cosplayApplying: false })
    }
  },

  /** cloud:// fileID → 临时 https 地址 */
  _fileIdToUrl(fileID) {
    return new Promise((resolve) => {
      if (!fileID) return resolve('')
      wx.cloud.getTempFileURL({
        fileList: [fileID],
        success: (r) => {
          const item = (r.fileList || [])[0]
          resolve(item && item.tempFileURL ? item.tempFileURL : '')
        },
        fail: () => resolve('')
      })
    })
  },

  /** 复制会员号（我的二维码弹窗） */
  copyMyQRLink() {
    const text = this.data.myQR.cardNoText || ''
    if (!text) return
    wx.setClipboardData({ data: text, success: () => wx.showToast({ title: '会员号已复制', icon: 'none' }) })
  },

  /** 刷新我的二维码（强制重新生成小程序码） */
  async refreshMyQR() {
    if (this.data.isGuest) return
    wx.showLoading({ title: '刷新中…', mask: true })
    try {
      // 清除旧缓存：直接再调一次 getMyQRCode（后端有 fileID 缓存会复用，这里让用户手动刷新不强删）
      const res = await authApi.getMyQRCode()
      wx.hideLoading()
      if (!res || res.code !== 0) throw new Error((res && res.message) || '刷新失败')
      const { qrcodeFileId } = res.data || {}
      const url = await this._fileIdToUrl(qrcodeFileId)
      this.setData({ 'myQR.qrcodeUrl': url })
      wx.showToast({ title: '已刷新', icon: 'success' })
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: (err && err.message) || '刷新失败', icon: 'none' })
    }
  },

  /** 保存我的二维码图片到相册 */
  saveMyQRImage() {
    const url = this.data.myQR.qrcodeUrl
    if (!url) return
    wx.saveImageToPhotosAlbum({
      filePath: url,
      success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
      fail: () => wx.showToast({ title: '保存失败，请检查相册权限', icon: 'none' })
    })
  },

  /** 分享我的名片（转发给微信好友） */
  onShareMyCard() {
    wx.showToast({ title: '点击右上角「•••」可转发名片', icon: 'none' })
  },

  /** 保存名片到通讯录（演示：复制关键信息） */
  onSaveMyCard() {
    const c = this.data.myCard || {}
    const text = `【我值一点名片】${c.nickname || ''}｜${c.role || ''}｜${c.orgName || ''}｜会员号 ${c.cardNoText || ''}`
    wx.setClipboardData({ data: text, success: () => wx.showToast({ title: '名片信息已复制', icon: 'none' }) })
  },

  /** 设置弹窗内「绑定手机号」入口（未绑定时显示） */
  onBindPhoneFromSettings() {
    // 手机号绑定走微信 getPhoneNumber 授权，需在「我的」页的授权按钮触发
    this.closeModal()
    wx.showToast({ title: '请返回「我的」页点击「绑定手机号」', icon: 'none', duration: 2200 })
  },

})