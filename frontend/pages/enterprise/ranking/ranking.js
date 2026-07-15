// pages/enterprise/ranking/ranking.js
Page({
  /**
   * 页面的初始数据
   */
  data: {
    // 排行榜数据
    rankingData: [
      { id: 1, rank: 1, name: '王大锤', avatar: '王', score: 3150, department: '销售部', rankType: 'gold' },
      { id: 2, rank: 2, name: '李小白', avatar: '李', score: 2580, department: '产品部', rankType: 'silver' },
      { id: 3, rank: 3, name: '张小英', avatar: '张', score: 2210, department: '市场部', rankType: 'bronze' },
      { id: 4, rank: 4, name: '陈技术', avatar: '陈', score: 1980, department: '技术部', rankType: 'normal' },
      { id: 5, rank: 5, name: '刘小花', avatar: '刘', score: 1750, department: '运营部', rankType: 'normal' },
      { id: 6, rank: 6, name: '周大力', avatar: '周', score: 1620, department: '市场部', rankType: 'normal' },
      { id: 7, rank: 7, name: '吴晓东', avatar: '吴', score: 1490, department: '销售部', rankType: 'normal' },
      { id: 8, rank: 8, name: '孙美丽', avatar: '孙', score: 1380, department: '产品部', rankType: 'normal' }
    ],
    // 活跃标签页
    activeTab: 'ranking'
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
        // 已经在当前页面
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
   * 查看用户详情
   */
  onViewUserDetail(e) {
    const userId = e.currentTarget.dataset.id
    wx.showToast({
      title: '查看用户详情功能开发中',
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
