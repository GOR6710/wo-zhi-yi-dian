// pages/enterprise/overview/overview.js
Page({
  /**
   * 页面的初始数据
   */
  data: {
    // KPI 数据
    kpiData: [
      { value: '1,280', label: '任务完成数', trend: '+23%', trendType: 'up', color: 'orange' },
      { value: '327/412', label: '打卡伙伴', trend: '+12%', trendType: 'up', color: 'purple' },
      { value: '¥580,000', label: '奖金池', trend: '+8%', trendType: 'up', color: 'green', subLabel: '预计发放奖金池' },
      { value: '65%', label: '日活率', trend: '+5%', trendType: 'up', color: 'blue', subLabel: '核心指标' }
    ],
    // 任务完成趋势（最近7天）
    taskTrend: [
      { label: '周一', value: 82 },
      { label: '周二', value: 95 },
      { label: '周三', value: 110 },
      { label: '周四', value: 125 },
      { label: '周五', value: 98 },
      { label: '周六', value: 68 },
      { label: '周日', value: 75 }
    ],
    // 成长值发放（最近6月）
    growthTrend: [
      { label: '2月', value: 28000 },
      { label: '3月', value: 35000 },
      { label: '4月', value: 42000 },
      { label: '5月', value: 58000 },
      { label: '6月', value: 65000 },
      { label: '7月', value: 70000 }
    ],
    // 活跃标签页
    activeTab: 'overview'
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
        // 已经在当前页面
        break
      case 'tasks':
        wx.navigateTo({
          url: '/pages/enterprise/tasks/tasks'
        })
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
