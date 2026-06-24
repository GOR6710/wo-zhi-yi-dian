Component({
  properties: {
    value: {
      type: Number,
      value: 0
    },
    max: {
      type: Number,
      value: 5
    },
    readonly: {
      type: Boolean,
      value: false
    }
  },

  data: {
    starList: [1, 2, 3, 4, 5]
  },

  lifetimes: {
    attached() {
      this.setData({
        starList: Array.from({ length: this.data.max }, (_, i) => i + 1)
      })
    }
  },

  methods: {
    onStarTap(e) {
      if (this.data.readonly) return
      const value = e.currentTarget.dataset.value
      this.setData({ value })
      this.triggerEvent('change', { value })
    }
  }
})
