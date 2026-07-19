const { checkLogin, requireLogin } = require('../../utils/auth')
const { achievementApi, pointApi, taskApi, authApi, notesApi, medalApi } = require('../../services/api')
const { MEDALS, MATERIAL_MEDALS, withUnlockState } = require('../../config/growth')
const BACKEND_STATUS = require('../../config/backend-status')

// medals 接口是否可用（mock 模式恒可用）
function useMedalApi() {
  const app = getApp()
  return (app && app.globalData && app.globalData.mockMode) || BACKEND_STATUS.medals
}

Page({
  data: {
    isGuest: true,
    achievements: [],
    points: 0,
    claimedCount: 0,
    completionRate: 0,
    // V0.1.0 勋章墙 / 实体奖牌
    medals: [],
    medalUnlocked: 0,
    medalTotal: MEDALS.length,
    medalPercent: 0,
    // V0.1.0 成就树
    treeExpanded: true,
    fruitCount: 0,
    loading: true,
    loadedAt: 0
  },

  onLoad() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn })
    if (loggedIn) this.refreshData(true)
    else this.setData({ loading: false })
  },

  onShow() {
    // 自定义 tabBar 选中态同步（V10 底栏：成就=3）
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 })
    }
    const loggedIn = checkLogin()
    const wasGuest = this.data.isGuest
    this.setData({ isGuest: !loggedIn })
    if (!loggedIn && !wasGuest) {
      // 刚退出登录
      this.setData({ achievements: [], points: 0, claimedCount: 0, completionRate: 0, medals: [], materialMedals: [], loading: false })
    } else if (loggedIn) {
      this.refreshData()
    }
  },

  refreshData(force = false) {
    const now = Date.now()
    const stale = !this.data.loadedAt || now - this.data.loadedAt > 30000
    const empty = this.data.achievements.length === 0
    if (!force && !stale && !empty) return Promise.resolve()

    this.setData({ loading: true })

    return Promise.all([
      achievementApi.listMine(),
      pointApi.getBalance(),
      taskApi.listClaimed(),
      authApi.getStats().catch(err => { console.warn('[achievements] getStats:', err.message || err); return null }),
      notesApi.listMine(1, 1).catch(err => { console.warn('[achievements] notes:', err.message || err); return { total: 0 } })
    ])
      .then(async ([achievements, pointsData, claimedTasks, stats, notesRes]) => {
        const claimedCount = (claimedTasks || []).length
        const completionRate = claimedCount > 0
          ? Math.round((achievements || []).length / claimedCount * 100)
          : 0

        const update = {
          achievements,
          points: pointsData.points || 0,
          claimedCount,
          completionRate,
          loadedAt: now,
          loading: false
        }

        // V0.1.0 勋章墙 + 实体奖牌（双通道：medals 云函数或本地计算）
        await this.loadMedals(stats, notesRes, update)

        this.setData(update)
        this.drawTree()
      })
      .catch(err => {
        console.error('[refreshData] error:', err)
        this.setData({ loading: false })
      })
  },

  // V0.1.0 勋章墙 + 实体奖牌（双通道）
  async loadMedals(stats, notesRes, update) {
    // 通道一：medals 云函数（mock 或已上线）
    if (useMedalApi()) {
      try {
        const [medalRes, materialRes] = await Promise.all([
          medalApi.listMedals(),
          medalApi.listMaterial()
        ])
        const medals = (medalRes && medalRes.medals) || []
        const unlocked = (medalRes && medalRes.unlocked) || medals.filter(m => m.unlocked).length
        update.medals = medals
        update.medalUnlocked = unlocked
        update.medalPercent = MEDALS.length > 0 ? Math.round(unlocked / MEDALS.length * 100) : 0
        update.materialMedals = (materialRes && materialRes.list) || []
        return
      } catch (err) {
        console.warn('[achievements] medalApi 失败，回退本地计算:', err.message || err)
      }
    }

    // 通道二：本地配置 + 用户统计计算
    if (stats) {
      const medalStats = {
        totalSignIns: stats.totalSignIns || 0,
        consecutiveDays: stats.consecutiveDays || 0,
        achievementCount: stats.achievementCount || 0,
        noteCount: (notesRes && notesRes.total) || 0,
        level: stats.level || 1,
        points: stats.points || 0,
        pvpWins: stats.pvpWins || 0
      }
      const medals = withUnlockState(MEDALS, medalStats)
      const unlocked = medals.filter(m => m.unlocked).length
      update.medals = medals
      update.medalUnlocked = unlocked
      update.medalPercent = Math.round(unlocked / MEDALS.length * 100)
      update.materialMedals = withUnlockState(MATERIAL_MEDALS, medalStats)
    }
  },

  onAchievementTap(e) {
    const { id } = e.detail.achievement
    wx.navigateTo({ url: `/pages/achievement-detail/achievement-detail?id=${id}` })
  },

  // ========== V10 成就树（canvas 绘制，果实 = 最近 6 个成就） ==========
  toggleTree() {
    const treeExpanded = !this.data.treeExpanded
    this.setData({ treeExpanded })
    if (treeExpanded) setTimeout(() => this.drawTree(), 50)
  },

  drawTree() {
    const FRUIT_POS = [
      { x: 115, y: 200 }, { x: 180, y: 110 }, { x: 245, y: 155 },
      { x: 260, y: 240 }, { x: 100, y: 265 }, { x: 180, y: 245 }
    ]
    const FRUIT_COLORS = [
      ['#fef3c7', '#f59e0b', '#b45309'], // 金
      ['#ddd6fe', '#7c3aed', '#4c1d95'], // 紫
      ['#fce7f3', '#ec4899', '#831843'], // 粉
      ['#dbeafe', '#3b82f6', '#1e3a8a'], // 蓝
      ['#d1fae5', '#10b981', '#065f46'], // 绿
      ['#fed7aa', '#ea580c', '#7c2d12']  // 橙
    ]
    const FRUIT_EMOJIS = ['🏆', '📅', '💝', '💡', '💎', '📚']
    const achievements = (this.data.achievements || []).slice(0, 6)

    this.createSelectorQuery()
      .select('#treeCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) return
        const canvas = res[0].node
        const ctx = canvas.getContext('2d')
        let dpr = 2
        try { dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2 } catch (e) {}

        const W = res[0].width
        const H = res[0].height
        canvas.width = W * dpr
        canvas.height = H * dpr
        ctx.scale(dpr, dpr)
        ctx.clearRect(0, 0, W, H)

        // V10 设计空间 360×420 → 实际尺寸映射
        const sx = W / 360
        const sy = H / 420
        const X = (v) => v * sx
        const Y = (v) => v * sy

        // 星星装饰
        ctx.fillStyle = 'rgba(251,191,36,0.7)'
        ctx.font = `${12 * sx}px sans-serif`
        const stars = [[40, 80], [310, 100], [20, 180], [330, 200], [50, 320]]
        stars.forEach(([px, py], i) => {
          ctx.globalAlpha = 0.4 + (i % 3) * 0.15
          ctx.fillText('✦', X(px), Y(py))
        })
        ctx.globalAlpha = 1

        // 地面阴影
        ctx.beginPath()
        ctx.ellipse(X(180), Y(410), 60 * sx, 8 * sy, 0, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(0,0,0,0.4)'
        ctx.fill()

        // 树干
        ctx.strokeStyle = '#5d2f0a'
        ctx.lineCap = 'round'
        ctx.lineWidth = 16 * sx
        ctx.beginPath()
        ctx.moveTo(X(175), Y(410))
        ctx.quadraticCurveTo(X(178), Y(360), X(180), Y(310))
        ctx.quadraticCurveTo(X(182), Y(260), X(180), Y(220))
        ctx.stroke()
        // 树枝
        ctx.lineWidth = 6 * sx
        ctx.beginPath(); ctx.moveTo(X(180), Y(280)); ctx.quadraticCurveTo(X(150), Y(260), X(130), Y(245)); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(X(180), Y(280)); ctx.quadraticCurveTo(X(215), Y(255), X(240), Y(235)); ctx.stroke()
        ctx.lineWidth = 5 * sx
        ctx.beginPath(); ctx.moveTo(X(180), Y(240)); ctx.quadraticCurveTo(X(155), Y(215), X(145), Y(195)); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(X(180), Y(240)); ctx.quadraticCurveTo(X(205), Y(220), X(220), Y(200)); ctx.stroke()

        // 树冠
        const crownGrad = ctx.createRadialGradient(X(180), Y(180), 10, X(180), Y(180), 130 * sx)
        crownGrad.addColorStop(0, 'rgba(167,139,250,0.5)')
        crownGrad.addColorStop(1, 'rgba(59,7,100,0.2)')
        ctx.beginPath()
        ctx.ellipse(X(180), Y(180), 120 * sx, 95 * sy, 0, 0, Math.PI * 2)
        ctx.fillStyle = crownGrad
        ctx.fill()

        // 果实（有成就的位置点亮，其余锁定态）
        this._fruitSlots = []
        for (let i = 0; i < 6; i++) {
          const pos = FRUIT_POS[i]
          const r = 24 * sx
          const ach = achievements[i]
          const cx = X(pos.x)
          const cy = Y(pos.y)

          if (ach) {
            const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r)
            const colors = FRUIT_COLORS[i]
            g.addColorStop(0, colors[0])
            g.addColorStop(0.5, colors[1])
            g.addColorStop(1, colors[2])
            ctx.beginPath()
            ctx.arc(cx, cy, r, 0, Math.PI * 2)
            ctx.fillStyle = g
            ctx.fill()
            ctx.beginPath()
            ctx.arc(cx, cy, r, 0, Math.PI * 2)
            ctx.fillStyle = 'rgba(255,255,255,0.15)'
            ctx.fill()

            ctx.font = `${20 * sx}px sans-serif`
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillText(FRUIT_EMOJIS[i], cx, cy)

            // 果实标签（任务名截断）
            const title = (ach.taskTitle || '成就').slice(0, 6)
            ctx.font = `600 ${10 * sx}px sans-serif`
            ctx.fillStyle = '#fff'
            ctx.shadowColor = 'rgba(0,0,0,0.8)'
            ctx.shadowBlur = 4
            ctx.fillText(title, cx, cy + r + 14 * sy)
            ctx.shadowBlur = 0

            this._fruitSlots.push({ x: cx, y: cy, r: r + 8, achievementId: ach.id })
          } else {
            // 未解锁果实位
            ctx.beginPath()
            ctx.arc(cx, cy, r, 0, Math.PI * 2)
            ctx.fillStyle = 'rgba(255,255,255,0.06)'
            ctx.fill()
            ctx.setLineDash([4, 4])
            ctx.strokeStyle = 'rgba(167,139,250,0.3)'
            ctx.lineWidth = 1
            ctx.stroke()
            ctx.setLineDash([])
            ctx.font = `${16 * sx}px sans-serif`
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.globalAlpha = 0.4
            ctx.fillText('🔒', cx, cy)
            ctx.globalAlpha = 1
          }
        }

        this.setData({ fruitCount: achievements.length })
      })
  },

  onTreeTap(e) {
    const slots = this._fruitSlots || []
    if (!slots.length) return
    const { x, y } = e.detail
    const hit = slots.find(s => Math.hypot(x - s.x, y - s.y) <= s.r)
    if (hit && hit.achievementId) {
      wx.navigateTo({ url: `/pages/achievement-detail/achievement-detail?id=${hit.achievementId}` })
    }
  },


  onMedalTap(e) {
    const { item } = e.currentTarget.dataset
    if (!item) return
    if (item.unlocked) {
      wx.showToast({ title: `已解锁「${item.name}」`, icon: 'none' })
    } else {
      wx.showModal({
        title: `🔒 ${item.name}`,
        content: `${item.desc}，还差 ${item.remaining}（当前进度 ${item.progress}%）`,
        showCancel: false,
        confirmText: '知道了'
      })
    }
  },

  onMaterialMedalTap(e) {
    const { item } = e.currentTarget.dataset
    if (!item) return
    if (item.exchanged) {
      wx.showToast({ title: '已兑换过该奖牌', icon: 'none' })
      return
    }
    if (!item.unlocked) {
      wx.showModal({
        title: `🔒 ${item.name}`,
        content: `兑换需${item.conditionDesc}，您还差 ${item.remaining} 天。继续加油！`,
        showCancel: false,
        confirmText: '知道了'
      })
      return
    }

    // 已解锁：走兑换接口（mock/已上线）；接口不可用时展示登记提示
    if (!useMedalApi()) {
      wx.showModal({
        title: `${item.name} · ¥${item.price}`,
        content: `您已满足「${item.conditionDesc}」的兑换资格。实体奖牌兑换通道即将开放，请联系企业管理员登记。`,
        showCancel: false,
        confirmText: '知道了'
      })
      return
    }

    wx.showModal({
      title: `兑换 ${item.name}`,
      content: `价格 ¥${item.price}（资格绑定商品，仅限内部员工）。确认登记兑换吗？`,
      confirmText: '确认兑换',
      cancelText: '再想想',
      success: (res) => {
        if (!res.confirm) return
        medalApi.exchangeMedal(item.code).then(r => {
          wx.showModal({
            title: '🎉 兑换成功',
            content: (r && r.message) || '已登记兑换，请联系企业管理员确认发货',
            showCancel: false
          })
          this.refreshData(true)
        }).catch(err => {
          wx.showToast({ title: (err && err.message) || '兑换失败', icon: 'none' })
        })
      }
    })
  },

  goShop() {
    wx.navigateTo({ url: '/pages/shop/shop' })
  },

  goRanking() {
    wx.navigateTo({ url: '/pages/ranking/ranking' })
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  onPullDownRefresh() {
    if (this.data.isGuest) {
      wx.stopPullDownRefresh()
      return
    }
    this.refreshData(true).then(() => wx.stopPullDownRefresh())
  }
})
