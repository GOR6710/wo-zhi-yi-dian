// pages/privacy/privacy.js - 隐私政策与服务协议页面
Page({
  data: {
    type: 'privacy' // privacy=隐私政策, agreement=服务协议
  },

  onLoad(options) {
    if (options.type === 'agreement') {
      wx.setNavigationBarTitle({ title: '服务协议' })
      this.setData({ type: 'agreement' })
    } else {
      wx.setNavigationBarTitle({ title: '隐私政策' })
      this.setData({ type: 'privacy' })
    }
  }
})
