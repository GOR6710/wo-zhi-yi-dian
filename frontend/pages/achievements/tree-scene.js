// pages/achievements/tree-scene.js · 「星愿树」canvas 场景渲染器
// 夜空星幕 + 成长皮肤树（八阶段）+ 星愿果 + 挂树/取下动效 + 粒子系统
// 纯渲染与动画，不涉及业务数据；页面通过 setSkin / setFruits / hangFruit / unpinFruit 驱动
//
// 皮肤特效阶梯（tree-skins.js 定义）：
//   种子=基础微光 → 幼苗=季节色 → 小树=蝴蝶 → 青树=飘落粒子
//   → 繁花=花簇+更多蝴蝶 → 金叶=金边+金尘 → 星辉=星轨 → 万象=传说光环+星云

const { buildTreeGeometry, getSeason, SEASON_TINTS, DEFAULT_SKIN } = require('./tree-skins')

// 设计稿坐标系（所有布局基于 360×460，运行时等比缩放居中）
const BASE_W = 360
const BASE_H = 460
// 场景底部安全边距（设计坐标）：树根/地面光晕抬离画布底边，
// 避免画布底边与底部悬浮 tabBar 相邻时光晕透过去产生「重叠冲突」。
// 原 30 → 提升至 60：让地面、浮动果实、标签名牌整体上抬约 30px，
// 进一步保证最低处的果名/光晕不可能贴近 canvas 元素底边（配合 ctx.clip 双保险）。
const BASE_PAD_BOTTOM = 60

const MAX_PARTICLES = 80

// 果实配色：跟随勋章自身的 gradient（tier），挂树后保持勋章原本的颜色
// stops: [高光, 亮, 主色, 暗边]；glow 为光晕/粒子的 rgb 通道
const FRUIT_THEMES = {
  gold:   { stops: ['#fff7d6', '#fcd34d', '#f59e0b', '#b45309'], glow: '252,211,77' },
  orange: { stops: ['#ffedd5', '#fdba74', '#f97316', '#9a3412'], glow: '251,146,60' },
  gray:   { stops: ['#f8fafc', '#e2e8f0', '#94a3b8', '#64748b'], glow: '226,232,240' },
  blue:   { stops: ['#dbeafe', '#93c5fd', '#3b82f6', '#1e3a8a'], glow: '147,197,253' },
  green:  { stops: ['#d1fae5', '#6ee7b7', '#10b981', '#065f46'], glow: '110,231,183' },
  purple: { stops: ['#ede9fe', '#c4b5fd', '#8b5cf6', '#5b21b6'], glow: '196,181,253' },
  red:    { stops: ['#fee2e2', '#fca5a5', '#ef4444', '#991b1b'], glow: '252,165,165' },
  pink:   { stops: ['#fce7f3', '#f9a8d4', '#ec4899', '#9d174d'], glow: '249,168,212' }
}
const DEFAULT_FRUIT_THEME = FRUIT_THEMES.gold

function fruitTheme(gradient) {
  return FRUIT_THEMES[gradient] || DEFAULT_FRUIT_THEME
}

// ---------- 工具函数 ----------
// 确定性伪随机（星空布局每次渲染一致）
function seededRandom(seed) {
  let s = seed
  return () => {
    s = (s * 9301 + 49297) % 233280
    return s / 233280
  }
}

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3) }
function easeInOutQuad(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2 }

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// 四芒星
function star4Path(ctx, r) {
  ctx.beginPath()
  ctx.moveTo(0, -r)
  ctx.lineTo(r * 0.26, -r * 0.26)
  ctx.lineTo(r, 0)
  ctx.lineTo(r * 0.26, r * 0.26)
  ctx.lineTo(0, r)
  ctx.lineTo(-r * 0.26, r * 0.26)
  ctx.lineTo(-r, 0)
  ctx.lineTo(-r * 0.26, -r * 0.26)
  ctx.closePath()
}

// 多尖角星芒：用于高阶果实的日冕/超新星/中心徽印。
function burstPath(ctx, outerR, innerR, points) {
  const count = Math.max(4, points || 8)
  ctx.beginPath()
  for (let i = 0; i < count * 2; i++) {
    const radius = i % 2 === 0 ? outerR : innerR
    const angle = -Math.PI / 2 + i * Math.PI / count
    const x = Math.cos(angle) * radius
    const y = Math.sin(angle) * radius
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
}

// 【小值IP专属】圆钝四角星路径：严格对齐 xiaozhi-ip-3d-spec.md §2.1
//   "主体为一颗圆润的星形/四角星团，四角短而圆钝，没有尖锐棱角"
//   "身高≈1.2倍身宽"——这里为了果实壳/守护灵的通用性，做成近似正方形路径，
//   调用方通过 ctx.scale(0.9, 1.1) 或类似方式微调高宽比。
//   与 star4Path 的核心区别：star4Path 是尖锐过渡型四角星，此函数使用 cubicCurveTo
//   把四个"尖角"全部做成圆钝凸起，整体更像一个"四角胖团子"。
function xiaozhiStar4Path(ctx, r) {
  const R = r                              // 四角外顶点半径（星尖）
  const body = r * 0.72                    // 身体宽度（星尖之间的圆弧半径）
  const cpIn = r * 0.46                    // 内控制点：保证角根圆润不凹陷
  const cpOut = r * 0.96                   // 外控制点：保证星尖短而圆钝
  ctx.beginPath()
  // 按「上尖→右尖→下尖→左尖」顺时针，每个尖由两段 cubicBezier 合成圆润凸起。
  // 起点：上尖左侧身体圆弧上的切点（≈ 11点钟方向）。
  ctx.moveTo(-body * 0.36, -body * 0.94)
  // 上尖（-Y 方向）：从左上切 → 顶点 → 右上切
  ctx.bezierCurveTo(-cpIn * 0.52, -cpOut, cpIn * 0.52, -cpOut, body * 0.36, -body * 0.94)
  // 右肩过渡（右上 → 右尖左侧）
  ctx.bezierCurveTo(body * 0.72, -body * 0.78, body * 0.86, -body * 0.5, body * 0.94, -body * 0.36)
  // 右尖（+X 方向）
  ctx.bezierCurveTo(cpOut, -cpIn * 0.52, cpOut, cpIn * 0.52, body * 0.94, body * 0.36)
  // 右下肩过渡
  ctx.bezierCurveTo(body * 0.86, body * 0.5, body * 0.72, body * 0.78, body * 0.36, body * 0.94)
  // 下尖（+Y 方向）
  ctx.bezierCurveTo(cpIn * 0.52, cpOut, -cpIn * 0.52, cpOut, -body * 0.36, body * 0.94)
  // 左下肩过渡
  ctx.bezierCurveTo(-body * 0.72, body * 0.78, -body * 0.86, body * 0.5, -body * 0.94, body * 0.36)
  // 左尖（-X 方向）
  ctx.bezierCurveTo(-cpOut, cpIn * 0.52, -cpOut, -cpIn * 0.52, -body * 0.94, -body * 0.36)
  // 左上肩过渡 → 回到起点闭合
  ctx.bezierCurveTo(-body * 0.86, -body * 0.5, -body * 0.72, -body * 0.78, -body * 0.36, -body * 0.94)
  ctx.closePath()
}

// 颜色透明度助手：统一把十六进制色或 rgb 通道转成 rgba，避免直接拼 8 位 hex 带来的兼容性问题。
function withAlpha(color, alpha) {
  if (!color) return `rgba(255,255,255,${alpha})`
  if (color[0] === '#') {
    let hex = color.slice(1)
    if (hex.length === 3) hex = hex.split('').map(ch => ch + ch).join('')
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    return `rgba(${r},${g},${b},${alpha})`
  }
  if (color.indexOf(',') > -1) return `rgba(${color},${alpha})`
  return color
}

// 设计坐标 → 画布坐标 的映射（含顶部裁剪 + 底部安全边距，整体居中）
function computeGeom(W, H, cropTop) {
  // cropTop：裁剪场景顶部无内容的天空（设计px），小形态皮肤用较矮画布展示主体
  // BASE_PAD_BOTTOM：地面抬离画布底边的安全距离，避免光晕贴边
  const ct = cropTop || 0
  const scale = Math.min(W / BASE_W, H / (BASE_H - ct + BASE_PAD_BOTTOM))
  const offsetX = (W - BASE_W * scale) / 2
  const offsetY = Math.max(0, (H - (BASE_H - ct + BASE_PAD_BOTTOM) * scale) / 2)
  return {
    scale,
    X: v => offsetX + v * scale,
    Y: v => offsetY + (v - ct) * scale,
    S: v => v * scale
  }
}

class TreeScene {
  constructor() {
    this.canvas = null
    this.ctx = null
    this.geom = null
    this.W = 0
    this.H = 0
    this.skin = null          // 当前皮肤（tree-skins.js）
    this.layout = null        // 由皮肤参数生成的树几何
    this._layoutSlots = 0     // 当前布局的槽位数（果实数超出皮肤槽位时会重建）
    this.fruits = []          // {code,name,icon,gradient,slot,state:'idle'|'arriving'|'leaving',phase,leaveT}
    this.particles = []
    this.ripples = []
    this.petals = []          // 飘落粒子（青树+）
    this.butterflies = []     // 蝴蝶（小树+）
    this.blossoms = []        // 花簇（繁花+）
    this.crownPulse = 0       // 树冠光晕脉冲（挂树落地时触发）
    this.sway = 0             // 整树摆动角（弹簧阻尼）
    this.swayVel = 0
    this.dropHint = false     // 拖拽勋章悬停在树上时高亮空槽
    this.hangAnim = null      // 挂树飞行动画
    this.shooting = null      // 流星
    this.nextShootAt = 7
    this.t = 0
    this.lastTs = 0
    this.running = false
    this._staticMode = false
    this._rafId = null
    this._cancelRaf = null
    this._petalTimer = 0
    this._season = getSeason()
    this._initField()
  }

  get ready() { return !!(this.ctx && this.geom) }

  attach({ canvas, ctx, W, H }) {
    this.canvas = canvas
    this.ctx = ctx
    this.W = W
    this.H = H
    this.geom = computeGeom(W, H, this.cropTop)
  }

  // 预生成星点与萤火虫（位置固定，仅亮度/相位随时间变化）
  _initField() {
    const rand = seededRandom(20260819)
    this.stars = []
    for (let i = 0; i < 42; i++) {
      const p = rand()
      this.stars.push({
        x: rand() * BASE_W,
        y: rand() * BASE_H * 0.62,
        r: 0.6 + rand() * 1.4,
        phase: rand() * Math.PI * 2,
        speed: 0.5 + rand() * 1.3,
        color: p > 0.78 ? '#c4b5fd' : (p > 0.42 ? '#fde68a' : '#ffffff')
      })
    }
    this.fireflies = []
    const fireflyCount = this._fx().goldDust ? 22 : 14
    for (let i = 0; i < fireflyCount; i++) {
      this.fireflies.push({
        x: 30 + rand() * 300,
        y: 130 + rand() * 290,
        r: 1 + rand() * 1.5,
        phase: rand() * Math.PI * 2,
        speed: 0.35 + rand() * 0.5,
        drift: 12 + rand() * 20,
        // 金叶/万象皮肤追加金色浮尘
        color: i >= 14 ? '#fcd34d' : ['#fcd34d', '#a78bfa', '#67e8f9'][i % 3]
      })
    }
  }

  _fx() {
    return (this.skin && this.skin.effects) || {}
  }

  // 当前皮肤的专属配色；没有定义时回退到基础紫金夜景。
  _palette() {
    return (this.skin && this.skin.tree && this.skin.tree.palette) || {
      glow: '139,92,246',
      inner: '#ddd6fe',
      mid: '#8b5cf6',
      outer: '#3b0764',
      accent: '#fde68a',
      trunkLight: '#6b4423',
      trunkDark: '#2c1a0c'
    }
  }

  // 切换皮肤：重建树几何、花簇、蝴蝶、粒子场
  setSkin(skin) {
    const next = skin || DEFAULT_SKIN
    const needSlots = Math.max(next.slots, this.fruits.length)
    // 皮肤的天空裁剪（小形态裁掉顶部空天空，主体更饱满）
    this.cropTop = next.cropTop || 0
    if (this.W && this.H) this.geom = computeGeom(this.W, this.H, this.cropTop)
    if (this.skin && this.skin.key === next.key && this.layout && this._layoutSlots >= needSlots) return
    this.skin = next
    this.layout = buildTreeGeometry(next, needSlots)
    this._layoutSlots = this.layout.slots.length
    this._initField()

    // 花簇（繁花+）：预生成树冠上的花点（θ/环位固定，绘制时随树冠定位）
    const fx = this._fx()
    this.blossoms = []
    if (fx.blossoms && this.layout.canopy) {
      const rand = seededRandom(777)
      for (let i = 0; i < 12; i++) {
        this.blossoms.push({
          theta: (160 + rand() * 220) * Math.PI / 180,
          rf: 0.55 + rand() * 0.4,
          size: 2.6 + rand() * 1.6,
          phase: rand() * Math.PI * 2,
          white: rand() > 0.6
        })
      }
    }

    // 蝴蝶（小树+）
    this.butterflies = []
    const bCount = fx.butterflies || 0
    const colors = ['#f9a8d4', '#c4b5fd', '#93c5fd', '#fcd34d']
    for (let i = 0; i < bCount; i++) {
      this.butterflies.push({
        phase: i * 2.4,
        speed: (0.20 + i * 0.045) * (i % 2 === 0 ? 1 : -1),
        rOff: 1.0 + i * 0.09,
        color: colors[i % colors.length]
      })
    }

    this.petals = []
    this._petalTimer = 0
  }

  // 同步果实数据；state 为 leaving 的果实保留到消散动画结束
  setFruits(pinned) {
    // 果实数超出当前布局槽位（历史数据超出皮肤上限）时，按实际数量重建布局
    const need = Math.max((this.skin || DEFAULT_SKIN).slots, (pinned || []).length)
    if (!this.layout || need > this._layoutSlots) {
      this.setSkin(this.skin || DEFAULT_SKIN)
      if (need > this._layoutSlots) {
        this.layout = buildTreeGeometry(this.skin, need)
        this._layoutSlots = this.layout.slots.length
      }
    }

    const prev = this.fruits
    const next = []
    ;(pinned || []).slice(0, this._layoutSlots).forEach((f, i) => {
      const existing = prev.find(p => p.code === f.code)
      if (existing) {
        existing.slot = i
        existing.gradient = f.gradient
        // 正在消散的果实被重新挂上 → 复活
        if (existing.state === 'leaving') { existing.state = 'idle'; existing.leaveT = 0 }
        next.push(existing)
        return
      }
      const arriving = this.hangAnim && this.hangAnim.code === f.code
      next.push({
        code: f.code,
        name: f.name,
        icon: f.icon,
        gradient: f.gradient,
        slot: i,
        state: arriving ? 'arriving' : 'idle',
        phase: (i * 1.37) % (Math.PI * 2),
        leaveT: 0
      })
    })
    prev.filter(p => p.state === 'leaving' && !next.some(n => n.code === p.code))
      .forEach(p => next.push(p))
    this.fruits = next
  }

  // ---------- 动画循环 ----------
  start() {
    if (this.running || !this.ready) return
    this.running = true
    this.lastTs = 0
    const raf = this._rafFn()
    this._rafId = raf(ts => this._tick(ts))
  }

  stop() {
    this.running = false
    if (this._cancelRaf) { this._cancelRaf(); this._cancelRaf = null }
    this._rafId = null
  }

  // 强制释放：清空画布 + 中断动画 + 丢弃 ctx 引用。
  // 用在「页面卸载 / 卡片被收起 / 切到后台」三种场景。
  // 关键：【绘制层与原生层是分开的】，canvas 是原生组件，js 端的 ctx
  //   释放后，GPU 端还在跑下一帧（直到 native 层主动回收）。
  //   因此除了 cancel RAF，还必须显式 clearRect 并 fillRect 盖一层
  //   卡片背景色，避免「销毁瞬间最后那一帧变成白底」（用户反馈的
  //   "重新编译/收起时背景全部白了"就是 native 层在清掉 GPU 纹理
  //   之前暴露了底层 webview 白色）。
  forceStop() {
    this.stop()
    if (this.ctx && this.canvas) {
      const W = this.W || (this.canvas && this.canvas.width) || 0
      const H = this.H || (this.canvas && this.canvas.height) || 0
      if (W > 0 && H > 0) {
        // 1) 先 clear（透明）
        try { this.ctx.clearRect(0, 0, W, H) } catch (e) {}
        // 2) 再用 tree-section 卡片实色覆盖整张画布，避免 GPU 释放时露白
        try {
          this.ctx.save()
          this.ctx.fillStyle = '#1a0f2e'
          this.ctx.fillRect(0, 0, W, H)
          this.ctx.restore()
        } catch (e) {}
      }
    }
    // 丢掉 ctx / canvas 引用，让 GC 立即回收
    this.ctx = null
    this.canvas = null
    this.geom = null
  }

  _rafFn() {
    if (this.canvas && this.canvas.requestAnimationFrame) {
      return cb => {
        const id = this.canvas.requestAnimationFrame(cb)
        this._cancelRaf = () => this.canvas.cancelAnimationFrame(id)
        return id
      }
    }
    return cb => {
      const id = setTimeout(() => cb(Date.now()), 16)
      this._cancelRaf = () => clearTimeout(id)
      return id
    }
  }

  _tick(ts) {
    if (!this.running) return
    if (!this.lastTs) this.lastTs = ts
    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000))
    this.lastTs = ts
    this.t += dt
    this._update(dt)
    this._draw()
    if (this.running) this._rafFn()(s => this._tick(s))
  }

  // ---------- 状态更新 ----------
  _update(dt) {
    // 整树摆动（弹簧阻尼，挂树落地时给一次冲量）
    const k = 22, c = 5
    this.swayVel += (-k * this.sway - c * this.swayVel) * dt
    this.sway += this.swayVel * dt
    this.crownPulse = Math.max(0, this.crownPulse - dt * 1.5)

    // 挂树飞行动画
    const ha = this.hangAnim
    if (ha) {
      ha.t += dt / ha.dur
      if (!ha.landed) {
        // 飞行尾迹粒子（跟随果实 tier 色）
        const pos = this._hangPos(ha)
        for (let i = 0; i < 2; i++) {
          this._spawn({
            x: pos.x + (Math.random() - 0.5) * 6,
            y: pos.y + (Math.random() - 0.5) * 6,
            vx: (Math.random() - 0.5) * 20,
            vy: (Math.random() - 0.5) * 20,
            g: 0, life: 0, maxLife: 0.5,
            size: 1 + Math.random() * 1.6,
            color: Math.random() > 0.4 ? ha.theme.stops[1] : '#fff7d6',
            alpha: 0.85
          })
        }
      }
      if (ha.t >= ha.landAt && !ha.landed) {
        ha.landed = true
        const g = this.geom
        const slot = this.layout.slots[ha.slotIndex]
        const px = g.X(slot.x), py = g.Y(slot.y)
        this._burst(px, py, ha.theme)
        this.ripples.push(
          { x: px, y: py, t: 0, dur: 0.65, color: ha.theme.glow },
          { x: px, y: py, t: -0.12, dur: 0.65, color: ha.theme.glow }
        )
        this.crownPulse = 1
        this.swayVel += 4
        const fruit = this.fruits.find(f => f.code === ha.code)
        // 飞行途中被取下的果实保持 leaving 状态，不被落地复活
        if (fruit && fruit.state === 'arriving') fruit.state = 'idle'
        try { wx.vibrateShort({ type: 'light' }) } catch (e) {}
      }
      if (ha.t >= 1) {
        this.hangAnim = null
        if (ha.onDone) ha.onDone()
      }
    }

    // 取下果实：上浮消散 + 星尘
    this.fruits.forEach(f => {
      if (f.state !== 'leaving') return
      f.leaveT = Math.min(1, (f.leaveT || 0) + dt / 0.5)
      const g = this.geom
      const pos = this._fruitPos(f)
      this._spawn({
        x: g.X(pos.x) + (Math.random() - 0.5) * g.S(20),
        y: g.Y(pos.y) - f.leaveT * g.S(46),
        vx: (Math.random() - 0.5) * 14,
        vy: -24 - Math.random() * 20,
        g: -12, life: 0, maxLife: 0.6,
        size: 1 + Math.random() * 1.4,
        color: '#ddd6fe', alpha: 0.7
      })
    })
    this.fruits = this.fruits.filter(f => !(f.state === 'leaving' && f.leaveT >= 1))

    // 飘落粒子（青树+）：花瓣/树叶从树冠飘落
    const fx = this._fx()
    if (fx.petals && this.layout && this.layout.canopy && !this._staticMode) {
      this._petalTimer += dt
      if (this._petalTimer > 0.5 && this.petals.length < 12) {
        this._petalTimer = 0
        const cp = this.layout.canopy
        this.petals.push({
          x: cp.cx + (Math.random() - 0.5) * cp.rx * 1.5,
          y: cp.cy + (Math.random() - 0.5) * cp.ry * 0.9,
          vy: 15 + Math.random() * 12,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 2.2
        })
      }
    }
    this.petals.forEach(p => { p.y += p.vy * dt; p.rot += p.vr * dt })
    this.petals = this.petals.filter(p => p.y < (this.layout ? this.layout.groundY : BASE_H) + 4)

    // 粒子
    this.particles.forEach(p => {
      p.life += dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += (p.g || 0) * dt
    })
    this.particles = this.particles.filter(p => p.life < p.maxLife)

    // 涟漪
    this.ripples.forEach(r => { r.t += dt })
    this.ripples = this.ripples.filter(r => r.t < r.dur)

    // 流星：随机间隔划过
    if (!this._staticMode) {
      if (!this.shooting && this.t > this.nextShootAt) {
        const y0 = 20 + Math.random() * 90
        this.shooting = { x0: 300 + Math.random() * 40, y0, x1: 60 + Math.random() * 80, y1: y0 + 46 + Math.random() * 30, t: 0, dur: 0.9 }
      }
      if (this.shooting) {
        this.shooting.t += dt / this.shooting.dur
        if (this.shooting.t >= 1) {
          this.shooting = null
          this.nextShootAt = this.t + 8 + Math.random() * 9
        }
      }
    }
  }

  _spawn(p) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift()
    this.particles.push(p)
  }

  // 落地粒子爆发（跟随果实 tier 色）
  _burst(x, y, theme) {
    const th = theme || DEFAULT_FRUIT_THEME
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 60 + Math.random() * 130
      this._spawn({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        g: 150, life: 0,
        maxLife: 0.5 + Math.random() * 0.45,
        size: 1.4 + Math.random() * 1.8,
        color: [th.stops[1], '#fff7d6', th.stops[2], '#ddd6fe'][i % 4],
        alpha: 0.95
      })
    }
  }

  // ---------- 挂树 / 取下 / 交互 ----------
  hangFruit(code, from, onDone) {
    const f = this.fruits.find(fr => fr.code === code)
    if (!f || !this.ready || !this.running) {
      if (f) f.state = 'idle'
      if (onDone) onDone()
      return
    }
    f.state = 'arriving'
    this.hangAnim = {
      code,
      slotIndex: f.slot,
      theme: fruitTheme(f.gradient),
      fromX: from ? from.x : this.W / 2,
      fromY: from ? from.y : this.H + 30,
      t: 0, dur: 1.05, landAt: 0.62, landed: false,
      onDone
    }
  }

  unpinFruit(code) {
    const f = this.fruits.find(fr => fr.code === code && fr.state !== 'leaving')
    if (f) { f.state = 'leaving'; f.leaveT = 0 }
  }

  setDropHint(active) { this.dropHint = !!active }

  // 点击检测（画布 CSS px 坐标）
  hitTest(x, y) {
    const g = this.geom
    if (!g || !this.layout) return null
    const r = g.S(this.layout.fruitR)
    const occupied = new Set()
    for (const f of this.fruits) {
      if (f.state === 'leaving') continue
      occupied.add(f.slot)
      const pos = this._fruitPos(f)
      const dx = x - g.X(pos.x), dy = y - g.Y(pos.y)
      if (Math.hypot(dx, dy) <= r + g.S(12)) return { code: f.code, name: f.name, icon: f.icon }
    }
    for (let i = 0; i < this.layout.slots.length; i++) {
      if (occupied.has(i)) continue
      const dx = x - g.X(this.layout.slots[i].x), dy = y - g.Y(this.layout.slots[i].y)
      if (Math.hypot(dx, dy) <= r + g.S(8)) return { empty: true, index: i }
    }
    return null
  }

  // 果实位置（挂树果实绕挂点钟摆微摆；漂浮果实上下浮动，设计坐标系）
  _fruitPos(f) {
    const slot = this.layout.slots[f.slot]
    if (slot.float) {
      return { x: slot.x, y: slot.y + Math.sin(this.t * 1.3 + f.phase) * 4 }
    }
    const a = Math.sin(this.t * 1.05 + f.phase) * 0.055
    const dx = slot.x - slot.anchorX
    const dy = slot.y - slot.anchorY
    const cos = Math.cos(a), sin = Math.sin(a)
    return {
      x: slot.anchorX + dx * cos - dy * sin,
      y: slot.anchorY + dx * sin + dy * cos
    }
  }

  // 挂树飞行轨迹（二次贝塞尔，控制点在上方）
  _hangPos(ha) {
    const g = this.geom
    const slot = this.layout.slots[ha.slotIndex]
    const tx = g.X(slot.x), ty = g.Y(slot.y)
    const t = easeInOutQuad(Math.min(1, ha.t / ha.landAt))
    const cx = (ha.fromX + tx) / 2
    const cy = Math.min(ha.fromY, ty) - g.S(90)
    const u = 1 - t
    return {
      x: u * u * ha.fromX + 2 * u * t * cx + t * t * tx,
      y: u * u * ha.fromY + 2 * u * t * cy + t * t * ty
    }
  }

  // ---------- 绘制 ----------
  _draw() {
    const { ctx, geom: g, W, H, layout } = this
    if (!ctx || !g || !layout) return

    // ==================== 【核心修复：画布边界硬裁切】====================
    // canvas 是小程序原生组件，父容器 overflow:hidden / outline 等对其无效。
    // 抗锯齿下的文字、发光阴影、果实名牌等可能溢出 canvas 元素矩形，
    // 进而在页面滚动时盖到底部固定的 tabBar（普通 view 层级比原生 canvas 低）。
    // 这里在每帧绘制最外层套一个 save + rect clip + restore，
    // 严格限制所有绘制内容必须落在 canvas 元素的矩形内，从根源上杜绝溢出。
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, W, H)
    ctx.clip()
    // 清屏放在裁切区域内，避免抗锯齿清屏残留
    if (!this._staticMode) ctx.clearRect(0, 0, W, H)

    this._drawSky(ctx, g)
    this._drawLegendHalo(ctx, g)   // 万象：传说光环（树后）
    this._drawNebula(ctx, g)       // 万象：星云流转（树后）

    // 整树摆动层（绕树根旋转）
    ctx.save()
    ctx.translate(g.X(180), g.Y(layout.groundY))
    ctx.rotate(this.sway * 0.02)
    ctx.translate(-g.X(180), -g.Y(layout.groundY))
    if (layout.kind === 'tree') {
      this._drawTrunk(ctx, g)
      this._drawCanopy(ctx, g)
    } else if (layout.kind === 'sprout') {
      this._drawSprout(ctx, g)
    } else {
      this._drawSeed(ctx, g)
    }
    // 【小值IP融合】种子/幼苗孵化光晕：在摆动层内部，和种子/幼苗本体一起跟随整树轻微摆动
    this._drawXiaozhiHatch(ctx, g)
    this._drawFruits(ctx, g)
    ctx.restore()

    // 【小值IP融合】树顶守护灵：不随树摆动（观察者视角，坐在冠顶轻晃呼吸）
    this._drawXiaozhiGuardian(ctx, g)
    this._drawStarOrbit(ctx, g)    // 星辉+：星轨（不随树摆动）
    this._drawPetals(ctx, g)       // 青树+：飘落粒子
    this._drawButterflies(ctx, g)  // 小树+：蝴蝶
    this._drawFireflies(ctx, g)
    this._drawEffects(ctx, g)

    // 结束裁切 restore
    ctx.restore()
  }

  _drawSky(ctx, g) {
    // 星点（正弦闪烁）
    for (const s of this.stars) {
      const a = 0.3 + 0.5 * (0.5 + 0.5 * Math.sin(this.t * s.speed * 2 + s.phase))
      ctx.globalAlpha = this._staticMode ? Math.min(0.85, a + 0.15) : a
      ctx.fillStyle = s.color
      ctx.beginPath()
      ctx.arc(g.X(s.x), g.Y(s.y), g.S(s.r), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1

    // 流星
    const sh = this.shooting
    if (sh && sh.t > 0) {
      const e = easeOutCubic(Math.min(1, sh.t))
      const hx = sh.x0 + (sh.x1 - sh.x0) * e
      const hy = sh.y0 + (sh.y1 - sh.y0) * e
      const fade = sh.t > 0.7 ? (1 - sh.t) / 0.3 : 1
      const dx = sh.x1 - sh.x0, dy = sh.y1 - sh.y0
      const len = Math.hypot(dx, dy)
      const nx = dx / len, ny = dy / len
      const grad = ctx.createLinearGradient(g.X(hx), g.Y(hy), g.X(hx - nx * 34), g.Y(hy - ny * 34))
      grad.addColorStop(0, `rgba(255,255,255,${0.9 * fade})`)
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.strokeStyle = grad
      ctx.lineWidth = g.S(1.6)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(g.X(hx), g.Y(hy))
      ctx.lineTo(g.X(hx - nx * 34), g.Y(hy - ny * 34))
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(g.X(hx), g.Y(hy), g.S(2), 0, Math.PI * 2)
      ctx.fillStyle = `rgba(255,247,214,${0.9 * fade})`
      ctx.fill()
    }

    // 月亮 + 光晕
    const mx = g.X(306), my = g.Y(56)
    const halo = ctx.createRadialGradient(mx, my, g.S(4), mx, my, g.S(36))
    halo.addColorStop(0, 'rgba(254,243,199,0.28)')
    halo.addColorStop(1, 'rgba(254,243,199,0)')
    ctx.beginPath(); ctx.arc(mx, my, g.S(36), 0, Math.PI * 2); ctx.fillStyle = halo; ctx.fill()
    const moon = ctx.createRadialGradient(mx - g.S(4), my - g.S(4), g.S(2), mx, my, g.S(15))
    moon.addColorStop(0, '#fffbe8')
    moon.addColorStop(0.7, '#fde68a')
    moon.addColorStop(1, '#f59e0b')
    ctx.beginPath(); ctx.arc(mx, my, g.S(15), 0, Math.PI * 2); ctx.fillStyle = moon; ctx.fill()
    // 月面陨石坑
    ctx.fillStyle = 'rgba(180,120,40,0.14)'
    ctx.beginPath(); ctx.arc(mx - g.S(4), my - g.S(2), g.S(3), 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.arc(mx + g.S(5), my + g.S(4), g.S(2.2), 0, Math.PI * 2); ctx.fill()

    // 地面光晕 + 草丛剪影（随树形缩放）
    const groundY = this.layout.groundY
    const gs = this.layout.canopy ? this.layout.scale : 0.55
    const gy = g.Y(groundY)
    const ground = ctx.createRadialGradient(g.X(180), gy, g.S(6), g.X(180), gy, g.S(120 * gs))
    ground.addColorStop(0, 'rgba(124,58,237,0.30)')
    ground.addColorStop(1, 'rgba(124,58,237,0)')
    ctx.save()
    ctx.translate(g.X(180), gy)
    ctx.scale(1, 0.16)
    ctx.beginPath(); ctx.arc(0, 0, g.S(120 * gs), 0, Math.PI * 2); ctx.fillStyle = ground; ctx.fill()
    ctx.restore()
    ctx.fillStyle = 'rgba(8,4,20,0.85)'
    ctx.beginPath()
    ctx.ellipse(g.X(180), gy + g.S(3), g.S(78 * gs), g.S(7), 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // 种子阶段：土中一颗种子，微微发光（文档 §4.3 阶段 1）
  _drawSeed(ctx, g) {
    const sp = this.layout.sprout
    const fx = this._fx()
    const palette = this._palette()
    const bx = g.X(sp.x), by = g.Y(sp.baseY)
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 1.2)

    // 土壤小丘（比幼苗略大）
    ctx.fillStyle = 'rgba(30,18,10,0.92)'
    ctx.beginPath()
    ctx.ellipse(bx, by, g.S(34), g.S(9), 0, 0, Math.PI * 2)
    ctx.fill()
    // 土层高光
    ctx.fillStyle = 'rgba(120,72,30,0.35)'
    ctx.beginPath()
    ctx.ellipse(bx, by - g.S(2), g.S(26), g.S(6), 0, 0, Math.PI * 2)
    ctx.fill()

    // 地脉光环：让“种子”阶段也像一个被守护的核心，而不是一颗普通小豆子。
    if (fx.rootGlow) {
      const rootGlow = ctx.createRadialGradient(bx, by, g.S(6), bx, by, g.S(62))
      rootGlow.addColorStop(0, `rgba(${palette.glow},0.18)`)
      rootGlow.addColorStop(1, `rgba(${palette.glow},0)`)
      ctx.beginPath()
      ctx.arc(bx, by, g.S(62), 0, Math.PI * 2)
      ctx.fillStyle = rootGlow
      ctx.fill()
    }

    // 地脉环纹：给种子阶段增加“封印即将破土”的层次感。
    if (fx.seedRings) {
      for (let i = 0; i < 2; i++) {
        ctx.beginPath()
        ctx.ellipse(bx, by - g.S(1), g.S(18 + i * 10 + pulse * 2), g.S(5 + i * 2), 0, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(${palette.glow},${0.18 - i * 0.05})`
        ctx.lineWidth = g.S(1.2 - i * 0.2)
        ctx.stroke()
      }
    }

    // 种子光晕（呼吸，随皮肤 halo 强度）
    const haloA = (0.20 + 0.12 * pulse) * (fx.halo || 1) + this.crownPulse * 0.2
    const halo = ctx.createRadialGradient(bx, by - g.S(10), g.S(3), bx, by - g.S(10), g.S(46))
    halo.addColorStop(0, `rgba(${palette.glow},${haloA})`)
    halo.addColorStop(1, `rgba(${palette.glow},0)`)
    ctx.beginPath(); ctx.arc(bx, by - g.S(10), g.S(46), 0, Math.PI * 2); ctx.fillStyle = halo; ctx.fill()

    // 种子本体（半埋，微倾）
    ctx.save()
    ctx.translate(bx, by - g.S(8))
    ctx.rotate(-0.18)
    const seedGrad = ctx.createRadialGradient(-g.S(3), -g.S(4), g.S(1), 0, 0, g.S(11))
    seedGrad.addColorStop(0, palette.inner)
    seedGrad.addColorStop(0.55, palette.mid)
    seedGrad.addColorStop(1, palette.outer)
    ctx.beginPath(); ctx.ellipse(0, 0, g.S(8.5), g.S(11), 0, 0, Math.PI * 2); ctx.fillStyle = seedGrad; ctx.fill()
    // 种脐线
    ctx.strokeStyle = 'rgba(69,26,3,0.6)'
    ctx.lineWidth = g.S(1.1)
    ctx.beginPath(); ctx.moveTo(0, -g.S(9)); ctx.quadraticCurveTo(g.S(2), 0, 0, g.S(9)); ctx.stroke()
    // 顶部高光
    ctx.beginPath(); ctx.ellipse(-g.S(2.5), -g.S(5), g.S(2.2), g.S(3.2), -0.3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,240,200,0.5)'; ctx.fill()
    ctx.restore()

    // 上方悬浮的微光星点
    const tw = 0.5 + 0.5 * Math.sin(this.t * 2 + 1)
    ctx.globalAlpha = 0.5 + 0.4 * tw
    ctx.fillStyle = palette.accent
    ctx.save()
    ctx.translate(bx + g.S(6), by - g.S(26) - pulse * g.S(4))
    star4Path(ctx, g.S(2.6))
    ctx.fill()
    ctx.restore()
    ctx.globalAlpha = 1
  }

  // 幼苗阶段：破土嫩芽（两片子叶，呼吸张合）
  _drawSprout(ctx, g) {
    const sp = this.layout.sprout
    const fx = this._fx()
    const palette = this._palette()
    const bx = g.X(sp.x), by = g.Y(sp.baseY)
    const tipY = g.Y(sp.baseY - sp.h)
    const swayA = Math.sin(this.t * 1.4) * 0.04

    // 微光（种子阶段的基础光晕）
    const haloA = 0.22 * (fx.halo || 1) + this.crownPulse * 0.2
    const halo = ctx.createRadialGradient(bx, tipY, g.S(4), bx, tipY, g.S(60))
    halo.addColorStop(0, `rgba(${palette.glow},${haloA})`)
    halo.addColorStop(1, `rgba(${palette.glow},0)`)
    ctx.beginPath(); ctx.arc(bx, tipY, g.S(60), 0, Math.PI * 2); ctx.fillStyle = halo; ctx.fill()

    // 幼苗阶段额外的晨雾柔光：让“幼苗”更像刚从晨露里长出来。
    if (fx.sproutAura) {
      const mist = ctx.createRadialGradient(bx, tipY - g.S(6), g.S(8), bx, tipY - g.S(6), g.S(78))
      mist.addColorStop(0, `rgba(${palette.glow},0.10)`)
      mist.addColorStop(1, `rgba(${palette.glow},0)`)
      ctx.beginPath()
      ctx.arc(bx, tipY - g.S(6), g.S(78), 0, Math.PI * 2)
      ctx.fillStyle = mist
      ctx.fill()
    }

    // 土壤小丘
    ctx.fillStyle = 'rgba(30,18,10,0.9)'
    ctx.beginPath()
    ctx.ellipse(bx, by, g.S(26), g.S(7), 0, 0, Math.PI * 2)
    ctx.fill()

    // 嫩茎（随摆动微弯）
    ctx.save()
    ctx.translate(bx, by)
    ctx.rotate(swayA)
    const stemGrad = ctx.createLinearGradient(0, 0, 0, tipY - by)
    stemGrad.addColorStop(0, palette.outer)
    stemGrad.addColorStop(1, palette.mid)
    ctx.strokeStyle = stemGrad
    ctx.lineCap = 'round'
    ctx.lineWidth = g.S(3.4)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.quadraticCurveTo(g.S(3), (tipY - by) * 0.5, 0, tipY - by)
    ctx.stroke()

    // 两片子叶（呼吸张合）
    const open = 0.55 + 0.08 * Math.sin(this.t * 1.1)
    const leafGrad = ctx.createLinearGradient(0, tipY - by, g.S(20), tipY - by - g.S(14))
    leafGrad.addColorStop(0, palette.inner)
    leafGrad.addColorStop(1, palette.mid)
    ctx.fillStyle = leafGrad
    ctx.save()
    ctx.translate(0, tipY - by)
    ctx.rotate(-open)
    ctx.beginPath(); ctx.ellipse(-g.S(9), -g.S(3), g.S(11), g.S(4.6), -0.4, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
    ctx.save()
    ctx.translate(0, tipY - by)
    ctx.rotate(open)
    ctx.beginPath(); ctx.ellipse(g.S(9), -g.S(3), g.S(11), g.S(4.6), 0.4, 0, Math.PI * 2); ctx.fill()
    ctx.restore()

    // 晨露高光：幼苗阶段的识别锚点，远看就和“种子”区分开。
    if (fx.dew) {
      ctx.fillStyle = 'rgba(255,255,255,0.82)'
      ctx.beginPath()
      ctx.arc(g.S(6), tipY - by - g.S(5), g.S(2.2), 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(191,219,254,0.40)'
      ctx.beginPath()
      ctx.arc(g.S(6), tipY - by - g.S(5), g.S(4.4), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  _drawTrunk(ctx, g) {
    const { trunk, branches } = this.layout
    const palette = this._palette()
    const X = g.X, Y = g.Y, S = g.S
    // 树干（填充路径，锥形 + 微 S 曲线）
    const bx = X(trunk.x)
    const trunkGrad = ctx.createLinearGradient(bx - S(trunk.wBase), 0, bx + S(trunk.wBase), 0)
    trunkGrad.addColorStop(0, palette.trunkDark)
    trunkGrad.addColorStop(0.45, palette.trunkLight)
    trunkGrad.addColorStop(0.8, palette.trunkLight)
    trunkGrad.addColorStop(1, palette.trunkDark)
    ctx.beginPath()
    ctx.moveTo(bx - S(trunk.wBase), Y(trunk.baseY))
    ctx.bezierCurveTo(
      bx - S(trunk.wBase * 0.72), Y(trunk.baseY - (trunk.baseY - trunk.topY) * 0.4),
      bx - S(trunk.wTop * 1.4), Y(trunk.topY + (trunk.baseY - trunk.topY) * 0.3),
      bx - S(trunk.wTop), Y(trunk.topY)
    )
    ctx.lineTo(bx + S(trunk.wTop), Y(trunk.topY))
    ctx.bezierCurveTo(
      bx + S(trunk.wTop * 1.4), Y(trunk.topY + (trunk.baseY - trunk.topY) * 0.3),
      bx + S(trunk.wBase * 0.72), Y(trunk.baseY - (trunk.baseY - trunk.topY) * 0.4),
      bx + S(trunk.wBase), Y(trunk.baseY)
    )
    ctx.quadraticCurveTo(bx, Y(trunk.baseY + 4), bx - S(trunk.wBase), Y(trunk.baseY))
    ctx.closePath()
    ctx.fillStyle = trunkGrad
    ctx.fill()

    // 树枝（宽度递减，圆头，带月光轮廓光）
    ctx.lineCap = 'round'
    for (const b of branches) {
      ctx.beginPath()
      ctx.moveTo(X(b.start.x), Y(b.start.y))
      ctx.quadraticCurveTo(X(b.ctrl.x), Y(b.ctrl.y), X(b.end.x), Y(b.end.y))
      ctx.strokeStyle = palette.trunkLight
      ctx.lineWidth = S(b.w)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(X(b.start.x - 1), Y(b.start.y - 1))
      ctx.quadraticCurveTo(X(b.ctrl.x - 1), Y(b.ctrl.y - 1), X(b.end.x - 1), Y(b.end.y - 1))
      ctx.strokeStyle = `rgba(${palette.glow},0.16)`
      ctx.lineWidth = S(b.w * 0.4)
      ctx.stroke()
    }
  }

  _drawCanopy(ctx, g) {
    const { canopy, blobs, accents } = this.layout
    const fx = this._fx()
    const palette = this._palette()
    const { cx, cy, rx, ry } = canopy
    const breath = 1 + 0.018 * Math.sin(this.t * 1.5)
    const pulse = this.crownPulse
    const haloScale = fx.halo || 1

    // 树冠整体外晕：改为读取当前皮肤 palette，这样每一阶的主色都真正不同。
    const gold = !!fx.goldCanopy
    const haloColor = gold ? '251,191,36' : palette.glow
    const haloA = (0.16 + pulse * 0.22) * haloScale
    const halo = ctx.createRadialGradient(g.X(cx), g.Y(cy), g.S(20), g.X(cx), g.Y(cy), g.S(rx * 1.25))
    halo.addColorStop(0, `rgba(${haloColor},${haloA})`)
    halo.addColorStop(1, `rgba(${haloColor},0)`)
    ctx.beginPath()
    ctx.ellipse(g.X(cx), g.Y(cy), g.S(rx * 1.25), g.S(ry * 1.24), 0, 0, Math.PI * 2)
    ctx.fillStyle = halo
    ctx.fill()

    // 金叶阶段的日冕光刺：提升“王冠感”，远看比普通金色叶冠更有压迫感。
    if (fx.sunSpokes) {
      ctx.save()
      ctx.translate(g.X(cx), g.Y(cy))
      ctx.rotate(this.t * 0.08)
      for (let i = 0; i < 10; i++) {
        ctx.rotate(Math.PI * 2 / 10)
        const ray = ctx.createLinearGradient(0, -g.S(ry * 0.7), 0, -g.S(ry * 1.32))
        ray.addColorStop(0, 'rgba(252,211,77,0.0)')
        ray.addColorStop(1, 'rgba(252,211,77,0.22)')
        ctx.beginPath()
        ctx.moveTo(-g.S(4), -g.S(ry * 0.70))
        ctx.lineTo(g.S(4), -g.S(ry * 0.70))
        ctx.lineTo(g.S(1.5), -g.S(ry * 1.32))
        ctx.lineTo(-g.S(1.5), -g.S(ry * 1.32))
        ctx.closePath()
        ctx.fillStyle = ray
        ctx.fill()
      }
      ctx.restore()
    }

    // 叶团（呼吸缩放，落地脉冲增亮；金叶阶段为金色叶冠）
    blobs.forEach((b, i) => {
      const r = b.r * (breath + 0.012 * Math.sin(this.t * 1.1 + i * 1.7))
      const bx = g.X(b.x), by = g.Y(b.y)
      const grad = ctx.createRadialGradient(bx, by - g.S(r * 0.18), g.S(r * 0.08), bx, by, g.S(r))
      const innerA = 0.42 + pulse * 0.20
      grad.addColorStop(0, withAlpha(palette.inner, Math.min(1, innerA)))
      grad.addColorStop(0.55, withAlpha(palette.mid, Math.min(0.65, 0.32 + pulse * 0.12)))
      grad.addColorStop(1, withAlpha(palette.outer, 0.04))
      ctx.beginPath()
      ctx.arc(bx, by, g.S(r), 0, Math.PI * 2)
      ctx.fillStyle = grad
      ctx.fill()
    })

    // 季节微调（幼苗+）：树冠叠一层当季色调
    if (fx.seasonal) {
      const tint = SEASON_TINTS[this._season] || SEASON_TINTS.summer
      ctx.beginPath()
      ctx.ellipse(g.X(cx), g.Y(cy), g.S(rx * 1.02), g.S(ry * 1.0), 0, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(${tint},0.10)`
      ctx.fill()
    }

    // 金边（金叶+）：树冠轮廓描金
    if (fx.goldRim) {
      ctx.beginPath()
      ctx.ellipse(g.X(cx), g.Y(cy), g.S(rx), g.S(ry), 0, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(252,211,77,0.35)'
      ctx.lineWidth = g.S(2)
      ctx.stroke()
      ctx.beginPath()
      ctx.ellipse(g.X(cx), g.Y(cy), g.S(rx * 1.06), g.S(ry * 1.05), 0, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(252,211,77,0.12)'
      ctx.lineWidth = g.S(5)
      ctx.stroke()
    }

    // 顶部高亮小叶团（星光感）
    accents.forEach((b, i) => {
      const tw = 0.16 + 0.10 * Math.sin(this.t * 1.8 + i * 2.1) + pulse * 0.2
      const grad = ctx.createRadialGradient(g.X(b.x), g.Y(b.y), 0, g.X(b.x), g.Y(b.y), g.S(b.r))
      grad.addColorStop(0, `rgba(${gold ? '253,224,71' : palette.glow},${tw})`)
      grad.addColorStop(1, `rgba(${gold ? '253,224,71' : palette.glow},0)`)
      ctx.beginPath()
      ctx.arc(g.X(b.x), g.Y(b.y), g.S(b.r), 0, Math.PI * 2)
      ctx.fillStyle = grad
      ctx.fill()
    })

    // 星图连线：星辉 / 万象阶段把高亮节点串起来，形成“树冠即星图”的辨识度。
    if (fx.constellation && accents.length > 2) {
      ctx.beginPath()
      accents.forEach((b, i) => {
        const px = g.X(b.x)
        const py = g.Y(b.y)
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      })
      ctx.closePath()
      ctx.strokeStyle = `rgba(${palette.glow},0.14)`
      ctx.lineWidth = g.S(0.9)
      ctx.stroke()
    }

    // 花簇点缀（繁花+）
    if (fx.blossoms) {
      if (fx.blossomHalo) {
        const petalHalo = ctx.createRadialGradient(g.X(cx), g.Y(cy), g.S(rx * 0.2), g.X(cx), g.Y(cy), g.S(rx * 1.12))
        petalHalo.addColorStop(0, 'rgba(249,168,212,0.10)')
        petalHalo.addColorStop(1, 'rgba(249,168,212,0)')
        ctx.beginPath()
        ctx.ellipse(g.X(cx), g.Y(cy), g.S(rx * 1.12), g.S(ry * 1.08), 0, 0, Math.PI * 2)
        ctx.fillStyle = petalHalo
        ctx.fill()
      }
      for (const bl of this.blossoms) {
        const bx = g.X(cx + rx * bl.rf * Math.cos(bl.theta))
        const by = g.Y(cy + ry * bl.rf * Math.sin(bl.theta))
        const a = 0.55 + 0.3 * Math.sin(this.t * 1.6 + bl.phase)
        const pr = g.S(bl.size)
        ctx.globalAlpha = a
        ctx.fillStyle = bl.white ? '#fdf4ff' : '#f9a8d4'
        for (let p = 0; p < 5; p++) {
          const pa = p * Math.PI * 2 / 5 + bl.phase
          ctx.beginPath()
          ctx.arc(bx + Math.cos(pa) * pr, by + Math.sin(pa) * pr, pr * 0.72, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.fillStyle = '#fde68a'
        ctx.beginPath()
        ctx.arc(bx, by, pr * 0.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
      }
    }

    // 翡翠碎光：青树阶段增加晶面闪点，让“玉树”感更明确。
    if (fx.prismSparkles) {
      for (let i = 0; i < accents.length; i++) {
        const px = g.X(accents[i].x + Math.sin(this.t * 0.8 + i) * 4)
        const py = g.Y(accents[i].y + Math.cos(this.t * 0.7 + i * 0.8) * 3)
        ctx.save()
        ctx.translate(px, py)
        ctx.rotate(this.t * 0.4 + i)
        ctx.globalAlpha = 0.32 + 0.18 * Math.sin(this.t * 2 + i)
        ctx.fillStyle = '#99f6e4'
        burstPath(ctx, g.S(4.2), g.S(1.4), 4)
        ctx.fill()
        ctx.restore()
      }
      ctx.globalAlpha = 1
    }

    // 月芽小树的叶尖星闪：用于把“小树”从普通青树里拉出来。
    if (fx.leafSpark) {
      for (let i = 0; i < Math.min(3, accents.length); i++) {
        ctx.save()
        ctx.translate(g.X(accents[i].x), g.Y(accents[i].y - 6))
        ctx.rotate(this.t * 0.3 + i)
        ctx.globalAlpha = 0.34 + 0.14 * Math.sin(this.t * 2.2 + i)
        ctx.fillStyle = palette.accent
        star4Path(ctx, g.S(3.2))
        ctx.fill()
        ctx.restore()
      }
      ctx.globalAlpha = 1
    }

    // 万象阶段的极光纹理：在树冠内部再叠一层流动色带。
    if (fx.auroraVeins) {
      const ribbon = ctx.createLinearGradient(g.X(cx - rx), g.Y(cy - ry * 0.6), g.X(cx + rx), g.Y(cy + ry * 0.4))
      ribbon.addColorStop(0, 'rgba(103,232,249,0.00)')
      ribbon.addColorStop(0.35, 'rgba(103,232,249,0.10)')
      ribbon.addColorStop(0.65, 'rgba(240,171,252,0.16)')
      ribbon.addColorStop(1, 'rgba(240,171,252,0.00)')
      ctx.beginPath()
      ctx.ellipse(g.X(cx), g.Y(cy), g.S(rx * 0.98), g.S(ry * 0.94), 0, 0, Math.PI * 2)
      ctx.fillStyle = ribbon
      ctx.fill()
    }
  }

  _drawFruits(ctx, g) {
    const { slots } = this.layout
    const occupied = new Set()
    for (const f of this.fruits) {
      if (f.state !== 'leaving') occupied.add(f.slot)
    }

    // 空槽位：呼吸虚线光圈（空树时最多展示 3 个引导，有果实后最多 2 个，避免高槽位皮肤满屏虚线）
    const maxEmpties = this.fruits.length === 0 ? 3 : 2
    let emptiesShown = 0
    for (let i = 0; i < slots.length; i++) {
      if (occupied.has(i)) continue
      if (emptiesShown >= maxEmpties) break
      emptiesShown++
      const s = slots[i]
      const cx = g.X(s.x), cy = g.Y(s.y)
      const base = this.dropHint ? 0.45 : 0.20
      const a = base + 0.14 * Math.sin(this.t * 2 + i * 1.3)
      const color = this.dropHint ? '252,211,77' : '167,139,250'
      ctx.setLineDash([g.S(4), g.S(4)])
      ctx.strokeStyle = `rgba(${color},${a})`
      ctx.lineWidth = this.dropHint ? g.S(1.6) : g.S(1.1)
      ctx.beginPath()
      ctx.arc(cx, cy, g.S(this.layout.fruitR - 4) * (this.dropHint ? 1.12 : 1), 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.beginPath()
      ctx.arc(cx, cy, g.S(2), 0, Math.PI * 2)
      ctx.fillStyle = `rgba(${color},${a + 0.15})`
      ctx.fill()
    }

    // 果实
    for (const f of this.fruits) {
      if (f.state === 'arriving') continue  // 飞行中由光点代表
      const pos = this._fruitPos(f)
      const cx = g.X(pos.x)
      let cy = g.Y(pos.y)
      let alpha = 1
      let scale = 1
      if (f.state === 'leaving') {
        alpha = 1 - f.leaveT
        cy -= easeOutCubic(f.leaveT) * g.S(46)
        scale = 1 - 0.55 * f.leaveT
      }
      // 挂树落地的挤压拉伸
      const ha = this.hangAnim
      let sx = scale, sy = scale
      if (ha && ha.landed && ha.code === f.code && ha.t < 1) {
        const q = (ha.t - ha.landAt) / (1 - ha.landAt)
        const s = Math.sin(q * Math.PI * 2.2) * (1 - q) * 0.26
        sx = scale * (1 + s)
        sy = scale * (1 - s)
      }
      this._drawFruit(ctx, g, f, cx, cy, sx, sy, alpha)
    }
  }

  _drawFruit(ctx, g, f, cx, cy, sx, sy, alpha) {
    const slot = this.layout.slots[f.slot]
    const theme = fruitTheme(f.gradient)
    const fx = this._fx()
    const palette = this._palette()
    const r = g.S(this.layout.fruitR)

    ctx.save()
    ctx.globalAlpha = alpha

    if (!slot.float) {
      // 光藤（从枝头挂点到果实顶部，末端融入果实色）
      const vineGrad = ctx.createLinearGradient(g.X(slot.anchorX), g.Y(slot.anchorY), cx, cy)
      vineGrad.addColorStop(0, 'rgba(196,181,253,0.55)')
      vineGrad.addColorStop(1, `rgba(${theme.glow},0.55)`)
      ctx.strokeStyle = vineGrad
      ctx.lineWidth = g.S(1.3)
      ctx.beginPath()
      ctx.moveTo(g.X(slot.anchorX), g.Y(slot.anchorY))
      ctx.quadraticCurveTo((g.X(slot.anchorX) + cx) / 2, (g.Y(slot.anchorY) + cy) / 2 + g.S(3), cx, cy - r * 0.82)
      ctx.stroke()
      // 藤顶小叶
      ctx.fillStyle = 'rgba(74,222,128,0.75)'
      ctx.beginPath()
      ctx.ellipse(cx + r * 0.16, cy - r * 0.86, r * 0.16, r * 0.07, -0.5, 0, Math.PI * 2)
      ctx.fill()
    }

    // 光晕（tier 色，脉动 + 落地脉冲增强）
    const glowA = 0.30 + 0.09 * Math.sin(this.t * 1.7 + f.phase) + this.crownPulse * 0.22
    const glow = ctx.createRadialGradient(cx, cy, r * 0.3, cx, cy, r * 2.2)
    glow.addColorStop(0, `rgba(${theme.glow},${glowA * alpha})`)
    glow.addColorStop(1, `rgba(${theme.glow},0)`)
    ctx.beginPath()
    ctx.arc(cx, cy, r * 2.2, 0, Math.PI * 2)
    ctx.fillStyle = glow
    ctx.fill()

    // ========== 【小值IP融合】四角星果壳（星辉+ / 万象 专属）==========
    // 当 effects.xiaozhiStarShell=true 时，在玻璃果外面再套一层小值同款圆钝四角星壳，
    // 紫粉线性渐变（顶部#7A57FF → 底部#6D4AFF → 暗边#5A3DDB），严格对齐IP主色。
    // 呼吸旋转：整体缓慢旋转并随 t 正弦脉动，让"品牌识别"和"炫酷感"同时出现。
    if (fx.xiaozhiStarShell) {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.scale(sx, sy)
      // 整体呼吸脉冲：落地时放大一下，平时小幅度张合
      const sh = 1 + 0.04 * Math.sin(this.t * 1.5 + f.phase) + this.crownPulse * 0.08
      ctx.scale(sh, sh)
      // 缓慢逆时针旋转，让四角星的"角"始终保持在动，更有灵气
      ctx.rotate(-this.t * 0.22 - f.phase * 0.5)
      // 身体宽高比按IP规范：身高≈1.2倍身宽 → 竖向略拉长
      ctx.scale(0.92, 1.08)
      // 外层柔光：小值紫 30% 透明度作为果壳光晕
      ctx.save()
      ctx.globalAlpha = 0.30 * alpha
      const shellGlow = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.36)
      shellGlow.addColorStop(0, 'rgba(122,87,255,0.38)')
      shellGlow.addColorStop(1, 'rgba(90,61,219,0)')
      xiaozhiStar4Path(ctx, r * 1.24)
      ctx.fillStyle = shellGlow
      ctx.fill()
      ctx.restore()
      // 果壳本体：线性渐变（顶部小值高光 → 底部小值阴影），对齐IP §2.2
      const shellBody = ctx.createLinearGradient(0, -r * 1.12, 0, r * 1.12)
      shellBody.addColorStop(0, '#7A57FF')
      shellBody.addColorStop(1, '#6D4AFF')
      xiaozhiStar4Path(ctx, r * 1.08)
      ctx.fillStyle = shellBody
      ctx.globalAlpha = 0.26 * alpha
      ctx.fill()
      ctx.globalAlpha = alpha
      // 果壳描边：IP 规范的深色描边 #5A3DDB（1–2px 柔和边）
      ctx.lineWidth = g.S(1.1)
      ctx.strokeStyle = 'rgba(90,61,219,0.52)'
      ctx.stroke()
      // 腮红点缀：小值腮红粉 #FFB6D5 画在左右两肩内侧的小椭圆，增加温度感
      ctx.fillStyle = 'rgba(255,182,213,0.42)'
      ctx.beginPath()
      ctx.ellipse(-r * 0.52, r * 0.12, r * 0.14, r * 0.08, 0.3, 0, Math.PI * 2)
      ctx.fill()
      ctx.beginPath()
      ctx.ellipse(r * 0.52, r * 0.12, r * 0.14, r * 0.08, -0.3, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // 果实本体（tier 色玻璃球，挤压拉伸以中心为原点）
    ctx.translate(cx, cy)
    ctx.scale(sx, sy)
    const body = ctx.createRadialGradient(-r * 0.35, -r * 0.38, r * 0.12, 0, 0, r)
    body.addColorStop(0, theme.stops[0])
    body.addColorStop(0.35, theme.stops[1])
    body.addColorStop(0.75, theme.stops[2])
    body.addColorStop(1, theme.stops[3])
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fillStyle = body
    ctx.fill()

    // 每阶专属的“果实性格”：这样勋章果实不会只是不同颜色的同一个玻璃球。
    switch (fx.fruitStyle) {
      case 'seed-pearl':
        ctx.beginPath()
        ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${palette.glow},0.24)`
        ctx.fill()
        ctx.beginPath()
        ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(${palette.glow},0.42)`
        ctx.lineWidth = g.S(1.4)
        ctx.stroke()
        break
      case 'dew-drop':
        ctx.beginPath()
        ctx.arc(0, -r * 0.98, r * 0.14, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(255,255,255,0.82)'
        ctx.fill()
        ctx.beginPath()
        ctx.ellipse(r * 0.10, -r * 0.86, r * 0.22, r * 0.10, -0.4, 0, Math.PI * 2)
        ctx.fillStyle = palette.accent
        ctx.fill()
        break
      case 'glass-berry':
        ctx.beginPath()
        ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(${palette.glow},0.34)`
        ctx.lineWidth = g.S(1.2)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(r * 0.68, -r * 0.1, r * 0.09, 0, Math.PI * 2)
        ctx.fillStyle = palette.accent
        ctx.fill()
        break
      case 'jade-core':
        burstPath(ctx, r * 0.42, r * 0.24, 6)
        ctx.fillStyle = 'rgba(204,251,241,0.30)'
        ctx.fill()
        ctx.beginPath()
        ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(153,246,228,0.36)'
        ctx.lineWidth = g.S(1.4)
        ctx.stroke()
        break
      case 'petal-orb':
        ctx.fillStyle = 'rgba(249,168,212,0.30)'
        for (let i = 0; i < 4; i++) {
          const ang = i * Math.PI / 2 + Math.PI / 4
          ctx.beginPath()
          ctx.ellipse(Math.cos(ang) * r * 0.46, Math.sin(ang) * r * 0.46, r * 0.30, r * 0.17, ang, 0, Math.PI * 2)
          ctx.fill()
        }
        break
      case 'sun-core':
        ctx.save()
        ctx.rotate(this.t * 0.12 + f.phase)
        ctx.globalAlpha = 0.55
        ctx.fillStyle = 'rgba(252,211,77,0.42)'
        burstPath(ctx, r * 1.10, r * 0.74, 10)
        ctx.fill()
        ctx.restore()
        ctx.beginPath()
        ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(255,247,214,0.26)'
        ctx.fill()
        break
      case 'star-core':
        ctx.save()
        ctx.rotate(this.t * 0.18 + f.phase)
        ctx.fillStyle = 'rgba(224,231,255,0.34)'
        burstPath(ctx, r * 0.54, r * 0.24, 4)
        ctx.fill()
        ctx.restore()
        ctx.beginPath()
        ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(103,232,249,0.28)'
        ctx.lineWidth = g.S(1.2)
        ctx.stroke()
        break
      case 'nova-core':
        ctx.save()
        ctx.rotate(this.t * 0.16 + f.phase)
        ctx.fillStyle = 'rgba(240,171,252,0.24)'
        burstPath(ctx, r * 1.18, r * 0.68, 12)
        ctx.fill()
        ctx.restore()
        ctx.beginPath()
        ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(103,232,249,0.34)'
        ctx.lineWidth = g.S(1.4)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(255,255,255,0.16)'
        ctx.fill()
        break
    }

    // 边缘描边
    ctx.strokeStyle = `rgba(${theme.glow},0.5)`
    ctx.lineWidth = g.S(1)
    ctx.stroke()
    // 玻璃高光 + 底部反光
    ctx.beginPath()
    ctx.ellipse(-r * 0.34, -r * 0.42, r * 0.24, r * 0.14, -0.6, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(r * 0.1, r * 0.62, r * 0.42, r * 0.12, 0, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255,255,255,0.16)'
    ctx.fill()
    // 勋章图标（随果径缩放）
    ctx.font = `${r * 0.88}px sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = 'rgba(0,0,0,0.4)'
    ctx.shadowBlur = g.S(2)
    ctx.shadowOffsetY = g.S(1)
    ctx.fillText(f.icon || '🏅', 0, g.S(1))
    ctx.shadowColor = 'transparent'
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0
    ctx.restore()

    // 名牌（果实下方的胶囊标签；槽位过密时不绘制，点击果实仍可查看名称）
    if (this.layout.showTags && (f.state !== 'leaving' || f.leaveT < 0.4)) {
      const name = (f.name || '勋章').slice(0, 6)
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.font = `600 ${g.S(9.5)}px sans-serif`
      const tw = ctx.measureText(name).width
      const pw = tw + g.S(16)
      const ph = g.S(16)
      const px = cx - pw / 2
      const py = cy + r + g.S(7)
      roundRectPath(ctx, px, py, pw, ph, ph / 2)
      ctx.fillStyle = 'rgba(24,12,48,0.78)'
      ctx.fill()
      ctx.strokeStyle = `rgba(${theme.glow},0.5)`
      ctx.lineWidth = g.S(0.8)
      ctx.stroke()
      ctx.fillStyle = theme.stops[1]
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(name, cx, py + ph / 2 + g.S(0.5))
      ctx.restore()
    }
  }

  // 万象：传说光环（树冠后方的双层旋转虚线环）
  _drawLegendHalo(ctx, g) {
    const fx = this._fx()
    if (!fx.legendHalo || !this.layout.canopy) return
    const { cx, cy, rx, ry } = this.layout.canopy

    ctx.save()
    // 外环柔光
    ctx.beginPath()
    ctx.ellipse(g.X(cx), g.Y(cy), g.S(rx * 1.42), g.S(ry * 1.40), 0, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(252,211,77,0.10)'
    ctx.lineWidth = g.S(9)
    ctx.stroke()
    // 双层旋转虚线环（金/紫反向旋转）
    const rings = [
      { rfx: 1.40, rfy: 1.38, color: 'rgba(252,211,77,0.55)', dir: 1, w: 2.2 },
      { rfx: 1.30, rfy: 1.28, color: 'rgba(196,181,253,0.45)', dir: -1, w: 1.6 }
    ]
    for (const r of rings) {
      ctx.beginPath()
      ctx.ellipse(g.X(cx), g.Y(cy), g.S(rx * r.rfx), g.S(ry * r.rfy), 0, 0, Math.PI * 2)
      ctx.setLineDash([g.S(12), g.S(16)])
      ctx.lineDashOffset = -this.t * 22 * r.dir
      ctx.strokeStyle = r.color
      ctx.lineWidth = g.S(r.w)
      ctx.stroke()
    }
    ctx.setLineDash([])
    ctx.lineDashOffset = 0
    ctx.restore()
  }

  // 万象：星云流转（两层反向旋转的半透明星云）
  _drawNebula(ctx, g) {
    const fx = this._fx()
    if (!fx.nebula || !this.layout.canopy) return
    const { cx, cy, rx, ry } = this.layout.canopy

    ctx.save()
    try { ctx.globalCompositeOperation = 'lighter' } catch (e) {}
    const clouds = [
      { speed: 0.16, color: '139,92,246', alpha: 0.14 },
      { speed: -0.11, color: '34,211,238', alpha: 0.10 }
    ]
    for (const cl of clouds) {
      const ang = this.t * cl.speed
      const ox = Math.cos(ang) * rx * 0.3
      const oy = Math.sin(ang) * ry * 0.25
      const nx = g.X(cx + ox), ny = g.Y(cy + oy)
      const grad = ctx.createRadialGradient(nx, ny, 0, nx, ny, g.S(rx * 0.95))
      grad.addColorStop(0, `rgba(${cl.color},${cl.alpha})`)
      grad.addColorStop(1, `rgba(${cl.color},0)`)
      ctx.beginPath()
      ctx.ellipse(g.X(cx), g.Y(cy), g.S(rx * 1.15), g.S(ry * 1.1), 0, 0, Math.PI * 2)
      ctx.fillStyle = grad
      ctx.fill()
    }
    ctx.restore()
  }

  // 星辉+：星轨环绕（轨道环 + 沿轨道运行的四芒星）
  _drawStarOrbit(ctx, g) {
    const fx = this._fx()
    if (!fx.starOrbit || !this.layout.canopy) return
    const { cx, cy, rx, ry } = this.layout.canopy

    // 轨道细环
    ctx.beginPath()
    ctx.ellipse(g.X(cx), g.Y(cy), g.S(rx * 1.18), g.S(ry * 1.14), 0, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(196,181,253,0.14)'
    ctx.lineWidth = g.S(1)
    ctx.stroke()

    // 沿轨道运行的星芒
    for (let i = 0; i < 8; i++) {
      const theta = this.t * 0.4 + i * Math.PI / 4
      const px = g.X(cx + rx * 1.18 * Math.cos(theta))
      const py = g.Y(cy + ry * 1.14 * Math.sin(theta))
      const tw = 0.45 + 0.5 * (0.5 + 0.5 * Math.sin(this.t * 2.2 + i * 1.7))
      ctx.save()
      ctx.translate(px, py)
      ctx.globalAlpha = tw
      ctx.fillStyle = i % 2 === 0 ? '#fde68a' : '#ddd6fe'
      star4Path(ctx, g.S(3.4))
      ctx.fill()
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  // 青树+：飘落粒子（花瓣/树叶）
  _drawPetals(ctx, g) {
    const fx = this._fx()
    if (!fx.petals) return
    const color = fx.petalColor || '249,168,212'
    const groundY = this.layout.groundY
    for (const p of this.petals) {
      const x = g.X(p.x + Math.sin(this.t * 1.8 + p.phase) * 10)
      const y = g.Y(p.y)
      // 接近地面时淡出
      const fade = p.y > groundY - 30 ? Math.max(0, (groundY + 4 - p.y) / 34) : 1
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(p.rot)
      ctx.globalAlpha = 0.75 * fade
      ctx.fillStyle = `rgba(${color},1)`
      ctx.beginPath()
      ctx.ellipse(0, 0, g.S(3), g.S(1.8), 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  // 小树+：蝴蝶绕树飞行（翅膀扇动）
  _drawButterflies(ctx, g) {
    if (!this.butterflies.length || !this.layout.canopy) return
    const c = this.layout.canopy
    for (const b of this.butterflies) {
      const a = this.t * b.speed + b.phase
      const x = c.cx + Math.cos(a) * c.rx * b.rOff
      const y = c.cy + Math.sin(a * 0.9) * c.ry * 0.8 - 10 + Math.sin(this.t * 2 + b.phase) * 4
      const flap = 0.3 + 0.7 * Math.abs(Math.sin(this.t * 9 + b.phase))
      const tilt = Math.sin(a) * 0.3

      ctx.save()
      ctx.translate(g.X(x), g.Y(y))
      ctx.rotate(tilt)
      ctx.globalAlpha = 0.9
      ctx.fillStyle = b.color
      const w = g.S(4.2) * flap
      const h = g.S(5.2)
      ctx.beginPath(); ctx.ellipse(-w * 0.5, 0, w * 0.55, h * 0.5, -0.35, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.ellipse(w * 0.5, 0, w * 0.55, h * 0.5, 0.35, 0, Math.PI * 2); ctx.fill()
      ctx.strokeStyle = 'rgba(30,20,50,0.8)'
      ctx.lineWidth = g.S(0.9)
      ctx.beginPath(); ctx.moveTo(0, -h * 0.4); ctx.lineTo(0, h * 0.4); ctx.stroke()
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  _drawFireflies(ctx, g) {
    for (const f of this.fireflies) {
      const x = f.x + Math.sin(this.t * f.speed + f.phase) * f.drift
      const y = f.y + Math.cos(this.t * f.speed * 0.7 + f.phase * 1.3) * f.drift * 0.6
      const a = 0.22 + 0.32 * (0.5 + 0.5 * Math.sin(this.t * f.speed * 2.4 + f.phase))
      const cx = g.X(x), cy = g.Y(y)
      // 外晕 + 实心光点
      ctx.globalAlpha = a * 0.35
      ctx.fillStyle = f.color
      ctx.beginPath(); ctx.arc(cx, cy, g.S(f.r * 2.6), 0, Math.PI * 2); ctx.fill()
      ctx.globalAlpha = a
      ctx.beginPath(); ctx.arc(cx, cy, g.S(f.r), 0, Math.PI * 2); ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  // ========== 【小值IP融合】树顶守护灵（星辉 / 万象 阶段专属）==========
  //   纯 canvas 几何绘制，不依赖任何图片资源：
  //   - 身体：小值同款圆钝四角星（xiaozhiStar4Path）+ 顶部高光渐变（严格对齐IP §2.2）
  //   - 面部：两个大圆眼（眼白#FFFFFF + 瞳孔#1A1A2E + 左上小高光），对齐 IP §2.4
  //   - 腮红：左右两肩内侧 #FFB6D5 椭圆，增强温度感
  //   - 姿态：坐在树冠顶端（不随整树摆动，观察者视角），轻微上下浮动 + 左右轻摇
  //   - 万象阶段：周围额外环绕 2–3 颗小星星（对齐 IP 表情规范"成长表情周围可带小星星"）
  _drawXiaozhiGuardian(ctx, g) {
    const fx = this._fx()
    if (!fx.xiaozhiGuardian || !this.layout.canopy) return
    const { cx, cy, ry } = this.layout.canopy
    const palette = this._palette()
    const gs = this.layout.scale || 1

    // 守护灵尺寸：星辉较小(r=14)，万象更大(r=20)
    const isCosmos = this.skin && this.skin.key === 'cosmos'
    const baseR = isCosmos ? 20 : 14
    const r = g.S(baseR * Math.min(1.2, 0.85 + gs * 0.2))

    // 位置：树冠顶部正上方，略微偏右（视觉重心平衡）
    //   浮动：上下正弦浮动 6–8px，左右轻摇 2–3px，呼吸脉冲 3.2%
    const floatY = 4 + Math.sin(this.t * 1.6) * 6
    const swayX = Math.sin(this.t * 1.2) * 2.6
    const breath = 1 + 0.032 * Math.sin(this.t * 1.8)
    const headX = g.X(cx + 6 + swayX)
    const headY = g.Y(cy - ry - 10) - floatY

    ctx.save()
    ctx.translate(headX, headY)
    ctx.scale(breath, breath)
    // 宽高比按IP规范：身高≈1.2倍身宽
    ctx.scale(0.92, 1.1)

    // 1) 外柔光：小值紫 + 腮红粉的混合径向渐变，让守护灵从夜景背景里"浮起来"
    ctx.save()
    ctx.globalAlpha = 0.55
    const aura = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 2.2)
    aura.addColorStop(0, 'rgba(122,87,255,0.28)')
    aura.addColorStop(0.6, 'rgba(255,182,213,0.12)')
    aura.addColorStop(1, 'rgba(90,61,219,0)')
    xiaozhiStar4Path(ctx, r * 1.9)
    ctx.fillStyle = aura
    ctx.fill()
    ctx.restore()

    // 2) 身体本体：线性渐变 顶部#7A57FF（高光）→ 底部#6D4AFF（阴影）
    const body = ctx.createLinearGradient(0, -r * 1.05, 0, r * 1.05)
    body.addColorStop(0, '#7A57FF')
    body.addColorStop(1, '#6D4AFF')
    xiaozhiStar4Path(ctx, r)
    ctx.fillStyle = body
    ctx.fill()
    // 2.5) 1–2px 柔和暗部描边：#5A3DDB 50% 透明度
    ctx.strokeStyle = 'rgba(90,61,219,0.52)'
    ctx.lineWidth = g.S(1.1)
    ctx.stroke()

    // 3) 左上 45° 面部高光条：对齐 IP 规范 §2.3「光源方向左上45°」
    ctx.save()
    ctx.globalAlpha = 0.28
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.ellipse(-r * 0.30, -r * 0.32, r * 0.28, r * 0.18, -0.55, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    // 4) 眼睛：两个大圆眼，间距约等于一个眼球直径，瞳孔左上有白色小高光点
    //   眼球半径 = r * 0.22，瞳孔 = 眼球 50%（对齐 IP §2.4）
    const eyeR = r * 0.22
    const pupilR = eyeR * 0.5
    const eyeY = -r * 0.02
    // 左眼
    ctx.beginPath(); ctx.arc(-r * 0.28, eyeY, eyeR, 0, Math.PI * 2)
    ctx.fillStyle = '#FFFFFF'; ctx.fill()
    ctx.beginPath(); ctx.arc(-r * 0.26, eyeY + r * 0.01, pupilR, 0, Math.PI * 2)
    ctx.fillStyle = '#1A1A2E'; ctx.fill()
    // 左眼高光
    ctx.beginPath(); ctx.arc(-r * 0.32, eyeY - r * 0.06, pupilR * 0.36, 0, Math.PI * 2)
    ctx.fillStyle = '#FFFFFF'; ctx.fill()
    // 右眼
    ctx.beginPath(); ctx.arc(r * 0.28, eyeY, eyeR, 0, Math.PI * 2)
    ctx.fillStyle = '#FFFFFF'; ctx.fill()
    ctx.beginPath(); ctx.arc(r * 0.30, eyeY + r * 0.01, pupilR, 0, Math.PI * 2)
    ctx.fillStyle = '#1A1A2E'; ctx.fill()
    // 右眼高光
    ctx.beginPath(); ctx.arc(r * 0.24, eyeY - r * 0.06, pupilR * 0.36, 0, Math.PI * 2)
    ctx.fillStyle = '#FFFFFF'; ctx.fill()

    // 5) 嘴巴：温和微笑小弧线，位于双眼下方居中（对齐 IP 默认表情"温和微笑"）
    ctx.strokeStyle = '#1A1A2E'
    ctx.lineWidth = g.S(1)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-r * 0.16, r * 0.30)
    ctx.quadraticCurveTo(0, r * 0.44, r * 0.16, r * 0.30)
    ctx.stroke()

    // 6) 腮红：#FFB6D5 左右两个半透明椭圆（对齐 IP §2.2 腮红/点缀）
    ctx.fillStyle = 'rgba(255,182,213,0.55)'
    ctx.beginPath()
    ctx.ellipse(-r * 0.46, r * 0.22, r * 0.15, r * 0.08, 0.3, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(r * 0.46, r * 0.22, r * 0.15, r * 0.08, -0.3, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()

    // 7) 万象阶段专属：守护灵周围环绕 2–3 颗小星星（对齐 IP 成长表情"周围带小星星"）
    if (isCosmos) {
      for (let i = 0; i < 3; i++) {
        const ang = this.t * 0.6 + i * (Math.PI * 2 / 3)
        const sx = headX + Math.cos(ang) * r * 2.4
        const sy = headY + Math.sin(ang) * r * 1.9
        const tw = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(this.t * 2.4 + i * 1.7))
        ctx.save()
        ctx.translate(sx, sy)
        ctx.globalAlpha = tw * 0.85
        // 交替色：金紫粉三色（符合现有成就页"夜间深紫玻璃 + 金紫渐变"基调）
        ctx.fillStyle = i === 0 ? '#fde68a' : (i === 1 ? '#c084fc' : '#ffb6d5')
        star4Path(ctx, g.S(3.2))
        ctx.fill()
        ctx.restore()
      }
      ctx.globalAlpha = 1
    }
  }

  // ========== 【小值IP融合】种子 / 幼苗 孵化光晕 ==========
  //   对齐 effects.xiaozhiHatch 开关：在种子/幼苗周围画双层四角星呼吸环，
  //   外环小值紫(#7A57FF)、内环小值腮红粉(#FFB6D5)，象征"小值孵化陪伴你的成长起点"。
  _drawXiaozhiHatch(ctx, g) {
    const fx = this._fx()
    if (!fx.xiaozhiHatch || !this.layout.sprout) return
    const palette = this._palette()
    const sp = this.layout.sprout
    const bx = g.X(sp.x)
    const by = g.Y(sp.baseY) - g.S(12)
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 1.4)

    ctx.save()
    ctx.translate(bx, by)

    // 外环：小值紫 圆钝四角星，呼吸放大 14%
    const outerR = g.S(42 + pulse * 6)
    ctx.save()
    ctx.globalAlpha = 0.18 + pulse * 0.10
    ctx.scale(0.92, 1.08)
    const outerGrad = ctx.createRadialGradient(0, 0, outerR * 0.2, 0, 0, outerR * 1.1)
    outerGrad.addColorStop(0, 'rgba(122,87,255,0.28)')
    outerGrad.addColorStop(1, 'rgba(122,87,255,0)')
    xiaozhiStar4Path(ctx, outerR)
    ctx.fillStyle = outerGrad
    ctx.fill()
    // 外环描边：#5A3DDB 深色细描边
    ctx.strokeStyle = 'rgba(90,61,219,0.42)'
    ctx.lineWidth = g.S(1)
    ctx.stroke()
    ctx.restore()

    // 内环：小值腮红粉 圆钝四角星，比外环小约 40%，相位相反呼吸
    const innerPulse = 0.5 + 0.5 * Math.sin(this.t * 1.4 + Math.PI)
    const innerR = g.S(22 + innerPulse * 4)
    ctx.save()
    ctx.globalAlpha = 0.24 + innerPulse * 0.12
    ctx.scale(0.9, 1.1)
    ctx.rotate(Math.PI / 4)  // 内环斜 45°，和外环错开角度更有层次
    const innerGrad = ctx.createRadialGradient(0, 0, innerR * 0.2, 0, 0, innerR * 1.1)
    innerGrad.addColorStop(0, 'rgba(255,182,213,0.34)')
    innerGrad.addColorStop(1, 'rgba(255,182,213,0)')
    xiaozhiStar4Path(ctx, innerR)
    ctx.fillStyle = innerGrad
    ctx.fill()
    ctx.restore()

    ctx.restore()
  }

  _drawEffects(ctx, g) {
    // 挂树飞行中的光点（跟随果实 tier 色）
    const ha = this.hangAnim
    if (ha && !ha.landed) {
      const pos = this._hangPos(ha)
      const halo = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, g.S(16))
      halo.addColorStop(0, `rgba(${ha.theme.glow},0.65)`)
      halo.addColorStop(1, `rgba(${ha.theme.glow},0)`)
      ctx.beginPath(); ctx.arc(pos.x, pos.y, g.S(16), 0, Math.PI * 2); ctx.fillStyle = halo; ctx.fill()
      ctx.beginPath(); ctx.arc(pos.x, pos.y, g.S(5.5), 0, Math.PI * 2); ctx.fillStyle = '#fff7d6'; ctx.fill()
    }

    // 涟漪（跟随果实 tier 色）
    for (const r of this.ripples) {
      if (r.t < 0) continue
      const p = Math.min(1, r.t / r.dur)
      ctx.beginPath()
      ctx.arc(r.x, r.y, g.S(8) + easeOutCubic(p) * g.S(34), 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(${r.color || '252,211,77'},${(1 - p) * 0.55})`
      ctx.lineWidth = g.S(1.6) * (1 - p * 0.5)
      ctx.stroke()
    }

    // 粒子
    for (const p of this.particles) {
      const a = (1 - p.life / p.maxLife) * (p.alpha || 1)
      ctx.globalAlpha = Math.max(0, a)
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  // 海报静态帧：固定时间相位，无动画状态，复用同一套绘制
  static renderFrame(ctx, W, H, pinned, skin) {
    const scene = new TreeScene()
    scene.attach({ canvas: null, ctx, W, H })
    scene.setSkin(skin || DEFAULT_SKIN)
    scene.setFruits(pinned)
    scene.t = 1.6
    scene._staticMode = true
    scene._draw()
  }
}

module.exports = { TreeScene, BASE_W, BASE_H }
