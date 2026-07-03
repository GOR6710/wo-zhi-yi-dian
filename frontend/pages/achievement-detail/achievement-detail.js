const { checkLogin, getCurrentUser } = require('../../utils/auth')
const { achievementApi } = require('../../services/api')

const CANVAS_WIDTH = 300
const CANVAS_HEIGHT = 480

Page({
  data: {
    achievementId: '',
    achievement: null,
    loading: false,
    posterLoading: false,
    showPoster: false,
    canvasWidth: CANVAS_WIDTH,
    canvasHeight: CANVAS_HEIGHT
  },

  onLoad(options) {
    if (!checkLogin()) return
    this.setData({ achievementId: options.id })
    this.loadAchievement()
  },

  async loadAchievement() {
    this.setData({ loading: true })
    try {
      const achievement = await achievementApi.getDetail(this.data.achievementId)
      this.setData({ achievement, loading: false })
    } catch (err) {
      console.error('[loadAchievement] error:', err)
      this.setData({ loading: false })
    }
  },

  onShareAppMessage() {
    const { achievement } = this.data
    return {
      title: achievement
        ? `${achievement.userName || '我'} 完成了「${achievement.taskTitle}」，获得 +${achievement.pointsReward} 积分`
        : '我值一点 · 成就认证',
      path: `/pages/achievement-detail/achievement-detail?id=${this.data.achievementId}`
    }
  },

  async generatePoster() {
    if (this.data.posterLoading) return
    this.setData({ posterLoading: true, showPoster: true })

    try {
      await this.drawPoster()
      this.setData({ posterLoading: false })
    } catch (err) {
      console.error('[generatePoster] error:', err)
      wx.showToast({ title: '海报生成失败', icon: 'none' })
      this.setData({ posterLoading: false, showPoster: false })
    }
  },

  closePoster() {
    this.setData({ showPoster: false })
  },

  drawPoster() {
    return new Promise((resolve, reject) => {
      const query = wx.createSelectorQuery()
      query.select('#posterCanvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (!res || !res[0] || !res[0].node) {
            return reject(new Error('canvas not found'))
          }

          const canvas = res[0].node
          const ctx = canvas.getContext('2d')
          const dpr = wx.getSystemInfoSync().pixelRatio
          canvas.width = CANVAS_WIDTH * dpr
          canvas.height = CANVAS_HEIGHT * dpr
          ctx.scale(dpr, dpr)

          const { achievement } = this.data
          this.renderPoster(ctx, achievement)
          resolve()
        })
    })
  },

  renderPoster(ctx, achievement) {
    // 背景渐变
    const gradient = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT)
    gradient.addColorStop(0, '#4A6CF7')
    gradient.addColorStop(1, '#3451D1')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

    // 装饰圆
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)'
    ctx.beginPath()
    ctx.arc(CANVAS_WIDTH - 40, 80, 120, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(40, CANVAS_HEIGHT - 80, 80, 0, Math.PI * 2)
    ctx.fill()

    // 顶部标题
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
    ctx.font = 'normal 14px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('我值一点 · 成就认证', CANVAS_WIDTH / 2, 50)

    // 中间白色卡片
    const cardX = 24
    const cardY = 90
    const cardW = CANVAS_WIDTH - cardX * 2
    const cardH = 280
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.roundRect(cardX, cardY, cardW, cardH, 16)
    ctx.fill()

    // 成就图标背景
    ctx.fillStyle = '#E8EDFE'
    ctx.beginPath()
    ctx.arc(CANVAS_WIDTH / 2, cardY + 60, 36, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#4A6CF7'
    ctx.font = 'bold 28px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('成', CANVAS_WIDTH / 2, cardY + 62)

    // 任务标题
    ctx.fillStyle = '#1A1A2E'
    ctx.font = 'bold 18px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    const title = this.truncateText(ctx, achievement.taskTitle, cardW - 40, 18)
    ctx.fillText(title, CANVAS_WIDTH / 2, cardY + 130)

    // 积分
    ctx.fillStyle = '#4A6CF7'
    ctx.font = 'bold 32px sans-serif'
    ctx.fillText(`+${achievement.pointsReward}`, CANVAS_WIDTH / 2, cardY + 180)
    ctx.fillStyle = '#6B7280'
    ctx.font = 'normal 14px sans-serif'
    ctx.fillText('积分奖励', CANVAS_WIDTH / 2, cardY + 205)

    // 评分
    ctx.fillStyle = '#FF9500'
    ctx.font = 'normal 16px sans-serif'
    const stars = '★'.repeat(achievement.score || 0) + '☆'.repeat(5 - (achievement.score || 0))
    ctx.fillText(`评分 ${stars}`, CANVAS_WIDTH / 2, cardY + 240)

    // 认证人 + 时间
    ctx.fillStyle = '#6B7280'
    ctx.font = 'normal 12px sans-serif'
    const certText = `认证人：${achievement.certifierName || '领导'} · ${achievement.certifiedAt || ''}`
    ctx.fillText(certText, CANVAS_WIDTH / 2, cardY + 265)

    // 底部文案
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
    ctx.font = 'normal 14px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('扫码见证我的成长', CANVAS_WIDTH / 2, CANVAS_HEIGHT - 70)

    // 模拟小程序码
    ctx.fillStyle = '#fff'
    ctx.fillRect(CANVAS_WIDTH / 2 - 35, CANVAS_HEIGHT - 60, 70, 70)
    ctx.fillStyle = '#1A1A2E'
    ctx.font = 'normal 10px sans-serif'
    ctx.fillText('小程序码', CANVAS_WIDTH / 2, CANVAS_HEIGHT - 22)
  },

  truncateText(ctx, text, maxWidth, fontSize) {
    ctx.font = `bold ${fontSize}px sans-serif`
    let width = ctx.measureText(text).width
    if (width <= maxWidth) return text

    let ellipsis = '...'
    let result = text
    while (result.length > 0 && ctx.measureText(result + ellipsis).width > maxWidth) {
      result = result.slice(0, -1)
    }
    return result + ellipsis
  },

  async savePoster() {
    try {
      wx.showLoading({ title: '保存中...' })
      const { tempFilePath } = await wx.canvasToTempFilePath({
        canvas: await this.getCanvasNode()
      })

      await wx.saveImageToPhotosAlbum({ filePath: tempFilePath })
      wx.hideLoading()
      wx.showToast({ title: '已保存到相册', icon: 'success' })
    } catch (err) {
      wx.hideLoading()
      console.error('[savePoster] error:', err)
      if (err.errMsg && err.errMsg.includes('auth')) {
        wx.showModal({
          title: '需要授权',
          content: '请允许保存图片到相册',
          success: (res) => {
            if (res.confirm) wx.openSetting()
          }
        })
      } else {
        wx.showToast({ title: '保存失败', icon: 'none' })
      }
    }
  },

  getCanvasNode() {
    return new Promise((resolve, reject) => {
      const query = wx.createSelectorQuery()
      query.select('#posterCanvas')
        .fields({ node: true })
        .exec((res) => {
          if (res && res[0] && res[0].node) {
            resolve(res[0].node)
          } else {
            reject(new Error('canvas not found'))
          }
        })
    })
  }
})
