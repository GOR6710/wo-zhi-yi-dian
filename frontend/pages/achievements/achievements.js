const { checkLogin, requireLogin, getCurrentUser } = require('../../utils/auth')
const { achievementApi, pointApi, taskApi, authApi, notesApi, medalApi, expApi } = require('../../services/api')
const { MEDALS, MATERIAL_MEDALS, STARTER_MEDALS, withUnlockState } = require('../../config/growth')
const BACKEND_STATUS = require('../../config/backend-status')
const { TreeScene } = require('./tree-scene')
const { TREE_SKINS, DEFAULT_SKIN, getSkinIndexByLevel } = require('./tree-skins')

// medals 接口是否可用（mock 模式恒可用）
function useMedalApi() {
  const app = getApp()
  return (app && app.globalData && app.globalData.mockMode) || BACKEND_STATUS.medals
}

// 挂树果实本地存储上限（万象「不限量」的技术上限，远超现有 17 枚勋章）
const MAX_FRUITS = 30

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
    // V0.1.0 成就树（用户自选果实，槽位数随皮肤阶段增长）
    treeExpanded: true,
    pinnedFruits: [],
    // 树皮肤（八阶段成长体系，随等级自动切换）
    level: 1,
    skinKey: DEFAULT_SKIN.key,
    skinName: DEFAULT_SKIN.name,
    slotCap: DEFAULT_SKIN.slots,
    skinUnlimited: !!DEFAULT_SKIN.unlimited,
    nextStageText: '',
    // 拖动状态
    draggingMedal: null,
    dragX: 0,
    dragY: 0,
    dragOverTree: false,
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
    // 皮肤默认青树（6 果实位）；自己的主页会在 refreshData 中按真实等级切换
    this._skin = DEFAULT_SKIN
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
      // ===== 【性能优化】场景化刷新判断 =====
      const cache = getApp().globalData.cache
      const tasksDirty = wx.getStorageSync('tasksDirty')
      const notesDirty = wx.getStorageSync('notesDirty')

      if (tasksDirty) {
        // 场景 A：任务变更后回跳 → 只失效任务类+统计类缓存
        wx.removeStorageSync('tasksDirty')
        cache.invalidate('tasks:*')
        cache.invalidate('auth:getStats')
        cache.invalidate('catalog:getProgress')
      }
      if (notesDirty) {
        // 场景 B：笔记变更 → 失效笔记缓存（noteCount 会影响成就解锁条件）
        wx.removeStorageSync('notesDirty')
        cache.invalidate(/^notes:listMine/)
        cache.invalidate('auth:getStats')
      }

      this.loadPinnedFruits()
      this.refreshData(false)

      // ===== 【性能优化】Canvas 懒渲染：只有树展开 + 有果实 才启动动画循环 =====
      // 原实现：无条件 drawTree() → 每次切 Tab 都重建 canvas 上下文 + 重启动画循环
      // 优化后：用户展开了树 且 真的有果实（ pinnedFruits.length > 0）才执行 drawTree
      // 80% 用户是「树收起 或 没果实」的场景，可完全跳过 Canvas 初始化
      if (this.data.treeExpanded && this.data.pinnedFruits && this.data.pinnedFruits.length > 0) {
        this.drawTree()
      }
    }
  },

  /**
   * 加载签到状态
   * 【性能优化】接入全局缓存 exp:getSignInCalendar（TTL 60 秒）
   *   4 个 Tab 页都调用了此接口，缓存后只在第一个 Tab 发 1 次云函数请求
   */
  loadSignInData() {
    // 获取全局缓存实例
    const cache = getApp().globalData.cache
    // 箭头函数 this 自动绑定外层 loadSignInData 的 this（即 Page 实例），无需 .bind(this)
    cache.fetch('exp:getSignInCalendar', function () { return expApi.getSignInCalendar() })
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
    this.loadSignInData() // 添加加载签到状态（走缓存）

    // 获取全局缓存实例
    const cache = getApp().globalData.cache

    // 根据是否有 userId 参数来决定加载当前用户还是目标用户的数据
    if (this.data.userId) {
      // 加载目标用户的数据
      // 目标用户数据不做全局缓存（用的人少，缓存污染反而不好）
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
          // 目标用户也懒渲染：有果实才 drawTree
          if (this.data.treeExpanded && this.data.pinnedFruits && this.data.pinnedFruits.length > 0) {
            this.drawTree()
          }
        })
        .catch(err => {
          console.error('[refreshData] error:', err)
          this.setData({ loading: false })
        })
    } else {
      // ===== 加载当前用户的数据 =====
      // 【性能优化】5 个接口全接入 cache.fetch，切 Tab 时复用
      return Promise.all([
        // 我的成就列表（没有缓存键单独配置 → 走默认 TTL 30 秒；成就变化频率低，没问题）
        cache.fetch('achievement:listMine', function () { return achievementApi.listMine() }),
        // 积分余额（TTL 60 秒）
        cache.fetch('points:getBalance', function () { return pointApi.getBalance() }),
        // 我认领的任务（TTL 30 秒，与 task-square/growth 共用缓存键）
        cache.fetch('tasks:listClaimed', function () { return taskApi.listClaimed() }),
        // 用户统计（TTL 60 秒，与所有 Tab 共用）
        cache.fetch('auth:getStats', function () { return authApi.getStats() })
          .catch(err => { console.warn('[achievements] getStats:', err.message || err); return null }),
        // 仅需 total 计算新手勋章「学而不倦」解锁条件（笔记展示区已移至成长页）
        // 缓存键 notes:listMine 与启程任务共用（两者都是 1 页 1 条，total 字段相同）
        cache.fetch('notes:listMine', function () { return notesApi.listMine(1, 1) })
          .catch(err => { console.warn('[achievements] notes:', err.message || err); return { list: [], total: 0 } })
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

          // 成就树皮肤：按等级确定阶段（与成长页/后端 growth-rules 同源）
          if (stats) {
            const level = stats.level || 1
            const skinIdx = getSkinIndexByLevel(level)
            const skin = TREE_SKINS[skinIdx]
            const nextSkin = TREE_SKINS[skinIdx + 1]
            this._skin = skin
            update.level = level
            update.skinKey = skin.key
            update.skinName = skin.name
            update.slotCap = skin.slots
            update.skinUnlimited = !!skin.unlimited
            update.nextStageText = nextSkin
              ? `Lv.${nextSkin.minLevel} 长成「${nextSkin.name}」· ${nextSkin.unlimited ? '果实不限量' : `果实位 ${skin.slots}→${nextSkin.slots}`}`
              : '已是最终形态 · 万象生辉'
          }

          // 勋章墙 + 实体奖牌（双通道 + 新手勋章前置）
          await this.loadMedals(stats, notesRes, update, medalStats)

          this.setData(update)
          // 【性能优化】懒渲染：树展开 + 有果实 才 drawTree
          if (this.data.treeExpanded && this.data.pinnedFruits && this.data.pinnedFruits.length > 0) {
            this.drawTree()
          }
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
        // 【性能优化】medals/listMaterial 接入全局缓存（TTL 2 分钟，变化频率极低）
        const cache = getApp().globalData.cache
        const [medalRes, materialRes] = await Promise.all([
          cache.fetch('medals:listMedals', function () { return medalApi.listMedals() }),
          cache.fetch('medals:listMaterial', function () { return medalApi.listMaterial() })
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

  pinMedal(medal, from) {
    if (!medal || !medal.unlocked) return
    const pinned = this.data.pinnedFruits.slice()
    if (pinned.some(f => f.code === medal.code)) {
      wx.showToast({ title: '该勋章已在树上', icon: 'none' })
      return
    }
    if (pinned.length >= this.data.slotCap) {
      wx.showModal({
        title: `「${this.data.skinName}」的枝头挂满了`,
        content: `当前形态最多挂 ${this.data.slotCap} 颗果实。可以先点树上的果实取下，或提升等级长成下一形态，解锁更多果实位。`,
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
    if (this.data.treeExpanded) {
      // 记录挂树动画起点（拖拽松手位置），drawTree 完成 attach 后触发飞行动画
      this._pendingHang = { code: medal.code, name: medal.name, from: from || null }
      this.drawTree()
    } else {
      wx.showToast({ title: `「${medal.name}」已挂上成就树`, icon: 'none' })
    }
  },

  unpinFruit(code) {
    const scene = this._scene
    if (scene && scene.ready && this.data.treeExpanded) scene.unpinFruit(code)
    const pinned = this.data.pinnedFruits.filter(f => f.code !== code)
    this.savePinnedFruits(pinned)
    this.setData({ medals: this.markPinned(this.data.medals) })
    if (scene && scene.ready && this.data.treeExpanded) {
      // setFruits 会保留 leaving 状态的果实直到消散动画结束
      scene.setFruits(pinned)
    } else {
      this.drawTree()
    }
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
      dragY: touch.clientY,
      dragOverTree: false
    })
    try { wx.vibrateShort({ type: 'light' }) } catch (err) {}
    // 缓存树/画布区域坐标，供拖动中做落点高亮
    this._dragRects = null
    const queryRects = () => {
      this.createSelectorQuery()
        .select('#treeCanvas').boundingClientRect()
        .select('#treeSection').boundingClientRect()
        .exec(res => {
          if (this.data.draggingMedal && res) {
            this._dragRects = { canvas: res[0], section: res[1] }
          }
        })
    }
    if (!this.data.treeExpanded) {
      // 树收起时先展开，让用户看到拖拽目标
      this.setData({ treeExpanded: true })
      setTimeout(() => { this.drawTree(); queryRects() }, 420)
    } else {
      queryRects()
    }
  },

  // 触点是否落在成就树画布上（上方多留 60px，果实可挂到树冠高处）
  _isOverTree(x, y) {
    const r = this._dragRects
    if (!r || !r.canvas) return false
    return x >= r.canvas.left && x <= r.canvas.right &&
      y >= r.canvas.top - 60 && y <= r.canvas.bottom
  },

  onMedalDragMove(e) {
    if (!this.data.draggingMedal) return
    const touch = e.touches && e.touches[0]
    if (!touch) return
    const inside = this._isOverTree(touch.clientX, touch.clientY)
    if (inside !== this.data.dragOverTree) {
      this.setData({ dragX: touch.clientX, dragY: touch.clientY, dragOverTree: inside })
      if (this._scene && this._scene.ready) this._scene.setDropHint(inside)
    } else {
      this.setData({ dragX: touch.clientX, dragY: touch.clientY })
    }
  },

  onMedalDragEnd(e) {
    const medal = this.data.draggingMedal
    if (!medal) return
    const touch = (e.changedTouches && e.changedTouches[0]) || {}
    const x = touch.clientX
    const y = touch.clientY

    this.setData({ draggingMedal: null, dragOverTree: false })
    if (this._scene && this._scene.ready) this._scene.setDropHint(false)

    if (this._isOverTree(x, y)) {
      // 计算画布内坐标作为挂树动画起点
      const rc = this._dragRects.canvas
      const from = {
        x: Math.max(0, Math.min(rc.width, x - rc.left)),
        y: Math.max(0, Math.min(rc.height, y - rc.top))
      }
      this.pinMedal(medal, from)
    } else {
      wx.showToast({ title: '拖到成就树区域即可挂上', icon: 'none' })
    }
    this._dragRects = null
  },

  // ========== 星愿树（TreeScene 渲染，含挂树/取下动效） ==========
  toggleTree() {
    const treeExpanded = !this.data.treeExpanded
    this.setData({ treeExpanded })
    if (treeExpanded) {
      setTimeout(() => this.drawTree(), 60)
    } else if (this._scene) {
      this._scene.stop()
    }
  },

  // 初始化/刷新成就树：attach 一次后复用，后续仅同步果实数据
  drawTree() {
    if (!this.data.treeExpanded) return
    this.createSelectorQuery()
      .select('#treeCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) {
          // canvas 不可用时的兜底：挂树动画退化为即时提示
          if (this._pendingHang) {
            wx.showToast({ title: `「${this._pendingHang.name}」已挂上成就树`, icon: 'none' })
            this._pendingHang = null
          }
          return
        }
        const canvas = res[0].node
        const W = res[0].width
        const H = res[0].height
        let dpr = 2
        try { dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2 } catch (e) {}

        if (!this._scene) this._scene = new TreeScene()
        // canvas 尺寸/节点可能因登录态切换重建，每次 attach 新的上下文；
        // 场景状态（果实、粒子、相位）保存在 TreeScene 实例上，动画连续不受影响
        canvas.width = W * dpr
        canvas.height = H * dpr
        const ctx = canvas.getContext('2d')
        ctx.scale(dpr, dpr)
        this._scene.attach({ canvas, ctx, W, H })
        this._scene.setSkin(this._skin || DEFAULT_SKIN)
        this._scene.setFruits(this.data.pinnedFruits)
        this._scene.start()

        // 有待播放的挂树动画 → 光点飞入 + 落地粒子爆发
        if (this._pendingHang) {
          const ph = this._pendingHang
          this._pendingHang = null
          this._scene.hangFruit(ph.code, ph.from, () => {
            wx.showToast({ title: `「${ph.name}」已挂上成就树`, icon: 'none' })
          })
        }
      })
  },

  // 点击 canvas 上的果实 / 空槽位
  onTreeTap(e) {
    const scene = this._scene
    if (!scene || !scene.ready) return
    const { x, y } = e.detail
    const hit = scene.hitTest(x, y)
    if (!hit) return
    if (hit.empty) {
      wx.showToast({ title: '长按已解锁勋章拖到树上即可点亮', icon: 'none' })
      return
    }
    if (!hit.code) return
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
      // 弹窗打开期间暂停树上的动画循环：避免透过遮罩与海报产生重影，也省电
      if (this._scene) this._scene.stop()
    } catch (err) {
      console.error('[onShareTree] error:', err)
      this.setData({ shareLoading: false })
      wx.showToast({ title: '海报生成失败，请重试', icon: 'none' })
    }
  },

  // 渲染分享海报（离屏 canvas），返回 tempFilePath
  // 树场景复用 TreeScene.renderFrame 静态帧，与页面中的星愿树保持一致
  renderSharePoster() {
    return new Promise((resolve, reject) => {
      this.createSelectorQuery()
        .select('#shareCanvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (!res || !res[0] || !res[0].node) {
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

          // 背景：夜空渐变
          const bg = ctx.createLinearGradient(0, 0, 0, H)
          bg.addColorStop(0, '#070313')
          bg.addColorStop(0.55, '#150a33')
          bg.addColorStop(1, '#241145')
          ctx.fillStyle = bg
          ctx.fillRect(0, 0, W, H)

          // 标题
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          const tg = ctx.createLinearGradient(W / 2 - 70, 0, W / 2 + 70, 0)
          tg.addColorStop(0, '#c4b5fd')
          tg.addColorStop(1, '#f0abfc')
          ctx.font = '700 21px sans-serif'
          ctx.fillStyle = tg
          ctx.fillText('我的成就树', W / 2, 42)
          ctx.font = '11px sans-serif'
          ctx.fillStyle = 'rgba(255,255,255,0.45)'
          ctx.fillText(`「${this.data.skinName}」· ${this.data.pinnedFruits.length} 颗星愿果已挂上枝头`, W / 2, 66)

          // 树静态帧（与页面场景同一套绘制，含当前皮肤形态）
          const treeW = W * 0.84
          const treeH = treeW * 460 / 360
          const treeX = (W - treeW) / 2
          const treeY = 84
          ctx.save()
          ctx.translate(treeX, treeY)
          TreeScene.renderFrame(ctx, treeW, treeH, this.data.pinnedFruits, this._skin)
          ctx.restore()

          // 分隔线
          const statTop = treeY + treeH + 14
          ctx.strokeStyle = 'rgba(167,139,250,0.2)'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(36, statTop)
          ctx.lineTo(W - 36, statTop)
          ctx.stroke()

          // 三列数据
          const cols = [
            { label: '成就点', value: String(this.data.points), color: '#fbbf24' },
            { label: '部门排名', value: this.data.rankText, color: '#a78bfa' },
            { label: '完成率', value: `${this.data.completionRate || 0}%`, color: '#32d583' }
          ]
          const colW = (W - 72) / 3
          cols.forEach((col, i) => {
            const cx = 36 + colW * (i + 0.5)
            ctx.fillStyle = col.color
            ctx.font = '700 20px sans-serif'
            ctx.fillText(col.value, cx, statTop + 30)
            ctx.fillStyle = 'rgba(255,255,255,0.5)'
            ctx.font = '11px sans-serif'
            ctx.fillText(col.label, cx, statTop + 50)
          })

          // 底部 slogan
          ctx.fillStyle = 'rgba(255,255,255,0.4)'
          ctx.font = '11px sans-serif'
          ctx.fillText('来「我值一点」，一起种出属于你的成就树', W / 2, H - 12)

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
    // 关闭弹窗后恢复树的动画循环
    if (this.data.treeExpanded) this.drawTree()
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
   * 【性能优化】签到成功后手动失效相关缓存，保证下次切 Tab 拿到最新数据
   */
  handleSignIn() {
    const { expApi } = require('../../services/api')
    // 获取全局缓存实例（签到成功后要失效相关缓存）
    const cache = getApp().globalData.cache
    this.setData({ signingIn: true })
    expApi.signIn()
      .then(data => {
        // 由于 cloud.js 的处理，成功时直接返回 data，失败时 reject
        wx.showToast({
          title: '签到成功',
          icon: 'success',
          duration: 1500
        })
        // ===== 签到成功：失效相关缓存 =====
        cache.invalidate('exp:getSignInCalendar')  // 失效签到日历
        cache.invalidate('auth:getStats')           // 失效统计（签到天数/经验/等级可能更新）
        cache.invalidate('catalog:getProgress')     // 失效图鉴进度（可能解锁连续签到成就）
        cache.invalidate('medals:listMedals')       // 失效勋章列表（可能解锁新勋章）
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
