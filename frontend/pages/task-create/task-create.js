const { checkLogin } = require('../../utils/auth')
const { taskApi } = require('../../services/api')
const { requestSubscribeMessage } = require('../../utils/cloud')
const { TEMPLATE_CLAIMED, TEMPLATE_SUBMITTED, TEMPLATE_DEADLINE } = require('../../config/notification')

Page({
  data: {
    form: {
      title: '',
      description: '',
      starLevel: 3,
      pointsReward: 100,
      deadline: ''
    },
    starLabels: ['简单', '较易', '普通', '困难', '挑战'],
    pointsOptions: [50, 100, 200, 300, 500],
    today: '',
    submitting: false
  },

  onLoad() {
    if (!checkLogin()) return
    const d = new Date()
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    this.setData({ today })
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [`form.${field}`]: e.detail.value })
  },

  pickStar(e) {
    this.setData({ 'form.starLevel': e.currentTarget.dataset.value })
  },

  pickPoints(e) {
    this.setData({ 'form.pointsReward': e.currentTarget.dataset.value })
  },

  pickDate(e) {
    this.setData({ 'form.deadline': e.detail.value })
  },

  async handleSubmit() {
    const { title, description, starLevel, pointsReward, deadline } = this.data.form

    if (!title.trim()) {
      return wx.showToast({ title: '请输入任务标题', icon: 'none' })
    }
    if (!description.trim()) {
      return wx.showToast({ title: '请输入任务描述', icon: 'none' })
    }

    this.setData({ submitting: true })
    try {
      await taskApi.create({
        title,
        description,
        starLevel,
        pointsReward,
        deadline: deadline || null
      })
      wx.showToast({ title: '发布成功', icon: 'success' })
      // 领导发布任务时引导开启被认领/提交提醒
      requestSubscribeMessage([TEMPLATE_CLAIMED, TEMPLATE_SUBMITTED, TEMPLATE_DEADLINE].filter(Boolean))
      setTimeout(() => wx.navigateBack(), 1500)
    } catch (err) {
      console.error('[handleSubmit] error:', err)
    } finally {
      this.setData({ submitting: false })
    }
  }
})
