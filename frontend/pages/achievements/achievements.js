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

// 皮肤预览的示例果实：用真实勋章配置填满该皮肤全部槽位（直观展示布局与密度）
function buildPreviewFruits(skin) {
  const pool = STARTER_MEDALS.concat(MEDALS)
  const n = Math.min(skin.slots, MAX_FRUITS)
  const fruits = []
  for (let i = 0; i < n; i++) {
    const m = pool[i % pool.length]
    fruits.push({ code: `preview_${i}`, name: m.name, icon: m.icon, gradient: m.gradient })
  }
  return fruits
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
    skinStageIdx: 0,             // 当前皮肤阶段索引（0–7），用于标题 "N/8 阶段" 徽章
    nextStageText: '',
    canvasH: DEFAULT_SKIN.canvasH || 640,  // 树画布高度(rpx)，小形态皮肤用较矮画布
    treeInteractive: false,      // 成就树是否处于实时互动模式：false=静态快照，true=实时 canvas
    treeSnapshotPath: '',        // 成就树静态快照图片路径：用于滚动时与页面保持同层同步
    // 8 阶段皮肤轨道渲染数组（WXML 中 wx:for 循环使用；初始默认种子为当前态，其余未解锁）
    // 每项字段说明：
    //   name       - String  阶段中文名（种子 / 幼苗 / 小树 / 青树 / 繁花 / 金叶 / 星辉 / 万象）
    //   key        - String  皮肤 key（对应 tree-stage-badge--{key} 类，共享渐变配色）
    //   shortName  - String  阶段第一个汉字，用于当前阶段节点中心展示
    //   minLevel   - Number  进入本阶段的最低等级（来自 TREE_SKINS.minLevel / config/growth.js GROWTH_STAGES）
    //   levelLabel - String  展示在阶段名下的等级范围文案（Lv.X–Y / Lv.50+）
    //   state      - String  阶段状态：'done'（已达成，金色✓）/ 'current'（当前阶段，紫色发光+缩写字）/ 'locked'（未解锁，灰紫+锁）
    skinStages: [
      { name: '种子', key: 'seed',   shortName: '种', minLevel: 1,  levelLabel: 'Lv.1–4',   state: 'current' },
      { name: '幼苗', key: 'sapling',shortName: '幼', minLevel: 5,  levelLabel: 'Lv.5–9',   state: 'locked'  },
      { name: '小树', key: 'small',  shortName: '小', minLevel: 10, levelLabel: 'Lv.10–14', state: 'locked'  },
      { name: '青树', key: 'green',  shortName: '青', minLevel: 15, levelLabel: 'Lv.15–19', state: 'locked'  },
      { name: '繁花', key: 'bloom',  shortName: '繁', minLevel: 20, levelLabel: 'Lv.20–29', state: 'locked'  },
      { name: '金叶', key: 'gold',   shortName: '金', minLevel: 30, levelLabel: 'Lv.30–39', state: 'locked'  },
      { name: '星辉', key: 'star',   shortName: '星', minLevel: 40, levelLabel: 'Lv.40–49', state: 'locked'  },
      { name: '万象', key: 'cosmos', shortName: '万', minLevel: 50, levelLabel: 'Lv.50+',   state: 'locked'  }
    ],
    // 拖动状态
    draggingMedal: null,
    dragX: 0,
    dragY: 0,
    dragOverTree: false,
    // 皮肤预览模式（测试用，长按树标题进入）
    previewMode: false,
    previewIndex: 0,
    previewSkinName: '',
    previewMinLevel: 1,
    previewSlotsText: '',
    previewTagline: '',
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
    // 首次渲染后把树滚入视口（避开 tabBar 遮挡）
    this._wantTreeScroll = true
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
      let forceRefresh = false

      // 场景 A2：从每日签到页签到后回跳 → 签到会改变统计/图鉴/勋章，需强制刷新
      if (wx.getStorageSync('signinDirty')) {
        wx.removeStorageSync('signinDirty')
        cache.invalidate('exp:getSignInCalendar')
        cache.invalidate('exp:getExpInfo')
        cache.invalidate('auth:getStats')
        cache.invalidate('catalog:getProgress')
        cache.invalidate('medals:listMedals')
        forceRefresh = true
      }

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
      this.refreshData(forceRefresh)

      // 默认优先更新静态快照；只有当前已进入互动模式时，才继续重画实时树。
      if (this.data.treeExpanded && this.data.treeInteractive) this.drawTree()
      this.scheduleTreeSnapshot(40)
    }
  },

  onHide() {
    // 页面不可见时：停止动画 + 释放 ctx（避免 native 切后台时最后一帧变白）
    if (this._scene) this._scene.forceStop()
  },

  onPageScroll() {
    // 页面一发生滚动，就立刻退回静态树。
    // 这样成就树会和页面滚动保持同层同步，不再出现原生 canvas 的“慢半拍”拖影。
    if (!this.data.treeExpanded || !this.data.treeInteractive || this.data.draggingMedal || this.data.showShareModal) return
    this.deactivateInteractiveTree()
  },

  onUnload() {
    // 页面销毁时彻底释放场景（RAF 中断 + ctx 释放 + 引用清空）
    if (this._scene) {
      this._scene.forceStop()
      this._scene = null
    }
    clearTimeout(this._treeSnapshotTimer)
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

          // ============ 目标用户的成就树皮肤阶段展示 ============
          // 优先从 medalRes 中取目标用户等级；若未下发则默认 1（种子阶段）
          const otherLevel = (medalRes && (medalRes.level || (medalRes.user && medalRes.user.level))) || 1
          // 根据等级计算皮肤索引（0 = 种子 → 7 = 万象），与 TREE_SKINS 顺序一致
          const otherSkinIdx = getSkinIndexByLevel(otherLevel)
          const otherSkin = TREE_SKINS[otherSkinIdx]
          const otherNextSkin = TREE_SKINS[otherSkinIdx + 1]
          this._skin = otherSkin
          // 基础皮肤字段：tree-hero 区和皮肤徽章会用到
          update.level = otherLevel
          update.skinKey = otherSkin.key
          update.skinName = otherSkin.name
          update.slotCap = otherSkin.slots
          update.skinUnlimited = !!otherSkin.unlimited
          update.canvasH = otherSkin.canvasH || 640
          // 对方已成长至 / 已是最终形态（中性描述，不写"还差"等自身视角文案）
          update.nextStageText = otherNextSkin
            ? `对方已成长至「${otherSkin.name}」阶段 · 再 ${otherNextSkin.minLevel - otherLevel} 级进入「${otherNextSkin.name}」`
            : '对方已达最终形态 · 万象生辉'
          // 标题进度徽章（显示对方当前在第几阶段）
          update.skinStageIdx = otherSkinIdx
          // 8 阶段轨道渲染数组（三态逻辑与自身页面一致）
          update.skinStages = TREE_SKINS.map(function (s, i) {
            const next = TREE_SKINS[i + 1]
            const levelLabel = next
              ? 'Lv.' + s.minLevel + '–' + (next.minLevel - 1)
              : 'Lv.' + s.minLevel + '+'
            let state = 'locked'
            if (i < otherSkinIdx) state = 'done'
            else if (i === otherSkinIdx) state = 'current'
            return {
              name: s.name,
              key: s.key,
              shortName: s.name.charAt(0),
              minLevel: s.minLevel,
              levelLabel: levelLabel,
              state: state
            }
          })

          this.setData(update, () => {
            // 数据刷新后优先更新静态快照；若用户此刻已进入互动树，再同步重画实时树。
            if (this.data.treeExpanded && this.data.treeInteractive) this.drawTree()
            this.scheduleTreeSnapshot(40)
          })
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
            // 取用户当前等级，缺省按 1 级处理
            const level = stats.level || 1
            // 根据等级计算皮肤索引（0 = 种子 → 7 = 万象），与 TREE_SKINS 顺序完全对齐
            const skinIdx = getSkinIndexByLevel(level)
            const skin = TREE_SKINS[skinIdx]
            const nextSkin = TREE_SKINS[skinIdx + 1]
            this._skin = skin

            // ============ 基础皮肤字段：WXML tree-hero / hero 区使用 ============
            update.level = level
            update.skinKey = skin.key
            update.skinName = skin.name
            update.slotCap = skin.slots
            update.skinUnlimited = !!skin.unlimited
            update.canvasH = skin.canvasH || 640
            // 下阶段达成提示：若有 nextSkin，说明还差多少级；否则已是最终形态
            update.nextStageText = nextSkin
              ? `Lv.${nextSkin.minLevel} 长成「${nextSkin.name}」· ${nextSkin.unlimited ? '果实不限量' : `果实位 ${skin.slots}→${nextSkin.slots}`}`
              : '已是最终形态 · 万象生辉'

            // ============ 皮肤阶段卡专属字段：新增 skinStages / skinStageIdx ============
            // 当前阶段索引（0–7），用于标题右上角 "N/8 阶段" 徽章
            update.skinStageIdx = skinIdx
            // 遍历 8 个皮肤，逐个计算三态（done / current / locked）
            //   规则：索引 < skinIdx → 已达成；索引 == skinIdx → 当前阶段；索引 > skinIdx → 未解锁
            update.skinStages = TREE_SKINS.map(function (s, i) {
              // 等级范围文案：不是最后一阶 → Lv.X–(下一阶minLevel-1)；最后一阶 → Lv.X+
              const next = TREE_SKINS[i + 1]
              const levelLabel = next
                ? 'Lv.' + s.minLevel + '–' + (next.minLevel - 1)
                : 'Lv.' + s.minLevel + '+'
              // 阶段状态：按索引与当前阶段索引比较得出
              let state = 'locked'
              if (i < skinIdx) state = 'done'
              else if (i === skinIdx) state = 'current'
              return {
                name: s.name,                    // 阶段中文名（复用皮肤定义的 name）
                key: s.key,                      // 皮肤 key（与 tree-stage-badge 共用 class）
                shortName: s.name.charAt(0),     // 阶段第一个汉字（当前节点中心显示）
                minLevel: s.minLevel,            // 进入本阶的最低等级（保留给未来使用）
                levelLabel: levelLabel,          // 阶段名下展示的等级范围文案
                state: state                     // 三态：done / current / locked
              }
            })
          }

          // 勋章墙 + 实体奖牌（双通道 + 新手勋章前置）
          await this.loadMedals(stats, notesRes, update, medalStats)

          this.setData(update, () => {
            // 数据刷新后优先更新静态快照；若用户此刻已进入互动树，再同步重画实时树。
            if (this.data.treeExpanded && this.data.treeInteractive) this.drawTree()
            this.scheduleTreeSnapshot(40)
          })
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
    this.scheduleTreeSnapshot(40)
  },

  // ========== 成就树静态快照 / 互动树切换 ==========
  // 调度静态快照：把连续多次数据变化（如切皮肤、挂果实）压成一次离屏渲染，避免频繁生成临时图。
  scheduleTreeSnapshot(delay) {
    if (this.data.showShareModal || this.data.shareLoading) return
    clearTimeout(this._treeSnapshotTimer)
    this._treeSnapshotTimer = setTimeout(() => this.renderTreeSnapshot(), typeof delay === 'number' ? delay : 80)
  },

  // 渲染“静态树”图片：默认页面展示用它，滚动时完全跟随 WebView，不会出现原生 canvas 滞后。
  renderTreeSnapshot() {
    if (this._treeSnapshotBusy) return
    this._treeSnapshotBusy = true
    return new Promise((resolve, reject) => {
      this.createSelectorQuery()
        .select('#shareCanvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (!res || !res[0] || !res[0].node) {
            this._treeSnapshotBusy = false
            reject(new Error('snapshot canvas not found'))
            return
          }
          const canvas = res[0].node
          const ctx = canvas.getContext('2d')
          const W = 600
          const H = Math.max(340, this.data.canvasH || 640)
          let dpr = 2
          try { dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2 } catch (e) {}
          canvas.width = W * dpr
          canvas.height = H * dpr
          ctx.scale(dpr, dpr)

          // 背景使用和成就树卡片一致的深紫渐变，保证静态与互动视觉连贯。
          const bg = ctx.createLinearGradient(0, 0, 0, H)
          bg.addColorStop(0, '#0f0524')
          bg.addColorStop(0.55, '#1a0f2e')
          bg.addColorStop(1, '#1e1038')
          ctx.fillStyle = bg
          ctx.fillRect(0, 0, W, H)

          // 直接复用 TreeScene 的静态帧渲染逻辑，让静态树和实时树保持同一套造型。
          TreeScene.renderFrame(ctx, W, H, this._previewFruits || this.data.pinnedFruits, this._previewSkin || this._skin || DEFAULT_SKIN)

          wx.canvasToTempFilePath({
            canvas,
            success: (r) => {
              this._treeSnapshotBusy = false
              this.setData({ treeSnapshotPath: r.tempFilePath })
              resolve(r.tempFilePath)
            },
            fail: (err) => {
              this._treeSnapshotBusy = false
              reject(err)
            }
          })
        })
    }).catch(() => {})
  },

  // 进入实时互动树：只有在用户明确操作树区域时才唤醒原生 canvas。
  activateInteractiveTree(reason) {
    if (!this.data.treeExpanded) return
    if (this.data.treeInteractive) return
    this.setData({ treeInteractive: true }, () => {
      setTimeout(() => this.drawTree(), reason === 'drag' ? 80 : 30)
    })
  },

  // 退出实时互动树：回到静态快照展示，滚动时不会再出现原生层“慢半拍”。
  deactivateInteractiveTree() {
    if (!this.data.treeInteractive) return
    if (this._scene) this._scene.forceStop()
    this.setData({ treeInteractive: false })
    this.scheduleTreeSnapshot(0)
  },

  // 点击静态树时唤醒互动模式；再次点击果实等交互由实时 canvas 处理。
  onTreeSnapshotTap() {
    this.activateInteractiveTree('tap')
  },

  pinMedal(medal, from) {
    if (!medal || !medal.unlocked) return
    if (this.data.previewMode) {
      wx.showToast({ title: '预览模式中，退出后再挂树', icon: 'none' })
      return
    }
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
            // 满槽时只需要把树区域重新展开为静态态，方便用户查看当前枝头占用情况。
            this.setData({ treeExpanded: true }, () => {
              this.scheduleTreeSnapshot(0)
              setTimeout(() => this._scrollTreeIntoView(), 60)
            })
          }
        }
      })
      return
    }
    pinned.push({ code: medal.code, name: medal.name, icon: medal.icon, gradient: medal.gradient })
    this.savePinnedFruits(pinned)
    this.setData({ medals: this.markPinned(this.data.medals) })
    if (this.data.treeExpanded) {
      this.activateInteractiveTree('drag')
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
      this.scheduleTreeSnapshot(240)
    } else {
      // 当前不在互动态时，只需要更新静态快照，不要再把原生 canvas 拉起来。
      this.scheduleTreeSnapshot(40)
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
    if (this.data.previewMode) return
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
        // 拖拽命中与挂树飞行动画都必须基于真实 canvas 区域，
        // 不能拿带底部安全留白的 surface 外框来算，否则落点会整体偏低。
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
      this.setData({ treeExpanded: true, treeInteractive: true })
      setTimeout(() => { this.drawTree(); queryRects() }, 420)
    } else if (!this.data.treeInteractive) {
      this.activateInteractiveTree('drag')
      setTimeout(() => queryRects(), 100)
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
    this.setData({
      treeExpanded: treeExpanded,
      treeInteractive: treeExpanded ? this.data.treeInteractive : false,
      previewMode: treeExpanded ? this.data.previewMode : false
    })
    if (treeExpanded) {
      // 手动展开后把树滚入视口（避开 tabBar 遮挡）
      this._wantTreeScroll = true
      this.scheduleTreeSnapshot(0)
      setTimeout(() => this._scrollTreeIntoView(), 60)
    } else if (this._scene) {
      // 收起成就树 → 强制释放场景（避免 RAF 继续在 GPU 上跑导致最后帧白屏）
      this._pendingHang = null
      this._scene.forceStop()
    }
  },

  // 初始化/刷新成就树：attach 一次后复用，后续仅同步果实数据
  drawTree() {
    if (!this.data.treeExpanded || !this.data.treeInteractive) {
      return
    }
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
        // 皮肤：预览模式优先用预览皮肤 + 示例果实；否则用真实皮肤 + 真实挂树果实
        this._scene.setSkin(this._previewSkin || this._skin || DEFAULT_SKIN)
        this._scene.setFruits(this._previewFruits || this.data.pinnedFruits)
        this._scene.start()

        // 有待播放的挂树动画 → 光点飞入 + 落地粒子爆发
        if (this._pendingHang) {
          const ph = this._pendingHang
          this._pendingHang = null
          this._scene.hangFruit(ph.code, ph.from, () => {
            wx.showToast({ title: `「${ph.name}」已挂上成就树`, icon: 'none' })
          })
        }

        // 按需把树完整滚入视口（首次渲染/手动展开/进入预览时），避免画布底部被悬浮 tabBar 遮挡
        if (this._wantTreeScroll) {
          this._wantTreeScroll = false
          this._scrollTreeIntoView()
        }
      })
  },

  // 画布底部若被底部 tabBar 遮挡，则向下滚动至完全露出（一次性修正，不打断用户后续滚动）
  _scrollTreeIntoView() {
    this.createSelectorQuery()
      .select('.tree-canvas-surface').boundingClientRect()
      .selectViewport().scrollOffset()
      .exec(res => {
        const rect = res && res[0]
        const offset = res && res[1]
        if (!rect || !offset) return
        let winH = 0, safeBottom = 0
        try {
          const info = wx.getWindowInfo && wx.getWindowInfo()
          winH = (info && info.windowHeight) || 0
          safeBottom = info && info.safeArea ? Math.max(0, winH - info.safeArea.bottom) : 0
        } catch (e) {}
        if (!winH) return
        // tabBar 高 120rpx(≈60px) + 安全区；再留 10px 呼吸
        const clearY = winH - 60 - safeBottom - 10
        const overflow = rect.bottom - clearY
        if (overflow > 4) {
          wx.pageScrollTo({ scrollTop: offset.scrollTop + overflow, duration: 250 })
        }
      })
  },

  // 点击 canvas 上的果实 / 空槽位
  onTreeTap(e) {
    if (this.data.previewMode) {
      wx.showToast({ title: '皮肤预览模式 · 果实为示例数据', icon: 'none' })
      return
    }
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

  // ========== 皮肤预览（点 8 阶段轨道节点进入，全尺寸预览，不影响真实数据） ==========
  // 预览期间：树上渲染示例果实（填满该皮肤全部槽位，可直观看密度），写操作（挂/取/拖）被拦截
  onSkinStageTap(e) {
    if (this.data.isGuest) return
    const idx = Number(e.currentTarget.dataset.index)
    if (isNaN(idx) || !TREE_SKINS[idx]) return
    // 再点当前正在预览的节点 → 退出预览
    if (this.data.previewMode && this.data.previewIndex === idx) {
      this.exitSkinPreview()
      return
    }
    if (!this.data.previewMode) {
      const wasExpanded = this.data.treeExpanded
      if (!wasExpanded) this.setData({ treeExpanded: true })
      this._expandDelay = wasExpanded ? 0 : 350
      // 进入预览时把树滚入视口（皮肤切换本身不滚动，避免打断连续切换）
      this._wantTreeScroll = !wasExpanded
      this.setData({ previewMode: true })
      if (!wasExpanded) {
        setTimeout(() => {
          this._wantTreeScroll = false
          this._scrollTreeIntoView()
        }, 420)
      }
      wx.showToast({ title: '皮肤预览模式 · 再点一次退出', icon: 'none' })
    }
    this.showPreviewSkin(idx)
  },

  showPreviewSkin(index) {
    const len = TREE_SKINS.length
    const idx = ((index % len) + len) % len
    const skin = TREE_SKINS[idx]
    this._previewSkin = skin
    this._previewFruits = buildPreviewFruits(skin)
    const delay = this._expandDelay || 0
    this._expandDelay = 0
    this.setData({
      previewIndex: idx,
      previewSkinName: skin.name,
      previewMinLevel: skin.minLevel,
      previewSlotsText: skin.unlimited ? '果实不限量' : `${skin.slots} 果实位`,
      previewTagline: skin.tagline || '',
      canvasH: skin.canvasH || 640
    }, () => setTimeout(() => {
      // 预览模式默认仍保持静态态：这样切阶段时不会重新引入原生 canvas 的滚动滞后。
      // 只有用户随后点击树区域时，才会进入互动预览。
      if (this.data.treeInteractive) this.drawTree()
      else this.scheduleTreeSnapshot(0)
    }, delay))
  },

  onPreviewPrev() { this.showPreviewSkin(this.data.previewIndex - 1) },
  onPreviewNext() { this.showPreviewSkin(this.data.previewIndex + 1) },

  exitSkinPreview() {
    this._previewSkin = null
    this._previewFruits = null
    const realSkin = this._skin || DEFAULT_SKIN
    this.setData({ previewMode: false, canvasH: realSkin.canvasH || 640 }, () => {
      // 退出预览后优先回到静态态，和“默认静态树”方案保持一致。
      if (this.data.treeInteractive) this.deactivateInteractiveTree()
      else this.scheduleTreeSnapshot(0)
    })
    wx.showToast({ title: '已退出预览', icon: 'none' })
  },

  // ========== 成就树一键分享（离屏 canvas 绘制海报） ==========
  async onShareTree() {
    if (this.data.shareLoading) return
    if (!this.data.treeExpanded) {
      this.setData({ treeExpanded: true })
      await new Promise(r => setTimeout(r, 400))
      this.scheduleTreeSnapshot(0)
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

          // 标题（小值IP融合：主标题加入"小值陪你"陪伴感，与浮窗组件语气一致）
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          const tg = ctx.createLinearGradient(W / 2 - 90, 0, W / 2 + 90, 0)
          // 金紫渐变 + 小值腮红粉，品牌色三连：fde68a → c084fc → #ffb6d5
          tg.addColorStop(0, '#fde68a')
          tg.addColorStop(0.5, '#c084fc')
          tg.addColorStop(1, '#ffb6d5')
          ctx.font = '700 22px sans-serif'
          ctx.fillStyle = tg
          ctx.fillText('小值陪你种出的成就树', W / 2, 42)
          ctx.font = '11px sans-serif'
          ctx.fillStyle = 'rgba(255,255,255,0.45)'
          // 副标题：加入小值星愿果设定（呼应 tree-skins 种子阶段 tagline"愿力舱"）
          ctx.fillText(`「${this.data.previewMode ? this.data.previewSkinName : this.data.skinName}」形态 · 已挂上 ${(this._previewFruits || this.data.pinnedFruits).length} 颗星愿果 ✦`, W / 2, 66)

          // 树静态帧（与页面场景同一套绘制，含当前皮肤形态；预览模式下渲染预览皮肤）
          const treeW = W * 0.84
          const treeH = treeW * 460 / 360
          const treeX = (W - treeW) / 2
          const treeY = 84
          ctx.save()
          ctx.translate(treeX, treeY)
          TreeScene.renderFrame(ctx, treeW, treeH, this._previewFruits || this.data.pinnedFruits, this._previewSkin || this._skin)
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

          // 底部 slogan（小值IP融合：加入小值星愿陪伴的品牌签名）
          ctx.fillStyle = 'rgba(255,255,255,0.4)'
          ctx.font = '11px sans-serif'
          ctx.fillText('✦ 小值陪你在「我值一点」，一起种出属于你的星愿成就树', W / 2, H - 12)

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
    // 关闭弹窗后：如果用户原本就在互动态，恢复实时树；否则回到静态快照即可。
    if (!this.data.treeExpanded) return
    if (this.data.treeInteractive) this.drawTree()
    else this.scheduleTreeSnapshot(0)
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
    wx.navigateTo({ url: '/pkg-mine/shop/shop' })
  },

  goAchievementCatalog() {
    wx.navigateTo({ url: '/pkg-achv/achievement-catalog/achievement-catalog' })
  },

  onAchievementTap(e) {
    const { id } = e.detail.achievement
    wx.navigateTo({ url: `/pkg-achv/achievement-detail/achievement-detail?id=${id}` })
  },

  goRanking() {
    wx.navigateTo({ url: '/pkg-mine/ranking/ranking' })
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
   * 右上角绿色签到按钮：跳转到每日签到页（pkg-mine/signin）
   * 【变更】不再在本页直接调 expApi.signIn() 静默自动签到，
   * 改为进入完整签到页，让用户看到本周日历 / 连续奖励 / 历史记录后再主动签到。
   * 签到成功后签到页会写 signinDirty 标记，本页 onShow 读到即失效缓存并刷新。
   */
  handleSignIn() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pkg-mine/signin/signin' })
  }
})
