// pages/task-mine/task-mine.js - 我的发布（审批状态跟踪）
const { taskApi } = require('../../services/api')
const { checkLogin } = require('../../utils/auth')

const CATEGORY_NAME = { flash: '限时任务', life: '生活任务', basic: '基础任务', biz: '商业任务', sale: '销售任务', project: '项目任务', learn: '学习任务' }

// 审批状态展示映射
const APPROVAL_STATUS = {
  pending: { text: '审批中', class: 'pending', icon: '🕐' },
  approved: { text: '已通过', class: 'approved', icon: '✅' },
  rejected: { text: '已驳回', class: 'rejected', icon: '❌' }
}

function formatNum(n) {
  return Number(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function formatDate(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}`
}

function formatTaskCard(t) {
  const approval = APPROVAL_STATUS[t.approvalStatus] || APPROVAL_STATUS.approved
  const rewardParts = []
  if (t.rewardAmount > 0) rewardParts.push('¥' + formatNum(t.rewardAmount))
  if (t.rewardPoints > 0) rewardParts.push(t.rewardPoints + '积分')
  if (t.rewardExp > 0) rewardParts.push(t.rewardExp + '成长')

  return {
    id: t.id,
    title: t.title,
    category: CATEGORY_NAME[t.category] || '任务',
    star: t.starLevel || 1,
    reward: rewardParts.length ? rewardParts.join(' + ') : '无悬赏',
    status: t.status,
    approvalStatus: t.approvalStatus || 'approved',
    approvalText: approval.text,
    approvalClass: approval.class,
    approvalIcon: approval.icon,
    approvalReason: t.approvalReason || '',
    rejectedAt: formatDate(t.approvalAt || t.updatedAt),
    createdAt: formatDate(t.createdAt),
    canResubmit: t.approvalStatus === 'rejected'
  }
}

Page({
  data: {
    isGuest: true,
    loading: true,
    list: [],
    // 顶部统计
    totalCount: 0,
    pendingCount: 0,
    rejectedCount: 0
  },

  onLoad() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn })
    if (loggedIn) this.loadData()
    else this.setData({ loading: false })
  },

  onShow() {
    if (checkLogin() && this._loadedOnce) this.loadData()
    this._loadedOnce = true
  },

  async loadData() {
    try {
      const list = await taskApi.listMine()
      const cards = (list || []).map(formatTaskCard)
      this.setData({
        list: cards,
        totalCount: cards.length,
        pendingCount: cards.filter(t => t.approvalStatus === 'pending').length,
        rejectedCount: cards.filter(t => t.approvalStatus === 'rejected').length,
        loading: false
      })
    } catch (err) {
      this.setData({ loading: false })
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' })
    }
  },

  /**
   * 点击卡片：查看任务详情
   */
  onCardTap(e) {
    const { id } = e.currentTarget.dataset
    wx.navigateTo({ url: `/pkg-task/task-detail/task-detail?id=${id}` })
  },

  /**
   * 重新提交审批：跳编辑页（复用 task-create 的重提交模式）
   */
  onResubmit(e) {
    const { id } = e.currentTarget.dataset
    wx.navigateTo({ url: `/pkg-task/task-create/task-create?taskId=${id}&mode=resubmit` })
  },

  onPublish() {
    wx.navigateTo({ url: '/pkg-task/task-create/task-create' })
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  onPullDownRefresh() {
    this.loadData().then(() => wx.stopPullDownRefresh())
  }
})
