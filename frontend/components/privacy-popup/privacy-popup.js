// components/privacy-popup/privacy-popup.js - 隐私授权弹窗组件
//
// 两条使用路径：
//   1. 被动路径 show(resolve)
//      由 app.js 的 wx.onNeedPrivacyAuthorize 回调调用，
//      resolve 是微信给的「告知平台用户是否同意」的函数。
//      用户点「同意并继续」（open-type="agreePrivacyAuthorization" 按钮）后，
//      用编程式 resolve({ event: 'agree' }) 告知微信，无需 buttonId 匹配，
//      规避「自定义组件内按钮 id 跨作用域找不到 → errno 104」的问题。
//   2. 主动路径 ask()
//      页面在调用隐私接口（如 getPhoneNumber）之前主动弹窗，返回一个 Promise。
//      这条路径没有微信的 resolve，用户点「同意并继续」时，
//      open-type="agreePrivacyAuthorization" 本身已把同意状态同步给微信平台。

Component({
  data: {
    visible: false
  },

  lifetimes: {
    attached() {
      this._resolve = null      // 被动路径：微信的 resolve 函数
      this._askResolve = null   // 主动路径：ask() 返回的 Promise 的 resolve
    }
  },

  methods: {
    /**
     * 【被动路径】显示弹窗（由 app.js 的 wx.onNeedPrivacyAuthorize 调用）
     * @param {Function} resolve - 微信隐私授权 resolve 函数
     */
    show(resolve) {
      // 不覆盖已有的主动路径 Promise（避免与页面 ask() 竞态时互相清空导致卡死）
      this._resolve = resolve
      if (!this._askResolve) this._askResolve = null
      this.setData({ visible: true })
    },

    /**
     * 【主动路径】显示弹窗并等待用户选择
     * 用于页面在调用隐私接口前主动确认，避免「点授权 → 弹隐私 → 同意 → 再点授权」的两段式体验
     * @returns {Promise<boolean>} true=用户同意；false=用户拒绝
     */
    ask() {
      return new Promise((resolve) => {
        // 不覆盖已有的被动路径 resolve（避免与 app.js 的 onNeedPrivacyAuthorize 竞态时互相清空）
        this._askResolve = resolve
        if (!this._resolve) this._resolve = null
        this.setData({ visible: true })
      })
    },

    /**
     * 用户点击「同意并继续」
     * 触发源：按钮 open-type="agreePrivacyAuthorization" 派发的 bindagreeprivacyauthorization 事件
     * （不再用 bindtap：bindtap 会在微信登记按钮按下之前同步执行，导致 errno 104）
     *
     * 这里负责：① 关闭弹窗 ② 回调微信 resolve（被动路径，用编程式同意避免 buttonId 跨组件找不到）③ 兑现 ask 的 Promise
     * open-type 按钮本身已把同意状态同步给微信平台，无需再传 buttonId。
     */
    handleAgree() {
      this._hide()
      if (this._resolve) {
        // 被动路径（onNeedPrivacyAuthorize 给的 resolve）：用「编程式同意」告知微信，
        // 不依赖 buttonId 匹配，规避自定义组件内按钮 id 跨作用域找不到 → errno 104 的风险
        this._resolve({ event: 'agree' })
        this._resolve = null
      }
      if (this._askResolve) {
        this._askResolve(true)
        this._askResolve = null
      }
    },

    /**
     * 用户点击「拒绝」
     */
    handleDisagree() {
      this._hide()
      // 被动路径：用户拒绝时【不调用】微信 resolve（避免部分基础库对
      // resolve({event:'disagree'}) 不支持而抛错）。原隐私接口本就已失败，
      // 用户下次再触发会重新拉起本弹窗，不会造成死锁。
      this._resolve = null
      if (this._askResolve) {
        this._askResolve(false)
        this._askResolve = null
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
