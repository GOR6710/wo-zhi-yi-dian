const { checkLogin, getCurrentUser } = require('../../utils/auth')
const { taskApi } = require('../../services/api')

Page({
  data: {
    tasks: [],
    loading: true,
    role: '',
    orgName: '',
    greeting: '',
    roleText: '',
    pendingCount: 0,
    loadedAt: 0
  },

  onLoad() {
    if (!checkLogin()) return
    this.initData()
    this.refreshData(true)
  },

  onShow() {
    if (!checkLogin()) return
    // 30 秒内重复进入复用缓存，超过或首次则刷新
    this.refreshData()
  },

  refreshData(force = false) {
    const now = Date.now()
    const stale = !this.data.loadedAt || now - this.data.loadedAt > 30000
    const empty = this.data.tasks.length === 0
    if (!force && !stale && !empty) return

    this.setData({ loading: true })

    // 主请求：必须成功的任务列表
    const mainPromise = taskApi.listOpen()

    // 辅助请求：仅领导可见，失败不影响主流程
    let pendingPromise = null
    if (this.data.role === 'leader') {
      pendingPromise = taskApi.listPending().catch(err => {
        console.warn('[refreshData] listPending 跳过（非领导或请求失败）:', err.message || err)
        return []
      })
    }

    Promise.all([mainPromise, pendingPromise])
      .then(([tasks, pending]) => {
        const update = { tasks, loadedAt: now, loading: false }
        if (pending !== null && Array.isArray(pending)) update.pendingCount = pending.length
        this.setData(update)
      })
      .catch(err => {
        // 主请求（listOpen）失败才报错
        console.error('[refreshData] 加载失败:', err)
        this.setData({ loading: false })
        wx.showToast({ title: '加载失败，请下拉重试', icon: 'none' })
      })
  },

  initData() {
    const user = getCurrentUser()
    const hour = new Date().getHours()
    let greeting = '你好'
    if (hour < 6) greeting = '凌晨好'
    else if (hour < 12) greeting = '早上好'
    else if (hour < 14) greeting = '中午好'
    else if (hour < 18) greeting = '下午好'
    else greeting = '晚上好'

    this.setData({
      role: user.role,
      orgName: user.orgName || '我值一点',
      greeting: `${greeting}，${user.nickname || '同学'}`,
      roleText: user.role === 'leader' ? '领导' : '员工'
    })
  },

  onTaskTap(e) {
    const task = e.detail && e.detail.task
    if (!task || !task.id) {
      console.warn('[onTaskTap] 无效的任务数据:', e.detail)
      return
    }
    wx.navigateTo({ url: `/pages/task-detail/task-detail?id=${task.id}` })
  },

  goCreateTask() {
    wx.navigateTo({ url: '/pages/task-create/task-create' })
  },

  goPending() {
    // 跳转到待认证列表 - 复用任务详情页处理
    wx.navigateTo({ url: '/pages/task-certify/task-certify?mode=list' })
  },

  goMyTasks() {
    // 可以在个人中心查看
    wx.switchTab({ url: '/pages/profile/profile' })
  },

  goClaimedTasks() {
    wx.switchTab({ url: '/pages/profile/profile' })
  }
})
