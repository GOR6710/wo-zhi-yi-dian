// pages/pvp-create/pvp-create.js - 发起 PVP 对战
const { checkLogin, getCurrentUser } = require('../../utils/auth')
const { pvpApi } = require('../../services/api')

const BET_CHIPS = [50, 100, 150, 200]

Page({
  data: {
    opponents: [],
    selectedOpponent: '',
    bet: 100,
    betChips: BET_CHIPS,
    taskTitle: '',
    taskDescription: '',
    level: 1,
    canBet: true,
    submitting: false
  },

  onLoad() {
    if (!checkLogin()) {
      wx.navigateBack()
      return
    }
    const me = getCurrentUser()
    const level = me.level || 1
    const canBet = level >= 4
    this.setData({
      level,
      canBet,
      bet: canBet ? 100 : 0
    })
    this.loadOpponents()
  },

  async loadOpponents() {
    try {
      const list = await pvpApi.getPotentialOpponents()
      this.setData({ opponents: list || [] })
    } catch (err) {
      console.error('[pvp-create] loadOpponents error:', err)
      wx.showToast({ title: '加载对手失败', icon: 'none' })
    }
  },

  selectOpponent(e) {
    this.setData({ selectedOpponent: e.currentTarget.dataset.id })
  },

  selectBet(e) {
    if (!this.data.canBet) return
    this.setData({ bet: e.currentTarget.dataset.value })
  },

  onTitleInput(e) {
    this.setData({ taskTitle: e.detail.value })
    // 受控 input 须 return 值，否则部分安卓机型中文输入法组合被打断（吞字）
    return e.detail.value
  },

  onDescInput(e) {
    this.setData({ taskDescription: e.detail.value })
    return e.detail.value
  },

  async onSubmit() {
    const { selectedOpponent, bet, taskTitle, taskDescription, canBet, submitting } = this.data
    if (submitting) return

    if (!selectedOpponent) {
      wx.showToast({ title: '请选择对手', icon: 'none' })
      return
    }
    if (!taskTitle.trim()) {
      wx.showToast({ title: '请填写对战任务', icon: 'none' })
      return
    }

    this.setData({ submitting: true })
    wx.showLoading({ title: '发起中...' })
    try {
      const res = await pvpApi.create({
        opponentId: selectedOpponent,
        bet: canBet ? bet : 0,
        taskTitle,
        taskDescription
      })
      wx.hideLoading()
      wx.showToast({ title: '对战已发起', icon: 'success' })
      // 返回首页并刷新
      setTimeout(() => {
        wx.navigateBack()
      }, 800)
    } catch (err) {
      wx.hideLoading()
      console.error('[pvp-create] create error:', err)
      const msg = err && err.message ? err.message : '发起失败，请重试'
      wx.showModal({ title: '发起失败', content: msg, showCancel: false })
    } finally {
      this.setData({ submitting: false })
    }
  }
})
