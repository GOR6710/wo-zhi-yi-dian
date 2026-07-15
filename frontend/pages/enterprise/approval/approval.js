// pages/enterprise/approval/approval.js
Page({
  /**
   * 页面的初始数据
   */
  data: {
    // 待审批任务列表
    approvalList: [
      {
        id: 1,
        title: '本月签下 10 个新客户',
        type: '销售',
        star: 3,
        reward: '¥5,000',
        initiator: '王大锤',
        department: '销售部',
        submitTime: '2026/07/12',
        reason: '申请理由：Q3 季度冲刺关键任务，需要公司资源倾斜与团队协作支持',
        avatarColor: 'orange'
      },
      {
        id: 2,
        title: '每日晨跑 5 公里',
        type: '生活',
        star: 1,
        reward: '¥500',
        initiator: '李小白',
        department: '产品部',
        submitTime: '2026/07/13',
        reason: '申请理由：个人健康挑战，希望通过公开承诺提升完成率，带动团队运动氛围',
        avatarColor: 'green'
      },
      {
        id: 3,
        title: '完成《销售心理学》读书笔记',
        type: '学习',
        star: 2,
        reward: '¥2,000',
        initiator: '张小英',
        department: '市场部',
        submitTime: '2026/07/14',
        reason: '申请理由：销售团队能力提升计划，本月读书分享会主题',
        avatarColor: 'purple'
      }
    ],
    // 活跃标签页
    activeTab: 'approval'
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
        // 已经在当前页面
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
   * 审批任务
   */
  onApproveTask(e) {
    const taskId = e.currentTarget.dataset.id
    const action = e.currentTarget.dataset.action
    const actionText = action === 'approve' ? '通过' : '驳回'
    const actionColor = action === 'approve' ? '#10b981' : '#ef4444'

    wx.showModal({
      title: actionText + '审批',
      content: '确定要' + actionText + '该任务吗？',
      success: (res) => {
        if (res.confirm) {
          // 调用后端接口进行审批操作
          this.approveTask(taskId, action)
        }
      }
    })
  },

  /**
   * 调用后端接口审批任务
   */
  async approveTask(taskId, action) {
    try {
      // 这里调用后端接口进行审批操作
      // 暂时使用模拟数据
      wx.showLoading({
        title: '审批中...'
      })

      // 模拟网络请求
      await new Promise(resolve => setTimeout(resolve, 1000))

      // 从列表中移除该任务
      const approvalList = this.data.approvalList.filter(item => item.id !== taskId)
      this.setData({
        approvalList
      })

      wx.hideLoading()
      wx.showToast({
        title: action === 'approve' ? '审批通过' : '审批驳回',
        icon: 'success'
      })
    } catch (error) {
      console.error('审批失败:', error)
      wx.hideLoading()
      wx.showToast({
        title: '审批失败',
        icon: 'none'
      })
    }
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
