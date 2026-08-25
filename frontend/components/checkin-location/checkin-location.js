// components/checkin-location/checkin-location.js —— 定位打卡模块
// 能力：wx.chooseLocation 地图选点（主流程，用户主动选点） + 补充说明（可选）
// 定位逻辑从 task-detail / task-submit 两处重复实现收敛至此组件
// 事件：submit {content, location, images:[], files:[]} / error {message}
const { detectAndShowPrivacyDeclare, showPermissionGuide } = require('../../utils/cloud')

Component({
  properties: {
    disabled: { type: Boolean, value: false } // 今日已打卡 → 整体置灰
  },

  data: {
    content: '',
    location: null // {latitude, longitude, name, address}
  },

  methods: {
    // 受控输入必须 return 值，否则安卓中文输入法吞字
    onContentInput(e) {
      this.setData({ content: e.detail.value })
      return e.detail.value
    },

    // 在地图上选择位置（主流程：用户主动选点，避免离场补卡）
    chooseLocation() {
      wx.chooseLocation({
        success: (res) => {
          this.setData({
            location: {
              latitude: res.latitude,
              longitude: res.longitude,
              name: res.name || '',
              address: res.address || ''
            }
          })
        },
        fail: (err) => {
          const errMsg = (err && err.errMsg) || ''
          if (detectAndShowPrivacyDeclare(err, 'getLocation')) return
          if (errMsg.includes('auth deny') || errMsg.includes('authorize') || errMsg.includes('deny')) {
            showPermissionGuide({ type: 'location' })
          }
          // 用户取消选点：静默
        }
      })
    },

    clearLocation() {
      this.setData({ location: null })
    },

    handleSubmit() {
      if (this.data.disabled) return
      if (!this.data.location) {
        this.triggerEvent('error', { message: '请先选择打卡位置' })
        return
      }
      this.triggerEvent('submit', {
        content: this.data.content.trim(),
        location: this.data.location,
        images: [],
        files: []
      })
    }
  }
})
