Component({
  properties: {
    task: {
      type: Object,
      value: {}
    },
    showFooter: {
      type: Boolean,
      value: true
    },
    canClaim: {
      type: Boolean,
      value: false
    },
    // V0.1.0：V10 奖励盒卡片模式（任务广场使用）
    v10: {
      type: Boolean,
      value: false
    }
  },

  data: {
    stars: '',
    statusInfo: {},
    pointsText: '',
    deadlineText: '',
    timeText: '',
    categoryInfo: null,
    rewardAmountText: '',
    rewardExpText: '',
    // V10 模式展示数据
    v10RewardNum: '',
    v10RewardLabel: '',
    v10BoxClass: '',
    v10DescText: '',
    v10BtnText: '',
    v10BtnClass: '',
    // V1.1 任务5：认领名额展示
    isMultiClaim: false,  // 是否多人任务
    claimSlotText: '',    // 「3/5 人」或「1人已认领」
    isFull: false,        // 是否满员
    // V1.3 梦想规划任务
    isDreamTask: false,      // 是否由梦想规划图点亮生成
    dreamStatusText: ''      // 「已启程」/「已达成」
  },

  observers: {
    'task': function(task) {
      this.updateDisplay(task)
    },
    'canClaim': function() {
      this.updateV10Button()
    }
  },

  lifetimes: {
    attached() {
      if (this.data.task) {
        this.updateDisplay(this.data.task)
      }
    }
  },

  methods: {
    updateDisplay(task) {
      if (!task || !task.id) return

      const STATUS_MAP = {
        open: { label: '开放认领', tagClass: 'tag-open' },
        in_progress: { label: '进行中', tagClass: 'tag-progress' },
        pending: { label: '待认证', tagClass: 'tag-pending' },
        completed: { label: '已完成', tagClass: 'tag-completed' },
        cancelled: { label: '已取消', tagClass: '' }
      }

      const statusInfo = STATUS_MAP[task.status] || { label: task.status, tagClass: '' }
      const CATEGORY_MAP = {
        flash: { label: '限时', emoji: '⚡' },
        life: { label: '生活', emoji: '🏠' },
        basic: { label: '基础', emoji: '📌' },
        biz: { label: '商业', emoji: '🎯' },
        sale: { label: '销售', emoji: '💼' },
        project: { label: '项目', emoji: '📁' },
        learn: { label: '学习', emoji: '📚' },
        // V1.3 梦想规划：点亮梦想生成的自承诺任务
        dream: { label: '梦想规划', emoji: '🌈' }
      }

      // V1.3 是否梦想任务（优先 source，兼容只有 category 的老数据）
      const isDreamTask = task.source === 'dream_plan' || task.category === 'dream'
      // 梦想任务无积分/经验奖励（决策 3），卡片上展示达成状态而不是奖励
      const dreamStatusText = isDreamTask
        ? (task.status === 'completed' ? '已达成' : '已启程')
        : ''

      // V0.1.0：分类 / 悬赏金 / 经验
      const categoryInfo = CATEGORY_MAP[task.category] || null
      const rewardAmountText = (task.rewardAmount || 0) > 0 ? `¥${task.rewardAmount}` : ''
      const rewardExpText = (task.rewardExp || 0) > 0 ? `+${task.rewardExp}` : ''
      const stars = '★'.repeat(task.starLevel || 0) + '☆'.repeat(5 - (task.starLevel || 0))
      const pointsText = `${task.pointsReward || 0} 积分`

      let deadlineText = ''
      if (task.deadline) {
        const d = new Date(task.deadline)
        if (!isNaN(d.getTime())) {
          // 跨年期限补上年份（梦想任务为领取时刻 + 1 年），避免 M/D 误导
          const yearPrefix = d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() + '/' : ''
          deadlineText = `${yearPrefix}${d.getMonth() + 1}/${d.getDate()}`
        }
      }

      let timeText = ''
      const timeSrc = task.createdAt || task.created_at
      if (timeSrc) {
        const d = new Date(timeSrc)
        if (!isNaN(d.getTime())) {
          const diff = Date.now() - d.getTime()
          const mins = Math.floor(diff / 60000)
          const hours = Math.floor(diff / 3600000)
          const days = Math.floor(diff / 86400000)
          if (mins < 1) timeText = '刚刚'
          else if (mins < 60) timeText = `${mins}分钟前`
          else if (hours < 24) timeText = `${hours}小时前`
          else if (days < 30) timeText = `${days}天前`
        }
      }

      // ===== V10 模式数据 =====
      // 奖励盒：优先经验，其次悬赏金，兜底积分
      // 梦想任务（V1.3）无奖励，奖励盒改为彩虹图标 + 「梦想 / 已达成」
      let v10RewardNum, v10RewardLabel, v10BoxClass
      if (isDreamTask) {
        const done = task.status === 'completed'
        v10RewardNum = done ? '✓' : '🌈'
        v10RewardLabel = done ? '已达成' : '梦想'
        v10BoxClass = 'v10-reward-box--dream'
      } else if ((task.rewardExp || 0) > 0) {
        v10RewardNum = `+${task.rewardExp}`
        v10RewardLabel = '经验'
        v10BoxClass = ''
      } else if ((task.rewardAmount || 0) > 0) {
        v10RewardNum = `¥${task.rewardAmount}`
        v10RewardLabel = '悬赏'
        v10BoxClass = 'v10-reward-box--gold'
      } else {
        v10RewardNum = `+${task.pointsReward || 0}`
        v10RewardLabel = '积分'
        v10BoxClass = ''
      }
      // 梦想任务已达成时保留彩虹配色盒（muted 灰会让「达成」看起来像失效）
      if (task.status === 'completed' && !isDreamTask) v10BoxClass = 'v10-reward-box--muted'

      // ===== V1.1 任务5：认领名额（历史任务无字段 → 降级为单人任务） =====
      const maxClaimants = task.maxClaimants || 1
      const isMultiClaim = maxClaimants > 1
      // claimedCount 优先取后端字段，兼容老数据用 claimerId 推断
      const claimedCount = typeof task.claimedCount === 'number'
        ? task.claimedCount
        : (task.claimerId ? 1 : 0)
      const isFull = claimedCount >= maxClaimants
      // 多人任务展示「已认领 3/5 人」，单人任务沿用 1.0 的「N人已认领」
      const claimSlotText = isMultiClaim
        ? `已认领 ${claimedCount}/${maxClaimants} 人`
        : (claimedCount > 0 ? `${claimedCount}人已认领` : '0人认领')

      // 描述行：奖励 ¥X · 截止 M/D · N积分（多人任务追加名额，让广场一眼可见）
      // 梦想任务没有奖励，改为展示「来自你的梦想规划图」
      let descText
      if (isDreamTask) {
        const dreamParts = [task.status === 'completed' ? '🌈 已点亮彩虹' : '🌈 来自你的梦想规划图']
        if (deadlineText) dreamParts.push(`截止 ${deadlineText}`)
        descText = dreamParts.join(' · ')
      } else {
        const descParts = []
        if ((task.rewardAmount || 0) > 0) descParts.push(`奖励 ¥${task.rewardAmount}`)
        if (deadlineText) descParts.push(`截止 ${deadlineText}`)
        if (descParts.length === 0) descParts.push(`${task.pointsReward || 0} 积分奖励`)
        if (isMultiClaim) descParts.push(`👥 ${claimedCount}/${maxClaimants}`)
        descText = descParts.join(' · ')
      }

      this.setData({
        stars, statusInfo, pointsText, deadlineText, timeText,
        categoryInfo, rewardAmountText, rewardExpText,
        isDreamTask, dreamStatusText,
        v10RewardNum, v10RewardLabel, v10BoxClass,
        v10DescText: descText,
        isMultiClaim, claimSlotText, isFull
      })
      this.updateV10Button()
    },

    updateV10Button() {
      const task = this.data.task || {}
      let v10BtnText = '领取'
      let v10BtnClass = 'v10-btn--accent'
      // V1.1 任务5：多人任务满员 → 按钮置灰为「已满员」，优先级高于 canClaim
      if (this.data.isMultiClaim && this.data.isFull && task.status !== 'completed') {
        v10BtnText = '已满员'
        v10BtnClass = 'v10-btn--muted'
      } else if (this.data.canClaim) {
        v10BtnText = this.data.isMultiClaim ? '一起做' : '领任务'
        v10BtnClass = 'v10-btn--accent'
      } else if (task.status === 'completed') {
        v10BtnText = '已完成'
        v10BtnClass = 'v10-btn--muted'
      } else if (task.status === 'in_progress') {
        v10BtnText = '进行中'
        v10BtnClass = 'v10-btn--accent'
      } else if (task.status === 'pending') {
        v10BtnText = '待认证'
        v10BtnClass = 'v10-btn--accent'
      }
      this.setData({ v10BtnText, v10BtnClass })
    },

    onTap() {
      this.triggerEvent('tap', { task: this.data.task })
    }
  }
})
