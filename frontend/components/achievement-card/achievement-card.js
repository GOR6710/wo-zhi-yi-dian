Component({
  properties: {
    achievement: {
      type: Object,
      value: {}
    }
  },

  data: {
    stars: '',
    scoreText: '',
    timeText: ''
  },

  observers: {
    'achievement': function(ach) {
      this.updateDisplay(ach)
    }
  },

  lifetimes: {
    attached() {
      if (this.data.achievement) {
        this.updateDisplay(this.data.achievement)
      }
    }
  },

  methods: {
    updateDisplay(ach) {
      if (!ach || !ach.id) return

      const stars = '\u2605'.repeat(ach.starLevel || 0) + '\u2606'.repeat(5 - (ach.starLevel || 0))
      const scoreText = `${ach.score || 0} 分`

      let timeText = ''
      const timeSrc = ach.certifiedAt || ach.created_at || ach.createdAt
      if (timeSrc) {
        const d = new Date(timeSrc)
        if (!isNaN(d.getTime())) {
          timeText = `${d.getMonth() + 1}/${d.getDate()}`
        }
      }

      this.setData({ stars, scoreText, timeText })
    },

    onTap() {
      this.triggerEvent('tap', { achievement: this.data.achievement })
    }
  }
})
