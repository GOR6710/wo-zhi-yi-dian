// custom-tab-bar/index.js - V10 自定义底栏（4 Tab + 中央 FAB）
// 对齐 V10 开发包底栏：📋任务 / 📈成长 / [+] / 🏆成就 / 👤我的
Component({
  data: {
    selected: 0,
    list: [
      { pagePath: '/pages/task-square/task-square', icon: '📋', text: '任务' },
      { pagePath: '/pages/growth/growth', icon: '📈', text: '成长' },
      { pagePath: '/pages/achievements/achievements', icon: '🏆', text: '成就' },
      { pagePath: '/pages/profile/profile', icon: '👤', text: '我的' }
    ]
  },

  methods: {
    switchTab(e) {
      const { path } = e.currentTarget.dataset
      if (!path) return
      // selected 由各 tab 页 onShow 中 getTabBar().setData 同步
      wx.switchTab({ url: path })
    },

    // 中央 FAB：发布任务（V10 同款入口）
    onFabTap() {
      wx.navigateTo({ url: '/pages/task-create/task-create' })
    }
  }
})