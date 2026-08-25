// pages/onboarding/onboarding.js - 首次进入引导：设置企业与身份
const { register, searchOrgs } = require('../../utils/auth')

Page({
  data: {
    step: 1,                 // 1=企业，2=身份
    orgMode: '',             // 'create' | 'join'
    orgName: '',
    joinKeyword: '',
    joinList: [],
    selectedOrg: null,       // { id, name }
    role: '',                // 'admin' | 'employee'
    submitting: false
  },

  onLoad() {
    // 安全护栏：引导页只应在「已登录但未设企业」时进入
    const app = getApp()
    const user = app.globalData.userInfo
    if (user && user.orgId) {
      // 已完成引导：不再硬跳任务页，优先恢复用户上次访问的页面
      if (typeof app.restoreLastRoute === 'function') {
        app.restoreLastRoute({ silent: true, fallbackToTask: true })
      } else {
        // 极端兜底：全局方法不存在时，回原逻辑跳任务页
        wx.reLaunch({ url: '/pages/task-square/task-square' })
      }
      return
    }
    if (!app.globalData.isLogin) {
      // 未登录：先去登录页（登录页自己会处理恢复逻辑）
      wx.reLaunch({ url: '/pages/login/login' })
    }
  },

  // 选择企业方式
  selectOrgMode(e) {
    const mode = e.currentTarget.dataset.mode
    this.setData({ orgMode: mode, selectedOrg: null, joinList: [], joinKeyword: '' })
  },

  onOrgNameInput(e) {
    this.setData({ orgName: e.detail.value })
    // 受控 input 须 return 值，否则部分安卓机型中文输入法组合被打断（吞字）
    return e.detail.value
  },

  onJoinKeywordInput(e) {
    const keyword = e.detail.value
    this.setData({ joinKeyword: keyword, joinList: [] })
    if (this._searchTimer) clearTimeout(this._searchTimer)
    this._searchTimer = setTimeout(() => this.doSearch(keyword), 300)
    return keyword
  },

  async doSearch(keyword) {
    if (!keyword || !keyword.trim()) {
      this.setData({ joinList: [] })
      return
    }
    try {
      const list = await searchOrgs(keyword.trim())
      this.setData({ joinList: list || [] })
    } catch (e) {
      this.setData({ joinList: [] })
    }
  },

  selectOrg(e) {
    const { id, name } = e.currentTarget.dataset
    this.setData({ selectedOrg: { id, name } })
  },

  selectRole(e) {
    this.setData({ role: e.currentTarget.dataset.role })
  },

  // 第一步 → 第二步
  nextStep() {
    const { orgMode, orgName, selectedOrg } = this.data
    if (!orgMode) {
      wx.showToast({ title: '请选择企业方式', icon: 'none' })
      return
    }
    if (orgMode === 'create' && !orgName.trim()) {
      wx.showToast({ title: '请输入企业名称', icon: 'none' })
      return
    }
    if (orgMode === 'join' && !selectedOrg) {
      wx.showToast({ title: '请选择要加入的企业', icon: 'none' })
      return
    }
    this.setData({ step: 2 })
  },

  prevStep() {
    this.setData({ step: 1 })
  },

  // 提交注册
  async submit() {
    const { orgMode, orgName, selectedOrg, role, submitting } = this.data
    if (submitting) return
    if (!role) {
      wx.showToast({ title: '请选择身份', icon: 'none' })
      return
    }

    this.setData({ submitting: true })
    const payload = { orgMode, role }
    if (orgMode === 'create') {
      payload.orgName = orgName.trim()
    } else {
      payload.orgId = selectedOrg.id
    }

    try {
      const res = await register(payload)
      // 成为企业管理员（创始人 / 首个管理员）时，后端会自动开通企业后台网页登录账号。
      // 在此把初始账号密码告诉用户，否则他无法登录企业端网页版。
      if (res && res.adminAccount && !res.adminAccount.alreadyProvisioned) {
        const acc = res.adminAccount
        wx.showModal({
          title: '企业后台账号已创建',
          content: `登录账号：${acc.username}\n初始密码：${acc.initialPassword}\n（首次登录网页后台后请修改密码）`,
          confirmText: '我知道了',
          showCancel: false,
          success: () => {
            wx.reLaunch({ url: '/pages/task-square/task-square' })
          }
        })
      } else {
        wx.showToast({ title: '设置成功', icon: 'success' })
        setTimeout(() => {
          wx.reLaunch({ url: '/pages/task-square/task-square' })
        }, 600)
      }
    } catch (err) {
      this.setData({ submitting: false })
      // 企业重名：引导切换到加入模式
      if (err && err.code === 409 && err.data) {
        wx.showModal({
          title: '企业已存在',
          content: `「${err.data.orgName}」已存在，是否切换到加入模式？`,
          confirmText: '去加入',
          success: (res) => {
            if (res.confirm) {
              this.setData({
                step: 1,
                orgMode: 'join',
                selectedOrg: { id: err.data.orgId, name: err.data.orgName },
                orgName: ''
              })
            }
          }
        })
      } else {
        wx.showToast({ title: (err && err.message) || '设置失败', icon: 'none' })
      }
    }
  }
})
