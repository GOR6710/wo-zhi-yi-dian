const { checkLogin, requireLogin, getCurrentUser } = require('../../utils/auth')
const { achievementApi, pointApi, taskApi, authApi, notesApi, medalApi, reportApi, expApi } = require('../../services/api')
const { MEDALS, MATERIAL_MEDALS, STARTER_TASKS, STARTER_MEDALS, withUnlockState } = require('../../config/growth')
const { timeAgo } = require('../../utils/format')
const BACKEND_STATUS = require('../../config/backend-status')

// medals 接口是否可用（mock 模式恒可用）
function useMedalApi() {
  const app = getApp()
  return (app && app.globalData && app.globalData.mockMode) || BACKEND_STATUS.medals
}

function useReportApi() {
  const app = getApp()
  return (app && app.globalData && app.globalData.mockMode) || BACKEND_STATUS.report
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
    // V0.1.0 启程任务
    starterTasks: [],
    starterDoneCount: 0,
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
    // V0.1.0 我的笔记
    notes: [],
    noteTotal: 0,
    // V0.1.0 我的成长报告
    report: null,
    loading: true,
    loadedAt: 0,
    // 签到状态
    signedToday: false,
    signingIn: false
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
        medals: [], materialMedals: [], pinnedFruits: [], starterTasks: [],
        notes: [], report: null, loading: false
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
          const update = {
            achievements: achievements || [],
            points: 0,
            claimedCount: 0,
            completionRate: 0,
            loadedAt: now,
            loading: false,
            // 目标用户的勋章数据
            medals: medalRes.medals || [],
            medalUnlocked: medalRes.unlocked || 0,
            medalPercent: medalRes.total > 0 ? Math.round((medalRes.unlocked / medalRes.total) * 100) : 0,
            materialMedals: []
          }

          // 不显示启程任务和我的笔记，因为这些是当前用户的
          update.starterTasks = []
          update.starterDoneCount = 0
          update.notes = []
          update.noteTotal = 0

          this.setData(update)
          this.drawTree()

          // 不显示成长报告，因为这是当前用户的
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
        notesApi.listMine(1, 3).catch(err => { console.warn('[achievements] notes:', err.message || err); return { list: [], total: 0 } })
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

          // 用户统计（勋章/启程任务共用）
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

          // 启程任务（新手引导）
          if (medalStats) {
            const starterTasks = STARTER_TASKS.map(t => ({
              ...t,
              done: (medalStats[t.condition.type] || 0) >= t.condition.value
            }))
            update.starterTasks = starterTasks
            update.starterDoneCount = starterTasks.filter(t => t.done).length
          }

          // 勋章墙 + 实体奖牌（双通道 + 新手勋章前置）
          await this.loadMedals(stats, notesRes, update, medalStats)

          // 我的笔记
          update.notes = ((notesRes && notesRes.list) || []).map(n => ({
            ...n,
            timeText: timeAgo(n.createdAt)
          })).slice(0, 3) // 只显示最新3条
          update.noteTotal = (notesRes && notesRes.total) || 0

          this.setData(update)
          this.drawTree()

          // 我的成长报告（独立通道，失败静默）
          this.loadReport()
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

  // ========== 启程任务 ==========
  onStarterTaskTap(e) {
    const { item } = e.currentTarget.dataset
    if (!item) return
    if (item.done) {
      wx.showToast({ title: `已完成，勋章「${item.medalName}」已解锁`, icon: 'none' })
      return
    }
    if (item.navType === 'tab') {
      wx.switchTab({ url: item.page })
    } else {
      wx.navigateTo({ url: item.page })
    }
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

  // ========== V10 成就树（canvas 绘制，果实 = 用户自选的 6 颗） ==========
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
    const SLOT_COLORS = [
      ['#fef3c7', '#f59e0b', '#b45309'],
      ['#ddd6fe', '#7c3aed', '#4c1d95'],
      ['#fce7f3', '#ec4899', '#831843'],
      ['#dbeafe', '#3b82f6', '#1e3a8a'],
      ['#d1fae5', '#10b981', '#065f46'],
      ['#fed7aa', '#ea580c', '#7c2d12']
    ]
    const pinned = this.data.pinnedFruits || []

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

        // 树干 + 树枝
        ctx.strokeStyle = '#5d2f0a'
        ctx.lineCap = 'round'
        ctx.lineWidth = 16 * sx
        ctx.beginPath()
        ctx.moveTo(X(175), Y(410))
        ctx.quadraticCurveTo(X(178), Y(360), X(180), Y(310))
        ctx.quadraticCurveTo(X(182), Y(260), X(180), Y(220))
        ctx.stroke()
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

        // 果实（挂树的勋章点亮，其余锁定位）
        this._fruitSlots = []
        for (let i = 0; i < MAX_FRUITS; i++) {
          const pos = FRUIT_POS[i]
          const r = 24 * sx
          const fruit = pinned[i]
          const cx = X(pos.x)
          const cy = Y(pos.y)

          if (fruit) {
            const colors = SLOT_COLORS[i]
            const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r)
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
            ctx.fillText(fruit.icon || '🏅', cx, cy)

            const title = (fruit.name || '勋章').slice(0, 6)
            ctx.font = `600 ${10 * sx}px sans-serif`
            ctx.fillStyle = '#fff'
            ctx.shadowColor = 'rgba(0,0,0,0.8)'
            ctx.shadowBlur = 4
            ctx.fillText(title, cx, cy + r + 14 * sy)
            ctx.shadowBlur = 0

            this._fruitSlots.push({ x: cx, y: cy, r: r + 8, code: fruit.code })
          } else {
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
            this._fruitSlots.push({ x: cx, y: cy, r: r + 8, code: null })
          }
        }
      })
  },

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
    wx.showActionSheet({
      itemList: ['取下这颗果实'],
      success: (res) => {
        if (res.tapIndex === 0 && fruit) {
          this.unpinFruit(fruit.code)
          wx.showToast({ title: `已取下「${fruit.name}」`, icon: 'none' })
        }
      }
    })
  },

  // ========== 成就树一键分享 ==========
  async onShareTree() {
    if (this.data.shareLoading) return
    if (!this.data.treeExpanded) {
      this.setData({ treeExpanded: true })
      await new Promise(r => setTimeout(r, 300))
      this.drawTree()
      await new Promise(r => setTimeout(r, 300))
    }
    if (!this._treeCanvas) {
      wx.showToast({ title: '请先展开成就树', icon: 'none' })
      return
    }

    this.setData({ shareLoading: true })
    try {
      const { tempFilePath } = await wx.canvasToTempFilePath({
        canvas: this._treeCanvas.canvas
      })
      this._shareImageUrl = tempFilePath
      this.setData({ showShareModal: true, shareImagePath: tempFilePath, shareLoading: false })
    } catch (err) {
      console.error('[onShareTree] error:', err)
      this.setData({ shareLoading: false })
      wx.showToast({ title: '海报生成失败，请重试', icon: 'none' })
    }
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

  // ========== 我的成长报告 ==========
  async loadReport() {
    if (!useReportApi()) return
    try {
      const res = await reportApi.get('week')
      if (res && res.data) {
        this.setData({ report: res })
      }
    } catch (err) {
      console.warn('[achievements] loadReport skip:', err.message || err)
    }
  },

  goGrowthReport() {
    wx.navigateTo({ url: '/pages/growth-report/growth-report' })
  },

  // ========== 我的笔记 ==========
  goGrowth() {
    wx.switchTab({ url: '/pages/growth/growth' })
  },

  goShop() {
    wx.navigateTo({ url: '/pages/shop/shop' })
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
