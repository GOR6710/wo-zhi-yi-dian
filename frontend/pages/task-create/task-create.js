// pages/task-create/task-create.js - 发布/编辑任务（V0.1.0 完整 V10 表单）
// 分类 / 悬赏区（星级悬赏金 + 积分兑换提升）/ 成长值 / 里程碑 / 挑战难度
const { checkLogin, requireLogin, getCurrentUser } = require('../../utils/auth')
const { taskApi, pointApi } = require('../../services/api')
const { requestSubscribeMessage } = require('../../utils/cloud')
const { TEMPLATE_CLAIMED, TEMPLATE_SUBMITTED, TEMPLATE_DEADLINE, TEMPLATE_REJECTED, TEMPLATE_CHECKIN_SUBMITTED } = require('../../config/notification')
const { CREATABLE_CATEGORIES, TASK_TYPES, CHECKIN_FREQUENCIES, CHECKIN_METHODS } = require('../../config/categories')

// V10 悬赏星级（基础悬赏金）
const BOUNTY_TIERS = [
  { tier: 1, label: '⭐', amount: 500, amountText: '500', maxBonus: 30 },
  { tier: 2, label: '⭐⭐', amount: 2000, amountText: '2,000', maxBonus: 25 },
  { tier: 3, label: '⭐⭐⭐', amount: 5000, amountText: '5,000', maxBonus: 20 }
]

// V10 积分兑换提升悬赏金
const REDEEM_OPTIONS = [
  { percent: 5, cost: 2000, costText: '2,000' },
  { percent: 10, cost: 4000, costText: '4,000' }
]

Page({
  data: {
    mode: 'create', // create / edit / resubmit
    taskId: '',
    role: '',
    form: {
      title: '',
      description: '',
      requirement: '',
      category: 'basic',
      taskType: 'normal',  // normal=结果认证, checkin=时间打卡
      starLevel: 3,
      difficulty: 2,
      pointsReward: 100,
      rewardExp: 30,
      bountyTier: 0,       // 0=无悬赏 1/2/3=V10 悬赏星级
      bountyBonus: 0,      // 积分兑换提升百分比 0/5/10
      deadline: '',
      // 时间打卡任务配置
      checkinConfig: {
        frequency: 'daily', // daily=每日, weekly=每周, custom=自定义
        checkinMethod: 'photo', // photo=拍照上传, location=定位打卡, note=文字记录
        customFrequency: 1, // 自定义打卡间隔（天）
        remindTime: '09:00', // 打卡提醒时间
        requiredCheckins: 7 // 总打卡次数要求
      }
    },
    milestones: [''],      // 里程碑节点（1-5 个）
    bountyTiers: BOUNTY_TIERS,
    redeemOptions: REDEEM_OPTIONS,
    finalRewardAmountText: '0',   // 提升后悬赏金（展示用）
    userPoints: 0,
    categories: CREATABLE_CATEGORIES,
    taskTypes: TASK_TYPES,
    checkinFrequencies: CHECKIN_FREQUENCIES,
    checkinMethods: CHECKIN_METHODS,
    difficultyOptions: [
      { value: 1, label: '简单', desc: '轻松完成' },
      { value: 2, label: '标准', desc: '需要投入' },
      { value: 3, label: '挑战', desc: '全力以赴' }
    ],
    starLabels: ['简单', '较易', '普通', '困难', '挑战'],
    pointsOptions: [50, 100, 200, 300, 500],
    today: '',
    loading: false,
    submitting: false
  },

  onLoad(options) {
    if (!requireLogin(() => {})) { wx.navigateBack(); return }

    const user = getCurrentUser() || {}

    const d = new Date()
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    this.setData({ today, role: user.role || '' })

    // 积分余额（悬赏兑换子卡展示用，失败静默）
    pointApi.getBalance()
      .then(res => this.setData({ userPoints: (res && res.points) || 0 }))
      .catch(() => {})

    const mode = options.mode || 'create'
    const taskId = options.id || options.taskId || ''

    if (mode === 'edit' && taskId) {
      this.setData({ mode: 'edit', taskId })
      wx.setNavigationBarTitle({ title: '编辑任务' })
      this.loadTask(taskId)
    } else if (mode === 'resubmit' && taskId) {
      this.setData({ mode: 'resubmit', taskId })
      wx.setNavigationBarTitle({ title: '重新提交审批' })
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
          category: task.category || 'basic',
          starLevel: task.starLevel || 3,
          difficulty: task.difficulty || 2,
          pointsReward: task.pointsReward || 100,
          rewardExp: task.rewardExp || 0,
          bountyTier: 0,
          bountyBonus: task.bountyBonusPercent || 0,
          deadline: this.formatDate(task.deadline)
        },
        milestones: (task.milestones && task.milestones.length > 0)
          ? task.milestones.map(m => m.title || '')
          : [''],
        loading: false
      })
      this.updateFinalReward()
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

  pickCategory(e) {
    this.setData({ 'form.category': e.currentTarget.dataset.value })
  },

  pickTaskType(e) {
    this.setData({ 'form.taskType': e.currentTarget.dataset.value })
  },

  pickCheckinFrequency(e) {
    this.setData({ 'form.checkinConfig.frequency': e.currentTarget.dataset.value })
  },

  pickCheckinMethod(e) {
    this.setData({ 'form.checkinConfig.checkinMethod': e.currentTarget.dataset.value })
  },

  onCheckinConfigInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [`form.checkinConfig.${field}`]: e.detail.value })
  },

  pickStar(e) {
    this.setData({ 'form.starLevel': e.currentTarget.dataset.value })
  },

  pickDifficulty(e) {
    this.setData({ 'form.difficulty': e.currentTarget.dataset.value })
  },

  pickPoints(e) {
    this.setData({ 'form.pointsReward': e.currentTarget.dataset.value })
  },

  pickDate(e) {
    this.setData({ 'form.deadline': e.detail.value })
  },

  // ========== V10 悬赏区 ==========
  pickBountyTier(e) {
    const tier = Number(e.currentTarget.dataset.value)
    this.setData({ 'form.bountyTier': tier })
    // 切换悬赏星级时，若兑换比例超过该星级上限则收敛
    const tierInfo = BOUNTY_TIERS.find(t => t.tier === tier)
    if (tierInfo && this.data.form.bountyBonus > tierInfo.maxBonus) {
      this.setData({ 'form.bountyBonus': 0 })
    }
    if (tier === 0) this.setData({ 'form.bountyBonus': 0 })
    this.updateFinalReward()
  },

  pickBountyBonus(e) {
    const percent = Number(e.currentTarget.dataset.value)
    // 再点一次取消
    const next = this.data.form.bountyBonus === percent ? 0 : percent
    const tierInfo = BOUNTY_TIERS.find(t => t.tier === this.data.form.bountyTier)
    if (tierInfo && next > tierInfo.maxBonus) {
      wx.showToast({ title: `该星级最高提升 +${tierInfo.maxBonus}%`, icon: 'none' })
      return
    }
    this.setData({ 'form.bountyBonus': next })
    this.updateFinalReward()
  },

  // 提升后悬赏金 = 基础悬赏 × (1 + 兑换比例)
  updateFinalReward() {
    const { bountyTier, bountyBonus } = this.data.form
    const tierInfo = BOUNTY_TIERS.find(t => t.tier === bountyTier)
    if (!tierInfo) {
      this.setData({ finalRewardAmountText: '0' })
      return
    }
    const final = Math.round(tierInfo.amount * (1 + bountyBonus / 100))
    this.setData({ finalRewardAmountText: final.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') })
  },

  // ========== 里程碑编辑器 ==========
  onMilestoneInput(e) {
    const { index } = e.currentTarget.dataset
    this.setData({ [`milestones[${index}]`]: e.detail.value })
  },

  addMilestone() {
    if (this.data.milestones.length >= 5) return
    this.setData({ milestones: this.data.milestones.concat(['']) })
  },

  removeMilestone(e) {
    const { index } = e.currentTarget.dataset
    const milestones = this.data.milestones.slice()
    milestones.splice(index, 1)
    if (milestones.length === 0) milestones.push('')
    this.setData({ milestones })
  },

  async handleSubmit() {
    const { title, description, requirement, category, starLevel, difficulty, pointsReward, rewardExp, bountyTier, bountyBonus, deadline } = this.data.form

    if (!title.trim()) {
      return wx.showToast({ title: '请输入任务标题', icon: 'none' })
    }
    if (!description.trim()) {
      return wx.showToast({ title: '请输入任务描述', icon: 'none' })
    }

    this.setData({ submitting: true })

    try {
      if (this.data.mode === 'resubmit') {
        // 重新提交审批：携带完整字段，后端重置 approval_status 为 pending
        const tierInfo = BOUNTY_TIERS.find(t => t.tier === bountyTier)
        const rewardAmount = tierInfo ? Math.round(tierInfo.amount * (1 + bountyBonus / 100)) : 0
        const milestones = this.data.milestones
          .map(m => (m || '').trim())
          .filter(m => m)
          .map((m, i) => ({
            order: i + 1,
            title: m,
            description: '',
            verification_type: 'manual',
            completed: false
          }))

        await taskApi.resubmit({
          taskId: this.data.taskId,
          title,
          description,
          requirement: requirement.trim() || undefined,
          category,
          starLevel,
          difficulty,
          pointsReward,
          rewardPoints: pointsReward,
          rewardExp: parseInt(rewardExp) || 0,
          rewardAmount,
          milestones,
          deadline: deadline || null
        })
        wx.showToast({ title: '已重新提交审批', icon: 'success' })
      } else if (this.data.mode === 'edit') {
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
        // 悬赏金：星级基础 × 兑换提升
        const tierInfo = BOUNTY_TIERS.find(t => t.tier === bountyTier)
        const rewardAmount = tierInfo ? Math.round(tierInfo.amount * (1 + bountyBonus / 100)) : 0
        // 里程碑：过滤空节点，组装后端结构
        const milestones = this.data.milestones
          .map(m => (m || '').trim())
          .filter(m => m)
          .map((m, i) => ({
            order: i + 1,
            title: m,
            description: '',
            verification_type: 'manual',
            completed: false
          }))

        await taskApi.create({
          title,
          description,
          requirement: requirement.trim() || undefined,
          category,
          starLevel,
          difficulty,
          pointsReward,
          rewardPoints: pointsReward,
          rewardExp: parseInt(rewardExp) || 0,
          rewardAmount,
          bountyBonusPercent: bountyBonus,
          milestones,
          deadline: deadline || null
        })
        const isApprover = ['leader', 'admin'].includes(this.data.role)
        wx.showToast({
          title: isApprover ? '发布成功' : '已提交，待企业审批',
          icon: 'none'
        })
        // 管理者发布任务时引导开启被认领/提交提醒
        if (isApprover) {
          // 单次最多 3 个模板：打卡任务用「打卡提交」替换「结果提交」
          const approverTmplIds = this.data.form.taskType === 'checkin'
            ? [TEMPLATE_CLAIMED, TEMPLATE_CHECKIN_SUBMITTED, TEMPLATE_DEADLINE]
            : [TEMPLATE_CLAIMED, TEMPLATE_SUBMITTED, TEMPLATE_DEADLINE]
          requestSubscribeMessage(approverTmplIds.filter(Boolean))
        } else {
          // 员工提交审批时引导订阅审批结果通知（驳回/通过）
          requestSubscribeMessage([TEMPLATE_REJECTED, TEMPLATE_DEADLINE].filter(Boolean))
        }
      }
      setTimeout(() => wx.navigateBack(), 1500)
    } catch (err) {
      console.error('[handleSubmit] error:', err)
      wx.showToast({ title: (err && err.message) || '发布失败，请重试', icon: 'none' })
    } finally {
      this.setData({ submitting: false })
    }
  }
})
