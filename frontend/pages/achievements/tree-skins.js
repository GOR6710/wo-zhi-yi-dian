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
    // 小值IP融合：把"地脉琥珀珠"升级为"小值孵化舱"——种子阶段使用小值同款紫粉渐变光晕，
    // 文案口吻从纯写景改为"小值陪你种下第一颗愿果"，呼应小值AI价值伙伴的陪伴定位。
    tagline: '小值为你守着愿力舱，紫粉星芒在种子里轻轻呼吸',
    // canvasH：画布高度(rpx)。降低画布高度 = 画布矩形整体上移，
    //   避免 canvas（原生组件，层级高于 tabBar）橡皮筋回弹时盖到底部菜单栏。
    // cropTop：裁剪场景顶部无内容的天空(设计px)，小形态主体更饱满
    tree: {
      kind: 'seed',
      // 果实阶段设计语言：地脉琥珀珠 → 小值孵化色果，体积更大，悬浮时像被愿力托起。
      fruitScale: 1.34,
      // palette：小值IP主色注入（高光#7A57FF / 阴影#6D4AFF / 暗部#5A3DDB / 腮红#FFB6D5）
      //   种子阶段保留少量琥珀暖调，但光晕glow已切换为小值紫系，让整颗愿果从一开始就有品牌识别。
      palette: {
        glow: '122,87,255',
        inner: '#f5f0ff',
        mid: '#7a57ff',
        outer: '#5a3ddb',
        accent: '#ffb6d5',
        trunkLight: '#b45309',
        trunkDark: '#451a03'
      }
    },
    canvasH: 340, cropTop: 170,
    effects: {
      halo: 0.78,
      rootGlow: true,
      seedRings: true,
      // xiaozhiHatch：种子特有的"小值孵化光晕"——双层紫粉渐变环，模拟小值同款孵化壳
      xiaozhiHatch: true,
      fruitStyle: 'seed-pearl'
    }
  },
  {
    key: 'sapling', name: '幼苗', slots: 5,
    // 小值IP融合：幼苗阶段加入"小值晨露陪你长大"的陪伴感文案
    tagline: '小值蹲在嫩芽旁看晨露，整株冒着会发光的紫星碎',
    tree: {
      kind: 'sprout',
      fruitScale: 1.28,
      // palette：幼苗主体仍为嫩绿，但光晕glow注入小值紫高光，accent使用小值腮红粉
      palette: {
        glow: '122,87,255',
        inner: '#ecfccb',
        mid: '#4ade80',
        outer: '#166534',
        accent: '#ffb6d5',
        trunkLight: '#65a30d',
        trunkDark: '#365314'
      }
    },
    canvasH: 360, cropTop: 170,
    effects: {
      halo: 0.88,
      rootGlow: true,
      dew: true,
      sproutAura: true,
      // xiaozhiHatch：幼苗延续"孵化壳"的柔紫边光，让种子→幼苗的成长有品牌色连续性
      xiaozhiHatch: true,
      fruitStyle: 'dew-drop'
    }
  },
  {
    key: 'small', name: '小树', slots: 8,
    tagline: '月芽小树，枝头像挂着会流光的琉璃果',
    tree: {
      kind: 'tree',
      profile: 'bonsai',
      scale: 0.7,
      canopyRx: 112,
      canopyRy: 82,
      trunkJoin: 0.64,
      fruitScale: 1.22,
      tagMax: 8,
      palette: {
        glow: '125,211,252',
        inner: '#d9f99d',
        mid: '#22c55e',
        outer: '#14532d',
        accent: '#bfdbfe',
        trunkLight: '#65a30d',
        trunkDark: '#365314'
      }
    },
    canvasH: 440, cropTop: 20,
    effects: {
      halo: 0.9,
      seasonal: true,
      butterflies: 1,
      leafSpark: true,
      fruitStyle: 'glass-berry'
    }
  },
  {
    key: 'green', name: '青树', slots: 12,
    tagline: '翡翠树冠像被晨雾洗过，勋章果实有玉芯脉冲',
    tree: {
      kind: 'tree',
      profile: 'jade',
      scale: 0.9,
      canopyRx: 126,
      canopyRy: 102,
      trunkJoin: 0.57,
      fruitScale: 1.18,
      tagMax: 10,
      palette: {
        glow: '45,212,191',
        inner: '#ccfbf1',
        mid: '#14b8a6',
        outer: '#134e4a',
        accent: '#99f6e4',
        trunkLight: '#0f766e',
        trunkDark: '#134e4a'
      }
    },
    canvasH: 480, cropTop: 10,
    effects: {
      halo: 1.02,
      seasonal: true,
      butterflies: 3,
      petals: true,
      petalColor: '110,231,183',
      prismSparkles: true,
      fruitStyle: 'jade-core'
    }
  },
  {
    key: 'bloom', name: '繁花', slots: 16,
    // 小值IP融合：繁花阶段加入小值腮红粉的"花芯"和"小值眨眼看花"的陪伴感文案
    tagline: '小值藏在花浪里wink，每一颗勋章果都有花芯与粉晕',
    tree: {
      kind: 'tree',
      profile: 'bloom',
      scale: 1.02,
      canopyRx: 134,
      canopyRy: 104,
      trunkJoin: 0.55,
      fruitScale: 1.15,
      tagMax: 10,
      // palette：繁花粉色系不变，但accent精确对齐小值腮红#FFB6D5，让花簇有品牌粉的识别
      palette: {
        glow: '244,114,182',
        inner: '#fdf2f8',
        mid: '#ec4899',
        outer: '#831843',
        accent: '#ffb6d5',
        trunkLight: '#be185d',
        trunkDark: '#831843'
      }
    },
    canvasH: 500, cropTop: 10,
    effects: {
      halo: 1.08,
      seasonal: true,
      butterflies: 4,
      petals: true,
      // petalColor：小值腮红粉的花瓣，让整个繁花阶段的飘落粒子有品牌色痕迹
      petalColor: '255,182,213',
      blossoms: true,
      blossomHalo: true,
      fruitStyle: 'petal-orb'
    }
  },
  {
    key: 'gold', name: '金叶', slots: 20,
    // 小值IP融合：金叶阶段加入小值的打卡 wink 设定——"小值举着打卡表帮你数金叶"
    tagline: '小值举着打卡表笑，金叶像王冠铺开，果实有日冕和小值金粉',
    tree: {
      kind: 'tree',
      profile: 'solar',
      scale: 1.12,
      canopyRx: 138,
      canopyRy: 106,
      trunkJoin: 0.55,
      fruitScale: 1.12,
      tagMax: 10,
      palette: {
        glow: '252,211,77',
        inner: '#fef9c3',
        mid: '#f59e0b',
        outer: '#78350f',
        accent: '#fde68a',
        trunkLight: '#d97706',
        trunkDark: '#78350f'
      }
    },
    canvasH: 500, cropTop: 10,
    effects: {
      halo: 1.18,
      seasonal: false,
      butterflies: 2,
      petals: true,
      petalColor: '252,211,77',
      goldCanopy: true,
      goldRim: true,
      goldDust: true,
      sunSpokes: true,
      fruitStyle: 'sun-core'
    }
  },
  {
    key: 'star', name: '星辉', slots: 25,
    // 小值IP融合：星辉阶段完全对齐小值主色，文案加入"小值坐在星图上讲你成长的故事"
    tagline: '小值坐在星图上轻晃，树冠里亮着你每一次成长的小星轨',
    tree: {
      kind: 'tree',
      profile: 'star',
      scale: 1.2,
      canopyRx: 142,
      canopyRy: 112,
      trunkJoin: 0.53,
      fruitScale: 1.1,
      tagMax: 8,
      // palette：精准对齐小值IP主色（高光#7A57FF → RGB 122,87,255；阴影#6D4AFF；暗部#5A3DDB；腮红#FFB6D5）
      //   星辉是品牌感最强的阶段，必须让用户一眼就想起"小值"的紫色星星人。
      palette: {
        glow: '122,87,255',
        inner: '#f5f0ff',
        mid: '#7a57ff',
        outer: '#5a3ddb',
        accent: '#ffb6d5',
        trunkLight: '#6d4aff',
        trunkDark: '#5a3ddb'
      }
    },
    canvasH: 520, cropTop: 10,
    effects: {
      halo: 1.26,
      seasonal: true,
      butterflies: 2,
      petals: true,
      // petalColor：小值腮红粉的星屑花瓣
      petalColor: '255,182,213',
      starOrbit: true,
      constellation: true,
      // xiaozhiGuardian：星辉阶段开始在树冠顶显示迷你小值守护灵（canvas 内置绘制，无需图片）
      xiaozhiGuardian: true,
      // xiaozhiStarShell：果实外壳改成小值同款圆钝四角星（品牌轮廓母题）
      xiaozhiStarShell: true,
      fruitStyle: 'star-core'
    }
  },
  {
    key: 'cosmos', name: '万象', slots: COSMOS_SLOT_CAP, unlimited: true,
    // 小值IP融合：万象阶段文案加入"小值长出传说光环，和你一起撑开花冠"，凸显终极陪伴感
    tagline: '小值长出传说光环坐在冠顶，整棵树把星云、极光和你的成就一起盛开花',
    tree: {
      kind: 'tree',
      profile: 'cosmos',
      scale: 1.3,
      canopyRx: 148,
      canopyRy: 118,
      trunkJoin: 0.52,
      fruitScale: 1.14,
      tagMax: 6,
      // palette：终极阶段的紫粉金三色，glow 用小值暗紫(109,74,255 ≈ #6D4AFF) 让光晕更有分量
      palette: {
        glow: '109,74,255',
        inner: '#faf5ff',
        mid: '#a855f7',
        outer: '#3b0764',
        accent: '#ffb6d5',
        trunkLight: '#6d4aff',
        trunkDark: '#5a3ddb'
      }
    },
    canvasH: 540, cropTop: 10,
    effects: {
      halo: 1.42,
      seasonal: true,
      butterflies: 3,
      petals: true,
      // petalColor：小值紫的星云花瓣
      petalColor: '192,132,252',
      starOrbit: true,
      legendHalo: true,
      nebula: true,
      goldRim: true,
      goldDust: true,
      constellation: true,
      auroraVeins: true,
      // xiaozhiGuardian：万象阶段的迷你守护灵更大一圈，会随树冠光晕脉冲呼吸
      xiaozhiGuardian: true,
      // xiaozhiStarShell：超新星果实最外层套小值四角星壳，品牌识别最强
      xiaozhiStarShell: true,
      fruitStyle: 'nova-core'
    }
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

// 不同树形轮廓模板：让每一阶不是“同树换色”，而是树冠结构本身就有识别度。
// 坐标仍以 180/150 为中心基准，buildTreeGeometry 会再按当前皮肤尺寸映射。
const CANOPY_PROFILES = {
  default: BASE_BLOBS,
  bonsai: [
    { x: 180, y: 138, r: 58 },
    { x: 126, y: 158, r: 42 },
    { x: 232, y: 156, r: 42 },
    { x: 92, y: 192, r: 30 },
    { x: 268, y: 190, r: 30 },
    { x: 144, y: 116, r: 30 },
    { x: 216, y: 114, r: 30 }
  ],
  jade: [
    { x: 180, y: 116, r: 72 },
    { x: 126, y: 146, r: 54 },
    { x: 236, y: 146, r: 54 },
    { x: 104, y: 198, r: 42 },
    { x: 256, y: 198, r: 42 },
    { x: 146, y: 192, r: 52 },
    { x: 214, y: 192, r: 52 },
    { x: 180, y: 78, r: 36 },
    { x: 138, y: 92, r: 28 },
    { x: 222, y: 92, r: 28 }
  ],
  bloom: [
    { x: 180, y: 112, r: 76 },
    { x: 124, y: 140, r: 58 },
    { x: 238, y: 140, r: 58 },
    { x: 92, y: 188, r: 44 },
    { x: 268, y: 188, r: 44 },
    { x: 146, y: 188, r: 60 },
    { x: 214, y: 188, r: 60 },
    { x: 180, y: 72, r: 38 },
    { x: 136, y: 90, r: 34 },
    { x: 224, y: 88, r: 34 },
    { x: 180, y: 224, r: 44 }
  ],
  solar: [
    { x: 180, y: 114, r: 78 },
    { x: 120, y: 146, r: 56 },
    { x: 240, y: 146, r: 56 },
    { x: 88, y: 198, r: 40 },
    { x: 272, y: 198, r: 40 },
    { x: 146, y: 194, r: 58 },
    { x: 214, y: 194, r: 58 },
    { x: 180, y: 70, r: 42 },
    { x: 138, y: 92, r: 30 },
    { x: 222, y: 92, r: 30 }
  ],
  star: [
    { x: 180, y: 108, r: 80 },
    { x: 124, y: 138, r: 54 },
    { x: 236, y: 138, r: 54 },
    { x: 100, y: 190, r: 42 },
    { x: 260, y: 190, r: 42 },
    { x: 148, y: 194, r: 56 },
    { x: 212, y: 194, r: 56 },
    { x: 180, y: 64, r: 44 },
    { x: 148, y: 84, r: 24 },
    { x: 212, y: 84, r: 24 }
  ],
  cosmos: [
    { x: 180, y: 108, r: 84 },
    { x: 118, y: 142, r: 60 },
    { x: 242, y: 142, r: 60 },
    { x: 86, y: 196, r: 46 },
    { x: 274, y: 196, r: 46 },
    { x: 144, y: 194, r: 60 },
    { x: 216, y: 194, r: 60 },
    { x: 180, y: 60, r: 46 },
    { x: 140, y: 84, r: 30 },
    { x: 220, y: 84, r: 30 },
    { x: 118, y: 110, r: 24 },
    { x: 242, y: 110, r: 24 }
  ]
}

// 顶部高亮模板：高阶阶段会用更多点位组成“冠光”和“星图”。
const ACCENT_PROFILES = {
  default: BASE_ACCENTS,
  bonsai: [
    { x: 146, y: 106, r: 12 }, { x: 214, y: 102, r: 12 }, { x: 180, y: 86, r: 10 }
  ],
  jade: [
    { x: 144, y: 90, r: 14 }, { x: 216, y: 84, r: 14 }, { x: 108, y: 144, r: 12 }, { x: 252, y: 136, r: 12 }, { x: 180, y: 68, r: 12 }
  ],
  bloom: [
    { x: 144, y: 88, r: 15 }, { x: 216, y: 82, r: 14 }, { x: 108, y: 142, r: 12 }, { x: 252, y: 134, r: 12 }, { x: 180, y: 68, r: 14 }
  ],
  solar: [
    { x: 146, y: 86, r: 16 }, { x: 214, y: 80, r: 15 }, { x: 108, y: 142, r: 11 }, { x: 252, y: 132, r: 11 }, { x: 180, y: 64, r: 13 }
  ],
  star: [
    { x: 148, y: 82, r: 14 }, { x: 212, y: 78, r: 14 }, { x: 180, y: 60, r: 12 }, { x: 112, y: 136, r: 10 }, { x: 248, y: 132, r: 10 }, { x: 180, y: 204, r: 10 }
  ],
  cosmos: [
    { x: 148, y: 80, r: 16 }, { x: 212, y: 74, r: 16 }, { x: 180, y: 56, r: 13 }, { x: 112, y: 136, r: 10 }, { x: 248, y: 132, r: 10 }, { x: 124, y: 100, r: 10 }, { x: 236, y: 98, r: 10 }
  ]
}

// 每个轮廓的树枝扇面也单独定义，保证不同等级的姿态不一样。
const BRANCH_PROFILES = {
  default: [
    { h: 0.04, theta: 203, w: 7 },
    { h: 0.04, theta: 337, w: 7 },
    { h: 0.26, theta: 228, w: 6 },
    { h: 0.26, theta: 312, w: 6 },
    { h: 0.0, theta: 270, w: 5 }
  ],
  bonsai: [
    { h: 0.06, theta: 214, w: 7 },
    { h: 0.06, theta: 326, w: 7 },
    { h: 0.24, theta: 244, w: 5.5 },
    { h: 0.24, theta: 296, w: 5.5 }
  ],
  jade: [
    { h: 0.02, theta: 206, w: 8 },
    { h: 0.02, theta: 334, w: 8 },
    { h: 0.18, theta: 228, w: 6.5 },
    { h: 0.18, theta: 312, w: 6.5 },
    { h: 0.34, theta: 250, w: 5.4 },
    { h: 0.34, theta: 290, w: 5.4 },
    { h: 0.0, theta: 270, w: 5.2 }
  ],
  bloom: [
    { h: 0.02, theta: 204, w: 8 },
    { h: 0.02, theta: 336, w: 8 },
    { h: 0.16, theta: 224, w: 6.8 },
    { h: 0.16, theta: 316, w: 6.8 },
    { h: 0.30, theta: 246, w: 5.6 },
    { h: 0.30, theta: 294, w: 5.6 },
    { h: 0.0, theta: 270, w: 5.4 }
  ],
  solar: [
    { h: 0.02, theta: 200, w: 8.5 },
    { h: 0.02, theta: 340, w: 8.5 },
    { h: 0.16, theta: 220, w: 7.2 },
    { h: 0.16, theta: 320, w: 7.2 },
    { h: 0.30, theta: 244, w: 5.9 },
    { h: 0.30, theta: 296, w: 5.9 },
    { h: 0.0, theta: 270, w: 5.6 }
  ],
  star: [
    { h: 0.02, theta: 205, w: 8.2 },
    { h: 0.02, theta: 335, w: 8.2 },
    { h: 0.16, theta: 226, w: 6.9 },
    { h: 0.16, theta: 314, w: 6.9 },
    { h: 0.32, theta: 248, w: 5.7 },
    { h: 0.32, theta: 292, w: 5.7 },
    { h: 0.0, theta: 270, w: 5.8 }
  ],
  cosmos: [
    { h: 0.00, theta: 204, w: 8.6 },
    { h: 0.00, theta: 336, w: 8.6 },
    { h: 0.14, theta: 224, w: 7.2 },
    { h: 0.14, theta: 316, w: 7.2 },
    { h: 0.28, theta: 246, w: 6.0 },
    { h: 0.28, theta: 294, w: 6.0 },
    { h: 0.0, theta: 270, w: 6.0 }
  ]
}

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
      // 小阶段的漂浮果实直接放大，让低等级时也有“挂上去很值”的视觉反馈。
      fruitR: skin.tree.kind === 'seed' ? 19 : 18,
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

  const tree = skin.tree || {}
  const profile = tree.profile || 'default'
  const s = tree.scale || 1
  const rx = tree.canopyRx || (120 * s)
  const ry = tree.canopyRy || (95 * s)
  const cx = 180
  // 树冠中心按树高比例上抬，同时保证树冠顶部不超出画布
  let cy = GROUND_Y - (GROUND_Y - 150) * s
  cy = Math.max(cy, ry + 14)
  const trunkTopY = cy + ry * (typeof tree.trunkJoin === 'number' ? tree.trunkJoin : 0.58)
  const trunkH = GROUND_Y - trunkTopY
  const sw = Math.max(0.5, Math.min(1.3, s))

  const trunk = { x: 180, baseY: GROUND_Y + 1, topY: trunkTopY, wBase: 12 * sw, wTop: 2.6 * sw }

  // 树枝：从树干上部扇出到树冠（θ 同上，270° 为正上方）
  const branchDefs = BRANCH_PROFILES[profile] || BRANCH_PROFILES.default
  const branches = branchDefs.map(b => {
    const rad = b.theta * Math.PI / 180
    const start = { x: 180, y: trunkTopY + trunkH * (0.10 + b.h) }
    const end = { x: cx + rx * 0.70 * Math.cos(rad), y: cy + ry * 0.70 * Math.sin(rad) }
    const ctrl = { x: (start.x + end.x) / 2 - (end.x - start.x) * 0.10, y: (start.y + end.y) / 2 }
    return { start, ctrl, end, w: Math.max(2.5, b.w * sw) }
  })

  let blobs = (CANOPY_PROFILES[profile] || CANOPY_PROFILES.default).map(b => ({
    x: 180 + (b.x - 180) * s,
    y: cy + (b.y - 150) * s,
    r: Math.max(9, b.r * s)
  }))
  // 小树形减少叶团，避免糊成一团
  if (s < 0.6) blobs = blobs.filter((_, i) => i % 2 === 0)

  const accents = s < 0.6 ? [] : (ACCENT_PROFILES[profile] || ACCENT_PROFILES.default).map(b => ({
    x: 180 + (b.x - 180) * s,
    y: cy + (b.y - 150) * s,
    r: b.r * s
  }))

  // 果实密度：槽位多时果实适当缩小，且过密时不画名牌（点果实仍可查看名称）
  const density = n > 20 ? 0.82 : (n > 12 ? 0.92 : 1.05)
  const slots = ringSlots({ cx, cy, rx, ry }, n)

  // 自适应果径：果实再大也不超过最近槽距的 46%（保证任意两颗果实不相撞）
  let minPair = Infinity
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const d = Math.hypot(slots[i].x - slots[j].x, slots[i].y - slots[j].y)
      if (d < minPair) minPair = d
    }
  }
  // 这次整体把果实再放大一档，并允许不同皮肤单独加成，解决“挂上去太小”的问题。
  const fruitScale = tree.fruitScale || 1
  const baseFruitR = 27.5 * Math.max(0.72, Math.min(1.08, s)) * density * fruitScale
  const fruitR = Math.max(11, Math.min(baseFruitR, minPair * 0.52))

  return {
    kind: 'tree',
    groundY: GROUND_Y,
    scale: s,
    fruitR,
    // 高槽位阶段优先保证画面高级感：标签逐步减少，视觉更干净。
    showTags: n <= (tree.tagMax || 12),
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
