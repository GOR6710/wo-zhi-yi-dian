// pages/onboarding-welcome/onboarding-welcome.js
// 新用户首次登录后的欢迎与功能引导流程
// V1.3 新增：Step 4 手机号授权步骤（非强制，可跳过）

const { bindPhone } = require('../../utils/auth')
const { isPrivacyError, ensurePrivacyAgreed, askPrivacy } = require('../../utils/privacy')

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

    // ====== 【V1.3】手机号授权步骤的隐私补同意标记（内存态，页面存在期间有效）======
    //   true = 本页已经为「授权手机号」弹过一次隐私指引
    //   用于区分「第一次隐私报错 = 用户还没同意」和「第二次仍报错 = 平台侧未就绪」
    //   避免用户陷入「点授权 → 同意隐私 → 再点授权 → 还是报错」的死循环
    this._privacyAskedForPhone = false
    // 是否已为手机号步骤做过主动隐私预检（进入 Step 4 时只做一次）
    this._privacyPreChecked = false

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
  /**
   * 统一切步入口：所有改变 currentStep 的地方都走这里
   * 目的：切到 Step 4（手机号授权）时自动做一次隐私协议预检，
   *       让用户「到这一步时就已经是已同意状态」，点授权按钮一次即可成功。
   * @param {number} step - 目标步骤下标
   */
  _setStep(step) {
    const { totalSteps } = this.data
    if (step < 0 || step >= totalSteps) return
    this.setData({ currentStep: step }, () => {
      if (step === 4) this._preparePhoneStep()
    })
  },

  /**
   * Step 4（手机号授权）预处理：主动确认隐私协议
   * 微信把 getPhoneNumber 列为隐私接口，未先同意《用户隐私保护指引》会报
   * errno 112 / 104。与其等用户点按钮失败后再补，不如进这一步时就先弹一次。
   * 只做一次（_privacyPreChecked），避免来回切步反复弹窗打扰用户。
   */
  async _preparePhoneStep() {
    if (this._privacyPreChecked) return
    this._privacyPreChecked = true
    try {
      await ensurePrivacyAgreed(this)
    } catch (e) {
      // 隐私预检失败静默降级：用户点授权按钮时还有被动兜底逻辑
      console.warn('[onboarding-welcome] 隐私协议预检失败，走被动兜底:', e)
    }
  },

  /**
   * 点击步骤点直接跳转（支持用户自由回看已看过的步骤）
   * 只允许跳转合法下标 [0, totalSteps)
   */
  onChangeStep(e) {
    const step = parseInt(e.currentTarget.dataset.step, 10)
    if (isNaN(step)) return
    this._setStep(step)
  },

  /**
   * 「下一步」按钮
   * 在最后一步（Step 5）时变身为「立即开始使用」→ 去 onboarding 流程
   */
  onNext() {
    const { currentStep, totalSteps } = this.data
    if (currentStep < totalSteps - 1) {
      this._setStep(currentStep + 1)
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
      this._setStep(currentStep - 1)
    }
  },

  /**
   * 「跳过」文字按钮：除了最后一步都允许跳
   * Step 0-3 点跳过 → 进入 Step 4（手机号授权步，用户至少看到授权入口）
   * Step 4   点跳过 → 到 Step 5（出发页）
   * Step 5   不显示跳过按钮（必须点立即开始或上一步）
   */
  onSkip() {
    const { currentStep, totalSteps } = this.data
    // Step 4 及之前都直接跳到出发页（Step 5）
    if (currentStep < totalSteps - 1) {
      this._setStep(totalSteps - 1)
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
   * 注意：onboarding-welcome 是欢迎介绍页，onboarding-setup 才是真正的 6 步填写流程
   * （选择身份 → 基本信息 → 加入公司 → 选择团队 → 完成总结 → 恭喜弹窗）
   */
  goToOnboarding() {
    wx.navigateTo({
      url: '/pages/onboarding-setup/onboarding-setup'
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
    // errno 112 = 隐私协议未声明/未同意；errno 104 = 未同意或同意按钮 buttonId 不匹配
    const privacyErr = isPrivacyError(detail)
    // 用户主动点系统授权弹窗的「不允许」：errMsg = 'getPhoneNumber:fail user deny'
    const isUserCancel = !privacyErr && (
      errMsg.indexOf('deny') !== -1
      || errMsg.indexOf('cancel') !== -1
      || (errMsg.indexOf('fail') !== -1 && errMsg.indexOf('ok') === -1)
    )

    // ====== 隐私类错误：先让用户补一次同意，仍失败就给出明确出口 ======
    // 进入本步骤时已做过一次主动预检（_preparePhoneStep），
    // 这里属于兜底：预检被跳过、用户清了授权数据、或平台侧尚未就绪。
    if (privacyErr) {
      // ===== 场景 A：本页还没为手机号弹过隐私指引 → 弹一次，让用户补同意 =====
      //   ⚠️ 但这里必须先判断：本次 getPhoneNumber 触发时，app.js 的
      //      wx.onNeedPrivacyAuthorize 回调可能已经把隐私弹窗拉起来了，
      //      并且持有了微信侧真正用于「重放该隐私接口」的 resolve。
      //      如果弹窗此刻已经在显示，就【绝对不能】再调 askPrivacy 去覆盖 _resolve，
      //      否则会出现「双重弹窗 / resolve 互相覆盖 → 104 / 卡死」的死循环。
      if (!this._privacyAskedForPhone) {
        this._privacyAskedForPhone = true
        const popupVisible = !!(this.privacyPopup && this.privacyPopup.data && this.privacyPopup.data.visible)
        if (!popupVisible) {
          let agreed = false
          try {
            agreed = await askPrivacy(this)
          } catch (err) {
            agreed = false
          }
          wx.showToast({
            title: agreed ? '已同意隐私协议，请再次点击授权按钮' : '需先同意隐私协议才能授权手机号',
            icon: 'none',
            duration: 2600
          })
        }
        // 弹窗已显示（无论本页拉的还是 app.js 拉的），同意与否交给弹窗自己处理，这里直接 return
        return
      }

      // ===== 场景 B：已经补同意过，仍然报隐私错误 =====
      //   大概率是 mp 后台「用户隐私保护指引」里的手机号收集项尚未生效/审核中，
      //   也可能是微信侧授权状态未刷新。给用户明确出口，绝不把人卡在这一步。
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
        confirmColor: '#7c3aed',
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
