// components/draggable-signin-btn/draggable-signin-btn.js
Component({
  /**
   * 组件的属性列表
   */
  properties: {
    signedToday: {
      type: Boolean,
      value: false
    },
    signingIn: {
      type: Boolean,
      value: false
    }
  },

  /**
   * 组件的初始数据
   */
  data: {
    position: { x: 280, y: 20 }, // 默认位置（右上角）
    isDragging: false,
    startPosition: { x: 0, y: 0 },
    initialPosition: { x: 0, y: 0 }
  },

  /**
   * 组件的方法列表
   */
  methods: {
    onTouchStart(e) {
      this.setData({
        isDragging: false,
        startPosition: { x: e.touches[0].clientX, y: e.touches[0].clientY },
        initialPosition: { ...this.data.position }
      })
    },

    onTouchMove(e) {
      const { startPosition, initialPosition } = this.data
      const currentX = e.touches[0].clientX
      const currentY = e.touches[0].clientY

      const deltaX = currentX - startPosition.x
      const deltaY = currentY - startPosition.y

      // 计算新位置，确保按钮不超出屏幕边界
      const screenWidth = wx.getSystemInfoSync().windowWidth
      const screenHeight = wx.getSystemInfoSync().windowHeight
      const buttonWidth = 40 // 80rpx 转换为 px

      let newX = initialPosition.x + deltaX
      let newY = initialPosition.y + deltaY

      // 边界限制
      newX = Math.max(0, Math.min(screenWidth - buttonWidth, newX))
      newY = Math.max(0, Math.min(screenHeight - buttonWidth, newY))

      this.setData({
        isDragging: true,
        position: { x: newX, y: newY }
      })
    },

    onTouchEnd(e) {
      if (this.data.isDragging) {
        // 拖动结束后，保存位置到本地存储
        wx.setStorageSync('signinButtonPosition', this.data.position)
      }
    },

    onClick(e) {
      if (!this.data.isDragging) {
        // 不是拖动操作，触发签到事件
        this.triggerEvent('signintap', {}, {})
      }
    }
  },

  lifetimes: {
    attached() {
      // 组件加载时，从本地存储读取保存的位置
      try {
        const savedPosition = wx.getStorageSync('signinButtonPosition')
        if (savedPosition && savedPosition.x !== undefined && savedPosition.y !== undefined) {
          this.setData({
            position: savedPosition
          })
        }
      } catch (e) {
        console.error('Failed to get saved position:', e)
      }
    }
  }
})
