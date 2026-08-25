// pages/invite-gate/invite-gate.js - V1.1.0 内测邀请码门禁页
// 登录成功后若 invite.checkStatus 返回 verified=false，强制进入本页，
// 校验通过前无法进入任何业务页面（本页用 redirectTo 打开，无返回箭头）。
const { inviteApi } = require('../../services/api')

const CODE_LENGTH = 6

Page({
  data: {
    code: '',
    codeChars: ['', '', '', '', '', ''],  // 用于分格展示
    focus: true,
    loading: false,
    errorMsg: '',
    // 从 login 页透传：校验通过后要走的下一步（onboarding | home）
    next: 'home'
  },

  onLoad(options) {
    this.setData({ next: options.next || 'home' })
    // 支持通过扫码/分享链接带码进入：?code=XXXXXX
    if (options.code) {
      const c = String(options.code).toUpperCase().slice(0, CODE_LENGTH)
      this.setData({ code: c, codeChars: this.splitCode(c) })
    }
  },

  splitCode(code) {
    const arr = new Array(CODE_LENGTH).fill('')
    for (let i = 0; i < code.length && i < CODE_LENGTH; i++) arr[i] = code[i]
    return arr
  },

  // 输入：统一转大写、过滤非法字符、限长
  // 注意：受控 input 必须 return 处理后的值，让框架直接同步输入框显示；
  // 仅靠 setData 回写 value 会在部分安卓机型上打断输入法组合（拼音上不了屏，
  // 表现为「输入不进去」），这是微信官方文档明确的机型兼容坑。
  onInput(e) {
    const raw = (e.detail.value || '')
      .toUpperCase()
      .replace(/[^0-9A-Z]/g, '')
      .slice(0, CODE_LENGTH)
    this.setData({ code: raw, codeChars: this.splitCode(raw), errorMsg: '' })
    // 输满自动提交，减少一次点击
    if (raw.length === CODE_LENGTH) {
      this.handleVerify()
    }
    return raw
  },

  // 点击分格区域重新聚焦输入
  focusInput() {
    this.setData({ focus: false })
    setTimeout(() => this.setData({ focus: true }), 30)
  },

  async handleVerify() {
    if (this.data.loading) return
    const code = this.data.code
    if (code.length !== CODE_LENGTH) {
      this.setData({ errorMsg: `请输入 ${CODE_LENGTH} 位邀请码` })
      return
    }

    this.setData({ loading: true, errorMsg: '' })
    try {
      const res = await inviteApi.verify(code)
      // cloud.call 已剥离 code/message 外层，这里 res 是 data 部分
      wx.showToast({ title: '激活成功', icon: 'success' })

      // 邀请码可预绑组织：写入全局，onboarding 页可跳过选企业步骤
      const app = getApp()
      if (res && res.boundOrgId) {
        app.globalData.inviteBoundOrg = { orgId: res.boundOrgId, orgName: res.boundOrgName || '' }
      }
      if (app.globalData.userInfo) {
        app.globalData.userInfo.inviteVerified = true
        app.setLogin(app.globalData.userInfo)
      }

      setTimeout(() => this.goNext(), 600)
    } catch (err) {
      // cloud.call 抛出的 err.message 即后端 message（如"邀请码不存在"）
      const msg = (err && err.message) || '校验失败，请重试'
      console.error('[invite-gate] verify failed:', err)
      this.setData({ loading: false, errorMsg: msg })
      // 错误时清空输入，方便重输
      wx.vibrateShort({ type: 'medium', fail: () => {} })
    }
  },

  goNext() {
    if (this.data.next === 'onboarding') {
      // 新用户流程：走 onboarding-welcome 引导页
      wx.redirectTo({ url: '/pages/onboarding-welcome/onboarding-welcome' })
    } else {
      // 老用户（next=home）：不再硬跳任务页，优先恢复用户上次访问的页面
      const app = getApp()
      if (typeof app.restoreLastRoute === 'function') {
        // 先打 inviteVerified 标记，避免 App.onShow 里 guardInviteGate 再次跳转
        app.globalData.inviteVerified = true
        wx.setStorageSync('inviteVerified', true)
        // 调用全局恢复：无历史记录或失败兜底回任务页
        app.restoreLastRoute({ silent: true, fallbackToTask: true })
      } else {
        // 极端兜底：全局方法不存在，回原逻辑跳任务页
        wx.reLaunch({ url: '/pages/task-square/task-square' })
      }
    }
  },

  // 没有邀请码 → 引导联系管理员
  onNoCode() {
    wx.showModal({
      title: '如何获取邀请码',
      content: '「我值一点」目前处于内测阶段，仅开放 20 个名额。请联系你所在企业的管理员获取邀请码，或联系我们申请试用。',
      confirmText: '我知道了',
      showCancel: false
    })
  },

  // 退出登录：清空登录态回到登录页，避免用户卡死在门禁页
  onExit() {
    wx.showModal({
      title: '退出登录',
      content: '确定要退出当前微信账号吗？',
      success: (res) => {
        if (!res.confirm) return
        const app = getApp()
        app.clearLogin()
        wx.reLaunch({ url: '/pages/login/login' })
      }
    })
  },

  // 长按邀请码框复制粘贴板内容（方便从聊天里复制过来）
  onPasteFromClipboard() {
    wx.getClipboardData({
      success: (res) => {
        const c = (res.data || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, CODE_LENGTH)
        if (c.length === CODE_LENGTH) {
          this.setData({ code: c, codeChars: this.splitCode(c), errorMsg: '' })
          this.handleVerify()
        } else {
          wx.showToast({ title: '剪贴板内没有有效邀请码', icon: 'none' })
        }
      }
    })
  }
})
