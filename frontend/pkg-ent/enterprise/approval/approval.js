// pages/enterprise/approval/approval.js
const { enterpriseApi, taskApi } = require('../../../utils/api')
const { guardEnterprise } = require('../../../utils/auth')

const CATEGORY_NAME = { flash: '限时任务', life: '生活任务', basic: '基础任务', biz: '商业任务', sale: '销售任务', project: '项目任务', learn: '学习任务' }
const CATEGORY_COLOR = { flash: 'orange', life: 'green', basic: 'purple', biz: 'blue', sale: 'orange', project: 'blue', learn: 'purple' }
// 标签样式后缀（与 wxss 中 .tag-xxx 对应）
const CATEGORY_TAG = { flash: 'flash', life: 'life', basic: 'basic', biz: 'biz', sale: 'sales', project: 'project', learn: 'study' }

function formatNum(n) {
  return Number(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function formatDate(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}`
}

// 将待审批任务映射为审批中心卡片所需字段
function formatApprovalCard(t) {
  const type = CATEGORY_NAME[t.category] || '任务'
  const rewardParts = []
  if (t.rewardAmount > 0) rewardParts.push('¥' + formatNum(t.rewardAmount))
  if (t.rewardPoints > 0) rewardParts.push(t.rewardPoints + '积分')
  if (t.rewardExp > 0) rewardParts.push(t.rewardExp + '成长')
  const reward = rewardParts.length ? rewardParts.join(' + ') : '无悬赏'
  const initiator = t.publisherName || '未知'

  return {
    id: t.id,
    title: t.title,
    type,
    star: t.starLevel || 1,
    reward,
    initiator,
    avatar: initiator.charAt(0),
    typeClass: CATEGORY_TAG[t.category] || 'basic',
    department: t.publisherDept || '—',
    submitTime: formatDate(t.createdAt),
    reason: `发起人 ${initiator} 提交了「${t.title}」，悬赏 ${reward}，请审批。`,
    avatarColor: CATEGORY_COLOR[t.category] || 'purple'
  }
}

Page({
  data: {
    approvalList: [],
    activeTab: 'approval',
    loading: true,
    // 详情弹窗
    detailVisible: false,
    detailLoading: false,
    taskDetail: null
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
      const { list } = await enterpriseApi.getApprovalList({ page: 1, pageSize: 50 })
      this.setData({
        approvalList: (list || []).map(formatApprovalCard),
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
    if (map[tab] && tab !== 'approval') {
      wx.redirectTo({ url: map[tab] })
    }
  },

  onShowAIAdvice() {
    wx.navigateTo({ url: '/pkg-ent/enterprise/ai/ai' })
  },

  async onExportReport() {
    wx.showLoading({ title: '生成报表...' })
    try {
      const res = await enterpriseApi.exportReport({ type: 'approval' })
      const csv = (res && res.csv) || ''
      if (csv) wx.setClipboardData({ data: csv })
      wx.hideLoading()
      wx.showModal({ title: '报表已生成', content: (res && res.note) || '报表数据已复制到剪贴板', showCancel: false })
    } catch (e) {
      wx.hideLoading()
      wx.showToast({ title: (e && e.message) || '导出失败', icon: 'none' })
    }
  },

  onApproveTask(e) {
    const taskId = e.currentTarget.dataset.id
    const action = e.currentTarget.dataset.action
    if (action === 'reject') {
      wx.showModal({
        title: '驳回任务',
        editable: true,
        placeholderText: '请填写驳回原因（10-200字）',
        success: async (res) => {
          if (!res.confirm) return
          const reason = (res.content || '').trim()
          if (!reason) {
            wx.showToast({ title: '请填写驳回原因', icon: 'none' })
            return
          }
          await this.doApprove(taskId, 'reject', reason)
        }
      })
    } else {
      wx.showModal({
        title: '通过审批',
        content: '确定要通过该任务吗？通过后任务将发布到任务广场。',
        success: async (res) => {
          if (!res.confirm) return
          await this.doApprove(taskId, 'approve')
        }
      })
    }
  },

  /**
   * 点击卡片查看任务详情
   */
  async onCardTap(e) {
    const taskId = e.currentTarget.dataset.id
    if (!taskId || this.data.detailLoading) return

    this.setData({ detailVisible: true, detailLoading: true, taskDetail: null })
    try {
      const detail = await taskApi.getDetail(taskId)
      this.setData({
        taskDetail: this.formatDetail(detail),
        detailLoading: false
      })
    } catch (err) {
      this.setData({ detailVisible: false, detailLoading: false })
      wx.showToast({ title: (err && err.message) || '加载详情失败', icon: 'none' })
    }
  },

  /**
   * 格式化详情数据供弹窗展示
   */
  formatDetail(t) {
    const rewardParts = []
    if (t.rewardAmount > 0) rewardParts.push('¥' + formatNum(t.rewardAmount))
    if (t.rewardPoints > 0) rewardParts.push(t.rewardPoints + ' 积分')
    if (t.rewardExp > 0) rewardParts.push(t.rewardExp + ' 经验')

    return {
      id: t.id,
      title: t.title,
      type: CATEGORY_NAME[t.category] || '任务',
      typeClass: CATEGORY_TAG[t.category] || 'basic',
      star: t.starLevel || 1,
      difficultyText: ['', '简单', '中等', '困难'][t.difficulty] || '中等',
      reward: rewardParts.length ? rewardParts.join(' + ') : '无悬赏',
      bountyBonusPercent: t.bountyBonusPercent || 0,
      description: t.description || '（发起人未填写任务描述）',
      requirement: t.requirement || '',
      milestones: (t.milestones || []).map((m, i) => ({
        order: m.order || i + 1,
        title: m.title || m.text || m.description || `节点 ${i + 1}`,
        description: m.description || ''
      })),
      deadline: formatDate(t.deadline),
      publisherName: t.publisherName || '未知',
      publisherDept: t.publisherDept || '—',
      submitTime: formatDate(t.createdAt)
    }
  },

  onCloseDetail() {
    this.setData({ detailVisible: false, taskDetail: null })
  },

  /**
   * 弹窗内审批（复用列表审批逻辑，成功后关闭弹窗）
   */
  onDetailApprove(e) {
    const action = e.currentTarget.dataset.action
    const taskId = this.data.taskDetail && this.data.taskDetail.id
    if (!taskId) return
    // 构造与列表按钮一致的事件结构，复用 onApproveTask
    this.onApproveTask({ currentTarget: { dataset: { id: taskId, action } } })
  },

  async doApprove(taskId, action, reason) {
    wx.showLoading({ title: action === 'approve' ? '审批中...' : '驳回中...' })
    try {
      if (action === 'approve') {
        await enterpriseApi.approveTask(taskId)
      } else {
        await enterpriseApi.rejectTask(taskId, reason)
      }
      const approvalList = this.data.approvalList.filter(item => item.id !== taskId)
      this.setData({
        approvalList,
        // 若详情弹窗打开的是该任务，一并关闭
        ...(this.data.taskDetail && this.data.taskDetail.id === taskId
          ? { detailVisible: false, taskDetail: null }
          : {})
      })
      wx.hideLoading()
      wx.showToast({ title: action === 'approve' ? '审批通过' : '已驳回', icon: 'success' })
    } catch (e) {
      wx.hideLoading()
      wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' })
    }
  },

  onPullDownRefresh() {
    this.loadData().then(() => wx.stopPullDownRefresh())
  }
})
