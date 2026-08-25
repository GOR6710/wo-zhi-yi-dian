// components/checkin-compound/checkin-compound.js —— 组合打卡模块（多方式）
// 用于 checkin_config.checkinMethods 长度 ≥ 2 的任务：
// 一次提交需同时提供每种方式的凭证（photo→图片必传 / location→定位必传 / note→文字或文档）
// 事件：submit {content, images, files, location} / error {message}
const { detectAndShowPrivacyDeclare, showPermissionGuide } = require('../../utils/cloud')

const METHOD_LABEL = { photo: '📷 拍照', location: '📍 定位', note: '📝 文字' }

Component({
  properties: {
    methods: { type: Array, value: [] },   // ['photo','location','note'] 的子集（≥2）
    disabled: { type: Boolean, value: false }
  },

  data: {
    content: '',
    location: null, // {latitude, longitude, name, address}
    needPhoto: false,
    needLocation: false,
    needNote: false,
    summaryText: ''
  },

  observers: {
    'methods': function (methods) {
      const list = Array.isArray(methods) ? methods : []
      this.setData({
        needPhoto: list.includes('photo'),
        needLocation: list.includes('location'),
        needNote: list.includes('note'),
        summaryText: list.map(m => METHOD_LABEL[m] || m).join(' + ')
      })
    }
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

    onUploaderChange(e) {
      this._fileList = e.detail.fileList || []
    },

    onUploaderError(e) {
      const message = (e.detail && e.detail.message) || '上传失败，请重试'
      this.triggerEvent('error', { message })
    },

    handleSubmit() {
      if (this.data.disabled) return

      // 定位必传（与后端 createCheckinRecord 组合校验口径一致）
      if (this.data.needLocation && !this.data.location) {
        this.triggerEvent('error', { message: '请先选择打卡位置' })
        return
      }

      const uploader = this.selectComponent('#uploader')
      if (!uploader) {
        this.triggerEvent('error', { message: '上传组件未就绪，请重试' })
        return
      }
      const v = uploader.validateAndGet()
      if (!v.ok) {
        this.triggerEvent('error', { message: v.message })
        return
      }
      // 拍照必传
      if (this.data.needPhoto && v.images.length === 0) {
        this.triggerEvent('error', { message: '请上传打卡照片' })
        return
      }
      // 文字记录：文字或文档至少一项（图片不计入，与后端口径一致）
      if (this.data.needNote && !this.data.content.trim() && v.files.length === 0) {
        this.triggerEvent('error', { message: '请填写打卡内容或上传文件' })
        return
      }

      this.triggerEvent('submit', {
        content: this.data.content.trim(),
        images: v.images,
        files: v.files,
        location: this.data.needLocation ? this.data.location : null
      })
    }
  }
})
