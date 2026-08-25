// pages/profile-edit/profile-edit.js - 编辑个人资料（昵称 + 头像 + 手机号绑定/换绑）
// 【V1.3 新增】手机号管理：未绑定显示「绑定手机号」按钮；已绑定显示掩码 + 「更换绑定」按钮
//               全部走微信原生 <button open-type="getPhoneNumber"> 合规流程

const { checkLogin, getCurrentUser, setProfile, bindPhone } = require('../../utils/auth')
const { uploadFile, extractSafeExt, compressImageIfNeeded, showPermissionGuide, detectAndShowPrivacyDeclare } = require('../../utils/cloud')

Page({
  data: {
    // ====== 基础资料 ======
    nickname: '',
    avatarUrl: '',       // 用于页面展示（本地临时路径或云端 fileID）
    avatarFileID: '',    // 已上传的云端 fileID
    isGuest: true,
    saving: false,
    // ====== 【V1.3 新增】手机号相关状态 ======
    hasPhone: false,     // 是否已绑定手机号（控制 UI 分支：已绑定态 vs 未绑定态）
    phoneMasked: '',     // 已绑定手机号的掩码展示（前3后4，如 138****8000）
    phoneBinding: false  // 正在绑定/换绑手机号（用于按钮 loading，防止 code 复用）
  },

  /**
   * onReady：页面渲染完成后，取隐私弹窗组件实例存到 this.privacyPopup
   * 手机号授权失败 errno 112（未先同意隐私协议）时需要手动调 .show() 弹协议
   * （open-type="getPhoneNumber" 不会自动触发 wx.onNeedPrivacyAuthorize 回调）
   */
  onReady() {
    // #privacy-popup 必须已在 wxml 中挂载（已确认 json 已注册 + wxml 有 <privacy-popup id="privacy-popup" />）
    this.privacyPopup = this.selectComponent('#privacy-popup')
  },

  onLoad() {
    // 登录门禁：未登录不允许进入编辑资料
    if (!checkLogin()) {
      wx.showToast({ title: '请先登录', icon: 'none' })
      setTimeout(() => wx.navigateBack(), 1200)
      return
    }
    // ====== 【V1.3 新增】手机号授权防抖标记（内存态，页面存在期间有效）======
    //   区分「第一次 112 = 用户没同意隐私协议」
    //      「第二次 112 = 已同意隐私协议，但 mp 后台手机号 scope 审核还没通过」
    //   避免用户陷入「点授权 → 同意隐私 → 再点授权 → 还报 112」的死循环
    this._privacyAgreedOnceForPhone = false

    // 从 globalData.userInfo 初始化本地表单
    const user = getCurrentUser() || {}
    this.setData({
      isGuest: false,
      nickname: user.nickname || '',
      avatarUrl: user.avatar || '',
      avatarFileID: user.avatar || '',
      // ====== 【V1.3 新增】手机号相关字段初始化 ======
      // hasPhone：前端在 buildUserResponse 中已经算好，直接读
      hasPhone: !!(user && user.hasPhone),
      // phoneMasked：掩码手机号（前3后4），仅用于展示
      phoneMasked: (user && user.phoneMasked) || ''
    })
  },

  onNicknameInput(e) {
    this.setData({ nickname: e.detail.value })
    // 受控 input 须 return 值，否则部分安卓机型中文输入法组合被打断（吞字）
    return e.detail.value
  },

  /**
   * 点击头像区：从系统相册/相机选择图片并上传到 CloudBase
   * 注意：在部分旧机型上，wx.chooseMedia 可能触发 errno 112（隐私指引未声明 chooseMedia），
   *       已通过 detectAndShowPrivacyDeclare(err, 'chooseMedia') 自动引导处理
   */
  chooseAvatar() {
    wx.chooseMedia({
      // 仅允许选 1 张（头像场景单图足够）
      count: 1,
      // 仅允许图片类型（排除视频，避免上传无效资源）
      mediaType: ['image'],
      // 强制压缩：安卓/鸿蒙默认返回原图，头像场景完全不需要
      sizeType: ['compressed'],
      // 来源：相册 + 相机（兼顾方便自拍和已有图片）
      sourceType: ['album', 'camera'],
      // 选择成功：拿到本地临时路径，预览后异步上传
      success: (res) => {
        const file = res.tempFiles[0]
        const tempPath = file.tempFilePath
        // 先展示本地预览，给用户即时视觉反馈（上传在后台异步进行）
        this.setData({ avatarUrl: tempPath })
        // 上传到 CloudBase：内部会做扩展名白名单 + 压缩 + 大小校验
        this.uploadAvatar(tempPath, file.size || 0)
      },
      // 选择失败：用户取消、权限被拒、errno 112 等
      fail: (err) => {
        const msg = (err && err.errMsg) || ''
        // 用户点了「取消」：静默处理，不打扰
        if (msg.indexOf('cancel') > -1) return
        console.error('[chooseAvatar] error:', err)
        // 优先识别 errno 112（后台隐私指引未声明 chooseMedia 接口）→ 引导用户先同意隐私声明
        if (detectAndShowPrivacyDeclare(err, 'chooseMedia')) return
        // 相册/相机权限被拒（用户之前点了不允许）：分步骤引导 + 一键跳「设置」页面
        if (msg.indexOf('auth') > -1 || msg.indexOf('permission') > -1 || msg.indexOf('deny') > -1) {
          showPermissionGuide({ type: 'album' })
        } else {
          // 其他未知错误：简单 Toast 提示
          wx.showToast({ title: '选择图片失败，请重试', icon: 'none' })
        }
      }
    })
  },

  /**
   * 上传头像到 CloudBase，并写回 this.data.avatarFileID（真实入库字段）
   * @param {string} filePath - 本地临时文件路径（wx.chooseMedia 返回的 tempFilePath）
   * @param {number} fileSize - 原始文件大小（字节，用于压缩判断）
   */
  async uploadAvatar(filePath, fileSize) {
    // 保存旧头像：上传失败时回退预览，避免「看着换好了其实没传上」误导用户
    const prevAvatar = this.data.avatarFileID
    try {
      wx.showLoading({ title: '上传头像...', mask: true })
      // 安全扩展名：部分机型临时路径无扩展名（如安卓 content:// URI 转储路径），
      // 直接 split('.') 会把整段路径拼进 cloudPath（含 : / 等非法字符）导致上传必然失败
      const ext = extractSafeExt(filePath, ['jpg', 'jpeg', 'png', 'gif', 'webp'], 'jpg')
      // 本地压缩：超过阈值自动用 canvas 压缩到 ~200KB 以内，提升上传速度和加载速度
      const finalPath = await compressImageIfNeeded(filePath, fileSize || 0)
      // 当前登录用户，用于拼成 user 维度的头像存储路径（按 userId 分层，方便后续清理）
      const user = getCurrentUser()
      // CloudBase 存储路径：avatars/{userId}/{timestamp}.{ext}
      const cloudPath = `avatars/${user.userId}/${Date.now()}.${ext}`
      // 上传到 CloudBase，返回 { fileID, statusCode }
      const { fileID } = await uploadFile(cloudPath, finalPath, { fileLabel: '头像' })
      wx.hideLoading()
      // 上传成功：把 fileID 写回 data，保存时通过 setProfile 入库
      this.setData({ avatarFileID: fileID })
    } catch (err) {
      wx.hideLoading()
      // 上传失败：回退预览到旧头像，避免用户误以为已经换上了
      this.setData({ avatarUrl: prevAvatar })
      const msg = (err && err.message) || '头像上传失败'
      wx.showToast({ title: msg, icon: 'none', duration: 2500 })
      console.error('[uploadAvatar] error:', err)
    }
  },

  // ============================================================
  // 【V1.3 新增】手机号绑定 / 换绑相关逻辑
  // ============================================================

  /**
   * 微信手机号授权按钮回调（未绑定态「绑定手机号」/ 已绑定态「更换绑定」共用）
   * 前端使用 <button open-type="getPhoneNumber" bindgetphonenumber="onGetPhoneNumber">
   * 与 onboarding-welcome / profile 的同款逻辑：
   *   - errno 112 分双场景（未同意隐私 vs mp 审核中），隐私未同意手动调 privacyPopup.show()
   *   - 用户点拒绝 → Toast 提示，不阻塞保存
   *   - 用户同意 → 拿 code → 调 bindPhone 云函数 → 更新 globalData + 本地 data 渲染
   * @param {Object} e - 微信 getphonenumber 回调事件
   */
  async onGetPhoneNumber(e) {
    // ====== 第一步：先解析失败原因，区分「用户主动拒绝」和「隐私协议未同意 112」======
    // e.detail 结构：{ errMsg:string, code?:string, errCode?:number, errno?:number }
    const detail = (e && e.detail) || {}
    // errMsg 原始字符串：'getPhoneNumber:ok' 成功；'getPhoneNumber:fail ...' 各种失败
    const errMsg = detail.errMsg || ''
    // errno 112 = 「api scope is not declared in the privacy agreement」
    // 表示：还没在 privacy-popup 中点过「同意《用户隐私保护指引》」或 mp 后台审核中
    const isPrivacyError = detail.errno === 112
      || errMsg.indexOf('scope is not declared') !== -1
      || errMsg.indexOf('privacy') !== -1
    // 用户主动点系统授权弹窗的「不允许」= deny/cancel
    const isUserCancel = !isPrivacyError && (
      errMsg.indexOf('deny') !== -1
      || errMsg.indexOf('cancel') !== -1
      || (errMsg.indexOf('fail') !== -1 && errMsg.indexOf('ok') === -1)
    )

    // 【errno 112 双场景识别】避免用户陷入「点授权 → 同意隐私 → 再点授权 → 还报 112」的死循环
    if (isPrivacyError) {
      // ===== 场景 A：第一次 112（用户还没在 privacy-popup 点过同意）=====
      //   正常流程：弹隐私协议让用户先同意，同意后置 true，Toast 提示再点一次授权
      if (!this._privacyAgreedOnceForPhone) {
        const popup = this.privacyPopup || this.selectComponent('#privacy-popup')
        if (popup && typeof popup.show === 'function') {
          popup.show(() => {
            // 用户点了「同意」隐私协议：
            //   1. 打内存标记「已同意过一次」，下次再点还报 112 时走场景 B
            this._privacyAgreedOnceForPhone = true
            //   2. Toast 友好提示：必须再次点击授权按钮（微信要求必须真实用户手势，代码无法自动触发）
            wx.showToast({
              title: '已同意隐私协议，请再次点击授权按钮',
              icon: 'none',
              duration: 2600
            })
          })
        } else {
          // 兜底：没取到 popup 实例就弹 Modal
          wx.showModal({
            title: '请先同意隐私协议',
            content: '授权手机号需要先同意《用户隐私保护指引》，请点击下方弹窗的「同意」后再重试',
            showCancel: false,
            confirmText: '我知道了'
          })
        }
        return
      }

      // ===== 场景 B：二次 112（已经同意过隐私，但仍 112 = mp 后台手机号收集项审核中）=====
      //   给用户一个明确说明：等 1–3 小时审核通过后再来即可，不影响保存其他资料
      wx.showModal({
        // 标题：温和不焦虑
        title: '授权通道准备中',
        // 正文：透明告诉用户真实情况，避免误解为自己操作错了
        content:
          '「手机号授权」功能正在微信平台审核中，暂时无法使用。\n\n请您稍候 1–3 小时，平台审核通过后即可一键绑定/换绑成功。暂时不绑定也不影响您保存其他资料。',
        // 单按钮：不需要让用户再点跳，简单关闭弹窗即可
        showCancel: false,
        confirmText: '我知道了'
      })
      return
    }

    // 【用户主动点「不允许」】：轻提示，不阻塞用户保存其他资料
    if (isUserCancel || errMsg !== 'getPhoneNumber:ok') {
      wx.showToast({
        title: '已取消授权，可稍后再操作',
        icon: 'none',
        duration: 2000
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

    // 开启 loading：防止用户重复点按钮导致 code 重复使用（code 是一次性的，5 分钟有效）
    this.setData({ phoneBinding: true })
    wx.showLoading({ title: '授权中...', mask: true })
    try {
      // 调云函数 auth.bindPhone，内部会把 code → 明文手机号 → 写入 users 表
      //   支持幂等：用户已绑定再次点「更换绑定」会覆盖旧手机号 + 刷新 phoneBoundAt
      const res = await bindPhone(code)
      // 成功：立即刷新本地 data 展示最新绑定态（掩码 + hasPhone 标记）
      this.setData({
        hasPhone: !!(res && res.hasPhone),
        phoneMasked: (res && res.phoneMasked) || ''
      })
      wx.showToast({
        title: this.data.hasPhone ? '手机号绑定成功 🎉' : '换绑成功 🎉',
        icon: 'success'
      })
    } catch (err) {
      // 失败：code 过期 / 微信接口抖动 / 数据库异常
      console.warn('[profile-edit] 手机号绑定失败:', err && err.message)
      wx.showModal({
        title: '手机号绑定失败',
        content: (err && (err.message || err.msg)) || '请稍后再试',
        showCancel: false
      })
    } finally {
      // 无论成功失败都关掉 loading
      wx.hideLoading()
      this.setData({ phoneBinding: false })
    }
  },

  /**
   * 保存按钮：提交 nickname + avatar + （如果用户刚操作了绑定，已经写回 globalData，无需再存）
   * 手机号保存是独立的 onGetPhoneNumber 流程直接写库，不在这个按钮里提交
   */
  async handleSave() {
    // 昵称 trim：纯空格也视为空，不允许
    const nickname = (this.data.nickname || '').trim()
    if (!nickname) {
      wx.showToast({ title: '昵称不能为空', icon: 'none' })
      return
    }
    // 防重复点击：saving=true 时按钮 disabled + loading
    if (this.data.saving) return
    this.setData({ saving: true })

    try {
      wx.showLoading({ title: '保存中...' })
      const origUser = getCurrentUser() || {}
      // 仅当昵称有实际变化才提交（减少无谓数据库 update）
      const nicknameChanged = nickname !== (origUser.nickname || '')
      // 头像：只有已上传的 fileID 变了才提交（本地预览图不算）
      const avatarChanged = this.data.avatarFileID && this.data.avatarFileID !== (origUser.avatar || '')

      // 只提交变化的字段，传入 null 表示不改该字段（setProfile 内部实现自动忽略）
      await setProfile(
        nicknameChanged ? nickname : null,
        avatarChanged ? this.data.avatarFileID : null
      )
      wx.hideLoading()
      wx.showToast({ title: '保存成功', icon: 'success' })
      // 保存成功后 0.8s 自动返回上一页（用户感知自然）
      setTimeout(() => wx.navigateBack(), 800)
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: '保存失败，请重试', icon: 'none' })
      console.error('[handleSave] error:', err)
    } finally {
      this.setData({ saving: false })
    }
  }
})
