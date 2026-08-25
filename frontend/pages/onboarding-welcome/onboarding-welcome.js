// pages/onboarding-welcome/onboarding-welcome.js
// 新用户首次登录后的欢迎与功能引导流程
// V1.3 新增：Step 4 手机号授权步骤（非强制，可跳过）

const { bindPhone } = require('../../utils/auth')

Page({
  data: {
    currentStep: 0,                         // 当前引导步骤下标（0 起）
    totalSteps: 6,                          // 引导总步骤数（V1.3 新增手机号授权步 → 6 步）
    safeBottom: 0,                          // iPhone home indicator 安全区高度
    // ========== 手机号授权步骤（Step 4）状态 ==========
    bindingPhone: false,                    // 正在绑定手机号（loading 用）
    phoneBound: false,                      // 是否已成功绑定
    phoneMasked: ''                         // 已绑定手机号的掩码展示（如 138****8000）
  },

  /**
   * onReady：页面渲染完成后，取隐私弹窗组件实例存到 this.privacyPopup
   * 手机号授权失败 errno:112（未先同意隐私协议）时，需要手动调 .show() 弹协议
   * （open-type="getPhoneNumber" 不会自动触发 wx.onNeedPrivacyAuthorize 回调）
   */
  onReady() {
    // #privacy-popup 必须已在 wxml 中挂载（已确认 json 已注册 + wxml 有 <privacy-popup id="privacy-popup" />）
    this.privacyPopup = this.selectComponent('#privacy-popup')
  },

  onLoad() {
    // 获取安全区域高度，避免底部按钮被 home indicator 遮挡
    const sysInfo = wx.getSystemInfoSync()
    this.setData({
      safeBottom: sysInfo.safeArea ? (sysInfo.screenHeight - sysInfo.safeArea.bottom) : 0
    })

    // ====== 【V1.3 新增】手机号授权防抖标记（内存态，页面存在期间有效）======
    //   用于区分「第一次 112 = 用户还没同意隐私协议」
    //        和「第二次 112 = 用户已经同意了隐私协议，但 mp 后台手机号 scope 审核还没通过」
    //   避免用户陷入「点授权 → 同意隐私 → 再点授权 → 还报 112」的死循环
    this._privacyAgreedOnceForPhone = false

    // 安全护栏：已完成引导的用户不应再进入
    const app = getApp()
    const user = app.globalData.userInfo
    if (user && user.orgId) {
      // 用户已经有 orgId = 已完成 onboarding，不再硬跳任务页
      // 调用全局 restoreLastRoute 优先恢复用户上次访问的页面，兜底再回任务页
      if (typeof app.restoreLastRoute === 'function') {
        app.restoreLastRoute({ silent: true, fallbackToTask: true })
      } else {
        // 极端兜底：全局方法不存在时，回原逻辑跳任务页
        wx.reLaunch({ url: '/pages/task-square/task-square' })
      }
      return
    }
  },

  // ====== 步骤切换 ======

  /**
   * 点击步骤点直接跳转（支持用户自由回看已看过的步骤）
   * 只允许跳转合法下标 [0, totalSteps)
   */
  onChangeStep(e) {
    const step = parseInt(e.currentTarget.dataset.step, 10)
    if (step >= 0 && step < this.data.totalSteps) {
      this.setData({ currentStep: step })
    }
  },

  /**
   * 「下一步」按钮
   * 在最后一步（Step 5）时变身为「立即开始使用」→ 去 onboarding 流程
   */
  onNext() {
    const { currentStep, totalSteps } = this.data
    if (currentStep < totalSteps - 1) {
      this.setData({ currentStep: currentStep + 1 })
    } else {
      this.goToOnboarding()
    }
  },

  /**
   * 「上一步」按钮：只在非第 0 步显示
   */
  onPrev() {
    const { currentStep } = this.data
    if (currentStep > 0) {
      this.setData({ currentStep: currentStep - 1 })
    }
  },

  /**
   * 「跳过」文字按钮：除了最后两步都允许跳
   * Step 0-3 点跳过 → 进入 Step 4（手机号授权步，用户至少看到授权入口）
   * Step 4   点跳过 → 到 Step 5（出发页）
   * Step 5   不显示跳过按钮（必须点立即开始或上一步）
   */
  onSkip() {
    const { currentStep, totalSteps } = this.data
    // Step 4 及之前都直接跳到出发页（Step 5）
    if (currentStep < totalSteps - 1) {
      this.setData({ currentStep: totalSteps - 1 })
    }
  },

  /**
   * Step 0 的「开始了解 →」按钮 → 直接下一步（同 onNext）
   */
  onStart() {
    this.goToOnboarding()
  },

  /**
   * 跳转到 onboarding（企业注册/加入页），并关闭当前栈
   * 注意：onboarding-welcome 是欢迎介绍页，onboarding 才是真正的填写企业信息流程
   */
  goToOnboarding() {
    wx.navigateTo({
      url: '/pages/onboarding/onboarding'
    })
  },

  // ============================================================
  // 【V1.3 新增】手机号授权（Step 4）相关逻辑
  // ============================================================

  /**
   * 微信手机号授权按钮回调
   * 前端使用 <button open-type="getPhoneNumber" bindgetphonenumber="onGetPhoneNumber">
   * 用户点「允许」后会返回 e.detail.code（5 分钟有效，一次性），点拒绝则返回 errMsg
   *
   * 【合规保证】：
   *   1. 必须由用户主动点击该按钮触发（禁止页面自动弹授权）
   *   2. 页面已挂载 privacy-popup 组件，用户此前已同意隐私政策
   *   3. 后台已在「用户隐私保护指引」中声明第 ㉓ 项手机号收集
   *
   * @param {Object} e - 微信 getphonenumber 回调事件
   */
  async onGetPhoneNumber(e) {
    // ====== 第一步：先解析失败原因，区分「用户主动拒绝」和「隐私协议未同意 112」======
    // e.detail 结构：{ errMsg: string, code?: string, errCode?: number, errno?: number }
    const detail = (e && e.detail) || {}
    // errMsg 原始字符串：'getPhoneNumber:ok' 成功；'getPhoneNumber:fail ...' 各种失败
    const errMsg = detail.errMsg || ''
    // errno 112 表示「隐私协议未声明/未同意」：微信新版隐私机制强制要求先同意《用户隐私保护指引》
    const isPrivacyError = detail.errno === 112
      || errMsg.indexOf('scope is not declared') !== -1
      || errMsg.indexOf('privacy') !== -1
    // 用户主动点系统授权弹窗的「不允许」：errMsg = 'getPhoneNumber:fail user deny'
    const isUserCancel = !isPrivacyError && (
      errMsg.indexOf('deny') !== -1
      || errMsg.indexOf('cancel') !== -1
      || (errMsg.indexOf('fail') !== -1 && errMsg.indexOf('ok') === -1)
    )

    // 【关键修复】errno 112：区分「第一次未同意隐私」和「已同意隐私但 mp 后台审核未通过」
    // 原因：open-type="getPhoneNumber" 的 112 失败不会自动触发 wx.onNeedPrivacyAuthorize 回调，
    //       必须手动处理两种不同场景，避免用户陷入「点授权 → 同意隐私 → 再点授权 → 还报 112」的死循环
    if (isPrivacyError) {
      // ===== 场景 A：第一次 112（用户还没在 privacy-popup 点过同意）=====
      //   正常流程：弹隐私协议让用户先同意，同意后标记 _privacyAgreedOnceForPhone = true，
      //             Toast 提示用户再点一次授权按钮（下次点就是场景 B / 成功）
      if (!this._privacyAgreedOnceForPhone) {
        const popup = this.privacyPopup || this.selectComponent('#privacy-popup')
        if (popup && typeof popup.show === 'function') {
          // 手动调隐私弹窗的 show 方法：传入 resolve 回调（用户点「同意」后 resolve，点「拒绝」则不会）
          popup.show(() => {
            // 用户点了「同意」隐私协议：
            //   1. 打内存标记「已同意过一次」，下次再点还报 112 时走场景 B
            this._privacyAgreedOnceForPhone = true
            //   2. Toast 友好提示：必须再次点击授权按钮（微信要求必须真实用户手势，代码无法自动触发系统授权）
            wx.showToast({
              title: '已同意隐私协议，请再次点击授权按钮',
              icon: 'none',
              duration: 2600
            })
          })
        } else {
          // 兜底：没取到 popup 实例就弹 Modal 引导
          wx.showModal({
            title: '请先同意隐私协议',
            content: '授权手机号需要先同意《用户隐私保护指引》，请点击下方弹窗的「同意」后再重试',
            showCancel: false,
            confirmText: '我知道了'
          })
        }
        return
      }

      // ===== 场景 B：二次 112（用户已经在当前页面会话中同意过隐私协议，但仍然报 112）=====
      //   说明：不是用户没同意，而是 mp 后台「用户隐私保护指引」中的手机号收集项
      //        还在微信平台审核中（审核未通过前，errno 112 会一直返回）
      //   应对：弹 Modal 明确说明原因 + 给用户两种选择「先逛逛跳过手机号授权 / 稍后再试」
      wx.showModal({
        // 标题：温和说明，避免吓退用户
        title: '授权通道准备中',
        // 正文：清晰透明地告诉用户当前真实情况 + 如何解决 + 跳过不影响使用
        content:
          '「手机号授权」功能正在微信平台审核中，暂时无法使用。\n\n您可以先跳过，进入小程序体验核心功能，等审核通过后（通常 1–3 小时）再到「我的 → 绑定手机号」一键授权即可，不影响任何奖励与进度。',
        // 左按钮：「稍后再试」（关闭弹窗，用户可以再次点授权碰碰运气或过会儿再操作）
        cancelText: '稍后再试',
        // 右按钮：「先逛逛」（直接跳到 onboarding 下一步，不再卡用户）
        confirmText: '先逛逛 →',
        // 确认色：紫色主色，突出「先逛逛」是推荐路径（手机号非必填）
        confirmColor: '#6D4AFF',
        success: (modalRes) => {
          if (modalRes.confirm) {
            // 用户点了「先逛逛」：直接跳到 Step 5（出发页），手机号授权稍后再做
            this.onSkipPhoneStep()
          }
        }
      })
      return
    }

    // 【用户主动点「不允许」】：轻提示，不阻塞 onboarding 流程，用户可跳过
    if (isUserCancel || errMsg !== 'getPhoneNumber:ok') {
      wx.showToast({
        title: '已取消授权，可稍后在「我的」页面绑定',
        icon: 'none',
        duration: 2200
      })
      return
    }

    // ====== 第二步：成功返回 ok，校验 code ======
    // code 为空：微信侧抖动（极低概率），引导重试
    const code = detail.code
    if (!code) {
      wx.showToast({ title: '授权凭证缺失，请重试', icon: 'none' })
      return
    }

    // 开启 loading：防止用户重复点按钮导致 code 重复使用（code 是一次性的）
    this.setData({ bindingPhone: true })
    wx.showLoading({ title: '授权中...', mask: true })

    try {
      // 调云函数 auth.bindPhone，内部会把 code → 明文手机号 → 写入 users 表
      const res = await bindPhone(code)
      // 成功：展示已绑定掩码手机号，允许继续下一步
      this.setData({
        phoneBound: !!(res && res.hasPhone),
        phoneMasked: (res && res.phoneMasked) || ''
      })
      wx.showToast({
        title: '手机号绑定成功 🎉',
        icon: 'success',
        duration: 1800
      })
      // 绑定成功后自动走「下一步」到出发页（Step 5），减少用户一次点击
      setTimeout(() => {
        this.onNext()
      }, 1200)
    } catch (err) {
      // 失败：code 过期 / 微信接口抖动 / 数据库异常
      console.warn('[onboarding-welcome] 手机号绑定失败:', err && err.message)
      wx.showModal({
        title: '手机号绑定失败',
        content: (err && (err.message || err.msg)) || '请稍后在「我的 - 编辑资料」中手动绑定',
        showCancel: true,
        cancelText: '稍后再试',
        confirmText: '重试',
        success: (modalRes) => {
          if (modalRes.confirm) {
            // 用户点「重试」：清空 loading，让用户重新点授权按钮（因为 code 是一次性，要新拿一个）
            this.setData({ bindingPhone: false })
          }
        }
      })
    } finally {
      // 关闭全局 loading（保证 success / fail 都会关）
      wx.hideLoading()
      if (!this.data.phoneBound) {
        // 未成功绑定的情况也要关掉 loading 状态
        this.setData({ bindingPhone: false })
      }
    }
  },

  /**
   * Step 4「暂不授权，先逛逛」按钮 → 直接下一步（到 Step 5 出发页）
   * 手机号绑定是非强制的，用户任何时候都可以跳过去先体验主功能
   */
  onSkipPhoneStep() {
    this.onNext()
  }
})
