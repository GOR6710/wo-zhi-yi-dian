Component({
  properties: {
    achievement: {
      type: Object,
      value: {}
    },
    theme: {
      type: String,
      value: 'light'
    }
  },

  data: {
    iconEmoji: '成',
    iconBg: 'linear-gradient(135deg, #FFD700, #FFA500)',
    timeText: ''
  },

  observers: {
    'achievement': function(ach) {
      this.updateDisplay(ach)
    }
  },

  lifetimes: {
    attached() {
      if (this.data.achievement && this.data.achievement.id) {
        this.updateDisplay(this.data.achievement)
      }
    }
  },

  methods: {
    updateDisplay(ach) {
      if (!ach || !ach.id) return

      // 根据成就名称或类型匹配图标
      const name = ach.taskTitle || ach.name || ''
      const iconMap = {
        '卓越': { emoji: '卓', bg: 'linear-gradient(135deg, #FFD700, #FFA500)' },
        '首战': { emoji: '首', bg: 'linear-gradient(135deg, #6DD5FA, #2980B9)' },
        '创新': { emoji: '创', bg: 'linear-gradient(135deg, #FEAC5E, #C779D0, #4BC0C8)' },
        '数据': { emoji: '数', bg: 'linear-gradient(135deg, #96FBC4, #F9F586)' },
        '效率': { emoji: '效', bg: 'linear-gradient(135deg, #FEAC5E, #C779D0, #4BC0C8)' },
        '全能': { emoji: '全', bg: 'linear-gradient(135deg, #A18CD1, #FBC2EB)' },
        '达人': { emoji: '达', bg: 'linear-gradient(135deg, #96FBC4, #F9F586)' },
        '贡献': { emoji: '贡', bg: 'linear-gradient(135deg, #FFD700, #FFA500)' }
      }

      let icon = { emoji: '成', bg: 'linear-gradient(135deg, #FFD700, #FFA500)' }
      for (const [key, val] of Object.entries(iconMap)) {
        if (name.includes(key)) { icon = val; break }
      }

      // 格式化完成日期
      let timeText = ''
      const timeSrc = ach.completedAt || ach.certifiedAt || ach.created_at || ach.createdAt
      if (timeSrc) {
        const d = new Date(timeSrc)
        if (!isNaN(d.getTime())) {
          timeText = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        }
      }

      this.setData({
        iconEmoji: icon.emoji,
        iconBg: icon.bg,
        timeText
      })
    },

    onTap() {
      this.triggerEvent('tap', { achievement: this.data.achievement })
    }
  }
})
