// pages/enterprise/tasks/tasks.js
Page({
  /**
   * 页面的初始数据
   */
  data: {
    // 任务列表数据
    taskList: [
      {
        id: 1,
        name: '本月签下 10 个新客户',
        type: '销售任务',
        star: 3,
        initiator: '王大锤',
        status: '进行中',
        progress: 70,
        progressText: '70% · 7/10',
        reward: '¥5,000',
        participants: 12,
        remainingTime: '9天',
        icon: 'orange'
      },
      {
        id: 2,
        name: '每日晨跑 5 公里',
        type: '生活任务',
        star: 1,
        initiator: '李小白',
        status: '进行中',
        progress: 88,
        progressText: '88% · 22/25',
        reward: '¥500',
        participants: 38,
        remainingTime: '3天',
        icon: 'green'
      },
      {
        id: 3,
        name: '完成《销售心理学》读书笔记',
        type: '学习任务',
        star: 2,
        initiator: '张小英',
        status: '已完成',
        progress: 100,
        progressText: '100% · 已完成',
        reward: '¥2,000',
        participants: 25,
        remainingTime: '7/14 已结算',
        icon: 'purple'
      },
      {
        id: 4,
        name: '开发新客户跟进系统 V2',
        type: '项目任务',
        star: 3,
        initiator: '陈技术',
        status: '进行中',
        progress: 45,
        progressText: '45% · 9/20',
        reward: '¥5,000',
        participants: 5,
        remainingTime: '21天',
        icon: 'blue'
      }
    ],
    // 活跃标签页
    activeTab: 'tasks'
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    // 加载数据
    this.loadData()
  },

  /**
   * 加载数据
   */
  loadData() {
    // 这里可以调用后端接口获取真实数据
    // 暂时使用模拟数据
  },

  /**
   * 切换标签页
   */
  onTabChange(e) {
    const tab = e.currentTarget.dataset.tab
    this.setData({
      activeTab: tab
    })
    // 根据标签页切换跳转
    switch (tab) {
      case 'overview':
        wx.navigateTo({
          url: '/pages/enterprise/overview/overview'
        })
        break
      case 'tasks':
        // 已经在当前页面
        break
      case 'approval':
        wx.navigateTo({
          url: '/pages/enterprise/approval/approval'
        })
        break
      case 'ranking':
        wx.navigateTo({
          url: '/pages/enterprise/ranking/ranking'
        })
        break
    }
  },

  /**
   * 显示AI建议
   */
  onShowAIAdvice() {
    wx.navigateTo({
      url: '/pages/enterprise/ai/ai'
    })
  },

  /**
   * 导出报表
   */
  onExportReport() {
    wx.showToast({
      title: '导出功能开发中',
      icon: 'none'
    })
  },

  /**
   * 查看任务详情
   */
  onViewTaskDetail(e) {
    const taskId = e.currentTarget.dataset.id
    wx.navigateTo({
      url: `/pages/task-detail/task-detail?id=${taskId}`
    })
  },

  /**
   * 生命周期函数--监听页面初次渲染完成
   */
  onReady() {

  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {

  },

  /**
   * 生命周期函数--监听页面隐藏
   */
  onHide() {

  },

  /**
   * 生命周期函数--监听页面卸载
   */
  onUnload() {

  },

  /**
   * 页面相关事件处理函数--监听用户下拉动作
   */
  onPullDownRefresh() {

  },

  /**
   * 页面上拉触底事件的处理函数
   */
  onReachBottom() {

  },

  /**
   * 用户点击右上角分享
   */
  onShareAppMessage() {

  }
})
