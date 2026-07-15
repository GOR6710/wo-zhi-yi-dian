// pages/enterprise/ai/ai.js
Page({
  /**
   * 页面的初始数据
   */
  data: {
    // AI 建议数据
    aiAdvice: [
      {
        id: 1,
        title: '任务完成情况分析',
        content: '从数据来看，本月任务完成率为 75%，比上月提高了 12%。任务完成最多的是生活任务（完成率 88%），其次是学习任务（完成率 70%）。',
        type: 'analysis'
      },
      {
        id: 2,
        title: '成长趋势分析',
        content: '本周有 327 人打卡学习，比上周增加了 12%。连续打卡 10 天以上的人数有 189 人，占打卡总人数的 58%。',
        type: 'analysis'
      },
      {
        id: 3,
        title: '任务分配建议',
        content: '目前销售任务的完成率只有 60%，建议调整销售任务的目标或增加相应的资源支持。可以考虑将任务拆分为更小的里程碑，以提高完成率。',
        type: 'suggestion'
      },
      {
        id: 4,
        title: '团队协作建议',
        content: '从数据来看，团队协作任务的完成率较高，但参与人数较少。建议增加团队协作任务的数量，或者优化任务的难度和奖励机制，以吸引更多人参与。',
        type: 'suggestion'
      }
    ],
    // 活跃标签页
    activeTab: 'ai'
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
   * 显示详情
   */
  onShowDetail(e) {
    const adviceId = e.currentTarget.dataset.id
    const advice = this.data.aiAdvice.find(item => item.id === adviceId)
    wx.showModal({
      title: advice.title,
      content: advice.content,
      showCancel: false,
      confirmText: '知道了'
    })
  },

  /**
   * 刷新数据
   */
  onRefresh() {
    wx.showLoading({
      title: '分析中...'
    })

    // 模拟刷新数据
    setTimeout(() => {
      // 随机更新一些数据
      const updatedAdvice = [...this.data.aiAdvice]
      updatedAdvice[0].content = `从数据来看，本月任务完成率为 ${Math.floor(Math.random() * 20 + 70)}%，比上月提高了 ${Math.floor(Math.random() * 10 + 5)}%。任务完成最多的是生活任务（完成率 ${Math.floor(Math.random() * 20 + 75)}%），其次是学习任务（完成率 ${Math.floor(Math.random() * 20 + 60)}%）。`
      updatedAdvice[1].content = `本周有 ${Math.floor(Math.random() * 50 + 300)} 人打卡学习，比上周增加了 ${Math.floor(Math.random() * 10 + 5)}%。连续打卡 10 天以上的人数有 ${Math.floor(Math.random() * 50 + 150)} 人，占打卡总人数的 ${Math.floor(Math.random() * 20 + 50)}%。`
      this.setData({
        aiAdvice: updatedAdvice
      })
      wx.hideLoading()
      wx.showToast({
        title: '分析完成',
        icon: 'success'
      })
    }, 2000)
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
