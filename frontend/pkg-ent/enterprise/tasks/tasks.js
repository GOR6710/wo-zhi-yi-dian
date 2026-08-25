// pages/enterprise/tasks/tasks.js
const { enterpriseApi } = require('../../../utils/api')
const { guardEnterprise } = require('../../../utils/auth')

const CATEGORY_NAME = { flash: '限时任务', life: '生活任务', basic: '基础任务', biz: '商业任务', sale: '销售任务', project: '项目任务', learn: '学习任务' }
const CATEGORY_COLOR = { flash: 'orange', life: 'green', basic: 'purple', biz: 'blue', sale: 'orange', project: 'blue', learn: 'purple' }

function formatNum(n) {
  return Number(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

// 将企业端任务格式映射为任务管理页卡片所需字段
function formatTaskCard(t) {
  const statusMap = { completed: '已完成', in_progress: '进行中', open: '进行中', pending: '待审批', cancelled: '已取消' }
  const status = statusMap[t.status] || '进行中'
  let progress, progressText
  if (t.status === 'completed') { progress = 100; progressText = '100% · 已完成' }
  else if (t.status === 'in_progress') { progress = 50; progressText = '50% · 进行中' }
  else if (t.status === 'pending') { progress = 10; progressText = '10% · 待审批' }
  else { progress = 5; progressText = '待认领' }

  const rewardParts = []
  if (t.rewardAmount > 0) rewardParts.push('¥' + formatNum(t.rewardAmount))
  if (t.rewardPoints > 0) rewardParts.push(t.rewardPoints + '积分')
  if (t.rewardExp > 0) rewardParts.push(t.rewardExp + '成长')
  const reward = rewardParts.length ? rewardParts.join(' + ') : '无悬赏'

  return {
    id: t.id,
    name: t.title,
    type: CATEGORY_NAME[t.category] || '任务',
    star: t.starLevel || 1,
    initiator: t.publisherName || '未知',
    status,
    progress,
    progressText,
    reward,
    participants: t.claimerId ? 1 : 0,
    remainingTime: t.status === 'completed' ? '已结算' : (t.status === 'pending' ? '待审批' : '进行中'),
    icon: CATEGORY_COLOR[t.category] || 'purple'
  }
}

Page({
  data: {
    taskList: [],
    activeTab: 'tasks',
    loading: true
  },

  onLoad(options) {
    if (!guardEnterprise()) return
    this.loadData()
    this._loaded = true
  },

  onShow() {
    if (this._loaded) this.loadData()
  },

  async loadData() {
    try {
      const { list } = await enterpriseApi.getTaskList({ status: 'all', page: 1, pageSize: 50 })
      this.setData({
        taskList: (list || []).map(formatTaskCard),
        loading: false
      })
    } catch (e) {
      this.setData({ loading: false })
      wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
    }
  },

  onTabChange(e) {
    const tab = e.currentTarget.dataset.tab
    this.setData({ activeTab: tab })
    const map = {
      overview: '/pkg-ent/enterprise/overview/overview',
      tasks: '/pkg-ent/enterprise/tasks/tasks',
      approval: '/pkg-ent/enterprise/approval/approval',
      ranking: '/pkg-ent/enterprise/ranking/ranking'
    }
    if (map[tab] && tab !== 'tasks') {
      wx.redirectTo({ url: map[tab] })
    }
  },

  onShowAIAdvice() {
    wx.navigateTo({ url: '/pkg-ent/enterprise/ai/ai' })
  },

  async onExportReport() {
    wx.showLoading({ title: '生成报表...' })
    try {
      const res = await enterpriseApi.exportReport({ type: 'tasks' })
      const csv = (res && res.csv) || ''
      if (csv) wx.setClipboardData({ data: csv })
      wx.hideLoading()
      wx.showModal({ title: '报表已生成', content: (res && res.note) || '报表数据已复制到剪贴板', showCancel: false })
    } catch (e) {
      wx.hideLoading()
      wx.showToast({ title: (e && e.message) || '导出失败', icon: 'none' })
    }
  },

  onViewTaskDetail(e) {
    const taskId = e.currentTarget.dataset.id
    wx.navigateTo({ url: `/pkg-task/task-detail/task-detail?id=${taskId}` })
  },

  onPullDownRefresh() {
    this.loadData().then(() => wx.stopPullDownRefresh())
  }
})
