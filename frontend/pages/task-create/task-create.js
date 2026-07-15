// pages/task-create/task-create.js - 发布/编辑任务
const { checkLogin, requireLogin } = require('../../utils/auth')
const { taskApi } = require('../../services/api')
const { requestSubscribeMessage } = require('../../utils/cloud')
const { TEMPLATE_CLAIMED, TEMPLATE_SUBMITTED, TEMPLATE_DEADLINE } = require('../../config/notification')

Page({
  data: {
    mode: 'create', // create / edit
    taskId: '',
    form: {
      title: '',
      description: '',
      requirement: '',
      starLevel: 3,
      pointsReward: 100,
      deadline: ''
    },
    starLabels: ['简单', '较易', '普通', '困难', '挑战'],
    pointsOptions: [50, 100, 200, 300, 500],
    today: '',
    loading: false,
    submitting: false
  },

  onLoad(options) {
    if (!requireLogin(() => {})) { wx.navigateBack(); return }

    const d = new Date()
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    this.setData({ today })

    const mode = options.mode || 'create'
    const taskId = options.id || ''

    if (mode === 'edit' && taskId) {
      this.setData({ mode: 'edit', taskId })
      wx.setNavigationBarTitle({ title: '编辑任务' })
      this.loadTask(taskId)
    } else {
      wx.setNavigationBarTitle({ title: '发布任务' })
    }
  },

  async loadTask(taskId) {
    this.setData({ loading: true })
    try {
      const task = await taskApi.getDetail(taskId)
      this.setData({
        form: {
          title: task.title || '',
          description: task.description || '',
          requirement: task.requirement || '',
          starLevel: task.starLevel || 3,
          pointsReward: task.pointsReward || 100,
          deadline: this.formatDate(task.deadline)
        },
        loading: false
      })
    } catch (err) {
      console.error('[loadTask] error:', err)
      this.setData({ loading: false })
      wx.showToast({ title: '加载任务失败', icon: 'none' })
    }
  },

  formatDate(deadline) {
    if (!deadline) return ''
    const d = new Date(deadline)
    if (isNaN(d.getTime())) return ''
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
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
    const { title, description, requirement, starLevel, pointsReward, deadline } = this.data.form

    if (!title.trim()) {
      return wx.showToast({ title: '请输入任务标题', icon: 'none' })
    }
    if (!description.trim()) {
      return wx.showToast({ title: '请输入任务描述', icon: 'none' })
    }

    this.setData({ submitting: true })

    try {
      if (this.data.mode === 'edit') {
        await taskApi.update({
          taskId: this.data.taskId,
          title,
          description,
          requirement: requirement.trim() || undefined,
          starLevel,
          pointsReward,
          deadline: deadline || null
        })
        wx.showToast({ title: '保存成功', icon: 'success' })
      } else {
        await taskApi.create({
          title,
          description,
          requirement: requirement.trim() || undefined,
          starLevel,
          pointsReward,
          deadline: deadline || null
        })
        wx.showToast({ title: '发布成功', icon: 'success' })
        // 领导发布任务时引导开启被认领/提交提醒
        requestSubscribeMessage([TEMPLATE_CLAIMED, TEMPLATE_SUBMITTED, TEMPLATE_DEADLINE].filter(Boolean))
      }
      setTimeout(() => wx.navigateBack(), 1500)
    } catch (err) {
      console.error('[handleSubmit] error:', err)
    } finally {
      this.setData({ submitting: false })
    }
  }
})
