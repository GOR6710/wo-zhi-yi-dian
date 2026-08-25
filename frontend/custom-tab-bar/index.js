// custom-tab-bar/index.js - V10 自定义底栏（4 Tab + 中央 FAB）
// 对齐 V10 开发包底栏：📋任务 / 📈成长 / [值圈] / 🏆成就 / 👤我的
// V1.1：中央 FAB 由「发布任务」改为「值圈」入口（发布任务迁移至任务页，发布笔记在值圈页内）
// 悬浮小值形象由组件内部读取 frontend/config/features.js 自判断显隐（见 float-xiaozhi 组件）
Component({
  data: {
    selected: 0,
    // 标记当前是否处于值圈页（手动嵌入该组件时由 circle 页 setData 置 true）
    circleActive: false,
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

    // 中央 FAB：V1.1 改为「值圈」入口
    // - 普通页（4 个主 tab）：点击进入值圈页
    // - 值圈页内（circleActive=true）：点击返回上一页（或回任务页）
    onFabTap() {
      if (this.data.circleActive) {
        const pages = getCurrentPages()
        if (pages && pages.length > 1) {
          wx.navigateBack()
        } else {
          wx.switchTab({ url: '/pages/task-square/task-square' })
        }
        return
      }
      wx.navigateTo({ url: '/pkg-achv/circle/circle' })
    }
  }
})