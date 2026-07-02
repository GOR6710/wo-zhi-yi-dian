// components/skeleton/skeleton.js
// 通用骨架屏占位组件，支持 text / card / avatar / stat / menu 多种类型
Component({
  properties: {
    type: {
      type: String,
      value: 'text' // text | card | avatar | stat | menu
    },
    count: {
      type: Number,
      value: 1
    },
    active: {
      type: Boolean,
      value: true
    }
  },

  data: {
    items: []
  },

  lifetimes: {
    attached() {
      const items = []
      for (let i = 0; i < (this.data.count || 1); i++) {
        items.push(i)
      }
      this.setData({ items })
    }
  }
})
