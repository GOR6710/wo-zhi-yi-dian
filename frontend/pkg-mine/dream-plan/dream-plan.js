// pkg-mine/dream-plan/dream-plan.js · 🗺️ 我的梦想规划图（V1.3）
// 对齐原型：我值一点-V1-latest-v32.html 的 dreamPlanModal
// 规则（2026-09-03 确认）：
//   1. 3 章 14 条模板来自 dream_plan_config 集合，运营热更新
//   2. 点亮梦想 = 生成一条自承诺梦想任务（免审批、不占配额），任务页以「🌈 梦想规划」展示
//   3. 点亮/达成不发积分/经验/成就，只做页面内仪式反馈（粒子 + 彩虹点亮 + 金色达成态）
//   4. 见证人会收到应用内消息通知
//   5. 变更次数 maxEdit=3，用尽即锁定
const { checkLogin, requireLogin } = require('../../utils/auth')
const { dreamPlanApi, expApi } = require('../../services/api')

// 七彩虹（点亮顺序循环取色）
const RAINBOW = ['#f43f5e', '#f97316', '#facc15', '#34d399', '#38bdf8', '#818cf8', '#c084fc']

// V1 原型分章色系（对齐 v32 dreamPlanModal DP_HUES）：章渐变横幅 / 卡片描边 / 浅底 / 图标圆
const DP_HUES = [
  { seal: '壹', h1: '#e11d48', h2: '#fb7185', soft: '#fff1f2' },
  { seal: '贰', h1: '#059669', h2: '#34d399', soft: '#ecfdf5' },
  { seal: '叁', h1: '#2563eb', h2: '#818cf8', soft: '#eff6ff' },
  { seal: '肆', h1: '#c2410c', h2: '#fb923c', soft: '#fff7ed' },
  { seal: '伍', h1: '#7c3aed', h2: '#c084fc', soft: '#f5f3ff' },
  { seal: '陆', h1: '#0e7490', h2: '#22d3ee', soft: '#ecfeff' }
]
// 历史归档章：灰系
const DP_ARCHIVED = { h1: '#64748b', h2: '#94a3b8', soft: '#f1f5f9' }

// 30 天足迹时间线：热力图 types key -> 事件
const TYPE_MAP = {
  sign_in:      { group: 'sign_in', icon: '📅', text: '签到' },
  task_create:  { group: 'task', icon: '✅', text: '发布任务' },
  task_claim:   { group: 'task', icon: '✅', text: '认领任务' },
  task_submit:  { group: 'task', icon: '✅', text: '提交任务' },
  checkin:      { group: 'task', icon: '📍', text: '定位打卡' },
  task_certify: { group: 'task', icon: '✅', text: '认证通过' },
  achievement:  { group: 'achievement', icon: '🏅', text: '成就解锁' },
  note:         { group: 'note', icon: '📝', text: '发布笔记' }
}

const FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'sign_in', label: '📅 签到' },
  { key: 'task', label: '✅ 任务' },
  { key: 'achievement', label: '🏅 成就' },
  { key: 'note', label: '📝 笔记' }
]

function todayCST() {
  const d = new Date(Date.now() + 8 * 3600 * 1000)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

// 章节取色：历史章灰系，其余按章节序号循环七彩虹（与 V1 原型 DP_HUES[ci % len] 一致）
function hueForCat(cat, ci) {
  if (!cat || cat.key === 'archived' || cat.seal === '旧') return DP_ARCHIVED
  const h = DP_HUES[ci % DP_HUES.length]
  return { h1: h.h1, h2: h.h2, soft: h.soft }
}

function fmtYMD(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// 已点亮梦想：换算一年期限的展示（截止日期 + 剩余天数），老数据无 deadline 则留空
function deadlineMeta(iso) {
  if (!iso) return { deadlineText: '', remainDays: '', remainExpired: false }
  const d = new Date(iso)
  if (isNaN(d.getTime())) return { deadlineText: '', remainDays: '', remainExpired: false }
  const diffDays = Math.ceil((d.getTime() - Date.now()) / 86400000)
  let remainDays = ''
  let remainExpired = false
  if (diffDays < 0) { remainDays = '已到期'; remainExpired = true }
  else if (diffDays === 0) remainDays = '今天到期'
  else remainDays = `剩 ${diffDays} 天`
  return { deadlineText: fmtYMD(d), remainDays, remainExpired }
}

Page({
  data: {
    loading: true,
    categories: [],
    dots: [],
    stats: { total: 14, lit: 0, completed: 0, percent: 0 },
    editLeft: 3,
    editCount: 0,
    maxEdit: 3,
    locked: false,
    signature: '',
    signatureDate: '',
    witnesses: [],
    // 规划契约状态：draft（草稿，自由编辑）| active（已保存，有效期一年，3 次变更）| expired（到期可续约）
    planStatus: 'draft',
    expired: false,
    validUntilText: '',
    // 点亮动画：刚点亮的条目 id（用于加一次弹跳 class）+ 印章落下
    justClaimedId: '',
    stampId: '',
    // 点亮粒子飞散
    particles: [],
    // 达成庆祝浮层
    showCelebrate: false,
    celebrateText: '',
    // 编辑梦想弹层
    showEditor: false,
    editingItemId: '',
    editingItemName: '',
    editContent: '',
    editorWarn: '',
    editorBtnText: '保存到草稿',
    // 见证人弹层
    showWitness: false,
    witnessKeyword: '',
    witnessTeam: [],
    witnessPlatform: [],
    witnessChecked: [],
    // 30 天足迹时间线（旧版功能保留在页面底部）
    filters: FILTERS,
    filter: 'all',
    timeline: []
  },

  onLoad() {
    if (!checkLogin({ redirect: true })) return
    this.loadPlan()
    this.loadTimeline()
  },

  onShow() {
    if (!checkLogin()) return
    this.loadPlan()
  },

  onPullDownRefresh() {
    this.loadPlan().then(() => wx.stopPullDownRefresh())
  },

  // ==================== 数据加载 ====================
  async loadPlan() {
    try {
      const data = await dreamPlanApi.getPlan()
      const stats = data.stats || { total: 14, lit: 0, completed: 0, percent: 0 }
      const categories = (data.categories || []).map((c, ci) => {
        const hue = hueForCat(c, ci)
        const items = (c.items || []).map((it, idx) => {
          const dl = it.status === 'lit' ? deadlineMeta(it.deadline) : { deadlineText: '', remainDays: '', remainExpired: false }
          return Object.assign({}, it, {
            no: String(idx + 1).padStart(2, '0'),
            isLit: it.status !== 'idle',
            isDone: it.status === 'completed',
            deadlineText: dl.deadlineText,
            remainDays: dl.remainDays,
            remainExpired: dl.remainExpired
          })
        })
        return {
          key: c.key,
          name: c.name,
          icon: c.icon,
          seal: c.seal,
          color: c.color,
          bg: c.bg,
          h1: hue.h1,
          h2: hue.h2,
          soft: hue.soft,
          items,
          litCount: items.filter(i => i.isLit).length,
          doneCount: items.filter(i => i.isDone).length,
          total: items.length
        }
      })

      // 彩虹圆点：已达成的排前面（金色），其后是已点亮（彩虹色），其余灰
      const total = stats.total || 14
      const doneCount = stats.completed || 0
      const litCount = stats.lit || 0
      const dots = []
      for (let i = 0; i < total; i++) {
        dots.push({
          id: i,
          done: i < doneCount,
          lit: i < doneCount + litCount,
          color: RAINBOW[i % RAINBOW.length]
        })
      }

      const planStatus = data.planStatus || 'draft'
      const validUntilText = data.validUntil ? fmtYMD(new Date(data.validUntil)) : ''

      this.setData({
        categories,
        dots,
        stats,
        editLeft: data.editLeft,
        editCount: data.editCount,
        maxEdit: data.maxEdit,
        locked: !!data.locked,
        planStatus,
        expired: !!data.expired,
        validUntilText,
        signature: data.signature || '',
        signatureDate: data.signatureDate || '',
        witnesses: data.witnesses || [],
        loading: false
      })
    } catch (err) {
      console.error('[dream-plan] loadPlan error:', err)
      this.setData({ loading: false })
      wx.showToast({ title: err.message || '加载失败', icon: 'none' })
    }
  },

  // ==================== 点亮梦想 ====================
  async onClaim(e) {
    if (!requireLogin()) return
    const { itemId } = e.currentTarget.dataset
    if (!itemId) return
    if (this.data.locked) {
      // 锁定只影响「变更」，不影响点亮，这里保留判断仅为未来扩展
    }

    wx.showModal({
      title: '点亮这道彩虹',
      content: '点亮后会为你生成一条「梦想规划」任务，去完成它吧！',
      confirmText: '点亮领取',
      confirmColor: '#7c3aed',
      success: async (res) => {
        if (!res.confirm) return
        wx.showLoading({ title: '点亮中...', mask: true })
        try {
          const result = await dreamPlanApi.claimItem(itemId)
          wx.hideLoading()
          wx.vibrateShort && wx.vibrateShort({ type: 'light' })
          // 特效：按钮处迸发彩虹粒子 + 卡片弹跳 + 印章落下（对齐 V1 原型 v32）
          this.burstFromButton(itemId)
          this.setData({ justClaimedId: itemId, stampId: itemId })
          setTimeout(() => this.setData({ justClaimedId: '' }), 900)
          await this.loadPlan()
          setTimeout(() => this.setData({ stampId: '' }), 1400)
          wx.showToast({ title: '梦想已点亮 ✨', icon: 'none', duration: 1600 })
          if (result && result.data && result.data.taskId) {
            // 不自动跳转，让用户在规划图继续点亮其它梦想
          }
        } catch (err) {
          wx.hideLoading()
          wx.showToast({ title: err.message || '点亮失败', icon: 'none' })
        }
      }
    })
  },

  // ==================== 保存我的彩虹之约（一年有效期，3 次变更）====================
  onSavePlan() {
    if (!requireLogin()) return
    const isDraft = this.data.planStatus !== 'active' || this.data.expired
    const isDraftMsg = this.data.planStatus === 'active' && this.data.expired
    const content = isDraftMsg
      ? '规划已到期。重新保存后有效期重新计算一年、修改次数重置为 3 次，已达成与已点亮数据全部保留。确认续约？'
      : '保存后：本规划生效期为一年；期间内容编辑、签署与见证人变更合计仅允许修改 3 次。点亮领取与标记达成不受影响。确认保存？'
    wx.showModal({
      title: isDraftMsg ? '续约一年' : '保存我的彩虹之约',
      content,
      confirmText: isDraftMsg ? '确认续约' : '确认保存',
      confirmColor: '#7c3aed',
      cancelColor: '#9ca3af',
      success: async (res) => {
        if (!res.confirm) return
        wx.showLoading({ title: '保存中...', mask: true })
        try {
          await dreamPlanApi.savePlan()
          wx.hideLoading()
          await this.loadPlan()
          wx.showToast({
            title: this.data.validUntilText ? `已保存，有效期至 ${this.data.validUntilText}` : '已保存',
            icon: 'none',
            duration: 2200
          })
        } catch (err) {
          wx.hideLoading()
          wx.showToast({ title: err.message || '保存失败', icon: 'none' })
        }
      }
    })
  },

  // ==================== 点亮特效（对齐 V1 原型） ====================
  burstFromButton(itemId) {
    const query = wx.createSelectorQuery().in(this)
    query.select('#dpClaim_' + itemId).boundingClientRect((rect) => {
      if (!rect || !rect.width) {
        wx.getSystemInfo({
          success: (info) => this.burstParticles(info.windowWidth / 2, info.windowHeight * 0.4)
        })
        return
      }
      this.burstParticles(rect.left + rect.width / 2, rect.top + rect.height / 2)
    }).exec()
  },

  burstParticles(cx, cy) {
    const list = []
    for (let i = 0; i < 12; i++) {
      const star = i % 3 === 0
      const color = RAINBOW[i % RAINBOW.length]
      const ang = (Math.PI * 2 * i) / 12 + (Math.random() - 0.5) * 0.4
      const dist = 46 + Math.random() * 62
      list.push({
        id: `p${Date.now()}_${i}`,
        left: cx,
        top: cy,
        color: star ? RAINBOW[(i + 3) % RAINBOW.length] : color,
        star,
        dx: Math.cos(ang) * dist,
        dy: Math.sin(ang) * dist - 22
      })
    }
    this.setData({ particles: list })
    setTimeout(() => this.setData({ particles: [] }), 800)
  },

  // ==================== 标记达成 ====================
  async onComplete(e) {
    if (!requireLogin()) return
    const { itemId, name } = e.currentTarget.dataset
    if (!itemId) return

    wx.showModal({
      title: '标记达成',
      content: `确认「${name || '这道梦想'}」已经达成了吗？达成后会点亮一道彩虹，并通知你的见证人。`,
      confirmText: '确认达成',
      confirmColor: '#f59e0b',
      success: async (res) => {
        if (!res.confirm) return
        wx.showLoading({ title: '点亮彩虹...', mask: true })
        try {
          const result = await dreamPlanApi.completeItem(itemId)
          wx.hideLoading()
          wx.vibrateShort && wx.vibrateShort({ type: 'medium' })
          await this.loadPlan()
          const completed = (result && result.data && result.data.stats && result.data.stats.completed) || this.data.stats.completed || 1
          this.showCelebrate(`🎉 第 ${completed} 道彩虹点亮了！`)
        } catch (err) {
          wx.hideLoading()
          wx.showToast({ title: err.message || '操作失败', icon: 'none' })
        }
      }
    })
  },

  showCelebrate(text) {
    this.setData({ showCelebrate: true, celebrateText: text })
    setTimeout(() => this.setData({ showCelebrate: false }), 2200)
  },

  // ==================== 编辑梦想（消耗 1 次变更）====================
  onEdit(e) {
    if (!requireLogin()) return
    const { itemId } = e.currentTarget.dataset
    if (this.data.locked) {
      wx.showToast({ title: '变更次数已用尽，规划图已锁定', icon: 'none' })
      return
    }
    let target = null
    let targetName = ''
    this.data.categories.forEach(c => {
      const it = (c.items || []).find(x => x.id === itemId)
      if (it) { target = it; targetName = `${c.name} · ${it.name}` }
    })
    if (!target) return
    // 弹层提示语随状态切换：active 消耗 1 次变更；draft 保存不扣次数
    const active = this.data.planStatus === 'active' && !this.data.expired
    const editorWarn = active
      ? `本次修改将消耗 1 次变更次数（剩余 ${(this.data.editLeft || 0) - 1} 次，内容与签署共用）`
      : '当前为草稿：保存到草稿不消耗变更次数；正式生效请点顶部「💾 保存规划」'
    const editorBtnText = active ? '保存（消耗 1 次）' : '保存到草稿'
    this.setData({
      showEditor: true,
      editingItemId: itemId,
      editingItemName: targetName,
      editContent: target.content || '',
      editorWarn,
      editorBtnText
    })
  },

  onEditorInput(e) {
    this.setData({ editContent: e.detail.value })
    return e.detail.value
  },

  onCloseEditor() {
    this.setData({ showEditor: false })
  },

  async onSaveEdit() {
    const content = (this.data.editContent || '').trim()
    if (!content) {
      wx.showToast({ title: '请写下你的梦想', icon: 'none' })
      return
    }
    wx.showLoading({ title: '保存中...', mask: true })
    try {
      const res = await dreamPlanApi.updateItem(this.data.editingItemId, content)
      wx.hideLoading()
      this.setData({ showEditor: false })
      await this.loadPlan()
      wx.showToast({ title: res.message || '已保存', icon: 'none', duration: 1800 })
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: err.message || '保存失败', icon: 'none' })
    }
  },

  // ==================== 签署承诺 ====================
  onSignatureInput(e) {
    this.setData({ signature: e.detail.value })
    return e.detail.value
  },

  async onSaveSignature() {
    if (!requireLogin()) return
    if (this.data.locked) {
      wx.showToast({ title: '变更次数已用尽，规划图已锁定', icon: 'none' })
      return
    }
    const signature = (this.data.signature || '').trim()
    if (!signature) {
      wx.showToast({ title: '请先写下你的签名', icon: 'none' })
      return
    }
    wx.showLoading({ title: '签署中...', mask: true })
    try {
      const res = await dreamPlanApi.updateSignature({
        signature,
        signatureDate: this.data.signatureDate || todayCST(),
        witnesses: this.data.witnesses
      })
      wx.hideLoading()
      await this.loadPlan()
      wx.showToast({ title: res.message || '已签署', icon: 'none', duration: 2000 })
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: err.message || '签署失败', icon: 'none' })
    }
  },

  // ==================== 见证人 ====================
  async onAddWitness() {
    if (!requireLogin()) return
    this.setData({ showWitness: true, witnessKeyword: '', witnessChecked: (this.data.witnesses || []).map(w => w.id) })
    this.searchWitness('')
  },

  onWitnessSearchInput(e) {
    this.setData({ witnessKeyword: e.detail.value })
    return e.detail.value
  },

  async onWitnessSearch() {
    this.searchWitness(this.data.witnessKeyword)
  },

  async searchWitness(keyword) {
    try {
      const res = await dreamPlanApi.searchWitness(keyword || '')
      const checked = this.data.witnessChecked || []
      const mark = (u) => ({ ...u, checked: checked.indexOf(u.id) > -1 })
      this.setData({
        witnessTeam: (res.team || []).map(mark),
        witnessPlatform: (res.platform || []).map(mark)
      })
    } catch (err) {
      console.error('[dream-plan] searchWitness error:', err)
      this.setData({ witnessTeam: [], witnessPlatform: [] })
    }
  },

  onToggleWitness(e) {
    const { id } = e.currentTarget.dataset
    const checked = (this.data.witnessChecked || []).slice()
    const idx = checked.indexOf(id)
    if (idx > -1) checked.splice(idx, 1)
    else {
      if (checked.length >= 10) {
        wx.showToast({ title: '最多 10 位见证人', icon: 'none' })
        return
      }
      checked.push(id)
    }
    const mark = (list) => (list || []).map(u => ({ ...u, checked: checked.indexOf(u.id) > -1 }))
    this.setData({
      witnessChecked: checked,
      witnessTeam: mark(this.data.witnessTeam),
      witnessPlatform: mark(this.data.witnessPlatform)
    })
  },

  onConfirmWitness() {
    const checked = this.data.witnessChecked || []
    const pool = (this.data.witnessTeam || []).concat(this.data.witnessPlatform || [])
    const picked = []
    checked.forEach(id => {
      const u = pool.find(x => x.id === id)
      if (u) picked.push({ id: u.id, name: u.name, avatar: u.avatar, dept: u.dept, type: u.type })
    })
    this.setData({ witnesses: picked, showWitness: false })
  },

  onCloseWitness() {
    this.setData({ showWitness: false })
  },

  onRemoveWitness(e) {
    const { id } = e.currentTarget.dataset
    const witnesses = (this.data.witnesses || []).filter(w => w.id !== id)
    this.setData({ witnesses })
  },

  // ==================== 导航 ====================
  onGoBack() {
    const pages = getCurrentPages()
    if (pages.length > 1) wx.navigateBack()
    else wx.switchTab({ url: '/pages/profile/profile' })
  },

  goTaskDetail(e) {
    const { taskId } = e.currentTarget.dataset
    if (!taskId) return
    wx.navigateTo({ url: `/pkg-task/task-detail/task-detail?id=${taskId}` })
  },

  goTaskSquare() {
    wx.switchTab({ url: '/pages/task-square/task-square' })
  },

  goSignin() {
    if (!requireLogin()) return
    wx.navigateTo({ url: '/pkg-mine/signin/signin' })
  },

  // ==================== 30 天足迹时间线（旧版保留）====================
  async loadTimeline() {
    const localLog = this.getLocalSigninLog()
    const heatDays = {}
    try {
      const res = await expApi.getHeatmap(new Date().getFullYear())
      const days = (res && (res.days || res.heatmap)) || []
      for (const d of days) heatDays[d.date] = d
    } catch (err) {
      console.error('[dream-plan] getHeatmap error', err)
    }
    this.setData({ timeline: this.buildTimeline(heatDays, localLog) })
  },

  getLocalSigninLog() {
    try { return new Set(wx.getStorageSync('signinLog') || []) } catch (e) { return new Set() }
  },

  buildTimeline(heatDays, localLog) {
    const result = []
    const today = new Date()
    const fmt = (d) => {
      const y = d.getFullYear()
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      return `${y}-${m}-${day}`
    }
    const WD = ['日', '一', '二', '三', '四', '五', '六']
    const filter = this.data.filter

    for (let i = 29; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(today.getDate() - i)
      const dateStr = fmt(d)

      const events = []
      const hd = heatDays[dateStr]
      if (hd && hd.types) {
        for (const k of Object.keys(hd.types)) {
          const m = TYPE_MAP[k]
          if (m) events.push({ type: m.group, icon: m.icon, text: m.text, count: hd.types[k] || 1 })
        }
      }
      if (!events.some(e => e.type === 'sign_in') && localLog.has(dateStr)) {
        events.push({ type: 'sign_in', icon: '📅', text: '签到', count: 1 })
      }
      if (events.length === 0) continue

      const filtered = filter === 'all' ? events : events.filter(e => e.type === filter)
      if (filtered.length === 0) continue

      result.push({
        date: dateStr,
        day: d.getDate(),
        monthLabel: (d.getMonth() + 1) + '月',
        weekday: WD[d.getDay()],
        events: filtered,
        topType: filtered[0].type
      })
    }
    return result
  },

  onFilter(e) {
    const key = e.currentTarget.dataset.key
    if (key === this.data.filter) return
    this.setData({ filter: key })
    this.loadTimeline()
  },

  noop() {}
})
