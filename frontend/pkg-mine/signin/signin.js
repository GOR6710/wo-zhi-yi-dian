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
    if (loggedIn) this.loadData()
  },

  onShow() {
    const loggedIn = checkLogin()
    const wasGuest = this.data.isGuest
    this.setData({ isGuest: !loggedIn })
    if (loggedIn) {
      this.loadData()
    } else if (!loggedIn && !wasGuest) {
      this.setData({ signedToday: false, consecutiveDays: 0, totalDays: 0, weekDays: [] })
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

  async handleSignIn() {
    if (!requireLogin()) return
    if (this.data.signedToday || this.data.signingIn) return
    this.setData({ signingIn: true })

    try {
      const res = await expApi.signIn()
      // 刷新页面数据
      await this.loadData()

      if (res) {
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
