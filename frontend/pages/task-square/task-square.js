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
    pendingCount: 0
  },

  onLoad() {
    if (!checkLogin()) return
    this.initData()
  },

  onShow() {
    if (!checkLogin()) return
    // 每次显示刷新数据
    this.loadTasks()
    if (getCurrentUser().role === 'leader') {
      this.loadPendingCount()
    }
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

  async loadTasks() {
    this.setData({ loading: true })
    try {
      const tasks = await taskApi.listOpen()
      this.setData({ tasks, loading: false })
    } catch (err) {
      console.error('[loadTasks] error:', err)
      this.setData({ loading: false })
    }
  },

  async loadPendingCount() {
    try {
      const pending = await taskApi.listPending()
      this.setData({ pendingCount: pending.length })
    } catch (err) {
      console.error('[loadPendingCount] error:', err)
    }
  },

  onTaskTap(e) {
    const { id } = e.detail.task
    wx.navigateTo({ url: `/pages/task-detail/task-detail?id=${id}` })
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
