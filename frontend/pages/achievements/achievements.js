const { checkLogin, requireLogin, getCurrentUser } = require('../../utils/auth')
const { achievementApi, pointApi, taskApi, authApi, notesApi, medalApi, expApi } = require('../../services/api')
const { MEDALS, MATERIAL_MEDALS, STARTER_MEDALS, withUnlockState } = require('../../config/growth')
const BACKEND_STATUS = require('../../config/backend-status')

// medals 接口是否可用（mock 模式恒可用）
function useMedalApi() {
  const app = getApp()
  return (app && app.globalData && app.globalData.mockMode) || BACKEND_STATUS.medals
}

// 成就树最多 6 颗果实（V10）
const MAX_FRUITS = 6

// 挂树果实存储（按用户隔离，后端 trophies 能力上线前的本地实现）
function pinnedStorageKey() {
  const user = getCurrentUser() || {}
  return `pinnedFruits_${user.userId || 'guest'}`
}

Page({
  data: {
    isGuest: true,
    achievements: [],
    points: 0,
    claimedCount: 0,
    completionRate: 0,
    userId: null, // 新增：用于存储要查看的用户ID，null表示查看当前用户
    targetUser: null, // 新增：存储目标用户信息
    // V0.1.0 勋章墙 / 实体奖牌
    medals: [],
    medalUnlocked: 0,
    medalTotal: MEDALS.length + STARTER_MEDALS.length,
    medalPercent: 0,
    materialMedals: [],
    // V0.1.0 成就树（用户自选 6 颗果实）
    treeExpanded: true,
    pinnedFruits: [],
    // 拖动状态
    draggingMedal: null,
    dragX: 0,
    dragY: 0,
    // 分享海报
    showShareModal: false,
    shareImagePath: '',
    shareLoading: false,
    loading: true,
    loadedAt: 0,
    // 签到状态
    signedToday: false,
    signingIn: false,
    // UI 展示字段
    rankText: '—',
    lastAchievementName: ''
  },

  onLoad(options) {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn })
    if (options.userId) {
      this.setData({ userId: options.userId })
    }
    if (loggedIn) {
      this.loadPinnedFruits()
      this.refreshData(true)
    } else {
      this.setData({ loading: false })
    }
  },

  onShow() {
    // 自定义 tabBar 选中态同步（V10 底栏：成就=2）
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 })
    }
    const loggedIn = checkLogin()
    const wasGuest = this.data.isGuest
    this.setData({ isGuest: !loggedIn })
    if (!loggedIn && !wasGuest) {
      // 刚退出登录
      this.setData({
        achievements: [], points: 0, claimedCount: 0, completionRate: 0,
        medals: [], materialMedals: [], pinnedFruits: [], loading: false
      })
    } else if (loggedIn) {
      this.loadPinnedFruits()
      this.refreshData()
    }
  },

  // 加载签到状态
  loadSignInData() {
    expApi.getSignInCalendar()
      .then(res => {
        if (res) {
          this.setData({
            signedToday: res.signedToday || false
          })
        }
      })
      .catch(err => {
        console.warn('[loadSignInData] skip:', err.message || err)
      })
  },

  refreshData(force = false) {
    const now = Date.now()
    const stale = !this.data.loadedAt || now - this.data.loadedAt > 30000
    const empty = this.data.achievements.length === 0
    if (!force && !stale && !empty) return Promise.resolve()

    this.setData({ loading: true })
    this.loadSignInData() // 添加加载签到状态

    // 根据是否有 userId 参数来决定加载当前用户还是目标用户的数据
    if (this.data.userId) {
      // 加载目标用户的数据
      return Promise.all([
        achievementApi.listByUser(this.data.userId),
        medalApi.listMedals(this.data.userId)
      ])
        .then(async ([achievements, medalRes]) => {
          const list = achievements || []
          const update = {
            achievements: list,
            points: 0,
            claimedCount: 0,
            completionRate: 0,
            loadedAt: now,
            loading: false,
            lastAchievementName: (list[0] && (list[0].taskTitle || list[0].name)) || '',
            // 目标用户的勋章数据
            medals: medalRes.medals || [],
            medalUnlocked: medalRes.unlocked || 0,
            medalPercent: medalRes.total > 0 ? Math.round((medalRes.unlocked / medalRes.total) * 100) : 0,
            materialMedals: []
          }

          this.setData(update)
          this.drawTree()
        })
        .catch(err => {
          console.error('[refreshData] error:', err)
          this.setData({ loading: false })
        })
    } else {
      // 加载当前用户的数据
      return Promise.all([
        achievementApi.listMine(),
        pointApi.getBalance(),
        taskApi.listClaimed(),
        authApi.getStats().catch(err => { console.warn('[achievements] getStats:', err.message || err); return null }),
        // 仅需 total 计算新手勋章「学而不倦」解锁条件（笔记展示区已移至成长页）
        notesApi.listMine(1, 1).catch(err => { console.warn('[achievements] notes:', err.message || err); return { list: [], total: 0 } })
      ])
        .then(async ([achievements, pointsData, claimedTasks, stats, notesRes]) => {
          const claimedCount = (claimedTasks || []).length
          const completionRate = claimedCount > 0
            ? Math.round((achievements || []).length / claimedCount * 100)
            : 0

          const list = achievements || []
          const update = {
            achievements: list,
            points: pointsData.points || 0,
            claimedCount,
            completionRate,
            loadedAt: now,
            loading: false,
            lastAchievementName: (list[0] && (list[0].taskTitle || list[0].name)) || ''
          }

          // 用户统计（勋章解锁条件用）
          const user = getCurrentUser() || {}
          const medalStats = stats ? {
            totalSignIns: stats.totalSignIns || 0,
            consecutiveDays: stats.consecutiveDays || 0,
            achievementCount: stats.achievementCount || 0,
            claimedCount: stats.claimedCount || 0,
            noteCount: (notesRes && notesRes.total) || 0,
            level: stats.level || 1,
            points: stats.points || 0,
            pvpWins: stats.pvpWins || 0,
            hasProfile: (user.nickname && user.nickname !== '新用户' && user.nickname !== '未设置昵称') ? 1 : 0
          } : null

          // 勋章墙 + 实体奖牌（双通道 + 新手勋章前置）
          await this.loadMedals(stats, notesRes, update, medalStats)

          this.setData(update)
          this.drawTree()
        })
        .catch(err => {
          console.error('[refreshData] error:', err)
          this.setData({ loading: false })
        })
    }
  },

  // ========== 勋章墙（新手勋章前置 + 后端 12 枚） ==========
  async loadMedals(stats, notesRes, update, medalStats) {
    const starterMedals = medalStats ? withUnlockState(STARTER_MEDALS, medalStats) : []

    // 通道一：medals 云函数（mock 或已上线）
    if (useMedalApi()) {
      try {
        const [medalRes, materialRes] = await Promise.all([
          medalApi.listMedals(),
          medalApi.listMaterial()
        ])
        const backendMedals = ((medalRes && medalRes.medals) || [])
          // 后端若将来也下发新手勋章，按 code 去重
          .filter(m => !STARTER_MEDALS.some(s => s.code === m.code))
        const medals = starterMedals.concat(backendMedals)
        const unlocked = medals.filter(m => m.unlocked).length
        update.medals = this.markPinned(medals)
        update.medalUnlocked = unlocked
        update.medalPercent = update.medalTotal > 0 ? Math.round(unlocked / update.medalTotal * 100) : 0
        update.materialMedals = (materialRes && materialRes.list) || []
        return
      } catch (err) {
        console.warn('[achievements] medalApi 失败，回退本地计算:', err.message || err)
      }
    }

    // 通道二：本地配置 + 用户统计计算
    if (medalStats) {
      const medals = starterMedals.concat(withUnlockState(MEDALS, medalStats))
      const unlocked = medals.filter(m => m.unlocked).length
      update.medals = this.markPinned(medals)
      update.medalUnlocked = unlocked
      update.medalPercent = Math.round(unlocked / update.medalTotal * 100)
      update.materialMedals = withUnlockState(MATERIAL_MEDALS, medalStats)
    }
  },

  // 标记勋章是否已挂上成就树
  markPinned(medals) {
    const pinnedCodes = new Set((this.data.pinnedFruits || []).map(f => f.code))
    return (medals || []).map(m => ({ ...m, pinned: pinnedCodes.has(m.code) }))
  },

  // ========== 挂树果实（本地持久化） ==========
  loadPinnedFruits() {
    const list = wx.getStorageSync(pinnedStorageKey()) || []
    this.setData({ pinnedFruits: Array.isArray(list) ? list.slice(0, MAX_FRUITS) : [] })
  },

  savePinnedFruits(list) {
    wx.setStorageSync(pinnedStorageKey(), list)
    this.setData({ pinnedFruits: list })
  },

  pinMedal(medal) {
    if (!medal || !medal.unlocked) return
    const pinned = this.data.pinnedFruits.slice()
    if (pinned.some(f => f.code === medal.code)) {
      wx.showToast({ title: '该勋章已在树上', icon: 'none' })
      return
    }
    if (pinned.length >= MAX_FRUITS) {
      wx.showModal({
        title: '🌳 成就树已满',
        content: '成就树最多展示 6 颗果实，请选择最关键的 6 个成就挂上。可以先点树上的果实取下，再挂上新的。',
        confirmText: '去整理',
        cancelText: '知道了',
        success: (res) => {
          if (res.confirm && !this.data.treeExpanded) {
            this.setData({ treeExpanded: true })
            setTimeout(() => this.drawTree(), 50)
          }
        }
      })
      return
    }
    pinned.push({ code: medal.code, name: medal.name, icon: medal.icon, gradient: medal.gradient })
    this.savePinnedFruits(pinned)
    this.setData({ medals: this.markPinned(this.data.medals) })
    if (this.data.treeExpanded) this.drawTree()
    wx.showToast({ title: `「${medal.name}」已挂上成就树`, icon: 'none' })
  },

  unpinFruit(code) {
    const pinned = this.data.pinnedFruits.filter(f => f.code !== code)
    this.savePinnedFruits(pinned)
    this.setData({ medals: this.markPinned(this.data.medals) })
    this.drawTree()
  },

  // ========== 勋章点击 / 拖动 ==========
  onMedalTap(e) {
    const { item } = e.currentTarget.dataset
    if (!item) return
    if (!item.unlocked) {
      wx.showModal({
        title: `🔒 ${item.name}`,
        content: `${item.desc}，还差 ${item.remaining}（当前进度 ${item.progress}%）`,
        showCancel: false,
        confirmText: '知道了'
      })
      return
    }
    // 已解锁：操作菜单（挂树/查看）
    const actions = item.pinned ? ['从成就树取下', '查看勋章'] : ['挂上成就树', '查看勋章']
    wx.showActionSheet({
      itemList: actions,
      success: (res) => {
        if (res.tapIndex === 0) {
          if (item.pinned) this.unpinFruit(item.code)
          else this.pinMedal(item)
        } else {
          wx.showToast({ title: `${item.icon} ${item.name}：${item.desc}`, icon: 'none' })
        }
      }
    })
  },

  // 长按开始拖动（仅已解锁勋章）
  onMedalDragStart(e) {
    const { item } = e.currentTarget.dataset
    if (!item || !item.unlocked || item.pinned) return
    const touch = e.touches && e.touches[0]
    if (!touch) return
    this.setData({
      draggingMedal: item,
      dragX: touch.clientX,
      dragY: touch.clientY
    })
  },

  onMedalDragMove(e) {
    if (!this.data.draggingMedal) return
    const touch = e.touches && e.touches[0]
    if (!touch) return
    this.setData({ dragX: touch.clientX, dragY: touch.clientY })
  },

  onMedalDragEnd(e) {
    const medal = this.data.draggingMedal
    if (!medal) return
    const touch = (e.changedTouches && e.changedTouches[0]) || {}
    const x = touch.clientX
    const y = touch.clientY

    this.createSelectorQuery()
      .select('#treeSection')
      .boundingClientRect((rect) => {
        this.setData({ draggingMedal: null })
        if (rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
          this.pinMedal(medal)
        } else {
          wx.showToast({ title: '拖到成就树区域即可挂上', icon: 'none' })
        }
      })
      .exec()
  },

  // ========== V1.2 成就树（canvas 方案，对齐参考设计） ==========
  // 6 个果实槽位：坐标基于设计稿 360×460 视口，labelSide 决定标签摆放方向
  FRUIT_SLOT_CONFIG: [
    { x: 115, y: 175, labelSide: 'right', colors: ['#fef3c7', '#f59e0b', '#b45309'] },
    { x: 180, y: 90,  labelSide: 'top',   colors: ['#ddd6fe', '#7c3aed', '#4c1d95'] },
    { x: 245, y: 130, labelSide: 'right', colors: ['#fce7f3', '#ec4899', '#831843'] },
    { x: 260, y: 215, labelSide: 'right', colors: ['#dbeafe', '#3b82f6', '#1e3a8a'] },
    { x: 100, y: 240, labelSide: 'left',  colors: ['#d1fae5', '#10b981', '#065f46'] },
    { x: 180, y: 220, labelSide: 'bottom',colors: ['#fed7aa', '#ea580c', '#7c2d12'] }
  ],

  toggleTree() {
    const treeExpanded = !this.data.treeExpanded
    this.setData({ treeExpanded })
    if (treeExpanded) setTimeout(() => this.drawTree(), 50)
  },

  // 绘制成就树（对齐参考设计：树干 + 椭圆树冠 + 6颗果实 + 标签）
  drawTree() {
    const pinned = this.data.pinnedFruits || []
    const config = this.FRUIT_SLOT_CONFIG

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
        this._treeCanvas = { canvas, ctx, W, H, dpr }

        // 坐标系：以设计稿 360×460 为基准，等比缩放并水平居中
        const baseW = 360
        const baseH = 460
        const scale = Math.min(W / baseW, H / baseH)
        const offsetX = (W - baseW * scale) / 2
        const offsetY = (H - baseH * scale) / 2
        const X = v => offsetX + v * scale
        const Y = v => offsetY + v * scale
        const S = v => v * scale

        // ---------- 星星装饰 ----------
        ctx.fillStyle = '#fbbf24'
        const stars = [
          { x: 40, y: 80, size: 12, a: 0.7 },
          { x: 310, y: 100, size: 10, a: 0.6 },
          { x: 20, y: 180, size: 10, a: 0.5, color: '#a78bfa' },
          { x: 330, y: 200, size: 8, a: 0.5, color: '#a78bfa' },
          { x: 50, y: 320, size: 10, a: 0.5 }
        ]
        stars.forEach(s => {
          ctx.globalAlpha = s.a
          ctx.fillStyle = s.color || '#fbbf24'
          ctx.font = `${S(s.size)}px sans-serif`
          ctx.fillText('✦', X(s.x), Y(s.y))
        })
        ctx.globalAlpha = 1

        // ---------- 地面阴影 ----------
        ctx.beginPath()
        ctx.ellipse(X(180), Y(440), S(60), S(8), 0, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(0,0,0,0.4)'
        ctx.fill()

        // ---------- 树干 ----------
        ctx.strokeStyle = '#5d2f0a'
        ctx.lineCap = 'round'
        ctx.lineWidth = S(16)
        ctx.beginPath()
        ctx.moveTo(X(175), Y(440))
        ctx.quadraticCurveTo(X(178), Y(380), X(180), Y(320))
        ctx.quadraticCurveTo(X(182), Y(270), X(180), Y(220))
        ctx.stroke()

        // 树枝
        ctx.lineWidth = S(6)
        ctx.beginPath(); ctx.moveTo(X(180), Y(280)); ctx.quadraticCurveTo(X(150), Y(260), X(130), Y(245)); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(X(180), Y(280)); ctx.quadraticCurveTo(X(215), Y(255), X(240), Y(235)); ctx.stroke()
        ctx.lineWidth = S(5)
        ctx.beginPath(); ctx.moveTo(X(180), Y(240)); ctx.quadraticCurveTo(X(155), Y(215), X(145), Y(195)); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(X(180), Y(240)); ctx.quadraticCurveTo(X(205), Y(220), X(220), Y(200)); ctx.stroke()

        // ---------- 树冠（双层光晕 + 虚线外圈） ----------
        const crownGrad = ctx.createRadialGradient(X(180), Y(150), S(10), X(180), Y(150), S(120))
        crownGrad.addColorStop(0, 'rgba(167,139,250,0.5)')
        crownGrad.addColorStop(1, 'rgba(59,7,100,0.2)')
        ctx.beginPath()
        ctx.ellipse(X(180), Y(150), S(120), S(95), 0, 0, Math.PI * 2)
        ctx.fillStyle = crownGrad
        ctx.fill()

        // 紫色内圈叠加（增加层次）
        ctx.beginPath()
        ctx.ellipse(X(180), Y(150), S(100), S(80), 0, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(124,58,237,0.15)'
        ctx.fill()

        // 虚线外圈
        ctx.setLineDash([S(3), S(3)])
        ctx.strokeStyle = 'rgba(167,139,250,0.4)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.ellipse(X(180), Y(150), S(100), S(80), 0, 0, Math.PI * 2)
        ctx.stroke()
        ctx.setLineDash([])

        // ---------- 闪光小粒子 ----------
        const sparkles = [[160, 100, 10, 0.8], [200, 130, 8, 0.6], [80, 170, 8, 0.7]]
        sparkles.forEach(([x, y, size, a]) => {
          ctx.globalAlpha = a
          ctx.fillStyle = '#fef3c7'
          ctx.font = `${S(size)}px sans-serif`
          ctx.fillText('✨', X(x), Y(y))
        })
        ctx.globalAlpha = 1

        // ---------- 果实 ----------
        this._fruitSlots = []
        for (let i = 0; i < MAX_FRUITS; i++) {
          const cfg = config[i]
          const fruit = pinned[i]
          const cx = X(cfg.x)
          const cy = Y(cfg.y)
          const r = S(26)

          if (fruit) {
            // 渐变果实
            const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r)
            g.addColorStop(0, cfg.colors[0])
            g.addColorStop(0.5, cfg.colors[1])
            g.addColorStop(1, cfg.colors[2])
            ctx.beginPath()
            ctx.arc(cx, cy, r, 0, Math.PI * 2)
            ctx.fillStyle = g
            ctx.fill()
            // 高光
            ctx.beginPath()
            ctx.arc(cx, cy, r, 0, Math.PI * 2)
            ctx.fillStyle = 'rgba(255,255,255,0.15)'
            ctx.fill()
            // 图标
            ctx.font = `${S(22)}px sans-serif`
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillText(fruit.icon || '🏅', cx, cy)

            // 标签（根据位置决定方向）
            const name = (fruit.name || '勋章').slice(0, 6)
            ctx.font = `600 ${S(10)}px sans-serif`
            ctx.textBaseline = 'top'
            ctx.shadowColor = 'rgba(0,0,0,0.8)'
            ctx.shadowBlur = 4
            ctx.fillStyle = '#fff'

            if (cfg.labelSide === 'left') {
              ctx.textAlign = 'right'
              ctx.fillText(name, cx - S(32), cy + S(6))
              ctx.font = `${S(8)}px sans-serif`
              ctx.fillStyle = 'rgba(255,255,255,0.6)'
              ctx.fillText('已上树', cx - S(32), cy + S(20))
            } else if (cfg.labelSide === 'right') {
              ctx.textAlign = 'left'
              ctx.fillText(name, cx + S(32), cy + S(6))
              ctx.font = `${S(8)}px sans-serif`
              ctx.fillStyle = 'rgba(255,255,255,0.6)'
              ctx.fillText('已上树', cx + S(32), cy + S(20))
            } else if (cfg.labelSide === 'top') {
              ctx.textAlign = 'center'
              ctx.fillText(name, cx, cy - r - S(18))
              ctx.font = `${S(8)}px sans-serif`
              ctx.fillStyle = 'rgba(255,255,255,0.6)'
              ctx.fillText('已上树', cx, cy - r - S(6))
            } else {
              // bottom
              ctx.textAlign = 'center'
              ctx.fillText(name, cx, cy + r + S(8))
              ctx.font = `${S(8)}px sans-serif`
              ctx.fillStyle = 'rgba(255,255,255,0.6)'
              ctx.fillText('已上树', cx, cy + r + S(22))
            }
            ctx.shadowBlur = 0

            this._fruitSlots.push({ x: cx, y: cy, r: r + S(10), code: fruit.code })
          } else {
            // 空槽位：虚线圆 + 锁
            ctx.beginPath()
            ctx.arc(cx, cy, S(24), 0, Math.PI * 2)
            ctx.fillStyle = 'rgba(255,255,255,0.05)'
            ctx.fill()
            ctx.setLineDash([S(4), S(4)])
            ctx.strokeStyle = 'rgba(167,139,250,0.3)'
            ctx.lineWidth = 1
            ctx.stroke()
            ctx.setLineDash([])

            ctx.globalAlpha = 0.4
            ctx.font = `${S(18)}px sans-serif`
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillText('🔒', cx, cy)
            ctx.globalAlpha = 1

            this._fruitSlots.push({ x: cx, y: cy, r: S(28), code: null })
          }
        }
      })
  },

  // 点击 canvas 上的果实
  onTreeTap(e) {
    const slots = this._fruitSlots || []
    if (!slots.length) return
    const { x, y } = e.detail
    const hit = slots.find(s => Math.hypot(x - s.x, y - s.y) <= s.r)
    if (!hit) return
    if (!hit.code) {
      wx.showToast({ title: '长按已解锁勋章拖到树上即可点亮', icon: 'none' })
      return
    }
    const fruit = (this.data.pinnedFruits || []).find(f => f.code === hit.code)
    if (!fruit) return
    wx.showActionSheet({
      itemList: ['取下这颗果实', '查看勋章'],
      success: (res) => {
        if (res.tapIndex === 0) {
          this.unpinFruit(fruit.code)
          wx.showToast({ title: `已取下「${fruit.name}」`, icon: 'none' })
        } else if (res.tapIndex === 1) {
          wx.showToast({ title: `${fruit.icon} ${fruit.name}`, icon: 'none' })
        }
      }
    })
  },

  // ========== 成就树一键分享（离屏 canvas 绘制海报） ==========
  async onShareTree() {
    if (this.data.shareLoading) return
    if (!this.data.treeExpanded) {
      this.setData({ treeExpanded: true })
      await new Promise(r => setTimeout(r, 400))
      this.drawTree()
      await new Promise(r => setTimeout(r, 200))
    }

    this.setData({ shareLoading: true })
    try {
      const tempFilePath = await this.renderSharePoster()
      this._shareImageUrl = tempFilePath
      this.setData({ showShareModal: true, shareImagePath: tempFilePath, shareLoading: false })
    } catch (err) {
      console.error('[onShareTree] error:', err)
      this.setData({ shareLoading: false })
      wx.showToast({ title: '海报生成失败，请重试', icon: 'none' })
    }
  },

  // 渲染分享海报（离屏 canvas），返回 tempFilePath
  renderSharePoster() {
    return new Promise((resolve, reject) => {
      const query = this.createSelectorQuery()
      // 用页面里可能已有的共享 canvas，或者新建一个。
      // 小程序里我们需要一个真实 canvas 节点，这里用一个隐藏的 shareCanvas。
      query.select('#shareCanvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (!res || !res[0] || !res[0].node) {
            // 如果没有隐藏 canvas，降级为提示截图分享
            reject(new Error('share canvas not found'))
            return
          }
          const canvas = res[0].node
          const ctx = canvas.getContext('2d')
          const W = res[0].width
          const H = res[0].height
          let dpr = 2
          try { dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2 } catch (e) {}
          canvas.width = W * dpr
          canvas.height = H * dpr
          ctx.scale(dpr, dpr)

          // 背景：深色渐变
          const bg = ctx.createLinearGradient(0, 0, 0, H)
          bg.addColorStop(0, '#0f0524')
          bg.addColorStop(1, '#1e1038')
          ctx.fillStyle = bg
          ctx.fillRect(0, 0, W, H)

          // 星星
          ctx.fillStyle = '#fbbf24'
          ctx.globalAlpha = 0.7
          ctx.font = '14px sans-serif'
          const stars = [[30, 50], [W - 40, 70], [20, 200], [W - 30, 220], [40, H - 120]]
          stars.forEach(([x, y], i) => {
            ctx.globalAlpha = 0.3 + (i % 3) * 0.2
            ctx.fillText('✦', x, y)
          })
          ctx.globalAlpha = 1

          // 标题
          ctx.textAlign = 'center'
          ctx.fillStyle = '#c4b5fd'
          ctx.font = 'bold 20px sans-serif'
          ctx.fillText('我的成就树', W / 2, 60)

          // 绘制树（缩放居中）
          const treeW = W * 0.8
          const treeH = treeW * 460 / 360
          const treeX = (W - treeW) / 2
          const treeY = 90
          const sx = treeW / 360
          const sy = treeH / 460
          const X = v => treeX + v * sx
          const Y = v => treeY + v * sy

          // 地面阴影
          ctx.beginPath()
          ctx.ellipse(X(180), Y(440), 60 * sx, 8 * sy, 0, 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(0,0,0,0.4)'
          ctx.fill()

          // 树干
          ctx.strokeStyle = '#5d2f0a'
          ctx.lineCap = 'round'
          ctx.lineWidth = 16 * sx
          ctx.beginPath()
          ctx.moveTo(X(175), Y(440))
          ctx.quadraticCurveTo(X(178), Y(380), X(180), Y(320))
          ctx.quadraticCurveTo(X(182), Y(270), X(180), Y(220))
          ctx.stroke()

          // 树枝
          ctx.lineWidth = 6 * sx
          ctx.beginPath(); ctx.moveTo(X(180), Y(280)); ctx.quadraticCurveTo(X(150), Y(260), X(130), Y(245)); ctx.stroke()
          ctx.beginPath(); ctx.moveTo(X(180), Y(280)); ctx.quadraticCurveTo(X(215), Y(255), X(240), Y(235)); ctx.stroke()
          ctx.lineWidth = 5 * sx
          ctx.beginPath(); ctx.moveTo(X(180), Y(240)); ctx.quadraticCurveTo(X(155), Y(215), X(145), Y(195)); ctx.stroke()
          ctx.beginPath(); ctx.moveTo(X(180), Y(240)); ctx.quadraticCurveTo(X(205), Y(220), X(220), Y(200)); ctx.stroke()

          // 树冠
          const crownGrad = ctx.createRadialGradient(X(180), Y(150), 10, X(180), Y(150), 120 * sx)
          crownGrad.addColorStop(0, 'rgba(167,139,250,0.5)')
          crownGrad.addColorStop(1, 'rgba(59,7,100,0.2)')
          ctx.beginPath()
          ctx.ellipse(X(180), Y(150), 120 * sx, 95 * sy, 0, 0, Math.PI * 2)
          ctx.fillStyle = crownGrad
          ctx.fill()

          // 果实
          const slots = this.data.fruitSlots || []
          slots.forEach((slot, i) => {
            const cx = X(slot.x)
            const cy = Y(slot.y)
            const r = 24 * sx
            if (slot.code) {
              const colors = this.FRUIT_SLOT_CONFIG[i].colors
              const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r)
              g.addColorStop(0, colors[0])
              g.addColorStop(0.5, colors[1])
              g.addColorStop(1, colors[2])
              ctx.beginPath()
              ctx.arc(cx, cy, r, 0, Math.PI * 2)
              ctx.fillStyle = g
              ctx.fill()
              ctx.font = `${20 * sx}px sans-serif`
              ctx.textAlign = 'center'
              ctx.textBaseline = 'middle'
              ctx.fillText(slot.icon, cx, cy)
            } else {
              ctx.beginPath()
              ctx.arc(cx, cy, r, 0, Math.PI * 2)
              ctx.fillStyle = 'rgba(255,255,255,0.06)'
              ctx.fill()
              ctx.strokeStyle = 'rgba(167,139,250,0.3)'
              ctx.setLineDash([4, 4])
              ctx.stroke()
              ctx.setLineDash([])
              ctx.globalAlpha = 0.4
              ctx.font = `${16 * sx}px sans-serif`
              ctx.fillText('🔒', cx, cy)
              ctx.globalAlpha = 1
            }
          })

          // 底部数据
          const statY = treeY + treeH + 30
          ctx.fillStyle = '#c4b5fd'
          ctx.font = '13px sans-serif'
          ctx.textAlign = 'left'
          ctx.fillText(`🏆 已挂上 ${this.data.pinnedFruits.length} 颗果实`, 40, statY)

          // 三列数据
          const cols = [
            { label: '成就点', value: String(this.data.points), color: '#fbbf24' },
            { label: '部门排名', value: this.data.rankText, color: '#a78bfa' },
            { label: '完成率', value: `${this.data.completionRate || 0}%`, color: '#32d583' }
          ]
          const colW = (W - 80) / 3
          cols.forEach((col, i) => {
            const cx = 40 + colW * (i + 0.5)
            ctx.fillStyle = col.color
            ctx.font = 'bold 22px sans-serif'
            ctx.textAlign = 'center'
            ctx.fillText(col.value, cx, statY + 40)
            ctx.fillStyle = 'rgba(255,255,255,0.5)'
            ctx.font = '11px sans-serif'
            ctx.fillText(col.label, cx, statY + 58)
          })

          // 底部 slogan
          ctx.fillStyle = 'rgba(255,255,255,0.4)'
          ctx.font = '11px sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText('来「我值一点」，一起种出属于你的成就树 🌳', W / 2, H - 30)

          // 转图片
          wx.canvasToTempFilePath({
            canvas,
            success: (r) => resolve(r.tempFilePath),
            fail: reject
          })
        })
    })
  },

  closeShareModal() {
    this.setData({ showShareModal: false })
  },

  // 保存海报到相册（用户可拿去发朋友圈）
  async saveShareImage() {
    try {
      wx.showLoading({ title: '保存中...' })
      await wx.saveImageToPhotosAlbum({ filePath: this.data.shareImagePath })
      wx.hideLoading()
      wx.showModal({
        title: '已保存到相册',
        content: '打开朋友圈，选择刚保存的成就树海报即可分享你的高光时刻',
        showCancel: false,
        confirmText: '知道了'
      })
    } catch (err) {
      wx.hideLoading()
      if (err && err.errMsg && err.errMsg.includes('auth')) {
        wx.showModal({
          title: '需要授权',
          content: '请允许保存图片到相册',
          success: (res) => { if (res.confirm) wx.openSetting() }
        })
      } else {
        wx.showToast({ title: '保存失败', icon: 'none' })
      }
    }
  },

  onShareAppMessage() {
    const count = (this.data.pinnedFruits || []).length
    return {
      title: count > 0
        ? `我的成就树已挂 ${count} 颗果实，来「我值一点」一起种树吧！`
        : '我在「我值一点」种下了自己的成就树，一起来看看吧！',
      path: '/pages/achievements/achievements',
      imageUrl: this._shareImageUrl || ''
    }
  },

  // ========== 实体奖牌 ==========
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

  goAchievementCatalog() {
    wx.navigateTo({ url: '/pages/achievement-catalog/achievement-catalog' })
  },

  onAchievementTap(e) {
    const { id } = e.detail.achievement
    wx.navigateTo({ url: `/pages/achievement-detail/achievement-detail?id=${id}` })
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

  /**
   * 签到按钮点击事件（V10）
   */
  handleSignIn() {
    const { expApi } = require('../../services/api')
    this.setData({ signingIn: true })
    expApi.signIn()
      .then(data => {
        // 由于 cloud.js 的处理，成功时直接返回 data，失败时 reject
        wx.showToast({
          title: '签到成功',
          icon: 'success',
          duration: 1500
        })
        // 更新签到状态
        this.setData({
          signedToday: true,
          signingIn: false
        })
      })
      .catch(err => {
        console.error('[handleSignIn] error:', err)
        wx.showToast({
          title: err.message || '签到失败',
          icon: 'none'
        })
        this.setData({ signingIn: false })
      })
  }
})
