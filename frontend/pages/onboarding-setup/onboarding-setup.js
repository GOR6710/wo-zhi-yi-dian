// pages/onboarding-setup/onboarding-setup.js
// 新用户引导流程（6 步）：选择身份 → 基本信息 → 加入公司 → 选择团队 → 完成总结 → 恭喜弹窗
// 收集：role / avatar / nickname / gender / position / orgId / orgName / dept
// 后端对接：auth.register (扩展) + auth.searchOrgs + auth.getDepartments
//          + auth.getPositions (V1.5 新增，从 position_catalog 集合动态拉取)

const { register, searchOrgs, getCurrentUser } = require('../../utils/auth')
const authApi = require('../../services/api').authApi
const { uploadFile, extractSafeExt, compressImageIfNeeded, detectAndShowPrivacyDeclare, showPermissionGuide } = require('../../utils/cloud')

// ============ 6 张小值 IP 头像预设（基于 xiaozhi-ip-3d-spec.md 设计）============
// 全部使用本地 SVG，避免外网拉取延迟，aspectFill 渲染可保持清晰
// 6 个变体性格各异，覆盖不同岗位 / 性格类型的视觉表达：
//   classic 经典款：默认微笑，适合任何场景
//   joy     比心款：粉色变体，开心眼 + 腮红 + 闪光，适合情感类岗位
//   wave    招手款：蓝色变体，举手打招呼，适合外向 / 销售 / BD
//   curious 歪头款：橙色变体，歪头好奇，适合产品 / 设计
//   cheer   加油款：火橙变体，握拳 + ^ ^ 眼，适合目标驱动型 / 研发
//   rocket  冲鸭款：浅蓝 + 火箭帽，适合进取心强 / 技术极客
const AVATAR_LIST = [
  '/assets/avatars/xiaozhi-classic.svg',
  '/assets/avatars/xiaozhi-joy.svg',
  '/assets/avatars/xiaozhi-wave.svg',
  '/assets/avatars/xiaozhi-curious.svg',
  '/assets/avatars/xiaozhi-cheer.svg',
  '/assets/avatars/xiaozhi-rocket.svg'
]

// 岗位兜底（网络失败时用）
const POSITION_FALLBACK = [
  { group: '业务', items: ['销售经理', '销售专员', '商务拓展', '市场推广'] },
  { group: '技术', items: ['前端开发', '后端开发', '全栈开发', '数据工程', '算法工程师'] },
  { group: '职能', items: ['产品经理', '运营专员', '人力资源', '财务', '行政'] },
  { group: '设计', items: ['UI 设计', '视觉设计'] }
]

// 预设部门列表（与原型 Image #4 一致，实际从后端动态拉取）
const DEFAULT_DEPARTMENTS = [
  { name: '销售部', icon: '📈', desc: '拓展客户，完成销售目标' },
  { name: '产品部', icon: '📱', desc: '产品规划、需求分析与设计' },
  { name: '研发部', icon: '💻', desc: '技术研发、系统实现' },
  { name: '市场部', icon: '📣', desc: '品牌推广、市场活动' },
  { name: '财务部', icon: '💰', desc: '财务管理、预算核算' },
  { name: '人力资源部', icon: '👥', desc: '人才招聘、组织发展' }
]

Page({
  data: {
    // ========== 步骤控制 ==========
    step: 1,                    // 当前步骤 1-6
    totalSteps: 6,
    safeBottom: 0,

    // ========== Step 1：选择身份 ==========
    identityMode: 'join',       // 'join'(加入公司) | 'create'(创建公司)

    // ========== Step 2：基本信息 ==========
    avatarIndex: -1,             // 选中的预设头像下标 (-1=未选)
    avatarList: AVATAR_LIST,    // 6 张小值 IP 头像
    customAvatarUrl: '',         // 用户本地上传的头像——本地预览（tempFilePath 或 cloud tempURL）
    customAvatarFileID: '',      // 用户本地上传的头像——云端 fileID（提交时存这个）
    uploadingAvatar: false,      // 上传中（互斥防重）
    uploadProgress: 0,           // 上传进度 0-100
    nickname: '',
    nicknameLen: 0,
    gender: '',                 // 'male' | 'female' | 'secret'
    position: '',               // 岗位文字
    positionLoading: false,     // 岗位目录加载中
    positionGroups: [],         // 后端返回的分组岗位 [{group, items:[...]}]
    showPositionOther: false,    // 是否显示"其他"输入框
    positionOtherText: '',

    // ========== Step 3：加入公司 ==========
    companyTab: 'search',        // 'search' | 'create'
    searchKeyword: '',
    searching: false,            // 【V1.6】搜索请求进行中（防抖等待态）
    displayCompanies: [],        // 当前展示的公司列表（搜索结果或热门公司）
    selectedCompany: null,       // { id, name, industry, memberCount }
    createCompanyName: '',
    // 【V1.6】创建公司双路径状态
    createMode: '',              // 'license' 认证创建 | 'trial' 7天试用
    licenseTempPath: '',         // 营业执照本地图预览路径
    licenseFileID: '',           // 营业执照云端 fileID（随 register 提交）
    licenseUploading: false,     // 执照上传中（互斥防重）

    // ========== Step 4：选择团队 ==========
    departments: DEFAULT_DEPARTMENTS,
    selectedDeptIndex: -1,       // 选中的部门下标
    isDeptOther: false,          // 是否选中「其他」（新建自定义团队名）
    deptOtherText: '',           // 「其他」输入的团队名（提交时作为 dept）

    // ========== Step 5：申请通过（总结） ==========
    summaryData: {},             // 汇总所有填写的数据
    trialInfo: null,             // 【V1.6】试用创建时后端带回 {duration, daysLeft}
    showWelcomeModal: false,      // Step 6 恭喜弹窗

    // ========== UI 状态 ==========
    submitting: false
  },

  onLoad() {
    const sysInfo = wx.getSystemInfoSync()
    this.setData({
      safeBottom: sysInfo.safeArea ? (sysInfo.screenHeight - sysInfo.safeArea.bottom) : 0
    })
    this.loadHotCompanies()
    // 进入 Step 2 阶段再异步拉取岗位目录，避免阻塞首屏
  },

  // ================================================================
  //  Step 1：选择身份
  // ================================================================

  selectIdentity(e) {
    this.setData({ identityMode: e.currentTarget.dataset.mode })
  },

  // ================================================================
  //  Step 2：完善基本信息
  // ================================================================

  selectAvatar(e) {
    this.setData({
      avatarIndex: parseInt(e.currentTarget.dataset.idx, 10),
      // 选了预设就清掉本地上传的关联状态，保证提交时不会出现"两个头像"
      customAvatarUrl: '',
      customAvatarFileID: ''
    })
  },

  onNicknameInput(e) {
    const val = e.detail.value.slice(0, 12)
    this.setData({ nickname: val, nicknameLen: val.length })
    return val
  },

  selectGender(e) {
    this.setData({ gender: e.currentTarget.dataset.val })
  },

  selectPosition(e) {
    const pos = e.currentTarget.dataset.pos
    if (pos === '__other__') {
      // 「其他」：激活自由文本输入态
      this.setData({ showPositionOther: true, position: this.data.positionOtherText || '' })
    } else {
      // 普通 chip：写入并清掉"其他"文本态（避免脏数据）
      this.setData({ position: pos, showPositionOther: false, positionOtherText: '' })
    }
  },

  onPositionOtherInput(e) {
    const val = e.detail.value
    this.setData({ position: val, positionOtherText: val })
    return val
  },

  // -------- 本地头像上传（V1.5 新增）--------

  /**
   * 入口：从相册选 1 张图作为头像
   * 完全复用 profile-edit 那套成熟的隐私/权限处理：
   *  - errno 112 → detectAndShowPrivacyDeclare 引导用户先同意隐私声明
   *  - 权限被拒  → showPermissionGuide 引导到「设置」页
   *  - 用户取消  → 静默
   */
  onUploadAvatarTap() {
    // 上传中互斥防重
    if (this.data.uploadingAvatar) {
      wx.showToast({ title: '上传中，请稍候', icon: 'none' })
      return
    }
    // 已上传 → 第二次点击当成「重新选」（弹 toast 提示用户点 ✕ 移除）
    if (this.data.customAvatarFileID) {
      wx.showToast({ title: '点击头像右上 ✕ 可移除', icon: 'none', duration: 2000 })
      return
    }
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const file = res.tempFiles[0]
        const tempPath = file.tempFilePath
        // 立刻展示本地预览
        this.setData({
          customAvatarUrl: tempPath,
          // 选本地上传 → 取消预设选中态
          avatarIndex: -1
        })
        // 异步上传云存储
        this.uploadCustomAvatar(tempPath, file.size || 0)
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || ''
        if (msg.indexOf('cancel') > -1) return
        console.error('[onUploadAvatarTap] error:', err)
        if (detectAndShowPrivacyDeclare(err, 'chooseMedia')) return
        if (msg.indexOf('auth') > -1 || msg.indexOf('permission') > -1 || msg.indexOf('deny') > -1) {
          showPermissionGuide({ type: 'album' })
        } else {
          wx.showToast({ title: '选择图片失败，请重试', icon: 'none' })
        }
      }
    })
  },

  /**
   * 上传本地图到 CloudBase，并把 fileID 写回 data。
   * 失败时回退预览 + Toast，不阻断用户重新选。
   */
  async uploadCustomAvatar(tempPath, fileSize) {
    this.setData({ uploadingAvatar: true, uploadProgress: 0 })
    try {
      const ext = extractSafeExt(tempPath, ['jpg', 'jpeg', 'png', 'gif', 'webp'], 'jpg')
      const finalPath = await compressImageIfNeeded(tempPath, fileSize || 0)
      const user = getCurrentUser() || {}
      // 路径里允许 userId 为空时用 'guest' 兜底（理论上 login 后必有）
      const userKey = user.userId || user._id || 'guest'
      const cloudPath = `avatars/${userKey}/${Date.now()}.${ext}`
      const { fileID } = await uploadFile(cloudPath, finalPath, {
        fileLabel: '头像',
        onProgress: (p) => {
          // upload.onProgressUpdate 在 iOS 高频事件，容易刷屏；节流到整十
          const prog = Math.round(p)
          if (prog % 10 === 0 && prog !== this.data.uploadProgress) {
            this.setData({ uploadProgress: prog })
          }
        }
      })
      this.setData({
        uploadingAvatar: false,
        customAvatarFileID: fileID,
        uploadProgress: 100
      })
    } catch (err) {
      console.error('[uploadCustomAvatar] error:', err)
      this.setData({
        uploadingAvatar: false,
        // 回退预览到空，让用户重新选
        customAvatarUrl: ''
      })
      const msg = (err && err.message) || '头像上传失败'
      wx.showToast({ title: msg, icon: 'none', duration: 2500 })
    }
  },

  /**
   * 移除本地上传：清空 URL 与 fileID，回到未选状态
   * （使用 catchtap 阻止冒泡到 avatar-upload 上避免误触预览）
   */
  onClearCustomAvatar() {
    this.setData({
      customAvatarUrl: '',
      customAvatarFileID: '',
      uploadProgress: 0
    })
    wx.showToast({ title: '已移除本地上传', icon: 'none', duration: 1500 })
  },

  // -------- 岗位目录异步加载（V1.5 接后端 auth.getPositions）--------

  /**
   * 拉取后端岗位目录；失败走前端兜底。
   * 用 cache 包装避免重复打后端（用户在 Step 2 反复进出也只打一次）
   */
  async loadPositions(forceReload = false) {
    // 已加载过且不强制 → 直接渲染
    if (!forceReload && this.data.positionGroups.length > 0) return
    this.setData({ positionLoading: true })

    try {
      const cache = getApp().globalData.cache
      // ⚠️ call() 已解包 result.data，authApi.getPositions() 直接返回 { groups: [...] }
      const res = await cache.fetch('auth:getPositions', () => authApi.getPositions(), { force: forceReload })
      if (res && Array.isArray(res.groups) && res.groups.length > 0) {
        this.setData({
          positionGroups: res.groups,
          positionLoading: false
        })
      } else {
        // 接口失败/数据为空 → 兜底
        throw new Error('empty groups')
      }
    } catch (e) {
      console.warn('[loadPositions] fallback:', e)
      this.setData({
        positionGroups: POSITION_FALLBACK,
        positionLoading: false
      })
    }
  },

  // ================================================================
  //  Step 3：加入公司
  // ================================================================

  switchCompanyTab(e) {
    this.setData({ companyTab: e.currentTarget.dataset.tab })
  },

  onSearchInput(e) {
    const kw = e.detail.value
    this.setData({ searchKeyword: kw, searching: !!kw.trim() })
    if (this._searchTimer) clearTimeout(this._searchTimer)
    if (!kw.trim()) {
      this.loadHotCompanies()
      return
    }
    this._searchTimer = setTimeout(() => this.doSearchCompany(kw.trim()), 300)
    return kw
  },

  onCreateNameInput(e) {
    this.setData({ createCompanyName: e.detail.value })
    return e.detail.value
  },

  async doSearchCompany(keyword) {
    try {
      const list = await searchOrgs(keyword)
      this.setData({
        searching: false,
        displayCompanies: (list || []).map(o => ({
          id: o._id || o.id,
          name: o.name,
          industry: o.industry || '',
          memberCount: o.memberCount || 0,
          verified: !!o.verified
        }))
      })
    } catch (e) {
      console.warn('[doSearchCompany]', e)
      this.setData({ searching: false, displayCompanies: [] })
    }
  },

  async loadHotCompanies() {
    try {
      const list = await searchOrgs('')
      this.setData({
        searching: false,
        displayCompanies: (list || []).slice(0, 6).map(o => ({
          id: o._id || o.id,
          name: o.name,
          industry: o.industry || '',
          memberCount: o.memberCount || 0,
          verified: !!o.verified
        }))
      })
    } catch (e) {
      console.warn('[loadHotCompanies]', e)
      this.setData({ searching: false })
    }
  },

  selectCompany(e) {
    const idx = parseInt(e.currentTarget.dataset.idx, 10)
    const list = this.data.displayCompanies
    if (!list[idx]) return
    this.setData({ selectedCompany: list[idx] })
    // 选中后加载该公司的部门列表
    this.loadDepartments(list[idx].id)
    // 切换公司后原部门选择已失效，重置团队选择态（含「其他」自定义输入）
    this.setData({
      step: 4,
      selectedDeptIndex: -1,
      isDeptOther: false,
      deptOtherText: ''
    })
  },

  // ===== 【V1.6】创建公司双路径 =====

  /**
   * 方式一：上传营业执照认证创建（推荐）
   * 校验公司名 → 选执照照片 → 上传云存储 → 进入 Step4
   * 后端先走人工审核（pending_review）；爱企查/企查查 API 接入后自动核验（预留见 auth 云函数）
   */
  onCertCreateTap() {
    const name = this.data.createCompanyName.trim()
    if (!name) { wx.showToast({ title: '请先输入公司名称', icon: 'none' }); return }
    if (this.data.licenseUploading) return
    // 执照已传过 → 直接进入下一步
    if (this.data.licenseFileID) {
      this.setData({ createMode: 'license', step: 4 })
      return
    }
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const file = res.tempFiles[0]
        this.setData({ licenseTempPath: file.tempFilePath, createMode: 'license' })
        this.uploadLicense(file.tempFilePath, file.size || 0)
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || ''
        if (msg.indexOf('cancel') > -1) {
          wx.showToast({ title: '认证创建需上传营业执照；也可用「7天试用」先进入', icon: 'none', duration: 2500 })
          return
        }
        if (detectAndShowPrivacyDeclare(err, 'chooseMedia')) return
        wx.showToast({ title: '选择图片失败，请重试', icon: 'none' })
      }
    })
  },

  /** 上传营业执照到云存储 licenses/{userId}/ 目录 */
  async uploadLicense(tempPath, fileSize) {
    this.setData({ licenseUploading: true })
    try {
      const ext = extractSafeExt(tempPath, ['jpg', 'jpeg', 'png', 'webp'], 'jpg')
      const finalPath = await compressImageIfNeeded(tempPath, fileSize || 0)
      const user = getCurrentUser() || {}
      const userKey = user.userId || user._id || 'guest'
      const cloudPath = `licenses/${userKey}/${Date.now()}.${ext}`
      const { fileID } = await uploadFile(cloudPath, finalPath, { fileLabel: '营业执照' })
      this.setData({ licenseUploading: false, licenseFileID: fileID })
      wx.showToast({ title: '执照已上传，选择团队后提交', icon: 'none' })
      this.setData({ step: 4 })
    } catch (err) {
      console.error('[uploadLicense]', err)
      this.setData({ licenseUploading: false, licenseTempPath: '' })
      wx.showToast({ title: (err && err.message) || '营业执照上传失败', icon: 'none', duration: 2500 })
    }
  },

  /** 移除已选执照（重新选择） */
  onClearLicense() {
    if (this.data.licenseUploading) return
    this.setData({ licenseTempPath: '', licenseFileID: '' })
  },

  /** 方式二：先创建后认证（7 天试用），直接进入 Step4 */
  onTrialCreateTap() {
    const name = this.data.createCompanyName.trim()
    if (!name) { wx.showToast({ title: '请先输入公司名称', icon: 'none' }); return }
    this.setData({ createMode: 'trial', step: 4 })
    wx.showToast({ title: '已选择 7 天试用创建', icon: 'none' })
  },

  async loadDepartments(orgId) {
    try {
      const cache = getApp().globalData.cache
      // 【V1.6 修复】① call() 已解包，返回值就是部门数组；② 缓存 key 带上 orgId，
      // 避免切换不同公司时命中上一家的部门缓存
      const res = await cache.fetch(`auth:getDepartments:${orgId}`, () => authApi.getDepartments({ orgId }))
      if (Array.isArray(res) && res.length > 0) {
        const depts = res.map(d => ({
          name: d.name || d,
          icon: d.icon || '🏢',
          desc: d.desc || ''
        }))
        this.setData({ departments: depts })
      }
    } catch (e) {
      console.warn('[loadDepartments]', e)
    }
  },

  // ================================================================
  //  Step 4：选择团队/部门
  // ================================================================

  selectDept(e) {
    const idx = e.currentTarget.dataset.idx
    if (idx === '__other__') {
      // 「其他」：激活自定义团队名输入态
      this.setData({ isDeptOther: true, selectedDeptIndex: -1 })
    } else {
      // 普通部门：写入并清掉「其他」文本态（避免脏数据）
      this.setData({ selectedDeptIndex: parseInt(idx, 10), isDeptOther: false, deptOtherText: '' })
    }
  },

  onDeptOtherInput(e) {
    // 后端 dept 上限 30 字，前端按岗位一致收窄到 20，避免超长团队名破坏排行榜聚合展示
    const val = (e.detail.value || '').slice(0, 20)
    this.setData({ deptOtherText: val })
    return val
  },

  // ================================================================
  //  步骤导航
  // ================================================================

  /** 校验当前步骤必填项 */
  validateStep(step) {
    const d = this.data
    switch (step) {
      case 1:
        return true // 身份有默认值 join
      case 2:
        if (!d.nickname.trim()) { wx.showToast({ title: '请输入昵称', icon: 'none' }); return false }
        if (!d.gender) { wx.showToast({ title: '请选择性别', icon: 'none' }); return false }
        return true
      case 3:
        if (d.identityMode === 'join' && !d.selectedCompany) {
          wx.showToast({ title: '请选择公司', icon: 'none' }); return false
        }
        if (d.identityMode === 'create' && !d.createCompanyName.trim()) {
          wx.showToast({ title: '请输入公司名称', icon: 'none' }); return false
        }
        return true
      case 4:
        if (d.isDeptOther) {
          if (!d.deptOtherText.trim()) { wx.showToast({ title: '请输入团队/部门名称', icon: 'none' }); return false }
          return true
        }
        if (d.selectedDeptIndex < 0) { wx.showToast({ title: '请选择团队/部门', icon: 'none' }); return false }
        return true
      default:
        return true
    }
  },

  onNext() {
    const { step } = this.data
    if (!this.validateStep(step)) return

    if (step < this.data.totalSteps) {
      if (step === 1) {
        // Step 1 → Step 2：异步预热岗位目录（首次进入 Step 2 触发）
        this.loadPositions()
        // 【V1.6】身份选择同步 Step3 默认 Tab（创建者默认打开「创建公司」）
        this.setData({ companyTab: this.data.identityMode === 'create' ? 'create' : 'search' })
      }
      if (step === 4) {
        // Step 4 → Step 5：提交注册并生成总结数据
        this.submitOnboarding()
      } else {
        this.setData({ step: step + 1 })
      }
    }
  },

  onPrev() {
    const { step } = this.data
    if (step > 1) this.setData({ step: step - 1 })
  },

  onSkip() {
    // 跳过：直接到最后一步（Step 5 总结页），用已有数据填充
    this.submitOnboarding(true)
  },

  // ================================================================
  //  提交引导数据（Step 4 → Step 5）
  // ================================================================

  async submitOnboarding(isSkipped = false) {
    const d = this.data
    this.setData({ submitting: true })

    try {
      // 构建提交 payload
      // avatar 优先级：本地上传的 fileID > 预设的 SVG 路径
      const avatarSource = d.customAvatarFileID || (d.avatarIndex >= 0 ? d.avatarList[d.avatarIndex] : '')

      // 【V1.6 修复】身份跟随 Step3 实际操作的 Tab（旧代码用 Step1 的 identityMode，
      // 用户在 Step3 切 Tab 后身份就对不上了）
      const isCreate = d.companyTab === 'create'

      const payload = {
        role: isCreate ? 'admin' : 'employee',
        nickname: d.nickname.trim(),
        gender: d.gender,
        position: (d.position || '').trim() || '未设置',
        avatar: avatarSource
      }

      if (isCreate) {
        payload.orgMode = 'create'
        payload.orgName = d.createCompanyName.trim()
        // 【V1.6】创建方式：license=营业执照认证创建（带执照 fileID）/ trial=7天试用
        payload.certMode = d.createMode === 'trial' ? 'trial' : 'license'
        if (payload.certMode === 'license') {
          payload.licenseFileId = d.licenseFileID
          if (!payload.licenseFileId) {
            this.setData({ submitting: false })
            wx.showToast({ title: '请先上传营业执照', icon: 'none' })
            return
          }
        }
      } else {
        payload.orgMode = 'join'
        payload.orgId = d.selectedCompany ? d.selectedCompany.id : ''
      }

      // 部门信息：优先取预设部门，选中「其他」时用自定义团队名
      if (d.isDeptOther && d.deptOtherText.trim()) {
        payload.dept = d.deptOtherText.trim()
      } else if (d.selectedDeptIndex >= 0 && d.departments[d.selectedDeptIndex]) {
        payload.dept = d.departments[d.selectedDeptIndex].name
      }

      // 调用后端注册/完善接口
      const res = await register(payload)

      // 构建总结数据用于 Step 5 展示
      const now = new Date().toISOString().slice(0, 10)
      // 【V1.6】试用创建时后端带回 trial 信息，Step5 展示剩余天数
      // 注意：call() 已解包 result.data，register 的返回值就是 { ...user, adminAccount, certStatus, trial }
      const resTrial = (res && res.trial) || null
      this.setData({
        summaryData: {
          identity: isCreate ? '管理者' : '个人',
          nickname: payload.nickname || '未填写',
          position: payload.position,
          company: isCreate ? payload.orgName : (d.selectedCompany ? d.selectedCompany.name : '-'),
          dept: payload.dept || '-',
          joinDate: now,
          teamDate: now,
          status: '已通过',
          isSkipped,
          // 【V1.6】创建方式（Step5 展示试用/审核横幅用）
          certMode: isCreate ? (payload.certMode || '') : '',
          // 头像用于 Step 5 大头像展示（fileID 显示比 tempFilePath 更稳）
          avatar: avatarSource
        },
        trialInfo: resTrial,
        step: 5,
        submitting: false
      })

      // 企业后台账号提示（仅创建者）
      if (res && res.adminAccount && !res.adminAccount.alreadyProvisioned) {
        const acc = res.adminAccount
        setTimeout(() => {
          wx.showModal({
            title: '企业后台账号已创建',
            content: `登录账号：${acc.username}\n初始密码：${acc.initialPassword}\n（首次登录网页后台后请修改密码）`,
            confirmText: '我知道了',
            showCancel: false
          })
        }, 800)
      }
  } catch (err) {
    this.setData({ submitting: false })
    // 营业执照核验未通过（企查查名称/代码不一致，后端明确拒绝）
    if (err && err.code === 409 && err.data && err.data.certRejected) {
      wx.showModal({
        title: '营业执照核验未通过',
        content: (err.message || '营业执照信息与企业名称不一致，请确认上传的执照真实有效') +
          '。可改用「7 天试用」先进入，稍后在「企业设置」中重新认证。',
        confirmText: '我知道了',
        showCancel: true,
        cancelText: '改用试用',
        success: (res) => {
          if (!res.confirm) {
            // 用户选「改用试用」：切到 trial 模式直接重新提交
            this.setData({ createMode: 'trial' })
            this.submitOnboarding()
          }
        }
      })
      return
    }
    // 企业重名处理
    if (err && err.code === 409 && err.data) {
        wx.showModal({
          title: '企业已存在',
          content: `「${err.data.orgName}」已存在，是否切换到加入模式？`,
          confirmText: '去加入',
          success: (res) => {
            if (res.confirm) {
              this.setData({
                identityMode: 'join',
                companyTab: 'search', // 【V1.6】同步 Tab，保证后续校验按"搜索"路径走
                selectedCompany: { id: err.data.orgId, name: err.data.orgName },
                createCompanyName: ''
              })
              // 加载部门
              this.loadDepartments(err.data.orgId)
            }
          }
        })
      } else {
        wx.showToast({ title: (err && err.message) || '提交失败，请重试', icon: 'none' })
      }
    }
  },

  // ================================================================
  //  Step 5 → Step 6：开始旅程 + 恭喜弹窗
  // ================================================================

  startJourney() {
    // Step5 内容较长、页面可滚动。部分机型 / 内核下 position:fixed 会按「文档顶部」
    // 而不是「视口」定位，弹窗就会被顶到屏幕外。先把页面滚回顶部，
    // 保证无论内核行为如何，覆盖层都正好盖住当前可见区域。
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
    // 显示恭喜弹窗（Step 6）
    this.setData({ showWelcomeModal: true })
  },

  /** 恭喜弹窗遮罩滚动锁：catchtouchmove 引用的空实现，阻止背景滚动穿透 */
  preventMove() {},

  enterApp() {
    // 关闭弹窗，进入首页
    this.setData({ showWelcomeModal: false })
    wx.reLaunch({ url: '/pages/task-square/task-square' })
  },

  viewLater() {
    // 稍后查看：直接进首页（不弹恭喜弹窗）
    wx.reLaunch({ url: '/pages/task-square/task-square' })
  }
})
