// components/milestone-modal/milestone-modal.js
// 里程碑激励弹窗：用户达到 7 天 / 30 天 / 100 天 / 365 天等使用时长节点时弹出
// 【调用方式】：
//   1. 在需要的页面 wxml 里放 <milestone-modal id="milestone-modal" />
//   2. 在页面 onShow 里拿到组件实例：this.milestoneModal = this.selectComponent('#milestone-modal')
//   3. 调用 this.milestoneModal.show({ milestone, diff }) 弹出
// 【幂等保证】：组件内部不会做 storage 幂等，调用方（页面 / app.onShow）自己判断
//            （isMilestoneAlreadyShown / markMilestoneShown）

Component({
  // 配置组件可跨页面复用 + 支持外部通过 ID 直接调用
  options: {
    multipleSlots: false,
    addGlobalClass: true  // 允许使用全局 app.wxss 里的样式（如渐变类）
  },

  // 组件对外属性（show() 时会通过 setData 覆盖）
  properties: {
    // 弹窗显示 / 隐藏（true=显示，false=隐藏）
    visible: {
      type: Boolean,
      value: false
    }
  },

  data: {
    // ========== 弹窗内容数据 ==========
    // 里程碑到达信息（来自后端 auth.getAnniversaryInfo 的 milestone 对象）
    reachedDays: 0,         // 到达的里程碑天数，如 30
    reachedLabel: '',       // 到达的里程碑文案，如 "坚持 30 天 · 习惯养成"
    // 时间差（来自后端 diff 对象）
    years: 0,               // 注册了多少年
    months: 0,              // 注册了多少个月
    days: 0,                // 注册了多少天（余数）
    totalDays: 0,           // 总天数（展示用）
    totalWeeks: 0,          // 总周数（展示用）
    firstRegisteredAt: '',  // 首次注册的 ISO 时间字符串
    // 下一个里程碑信息（进度条 + 鼓励文案）
    nextDays: 0,            // 下一个里程碑的天数
    nextLabel: '',          // 下一个里程碑的文案
    daysUntilNext: 0,       // 距下一个里程碑还剩几天
    // ========== UI 动画状态 ==========
    showConfetti: true,     // 是否显示彩带粒子（达到里程碑时开启）
    maskClosable: true      // 点击遮罩是否可关闭（默认 true）
  },

  methods: {
    /**
     * 对外主方法：弹出里程碑激励弹窗
     * 【参数 payload 结构】（与后端 auth.getAnniversaryInfo 返回对齐，直接透传即可）
     * {
     *   firstRegisteredAt: '2026-06-01T02:00:00.000Z',
     *   diff: { years, months, days, totalDays, totalWeeks },
     *   milestone: {
     *     reached: boolean,   // 是否刚到达里程碑（true 开彩带）
     *     reachedDays: 30,
     *     reachedLabel: '坚持 30 天 · 习惯养成',
     *     nextDays: 100,
     *     nextLabel: '百日成长 · 初具锋芒',
     *     daysUntilNext: 70
     *   }
     * }
     * @param {Object} payload - 里程碑信息（后端返回直接传过来即可）
     */
    show(payload) {
      // 参数兜底：避免后端异常导致页面崩溃
      const p = payload || {}
      const diff = p.diff || { years: 0, months: 0, days: 0, totalDays: 0, totalWeeks: 0 }
      const milestone = p.milestone || {}
      // 没到里程碑也要能弹（"我的"页面手动点徽章查看详情），用 reached 判断是否开彩带
      const reached = !!milestone.reached
      this.setData({
        visible: true,
        showConfetti: reached,
        firstRegisteredAt: p.firstRegisteredAt || '',
        years: diff.years || 0,
        months: diff.months || 0,
        days: diff.days || 0,
        totalDays: diff.totalDays || 0,
        totalWeeks: diff.totalWeeks || 0,
        reachedDays: milestone.reachedDays || diff.totalDays || 0,
        reachedLabel: milestone.reachedLabel || '继续加油，小值陪你成长',
        nextDays: milestone.nextDays || 0,
        nextLabel: milestone.nextLabel || '下一段旅程',
        daysUntilNext: milestone.daysUntilNext >= 0 ? milestone.daysUntilNext : 0
      })
    },

    /**
     * 关闭弹窗（对外可调用，内部"继续加油"按钮也会用）
     * @param {boolean} silent - true=只 setData（静默关闭，不触发外部回调）
     */
    close(silent) {
      this.setData({ visible: false, showConfetti: false })
      // 非静默关闭时，对外触发 close 事件（页面可监听做埋点 / markMilestoneShown）
      if (!silent) {
        this.triggerEvent('close', {
          reachedDays: this.data.reachedDays,
          totalDays: this.data.totalDays
        })
      }
    },

    /**
     * 点击遮罩层处理
     * 仅在 maskClosable=true 时允许关闭
     */
    onMaskTap() {
      if (this.data.maskClosable) this.close(false)
    },

    /**
     * 防止内容区域的点击冒泡到遮罩（否则点弹窗内容也会关闭）
     * 小程序里不写这个 catch 事件的话，tap 会向上冒泡到 mask 触发关闭
     */
    onContentTap() { /* noop，仅用于 stopPropagation */ },

    /**
     * 主按钮「继续加油 / 我知道了」点击处理
     * 统一走 close，并向外部发送 confirm 事件（可选用于特殊奖励逻辑）
     */
    onConfirmTap() {
      this.triggerEvent('confirm', {
        reachedDays: this.data.reachedDays,
        totalDays: this.data.totalDays
      })
      this.close(true)
    },

    /**
     * 「分享成就」按钮点击（留扩展位：未来可转发到朋友圈 / 好友）
     * 当前未上线分享卡片，先弹 Toast 占位
     */
    onShareTap() {
      wx.showToast({ title: '分享功能开发中 🎉', icon: 'none' })
      // 同时关闭弹窗，避免弹窗一直挡在首页上
      setTimeout(() => this.close(false), 800)
    }
  }
})
