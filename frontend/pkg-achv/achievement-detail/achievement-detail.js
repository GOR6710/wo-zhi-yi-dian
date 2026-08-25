const { checkLogin, requireLogin, getCurrentUser } = require('../../utils/auth')
const { achievementApi, taskApi } = require('../../services/api')

const CANVAS_WIDTH = 300
const CANVAS_HEIGHT = 480

// roundRect polyfill — 部分低版本基础库不支持 ctx.roundRect
function roundRect(ctx, x, y, w, h, r) {
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    return
  }
  // 手动用 arc + lineTo 绘制圆角矩形
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// V10 成就图标（按星级）
function iconOf(achievement) {
  const level = achievement.starLevel || 0
  if (level >= 5) return '🏆'
  if (level >= 4) return '💎'
  if (level >= 3) return '🎯'
  return '🏅'
}

Page({
  data: {
    achievementId: '',
    achievement: null,
    emojiIcon: '🏆',
    starsText: '',
    milestones: [],
    loading: false,
    posterLoading: false,
    showPoster: false,
    canvasWidth: CANVAS_WIDTH,
    canvasHeight: CANVAS_HEIGHT
  },

  onLoad(options) {
    if (!requireLogin(() => {})) { wx.navigateBack(); return }
    this.setData({ achievementId: options.id })
    this.loadAchievement()
  },

  async loadAchievement() {
    this.setData({ loading: true })
    try {
      const achievement = await achievementApi.getDetail(this.data.achievementId)
      this.setData({
        achievement,
        emojiIcon: iconOf(achievement),
        starsText: '★'.repeat(achievement.score || 0) + '☆'.repeat(5 - (achievement.score || 0)),
        loading: false
      })
      // 拉取任务里程碑（V10 关键节点，失败静默）
      if (achievement.taskId) {
        taskApi.getDetail(achievement.taskId)
          .then(task => {
            const milestones = (task && task.milestones) || []
            if (milestones.length > 0) this.setData({ milestones })
          })
          .catch(() => {})
      }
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
      path: `/pkg-achv/achievement-detail/achievement-detail?id=${this.data.achievementId}`
    }
  },

  async generatePoster() {
    if (this.data.posterLoading) return
    this.setData({ posterLoading: true, showPoster: true })

    try {
      // 1. 获取分享卡片数据（含小程序码 fileID）
      let shareData = null
      try {
        shareData = await achievementApi.getShareCard(this.data.achievementId)
      } catch (err) {
        console.warn('[generatePoster] getShareCard failed, proceeding without QR code:', err)
      }

      // 2. 获取 canvas 节点
      const canvas = await this.getCanvasNode()
      const ctx = canvas.getContext('2d')
      const dpr = wx.getSystemInfoSync().pixelRatio
      canvas.width = CANVAS_WIDTH * dpr
      canvas.height = CANVAS_HEIGHT * dpr
      ctx.scale(dpr, dpr)

      // 3. 并行加载所有图片
      const iconImg = await this.loadImage(canvas, '/assets/icons/tab-achievement.png')

      let qrcodeImg = null
      if (shareData && shareData.qrcodeFileId) {
        try {
          // 云存储 fileID 需先转临时 URL
          const { fileList } = await wx.cloud.getTempFileURL({
            fileList: [shareData.qrcodeFileId]
          })
          if (fileList && fileList[0] && fileList[0].tempFileURL) {
            qrcodeImg = await this.loadImage(canvas, fileList[0].tempFileURL)
          }
        } catch (err) {
          console.warn('[generatePoster] QR code load failed:', err)
        }
      }

      // 4. 绘制海报
      this.renderPoster(ctx, this.data.achievement, { iconImg, qrcodeImg })

      this.setData({ posterLoading: false })
    } catch (err) {
      console.error('[generatePoster] error:', err)
      wx.showToast({ title: '海报生成失败', icon: 'none' })
      this.setData({ posterLoading: false, showPoster: false })
    }
  },

  // 加载图片到 canvas Image 对象
  loadImage(canvas, src) {
    return new Promise((resolve) => {
      const img = canvas.createImage()
      img.onload = () => resolve(img)
      img.onerror = () => {
        console.warn('[loadImage] failed:', src)
        resolve(null)
      }
      img.src = src
    })
  },

  closePoster() {
    this.setData({ showPoster: false })
  },

  renderPoster(ctx, achievement, images) {
    const { iconImg, qrcodeImg } = images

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
    ctx.textBaseline = 'alphabetic'
    ctx.fillText('我值一点 · 成就认证', CANVAS_WIDTH / 2, 50)

    // 中间白色卡片（用 polyfill 绘制圆角矩形）
    const cardX = 24
    const cardY = 90
    const cardW = CANVAS_WIDTH - cardX * 2
    const cardH = 280
    ctx.fillStyle = '#fff'
    roundRect(ctx, cardX, cardY, cardW, cardH, 16)
    ctx.fill()

    // 成就图标 — 优先用图片，加载失败则回退到文字
    const iconCx = CANVAS_WIDTH / 2
    const iconCy = cardY + 60
    const iconR = 36

    // 图标背景圆
    ctx.fillStyle = '#E8EDFE'
    ctx.beginPath()
    ctx.arc(iconCx, iconCy, iconR, 0, Math.PI * 2)
    ctx.fill()

    if (iconImg) {
      // 绘制奖杯图标图片（裁切为圆形）
      ctx.save()
      ctx.beginPath()
      ctx.arc(iconCx, iconCy, iconR - 4, 0, Math.PI * 2)
      ctx.clip()
      ctx.drawImage(iconImg, iconCx - iconR, iconCy - iconR, iconR * 2, iconR * 2)
      ctx.restore()
    } else {
      // 回退：文字"成"
      ctx.fillStyle = '#4A6CF7'
      ctx.font = 'bold 28px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('成', iconCx, iconCy + 2)
    }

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
    const stars = '\u2605'.repeat(achievement.score || 0) + '\u2606'.repeat(5 - (achievement.score || 0))
    ctx.fillText(`\u8bc4\u5206 ${stars}`, CANVAS_WIDTH / 2, cardY + 240)

    // 认证人 + 时间
    ctx.fillStyle = '#6B7280'
    ctx.font = 'normal 12px sans-serif'
    const certText = `\u8ba4\u8bc1\u4eba\uff1a${achievement.certifierName || '\u9886\u5bfc'} \u00b7 ${achievement.certifiedAt || ''}`
    ctx.fillText(certText, CANVAS_WIDTH / 2, cardY + 265)

    // 底部文案
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
    ctx.font = 'normal 14px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('\u626b\u7801\u89c1\u8bc1\u6211\u7684\u6210\u957f', CANVAS_WIDTH / 2, CANVAS_HEIGHT - 70)

    // 小程序码 — 优先用真实图片，加载失败则绘制占位
    const qrSize = 70
    const qrX = CANVAS_WIDTH / 2 - qrSize / 2
    const qrY = CANVAS_HEIGHT - 60

    if (qrcodeImg) {
      // 白色底
      ctx.fillStyle = '#fff'
      roundRect(ctx, qrX - 6, qrY - 6, qrSize + 12, qrSize + 12, 8)
      ctx.fill()
      // 绘制小程序码
      ctx.drawImage(qrcodeImg, qrX, qrY, qrSize, qrSize)
    } else {
      // 占位：白色圆角矩形 + 文字
      ctx.fillStyle = '#fff'
      roundRect(ctx, qrX, qrY, qrSize, qrSize, 8)
      ctx.fill()
      ctx.fillStyle = '#9CA3AF'
      ctx.font = 'normal 10px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('\u5c0f\u7a0b\u5e8f\u7801', CANVAS_WIDTH / 2, qrY + qrSize / 2)
    }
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
