// components/search/search.js
const { authApi } = require('../../services/api')

Component({
  properties: {
    // 是否显示搜索框，默认显示
    show: {
      type: Boolean,
      value: true
    },
    // 搜索框的 placeholder，默认"搜索人员昵称或姓名"
    placeholder: {
      type: String,
      value: "搜索人员昵称或姓名"
    },
    // 是否显示搜索结果，默认显示
    showResults: {
      type: Boolean,
      value: true
    },
    // 是否已签到
    signedToday: {
      type: Boolean,
      value: false
    },
    // 是否正在签到中
    signingIn: {
      type: Boolean,
      value: false
    },
    // 主题：light / dark
    theme: {
      type: String,
      value: 'light'
    }
  },

  data: {
    searchText: '',
    searchResults: []
  },

  methods: {
    // 取消搜索
    onSearchCancel() {
      this.setData({
        searchText: '',
        searchResults: []
      })
    },

    // 输入搜索关键词
    onSearchInput(e) {
      const searchText = e.detail.value
      this.setData({ searchText })
      // 防抖：连续输入时 300ms 内不重复请求，避免每敲一个字调一次云函数
      // （弱网下高频请求会让界面卡顿，用户感觉「输不进去」）
      if (this._searchTimer) clearTimeout(this._searchTimer)
      if (searchText.trim().length > 0) {
        this._searchTimer = setTimeout(() => this.searchUsers(searchText), 300)
      } else {
        this.setData({ searchResults: [] })
      }
      // 受控 input 须 return 值，否则部分安卓机型中文输入法组合被打断（吞字）
      return searchText
    },

    // 点击搜索图标
    onSearchIconTap() {
      if (this.data.searchText.trim().length > 0) {
        this.searchUsers(this.data.searchText)
      }
    },

    // 确认搜索
    onSearchConfirm() {
      if (this.data.searchText.trim().length > 0) {
        this.searchUsers(this.data.searchText)
      }
    },

    // 搜索用户
    async searchUsers(keyword) {
      try {
        const res = await authApi.searchUsers(keyword)
        if (res.code === 0) {
          // 为搜索结果添加头像字符（用于显示）
          const usersWithAvatarChar = res.data.map(user => ({
            ...user,
            avatarChar: user.nickname.charAt(0) || '?'
          }))
          this.setData({ searchResults: usersWithAvatarChar })
        } else {
          wx.showToast({ title: res.message || '搜索失败', icon: 'none' })
        }
      } catch (error) {
        console.error('[searchUsers] error:', error)
        wx.showToast({ title: '搜索失败', icon: 'none' })
      }
    },

    // 点击搜索结果
    onSearchResultTap(e) {
      const user = e.currentTarget.dataset.user
      if (user) {
        // 触发搜索结果点击事件
        this.triggerEvent('resulttap', { user })
      }
    },

    // 点击签到按钮
    onSignInTap() {
      // 触发签到事件
      this.triggerEvent('signintap', {}, {})
    }
  }
})