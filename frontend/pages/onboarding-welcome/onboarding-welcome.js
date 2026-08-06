// pages/onboarding-welcome/onboarding-welcome.js
// 新用户首次登录后的欢迎与功能引导流程

Page({
  data: {
    currentStep: 0,
    totalSteps: 5,
    safeBottom: 0
  },

  onLoad() {
    // 获取安全区域高度，避免底部按钮被 home indicator 遮挡
    const sysInfo = wx.getSystemInfoSync()
    this.setData({
      safeBottom: sysInfo.safeArea ? (sysInfo.screenHeight - sysInfo.safeArea.bottom) : 0
    })

    // 安全护栏：已完成引导的用户不应再进入
    const app = getApp()
    const user = app.globalData.userInfo
    if (user && user.orgId) {
      wx.reLaunch({ url: '/pages/task-square/task-square' })
      return
    }
  },

  onChangeStep(e) {
    const step = parseInt(e.currentTarget.dataset.step, 10)
    if (step >= 0 && step < this.data.totalSteps) {
      this.setData({ currentStep: step })
    }
  },

  onNext() {
    const { currentStep, totalSteps } = this.data
    if (currentStep < totalSteps - 1) {
      this.setData({ currentStep: currentStep + 1 })
    } else {
      this.goToOnboarding()
    }
  },

  onPrev() {
    const { currentStep } = this.data
    if (currentStep > 0) {
      this.setData({ currentStep: currentStep - 1 })
    }
  },

  onSkip() {
    this.goToOnboarding()
  },

  onStart() {
    this.goToOnboarding()
  },

  goToOnboarding() {
    wx.navigateTo({
      url: '/pages/onboarding/onboarding'
    })
  }
})
