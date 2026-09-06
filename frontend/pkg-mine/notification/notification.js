// pages/notification/notification.js - 消息中心
const { notificationApi } = require('../../services/api')
const { checkLogin, reviewOrgJoin, reviewAdminRequest } = require('../../utils/auth')
const { uploadLicense } = require('../../utils/orgCert')

function formatTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const now = new Date()
  const p = (n) => String(n).padStart(2, '0')
  const sameDay = d.toDateString() === now.toDateString()
  if (sameDay) return `${p(d.getHours())}:${p(d.getMinutes())}`
  const yesterday = new Date(now.getTime() - 86400000)
  if (d.toDateString() === yesterday.toDateString()) return '昨天'
  return `${d.getMonth() + 1}/${d.getDate()}`
}

Page({
  data: {
    isGuest: true,
    loading: true,
    list: [],
    total: 0,
    hasMore: false,
    page: 1,
    loadingMore: false
  },

  onLoad() {
    const loggedIn = checkLogin()
    this.setData({ isGuest: !loggedIn })
    if (loggedIn) this.loadData()
    else this.setData({ loading: false })
  },

  onShow() {
    if (checkLogin()) this.refresh()
  },

  async loadData(page = 1) {
    try {
      const res = await notificationApi.listMine(page, 20)
      // 【V1.6.1】extra.action 提前拍平成 actionText，避免在 WXML 里访问嵌套对象
      const list = (res.list || []).map(m => {
        const action = (m.extra && m.extra.action) || ''
        const actionOrgId = (m.extra && m.extra.orgId) || ''
        const actionTargetOpenid = (m.extra && m.extra.targetOpenid) || ''
        const actionTargetName = (m.extra && m.extra.targetName) || ''
        const actionOrgName = (m.extra && m.extra.orgName) || ''
        let actionText = ''
        if (action === 'org_join_review') actionText = '审批加入申请 ›'
        else if (action === 'admin_request_review') actionText = '审批管理员申请 ›'
        else if (action === 'org_cert') actionText = '上传营业执照去认证 ›'
        else if (action === 'org_rejoin') actionText = '重新加入 / 创建公司 ›'
        const isReview = action === 'org_join_review' || action === 'admin_request_review'
        return {
          ...m, action, actionOrgId, actionTargetOpenid, actionTargetName, actionOrgName,
          actionClass: isReview ? 'msg-link--review' : 'msg-link--cert',
          actionText, timeText: formatTime(m.createdAt)
        }
      })
      this.setData({
        list: page === 1 ? list : [...this.data.list, ...list],
        total: res.total || 0,
        hasMore: !!res.hasMore,
        page,
        loading: false,
        loadingMore: false
      })
    } catch (err) {
      this.setData({ loading: false, loadingMore: false })
      wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' })
    }
  },

  refresh() {
    this.setData({ loading: true })
    return this.loadData(1)
  },

  onLoadMore() {
    if (this.data.loadingMore || !this.data.hasMore) return
    this.setData({ loadingMore: true })
    this.loadData(this.data.page + 1)
  },

  /**
   * 点击消息：标记已读 + 按关联目标跳转
   *   有 taskId        → 任务详情
   *   action=org_cert  → 直接拉起营业执照上传（企业认证提醒）
   *   action=org_rejoin→ 引导重新加入/创建公司（试用期到期）
   */
  async onMessageTap(e) {
    const { id, taskId, read, action, orgId } = e.currentTarget.dataset
    if (!read) {
      notificationApi.markRead(id).catch(() => {})
      this.setData({
        list: this.data.list.map(m => m.id === id ? { ...m, read: true } : m)
      })
    }
    if (taskId) {
      wx.navigateTo({ url: `/pkg-task/task-detail/task-detail?id=${taskId}` })
      return
    }
    if (action === 'org_join_review') {
      // 【V1.7】审批成员加入申请：拒绝会清退该成员并清空其在企业内的数据，需二次确认
      this.reviewRequest({
        kind: 'join',
        targetOpenid: e.currentTarget.dataset.targetOpenid,
        targetName: e.currentTarget.dataset.targetName || '该成员',
        orgName: e.currentTarget.dataset.orgName || ''
      })
      return
    }
    if (action === 'admin_request_review') {
      this.reviewRequest({
        kind: 'admin',
        targetOpenid: e.currentTarget.dataset.targetOpenid,
        targetName: e.currentTarget.dataset.targetName || '该成员',
        orgName: e.currentTarget.dataset.orgName || ''
      })
      return
    }
    if (action === 'org_cert') {
      uploadLicense({
        orgId,
        onSuccess: () => { wx.showToast({ title: '已提交，等待审核', icon: 'none' }) }
      })
      return
    }
    if (action === 'org_rejoin') {
      wx.showModal({
        title: '重新加入公司',
        content: '你可以搜索并加入已有公司，或创建新公司（创建后可再次上传营业执照完成认证）。',
        confirmText: '去设置',
        cancelText: '稍后',
        success: (res) => {
          if (res.confirm) wx.navigateTo({ url: '/pages/onboarding-setup/onboarding-setup' })
        }
      })
    }
  },

  /**
   * 【V1.7】审批请求（成员加入 / 管理员身份）
   * 流程：先弹「批准 / 拒绝」二选一 → 拒绝时二次确认（因为拒绝会清退并清空数据）
   * @param {Object} opts { kind:'join'|'admin', targetOpenid, targetName, orgName }
   */
  async reviewRequest(opts) {
    const { kind, targetOpenid, targetName, orgName } = opts
    if (!targetOpenid) {
      wx.showToast({ title: '该申请已失效', icon: 'none' })
      return
    }
    const isJoin = kind === 'join'
    wx.showModal({
      title: isJoin ? '审批加入申请' : '审批管理员申请',
      content: isJoin
        ? targetName + ' 申请加入「' + orgName + '」。是否批准？'
        : targetName + ' 申请成为「' + orgName + '」的管理员。是否批准？',
      confirmText: '批准',
      cancelText: '拒绝',
      // cancel 也会触发 success，用 cancel 区分"拒绝"与"系统返回"
      success: (res) => {
        if (res.confirm) {
          this.submitReview(kind, targetOpenid, 'approve', '')
          return
        }
        if (res.cancel) {
          // 拒绝 = 不可逆操作（加入申请被拒会清退成员并清空数据），必须二次确认
          wx.showModal({
            title: '确认拒绝？',
            content: isJoin
              ? '拒绝后 ' + targetName + ' 将失去该企业成员身份，其在该企业产生的任务、笔记、打卡等数据会被清空。此操作不可撤销。'
              : '拒绝后 ' + targetName + ' 仍是企业成员，只是不获得管理员身份。',
            confirmText: '确认拒绝',
            confirmColor: '#e11d48',
            cancelText: '返回',
            success: (r2) => {
              if (r2.confirm) this.submitReview(kind, targetOpenid, 'reject', '')
            }
          })
        }
      }
    })
  },

  async submitReview(kind, targetOpenid, decision, reason) {
    wx.showLoading({ title: '处理中…', mask: true })
    try {
      const r = kind === 'join'
        ? await reviewOrgJoin(targetOpenid, decision, reason)
        : await reviewAdminRequest(targetOpenid, decision, reason)
      wx.hideLoading()
      if (r && r.alreadyHandled) {
        wx.showToast({ title: '该申请已被其他管理员处理', icon: 'none', duration: 2500 })
      } else {
        wx.showToast({
          title: decision === 'approve' ? '✅ 已批准' : '已拒绝',
          icon: 'none',
          duration: 2000
        })
      }
      this.refresh()
    } catch (err) {
      wx.hideLoading()
      console.error('[submitReview]', err)
      wx.showToast({ title: (err && err.message) || '处理失败，请重试', icon: 'none', duration: 2500 })
    }
  },

  onMarkAllRead() {
    if (!this.data.list.some(m => !m.read)) return
    wx.showModal({
      title: '全部已读',
      content: '确定将所有消息标记为已读吗？',
      success: async (res) => {
        if (!res.confirm) return
        try {
          await notificationApi.markAllRead()
          this.setData({ list: this.data.list.map(m => ({ ...m, read: true })) })
          wx.showToast({ title: '已全部已读', icon: 'success' })
        } catch (err) {
          wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' })
        }
      }
    })
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  onPullDownRefresh() {
    this.refresh().then(() => wx.stopPullDownRefresh())
  },

  onReachBottom() {
    this.onLoadMore()
  }
})
