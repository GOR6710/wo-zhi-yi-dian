// pages/signin/signin.js - V0.1.0 签到页（对齐 V10 设计）
const { checkLogin, requireLogin } = require('../../utils/auth')
const { expApi, authApi } = require('../../services/api')
const { getTodayMotto, SIGNIN_REWARDS } = require('../../config/growth')

Page({
  data: {
    isGuest: true,
    loading: true,
    signingIn: false,
    signedToday: false,
    consecutiveDays: 0,
    totalDays: 0,
    motto: { text: '', author: '' },
    weekDays: [],
    rewards: [],
    nextMilestone: null,
    // 本月统计
    monthSigned: 0,
    monthTotal: 0,
    monthMissed: 0,
    // 历史签到（弹层）
    historyLoaded: false,
    historyLoading: false,     // 全量记录加载中（弹层显示 loading，避免空白日历）
    historyTotal: 0,           // 累计签到记录条数（loadHistory 写入）
    historyAllRecords: [],     // 全部签到日期 [{date:'YYYY-MM-DD'}]
    showHistory: false,
    historyViewYear: 0,
    historyViewMonth: 0,       // 1-12
    historyCalendarDays: [],   // [{key,day,signed,isToday,isFuture,empty}]
    historyMonthLabel: '',
    historyMonthSigned: 0,
    historyMonthTotal: 0,
    historyMonthMissed: 0,
    // 签到结果弹层
    showResult: false,
    resultData: null,
    // 搜索功能
    showSearchInput: false,
    searchText: '',
    searchResults: []
  },

  onLoad() {
    this.setData({ motto: getTodayMotto() })
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn, loading: false })
    if (loggedIn) {
      this.loadData()
      this.loadHistory()
    }
  },

  onShow() {
    const loggedIn = checkLogin()
    const wasGuest = this.data.isGuest
    this.setData({ isGuest: !loggedIn })
    if (loggedIn) {
      this.loadData()
      this.loadHistory()
    } else if (!loggedIn && !wasGuest) {
      this.setData({ signedToday: false, consecutiveDays: 0, totalDays: 0, weekDays: [], historyLoaded: false, historyAllRecords: [], historyTotal: 0, showHistory: false })
    }
  },

  async loadData() {
    try {
      const res = await expApi.getSignInCalendar()
      if (!res) return
      const calendar = res.calendar || []
      const monthPrefix = this.getMonthPrefix()
      const today = new Date()
      const dayOfMonth = today.getDate()
      // 本月已签日期集合 & 漏签统计（不含今天，今天还没结束）
      const signedSet = new Set(
        calendar.filter(c => (c.date || '').startsWith(monthPrefix)).map(c => c.date)
      )
      let missed = 0
      for (let d = 1; d < dayOfMonth; d++) {
        const dateStr = `${monthPrefix}-${String(d).padStart(2, '0')}`
        if (!signedSet.has(dateStr)) missed++
      }

      this.setData({
        signedToday: res.signedToday || false,
        consecutiveDays: res.consecutiveDays || 0,
        totalDays: res.totalDays || 0,
        weekDays: (res.weekDays || []).map(d => ({ ...d })),
        nextMilestone: res.nextMilestone || null,
        monthSigned: signedSet.size,
        monthTotal: dayOfMonth,
        monthMissed: missed,
        rewards: SIGNIN_REWARDS.map(r => ({
          ...r,
          unlocked: (res.consecutiveDays || 0) >= r.days
        }))
      })
    } catch (err) {
      console.error('[signin loadData] error:', err)
    }
  },

  getMonthPrefix() {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  },

  // 拉取全部历史签到记录，存为扁平数组供日历弹层按月查询
  async loadHistory() {
    try {
      this.setData({ historyLoading: true })
      const res = await expApi.getSignInCalendar({ all: true })
      if (!res || !res.calendar) {
        this.setData({ historyLoading: false })
        return
      }
      const records = res.calendar || []
      this.setData({
        historyLoaded: true,
        historyLoading: false,
        historyTotal: records.length,
        historyAllRecords: records
      })
      // 若弹层已打开（数据晚于点击返回），刷新当前视图
      if (this.data.showHistory) this.buildHistoryCalendar()
    } catch (err) {
      this.setData({ historyLoading: false })
      console.error('[signin loadHistory] error:', err)
    }
  },

  // ===== 历史签到弹层 =====
  openHistory() {
    const now = new Date()
    this.setData({
      showHistory: true,
      historyViewYear: now.getFullYear(),
      historyViewMonth: now.getMonth() + 1
    }, () => this.buildHistoryCalendar())
    // 兜底：若全量记录还没拉到（用户在加载完成前就点了），主动补拉一次
    if (!this.data.historyLoaded) this.loadHistory()
  },

  closeHistory() {
    this.setData({ showHistory: false })
  },

  prevHistoryMonth() {
    let { historyViewYear, historyViewMonth } = this.data
    historyViewMonth -= 1
    if (historyViewMonth < 1) {
      historyViewMonth = 12
      historyViewYear -= 1
    }
    this.setData({ historyViewYear, historyViewMonth }, () => this.buildHistoryCalendar())
  },

  nextHistoryMonth() {
    let { historyViewYear, historyViewMonth } = this.data
    historyViewMonth += 1
    if (historyViewMonth > 12) {
      historyViewMonth = 1
      historyViewYear += 1
    }
    this.setData({ historyViewYear, historyViewMonth }, () => this.buildHistoryCalendar())
  },

  buildHistoryCalendar() {
    const { historyViewYear, historyViewMonth, historyAllRecords } = this.data
    if (!historyViewYear || !historyViewMonth) return
    const ym = `${historyViewYear}-${String(historyViewMonth).padStart(2, '0')}`
    // 当月已签日集合（直接拿 day 数字，避免每次切片）
    const signedSet = new Set()
    for (const r of (historyAllRecords || [])) {
      if (r.date && r.date.startsWith(ym)) {
        signedSet.add(Number(r.date.slice(8)))
      }
    }
    // 当月第一天是星期几（0=日，6=六）
    const firstDay = new Date(historyViewYear, historyViewMonth - 1, 1).getDay()
    // 当月总天数
    const daysInMonth = new Date(historyViewYear, historyViewMonth, 0).getDate()
    // 今天（用于高亮 + 未来日判定）
    const now = new Date()
    const isCurrentMonth = now.getFullYear() === historyViewYear && (now.getMonth() + 1) === historyViewMonth
    const todayDay = isCurrentMonth ? now.getDate() : -1
    // 拼装 7*N 格子
    const cells = []
    for (let i = 0; i < firstDay; i++) {
      cells.push({ key: `pre-${i}`, empty: true, day: '' })
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        key: `d-${d}`,
        day: d,
        empty: false,
        signed: signedSet.has(d),
        isToday: d === todayDay,
        isFuture: isCurrentMonth && d > todayDay
      })
    }
    // 月内统计：已签天数 / 漏签天数（漏签 = 今日之前未签的天数）
    let signedCount = 0
    for (let d = 1; d <= daysInMonth; d++) if (signedSet.has(d)) signedCount++
    const missEnd = isCurrentMonth ? Math.max(todayDay - 1, 0) : daysInMonth
    let missedCount = 0
    for (let d = 1; d <= missEnd; d++) if (!signedSet.has(d)) missedCount++
    this.setData({
      historyCalendarDays: cells,
      historyMonthLabel: `${historyViewYear}年${historyViewMonth}月`,
      historyMonthSigned: signedCount,
      historyMonthTotal: daysInMonth,
      historyMonthMissed: missedCount
    })
  },

  async handleSignIn() {
    if (!requireLogin()) return
    if (this.data.signedToday || this.data.signingIn) return
    this.setData({ signingIn: true })

    try {
      const res = await expApi.signIn()
      // ===== 打脏标记 + 失效缓存（辅助逻辑，包 try 避免失败影响签到主流程）=====
      // 上层（任务/成长/成就/我的）onShow 走缓存 TTL，不会立刻感知签到变化，
      // 这里沿用项目的 tasksDirty / notesDirty 约定，用 signinDirty 通知它们强制刷新
      try {
        wx.setStorageSync('signinDirty', true)
        const _cache = getApp().globalData.cache
        if (_cache) {
          _cache.invalidate('exp:getSignInCalendar')
          _cache.invalidate('exp:getExpInfo')
          _cache.invalidate('auth:getStats')
          _cache.invalidate('catalog:getProgress')
          _cache.invalidate('medals:listMedals')
        }
      } catch (cacheErr) {
        console.warn('[signin] invalidate cache skip:', cacheErr)
      }
      // 刷新页面数据
      await this.loadData()
      this.loadHistory()

      if (res) {
        // 记录本机签到日期，供「梦想规划图 · 30天足迹时间线」离线兜底展示
        this.recordSigninDate()
        // 兼容两种返回：真实后端 leveledUp/newLevel，mock levelUp/levelUpInfo
        const leveledUp = res.leveledUp || res.levelUp || false
        const newLevel = res.newLevel || (res.levelUpInfo && res.levelUpInfo.to) || 0
        this.setData({
          showResult: true,
          resultData: {
            consecutiveDays: res.consecutiveDays || this.data.consecutiveDays,
            exp: (res.rewards && res.rewards.exp) || 0,
            points: (res.rewards && res.rewards.points) || 0,
            leveledUp,
            newLevel,
            nextMilestone: res.nextMilestone || null
          }
        })
      }
    } catch (err) {
      console.error('[handleSignIn] error:', err)
      wx.showToast({ title: (err && err.message) || '签到失败，请重试', icon: 'none' })
    } finally {
      this.setData({ signingIn: false })
    }
  },

  closeResult() {
    this.setData({ showResult: false, resultData: null })
  },

  // 仅在本地记录签到日期（与后端签到解耦），用于足迹时间线离线兜底
  recordSigninDate() {
    try {
      const d = new Date()
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const log = wx.getStorageSync('signinLog') || []
      if (!log.includes(dateStr)) {
        log.push(dateStr)
        wx.setStorageSync('signinLog', log)
      }
    } catch (e) {}
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  onPullDownRefresh() {
    if (this.data.isGuest) {
      wx.stopPullDownRefresh()
      return
    }
    this.loadData().then(() => wx.stopPullDownRefresh())
  },

  // 搜索功能
  onSearchTap() {
    this.setData({ showSearchInput: true })
  },

  onSearchCancel() {
    this.setData({
      showSearchInput: false,
      searchText: '',
      searchResults: []
    })
  },

  onSearchInput(e) {
    const searchText = e.detail.value
    this.setData({ searchText })
    // 防抖：连续输入时 300ms 内不重复请求，避免每敲一个字调一次云函数
    if (this._searchTimer) clearTimeout(this._searchTimer)
    if (searchText.trim().length > 0) {
      this._searchTimer = setTimeout(() => this.searchUsers(searchText), 300)
    } else {
      this.setData({ searchResults: [] })
    }
    // 受控 input 须 return 值，否则部分安卓机型中文输入法组合被打断（吞字）
    return searchText
  },

  onSearchConfirm() {
    if (this.data.searchText.trim().length > 0) {
      this.searchUsers(this.data.searchText)
    }
  },

  async searchUsers(keyword) {
    try {
      const res = await authApi.searchUsers(keyword)
      if (res.code === 0) {
        // 为搜索结果添加头像字符（用于显示）
        const usersWithAvatarChar = res.data.map(user => ({
          ...user,
          avatarChar: user.nickname.charAt(0) || '?'
        }))
        this.setData({ searchResults: usersWithAvatarChar })
      } else {
        wx.showToast({ title: res.message || '搜索失败', icon: 'none' })
      }
    } catch (error) {
      console.error('[searchUsers] error:', error)
      wx.showToast({ title: '搜索失败', icon: 'none' })
    }
  },

  onSearchResultTap(e) {
    const user = e.currentTarget.dataset.user
    if (user) {
      // 跳转到用户成就页面
      wx.navigateTo({
        url: `/pages/achievements/achievements?userId=${user.id}`
      })
    }
  },

  goProfile() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pages/profile/profile' })
  }
})
