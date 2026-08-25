// components/privacy-popup/privacy-popup.js - 隐私授权弹窗组件
Component({
  data: {
    visible: false
  },

  lifetimes: {
    attached() {
      this._resolve = null
    }
  },

  methods: {
    /**
     * 显示弹窗（由 app.js 的 onNeedPrivacyAuthorization 调用）
     * @param {Function} resolve - 隐私授权 resolve 函数
     */
    show(resolve) {
      this._resolve = resolve
      this.setData({ visible: true })
    },

    /**
     * 用户点击「同意并继续」
     * open-type="agreePrivacyAuthorization" 已由微信系统处理授权
     * 此处只需关闭弹窗并 resolve
     */
    handleAgree() {
      this._hide()
      if (this._resolve) {
        this._resolve({ event: 'agree', buttonId: 'agree-btn' })
        this._resolve = null
      }
    },

    /**
     * 用户点击「拒绝」
     */
    handleDisagree() {
      this._hide()
      if (this._resolve) {
        this._resolve({ event: 'disagree' })
        this._resolve = null
      }
    },

    /**
     * 查看隐私政策全文
     */
    viewPrivacy() {
      wx.navigateTo({ url: '/pkg-mine/privacy/privacy?type=privacy' })
    },

    _hide() {
      this.setData({ visible: false })
    }
  }
})
