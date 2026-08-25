// pages/achievement-catalog/achievement-catalog.js
const { checkLogin, requireLogin } = require('../../utils/auth')
const { catalogApi } = require('../../services/api')

const CATEGORIES = [
  { key: '', label: '全部' },
  { key: 'task', label: '任务' },
  { key: 'certify', label: '认证' },
  { key: 'sign_in', label: '签到' },
  { key: 'pvp', label: 'PVP' },
  { key: 'social', label: '社交' },
  { key: 'growth', label: '成长' }
]

const RARITY_LABELS = {
  common: { label: '普通', color: '#9CA3AF', bg: '#F3F4F6' },
  rare: { label: '稀有', color: '#4A6CF7', bg: '#E8EDFE' },
  epic: { label: '史诗', color: '#7C5CFC', bg: '#F0EDFF' },
  legend: { label: '传说', color: '#FF9500', bg: '#FFF4E6' }
}

Page({
  data: {
    categories: CATEGORIES,
    activeCategory: '',
    achievements: [],
    filtered: [],
    loading: true,
    // 统计
    total: 0,
    unlocked: 0,
    percent: 0,
    rarityStats: {}
  },

  onLoad() {
    if (!checkLogin({ redirect: true })) return
    this.loadData()
  },

  onShow() {
    if (checkLogin()) {
      this.loadData()
    }
  },

  async loadData() {
    this.setData({ loading: true })
    try {
      await Promise.all([
        this.loadList(),
        this.loadProgress()
      ])
    } catch (err) {
      console.error('[loadData] error:', err)
    } finally {
      this.setData({ loading: false })
    }
  },

  async loadList() {
    try {
      const res = await catalogApi.list('')
      const achievements = (res || []).map(item => ({
        ...item,
        rarityLabel: RARITY_LABELS[item.rarity]?.label || '普通',
        rarityColor: RARITY_LABELS[item.rarity]?.color || '#9CA3AF',
        rarityBg: RARITY_LABELS[item.rarity]?.bg || '#F3F4F6'
      }))

      this.setData({
        achievements,
        filtered: achievements
      })
      this.computeRarityStats(achievements)
    } catch (err) {
      console.error('[loadList] error:', err)
    }
  },

  async loadProgress() {
    try {
      const res = await catalogApi.getProgress()
      if (res) {
        const total = res.total || 0
        const unlocked = res.unlocked || 0
        this.setData({
          total,
          unlocked,
          percent: total > 0 ? Math.round((unlocked / total) * 100) : 0
        })
      }
    } catch (err) {
      console.error('[loadProgress] error:', err)
    }
  },

  computeRarityStats(achievements) {
    const stats = {}
    for (const item of achievements) {
      if (!stats[item.rarity]) {
        stats[item.rarity] = { total: 0, unlocked: 0 }
      }
      stats[item.rarity].total++
      if (item.unlocked) stats[item.rarity].unlocked++
    }
    this.setData({ rarityStats: stats })
  },

  switchCategory(e) {
    const key = e.currentTarget.dataset.key
    const filtered = key
      ? this.data.achievements.filter(a => a.category === key)
      : this.data.achievements

    this.setData({
      activeCategory: key,
      filtered
    })
  },

  onTapAchievement(e) {
    const item = e.currentTarget.dataset.item
    if (!item.unlocked) {
      wx.showToast({
        title: `未解锁：${item.unlock_condition || '继续努力！'}`,
        icon: 'none',
        duration: 2000
      })
    } else {
      wx.showToast({
        title: `已解锁：${item.name}`,
        icon: 'none'
      })
    }
  },

  onShareAppMessage() {
    return {
      title: `我在「我值一点」已收集 ${this.data.unlocked}/${this.data.total} 个成就！`,
      path: '/pkg-achv/achievement-catalog/achievement-catalog'
    }
  }
})