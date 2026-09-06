// pkg-mine/visiting-card/visiting-card.js
// 扫码落地页：按会员号解析并展示公开名片（无需登录）
const { authApi } = require('../../../services/api')

const THEME_MAP = {
  default: 'linear-gradient(135deg,#5b6cff,#8a5bff)',
  violet: 'linear-gradient(135deg,#7c3aed,#4c1d95)',
  sunset: 'linear-gradient(135deg,#fb923c,#ea580c)',
  forest: 'linear-gradient(135deg,#10b981,#047857)',
  midnight: 'linear-gradient(135deg,#1f2937,#b45309)'
}
const FRAME_MAP = {
  none: '',
  starlight: 'box-shadow:0 0 0 4rpx #fcd34d, 0 0 16rpx rgba(252,211,77,.6);',
  glory: 'box-shadow:0 0 0 4rpx #f59e0b, 0 0 16rpx rgba(245,158,11,.6);',
  legend: 'box-shadow:0 0 0 4rpx #ef4444, 0 0 18rpx rgba(239,68,68,.6);'
}

Page({
  data: {
    loading: true,
    error: '',
    card: null,
    themeGradient: THEME_MAP.default,
    frameStyle: ''
  },

  onLoad(options) {
    // 二维码 scene = "c=xxxx"；普通跳转 = ?cardNo=xxxx
    let cardNo = options.cardNo || ''
    if (!cardNo && options.scene) {
      const s = decodeURIComponent(options.scene)
      const m = s.match(/c=([0-9]+)/)
      if (m) cardNo = m[1]
    }
    if (!cardNo) {
      this.setData({ loading: false, error: '名片链接无效' })
      return
    }
    this.loadCard(cardNo)
  },

  async loadCard(cardNo) {
    try {
      const res = await authApi.getCardByNo(cardNo)
      if (!res || res.code !== 0) throw new Error((res && res.message) || '加载失败')
      const d = res.data || {}
      this.setData({
        loading: false,
        card: d,
        themeGradient: THEME_MAP[(d.decoration && d.decoration.theme) || 'default'] || THEME_MAP.default,
        frameStyle: FRAME_MAP[(d.decoration && d.decoration.frame) || 'none'] || ''
      })
    } catch (err) {
      this.setData({ loading: false, error: (err && err.message) || '名片加载失败' })
    }
  },

  onSaveCard() {
    const c = this.data.card || {}
    const text = `【我值一点名片】${c.nickname || ''}｜${c.role || ''}｜${c.orgName || ''}｜会员号 ${c.cardNoText || ''}`
    wx.setClipboardData({ data: text, success: () => wx.showToast({ title: '名片信息已复制', icon: 'none' }) })
  },

  onOpenApp() {
    // 跳转小程序首页，引导访客注册/登录
    wx.switchTab({ url: '/pages/task-square/task-square' })
  }
})
