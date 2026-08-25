// pages/achievements/tree-skins.js · 成就树皮肤体系（八阶段）
// 严格对齐《积分体系方案 v2.0》§4.2 等级阶梯 + §4.3 成就树皮肤系统：
//   种子 Lv.1-4 (3槽) → 幼苗 Lv.5-9 (5槽) → 小树 Lv.10-14 (8槽+季节) → 青树 Lv.15-19 (12槽+蝴蝶)
//   → 繁花 Lv.20-29 (16槽+花瓣) → 金叶 Lv.30-39 (20槽+金光) → 星辉 Lv.40-49 (25槽+星轨)
//   → 万象 Lv.50+ (不限槽位+传说光环/星云)
// 皮肤随等级自动成长；槽位上限即「可挂果实数」。

const { GROWTH_STAGES } = require('../../config/growth')

// 万象「无限槽位」的内部技术上限（目前勋章总共 17 枚，30 已远超实际所需）
const COSMOS_SLOT_CAP = 30

const TREE_SKINS = [
  {
    key: 'seed', name: '种子', slots: 3,
    tagline: '土中一颗种子，微微发光',
    // canvasH：画布高度(rpx)。降低画布高度 = 画布矩形整体上移，
    //   避免 canvas（原生组件，层级高于 tabBar）橡皮筋回弹时盖到底部菜单栏。
    // cropTop：裁剪场景顶部无内容的天空(设计px)，小形态主体更饱满
    tree: { kind: 'seed' },
    canvasH: 340, cropTop: 170,
    effects: { halo: 0.5 }
  },
  {
    key: 'sapling', name: '幼苗', slots: 5,
    tagline: '破土而出的嫩芽',
    tree: { kind: 'sprout' },
    canvasH: 360, cropTop: 170,
    effects: { halo: 0.6 }
  },
  {
    key: 'small', name: '小树', slots: 8,
    tagline: '树色随现实季节微调',
    tree: { kind: 'tree', scale: 0.62 },
    canvasH: 440, cropTop: 20,
    effects: { halo: 0.7, seasonal: true }
  },
  {
    key: 'green', name: '青树', slots: 12,
    tagline: '蝴蝶环绕',
    tree: { kind: 'tree', scale: 0.85 },
    canvasH: 480, cropTop: 10,
    effects: { halo: 0.8, seasonal: true, butterflies: 2 }
  },
  {
    key: 'bloom', name: '繁花', slots: 16,
    tagline: '花簇点缀，花瓣飘落',
    tree: { kind: 'tree', scale: 1.0 },
    canvasH: 500, cropTop: 10,
    effects: { halo: 0.9, seasonal: true, butterflies: 4, petals: true, petalColor: '249,168,212', blossoms: true }
  },
  {
    key: 'gold', name: '金叶', slots: 20,
    tagline: '金叶满枝，金光浮动',
    tree: { kind: 'tree', scale: 1.12 },
    canvasH: 500, cropTop: 10,
    effects: { halo: 1.0, seasonal: false, butterflies: 2, petals: true, petalColor: '252,211,77', goldCanopy: true, goldRim: true, goldDust: true }
  },
  {
    key: 'star', name: '星辉', slots: 25,
    tagline: '树冠连接星空',
    tree: { kind: 'tree', scale: 1.18 },
    canvasH: 520, cropTop: 10,
    effects: { halo: 1.1, seasonal: true, butterflies: 2, petals: true, petalColor: '196,181,253', starOrbit: true }
  },
  {
    key: 'cosmos', name: '万象', slots: COSMOS_SLOT_CAP, unlimited: true,
    tagline: '传说光环，星云流转',
    tree: { kind: 'tree', scale: 1.28 },
    canvasH: 540, cropTop: 10,
    effects: { halo: 1.35, seasonal: true, butterflies: 3, petals: true, petalColor: '240,171,252', starOrbit: true, legendHalo: true, nebula: true, goldRim: true, goldDust: true }
  }
]

// minLevel 以 GROWTH_STAGES 为准（保证与其他页面展示的阶段一致）
TREE_SKINS.forEach((s, i) => {
  s.minLevel = (GROWTH_STAGES[i] && GROWTH_STAGES[i].minLevel) || 1
})

// 默认皮肤：青树（12 果实位，用于查看他人主页等无等级场景）
const DEFAULT_SKIN = TREE_SKINS[3]

function getSkinIndexByLevel(level) {
  const lv = Math.max(1, level || 1)
  let idx = 0
  for (let i = 0; i < TREE_SKINS.length; i++) {
    if (lv >= TREE_SKINS[i].minLevel) idx = i
  }
  return idx
}

// ---------- 季节（小树 Lv.10 起，树冠随现实季节微调） ----------
function getSeason(date = new Date()) {
  const m = date.getMonth()
  if (m >= 2 && m <= 4) return 'spring'
  if (m >= 5 && m <= 7) return 'summer'
  if (m >= 8 && m <= 10) return 'autumn'
  return 'winter'
}

// rgb 通道，便于拼 alpha
const SEASON_TINTS = {
  spring: '134,239,172',
  summer: '52,211,153',
  autumn: '245,158,11',
  winter: '125,211,252'
}

// ---------- 参数化树几何 ----------

// 基准树冠叶团（scale=1 时的有机轮廓）
const BASE_BLOBS = [
  { x: 180, y: 118, r: 68 },
  { x: 122, y: 148, r: 54 },
  { x: 238, y: 148, r: 54 },
  { x: 96,  y: 196, r: 44 },
  { x: 264, y: 198, r: 44 },
  { x: 150, y: 192, r: 56 },
  { x: 212, y: 192, r: 56 },
  { x: 180, y: 78,  r: 44 },
  { x: 132, y: 100, r: 40 },
  { x: 230, y: 100, r: 40 }
]

// 树冠顶部高亮小叶团
const BASE_ACCENTS = [
  { x: 150, y: 88, r: 16 }, { x: 214, y: 80, r: 14 }, { x: 108, y: 140, r: 12 }, { x: 254, y: 132, r: 12 }
]

const GROUND_Y = 446

// 环形槽位生成器：果实沿树冠椭圆的环带交错分布，藤蔓挂点在果实内侧半程
// θ 覆盖 左下→顶→右下（避开树干正下方），视觉上果实垂挂在树冠四周
// n ≤ 12 两环，n > 12 三环；各环果实数按环周长（≈rf）比例分配，环间角相位错开，避免相切
function ringSlots(canopy, n) {
  const { cx, cy, rx, ry } = canopy
  //                            rf     角度范围（度）
  const rings = n > 12
    ? [[0.90, 160, 380], [0.58, 160, 380], [0.34, 160, 380]]
    : [[0.85, 160, 380], [0.52, 160, 380]]
  const ringCount = rings.length
  // 按环周长比例分配各环果实数
  const sumRf = rings.reduce((a, r) => a + r[0], 0)
  const perRing = []
  let assigned = 0
  rings.forEach((r, i) => {
    if (i === ringCount - 1) { perRing.push(n - assigned); return }
    const c = Math.max(2, Math.round(n * r[0] / sumRf))
    perRing.push(c)
    assigned += c
  })
  const span = 220
  const ringSlotsArr = rings.map(([rf, a0, a1], r) => {
    const count = perRing[r]
    // 环间相位错开：第 r 环整体偏移本环步距的 r/R
    const offset = r * (span / Math.max(1, count)) / ringCount
    return spreadSlots(count, rf, a0 + offset, a1 + offset)
  })
  // 交错合并：轮流从各环取一个（环内取尽后跳过），分布均匀且支持各环数量不等
  const slots = []
  const cursors = rings.map(() => 0)
  let r = 0
  while (slots.length < n) {
    if (cursors[r] < ringSlotsArr[r].length) {
      slots.push(ringSlotsArr[r][cursors[r]++])
    }
    r = (r + 1) % ringCount
  }
  return slots

  function spreadSlots(count, rf, a0, a1) {
    const arr = []
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1)
      const theta = (a0 + (a1 - a0) * t) * Math.PI / 180
      // 藤蔓挂点：果实与树冠中心的内侧半程
      const anchorRf = rf * 0.5
      arr.push({
        x: cx + rx * rf * Math.cos(theta),
        y: cy + ry * rf * Math.sin(theta),
        anchorX: cx + rx * anchorRf * Math.cos(theta),
        anchorY: cy + ry * anchorRf * Math.sin(theta)
      })
    }
    return arr
  }
}

// 种子/幼苗阶段：果实不挂树，化为低空漂浮的星愿果环绕
function floatSlots(n) {
  const arr = []
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1)
    arr.push({
      x: 104 + t * 152,
      y: 380 - 26 * Math.sin(t * Math.PI),
      float: true
    })
  }
  return arr
}

// 由皮肤参数生成整树几何（树干/树枝/树冠/槽位）
function buildTreeGeometry(skin, slotCount) {
  const n = Math.max(3, Math.min(COSMOS_SLOT_CAP, slotCount || skin.slots))

  if (skin.tree.kind === 'seed' || skin.tree.kind === 'sprout') {
    return {
      kind: skin.tree.kind,
      groundY: GROUND_Y,
      scale: 1,
      fruitR: n > 5 ? 14 : 15,
      showTags: true,
      sprout: { x: 180, baseY: GROUND_Y, h: 52 },
      canopy: null,
      trunk: null,
      branches: [],
      blobs: [],
      accents: [],
      slots: floatSlots(n)
    }
  }

  const s = skin.tree.scale || 1
  const rx = 120 * s
  const ry = 95 * s
  const cx = 180
  // 树冠中心按树高比例上抬，同时保证树冠顶部不超出画布
  let cy = GROUND_Y - (GROUND_Y - 150) * s
  cy = Math.max(cy, ry + 14)
  const trunkTopY = cy + ry * 0.58
  const trunkH = GROUND_Y - trunkTopY
  const sw = Math.max(0.5, Math.min(1.3, s))

  const trunk = { x: 180, baseY: GROUND_Y + 1, topY: trunkTopY, wBase: 12 * sw, wTop: 2.6 * sw }

  // 树枝：从树干上部扇出到树冠（θ 同上，270° 为正上方）
  const branchDefs = [
    { h: 0.04, theta: 203, w: 7 },
    { h: 0.04, theta: 337, w: 7 },
    { h: 0.26, theta: 228, w: 6 },
    { h: 0.26, theta: 312, w: 6 },
    { h: 0.0,  theta: 270, w: 5 }
  ]
  const branches = branchDefs.map(b => {
    const rad = b.theta * Math.PI / 180
    const start = { x: 180, y: trunkTopY + trunkH * (0.10 + b.h) }
    const end = { x: cx + rx * 0.70 * Math.cos(rad), y: cy + ry * 0.70 * Math.sin(rad) }
    const ctrl = { x: (start.x + end.x) / 2 - (end.x - start.x) * 0.10, y: (start.y + end.y) / 2 }
    return { start, ctrl, end, w: Math.max(2.5, b.w * sw) }
  })

  let blobs = BASE_BLOBS.map(b => ({
    x: 180 + (b.x - 180) * s,
    y: cy + (b.y - 150) * s,
    r: Math.max(9, b.r * s)
  }))
  // 小树形减少叶团，避免糊成一团
  if (s < 0.6) blobs = blobs.filter((_, i) => i % 2 === 0)

  const accents = s < 0.6 ? [] : BASE_ACCENTS.map(b => ({
    x: 180 + (b.x - 180) * s,
    y: cy + (b.y - 150) * s,
    r: b.r * s
  }))

  // 果实密度：槽位多时果实适当缩小，且过密时不画名牌（点果实仍可查看名称）
  const density = n > 20 ? 0.72 : (n > 12 ? 0.85 : 1)
  const slots = ringSlots({ cx, cy, rx, ry }, n)

  // 自适应果径：果实再大也不超过最近槽距的 46%（保证任意两颗果实不相撞）
  let minPair = Infinity
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const d = Math.hypot(slots[i].x - slots[j].x, slots[i].y - slots[j].y)
      if (d < minPair) minPair = d
    }
  }
  const baseFruitR = 24 * Math.max(0.62, Math.min(1, s)) * density
  const fruitR = Math.max(9, Math.min(baseFruitR, minPair * 0.46))

  return {
    kind: 'tree',
    groundY: GROUND_Y,
    scale: s,
    fruitR,
    showTags: n <= 12,
    canopy: { cx, cy, rx, ry },
    trunk,
    branches,
    blobs,
    accents,
    slots
  }
}

module.exports = {
  TREE_SKINS,
  DEFAULT_SKIN,
  COSMOS_SLOT_CAP,
  getSkinIndexByLevel,
  getSeason,
  SEASON_TINTS,
  buildTreeGeometry
}
