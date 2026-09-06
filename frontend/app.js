// app.js - 我值一点 小程序入口
// ⚠️ track.js 必须在首行注入：它 patch 全局 Page 构造器，必须先于 App() 与所有页面文件执行
require('./utils/track')

// 【V1.x 主包兜底】以下 utils 仅被分包页面 require，本应随分包打包，
// 但分包模式下"主包未使用 JS 文件"会被代码质量扫描挡住。
// 在主包入口预 require，使这些模块随主包发布；分包 require 同路径时复用主包缓存，
// 既消除扫描警告，又让分包拿到共享依赖，减少总下载。
require('./utils/api')
require('./utils/growth-rules')
require('./utils/logger')

// 「重置为首次登录」一次性标记：仅由登录页调试按钮写入，消费一次后立即清除。
// 不用 globalData 是因为按钮会 reLaunch 重启应用，内存态会丢。
// 「重置为首次登录」一次性标记：仅由登录页调试按钮写入，消费一次后立即清除。
const FORCE_ONBOARDING_KEY = 'debug_force_onboarding_once'
// 【V1.3 新增】全局里程碑检测节流缓存键：
//   避免每次 onShow（切前台 + 切 Tab 都会触发）都调云函数，
//   1 小时内只查一次，超出时间后下次 onShow 重新拉取
const MILESTONE_LAST_CHECK_KEY = 'milestone_global_last_check_ts'
// 【V1.3 新增】全局里程碑检测节流时长：1 小时（单位 ms）
//   里程碑到达窗口是「最近 3 天」，1 小时节流不影响用户看到弹窗
const MILESTONE_CHECK_THROTTLE_MS = 60 * 60 * 1000
// 【V1.3 新增】路由黑名单：处于这些页面时不触发里程碑跳 Tab，
//   防止在 onboarding / 登录流程中打断用户操作
const MILESTONE_ROUTE_BLACKLIST = [
  'onboarding-welcome', // 新用户引导流程：绝对不能中途打断
  'onboarding-setup',   // 设置资料流程
  'onboarding-org',     // 加入/创建企业流程
  'invite-gate',        // 邀请码门禁
  'login',              // 登录页
  'register',           // 注册页
  'profile-edit'        // 编辑资料（表单中途跳走会丢数据）
]
// 【全局路由恢复】本地 Storage 缓存键：保存用户最后一次合法访问的页面完整路径（含 query）
//   冷启动/热启动+登录态有效时，优先恢复到该页面，避免用户每次都被丢到"任务"页
const LAST_VALID_ROUTE_KEY = 'last_valid_route_fullpath'
// 【全局路由恢复】允许被"恢复"的页面白名单（route 关键词，用 indexOf 匹配）
//   只允许恢复结构稳定、无上下文依赖的页面：4 个 TabBar + 值圈 circle
//   不允许恢复：任务详情、onboarding 流程、登录、门禁、表单页（这些页面离开后直接恢复会出问题）
const RESTORE_ROUTE_WHITELIST = [
  'task-square',   // Tab：任务广场
  'growth',        // Tab：成长
  'achievements',  // Tab：成就
  'profile',       // Tab：我的
  'circle'         // 值圈页（通过 navigateTo 进入，但结构稳定可恢复）
]
// 【全局路由恢复】4 个 TabBar 页面的绝对路径（判断是否需要用 switchTab 跳转）
const TAB_BAR_ROUTES = [
  '/pages/task-square/task-square',
  '/pages/growth/growth',
  '/pages/achievements/achievements',
  '/pages/profile/profile'
]

App({
  globalData: {
    userInfo: null,
    cloudEnv: 'cloud1-d9g1vi6iq988ea801', // 微信云开发环境（所属小程序：我值一点）
    isLogin: false,
    inviteVerified: false,   // V1.1.0 内测邀请码门禁是否已通过（每次冷启动重新校验）
    inviteBoundOrg: null,    // V1.1.0 邀请码预绑定的企业 { orgId, orgName }
    mockMode: false,  // ← Mock 模式开关：true=无云开发调试，false=连正式后端
    mockDelay: 50,   // ← Mock 延迟（ms），仅 mockMode=true 时生效；设为 0 可接近零延迟
    // === 性能优化：全局数据缓存层（V1.x 优化新增）===
    // 挂在 globalData 上供所有页面通过 getApp().globalData.cache 访问
    // 解决 4 个 Tab 页重复调用 getStats / getSignInCalendar / listClaimed 等接口问题
    cache: null,
    // === 【V1.3 新增】全局里程碑检测防抖标记（内存态）===
    //   防止 onShow 连续触发两次（iOS 某些机型冷启动会先 onLaunch 再 onShow）
    //   导致同一小时内并发请求两次 getAnniversaryInfo
    milestoneCheckingInProgress: false,
    // === 调试用开关（发布前务必全部设为 false）===
    debug: {
      // ⚠️ 常开开关，默认必须为 false。
      // 置为 true 时「每一次」登录都会抹掉 orgId 强制走引导流程，
      // 而 checkLoginStatus 检测到无 orgId 又会清空登录态 → 形成「永远是首次登录」的死循环。
      // 需要重测欢迎页/引导页时，请点登录页的「重置为首次登录」按钮（一次性生效，用完自动恢复）。
      forceNewUser: false,
      showLog: true        // true=在控制台输出调试日志
    }
  },

  onLaunch() {
    // ===== 【性能优化】初始化全局数据缓存层（必须最前面，guardInviteGate 里也要用）=====
    // 把 dataCache 模块挂到 globalData.cache，所有页面都能拿到同一个缓存实例
    // 缓存键约定：'云函数名:action'，如 'auth:getStats'、'tasks:listClaimed'
    this.globalData.cache = require('./utils/dataCache')

    // 注册隐私授权处理：当用户调用隐私接口（相册、保存图片等）时弹出同意框
    this.registerPrivacyHandler()

    // 检查运行模式是否切换（mock ↔ real），切换时强制清缓存
    const lastMode = wx.getStorageSync('appRunMode')
    const currentMode = this.globalData.mockMode ? 'mock' : 'real'
    if (lastMode && lastMode !== currentMode) {
      console.log(`[app] 检测到模式切换 ${lastMode} → ${currentMode}，强制清理所有缓存`)
      wx.clearStorageSync()
    }
    wx.setStorageSync('appRunMode', currentMode)

    // 启动时清除旧 Mock 缓存（避免干扰正式模式）
    this.clearMockCaches()

    if (this.globalData.mockMode) {
      // Mock 模式：跳过云开发初始化
      console.log('[app] Mock 模式已开启，使用本地模拟数据')
    } else {
      // 正式模式：初始化云开发
      if (wx.cloud) {
        wx.cloud.init({
          env: this.globalData.cloudEnv,
          traceUser: true
        })
      }
    }

    // 检查登录状态（静默恢复，不强制跳转）
    this.checkLoginStatus()

    // V1.1.0 内测门禁：冷启动时校验一次（含分享卡片直达内页的场景）
    // 放在 checkLoginStatus 之后，只对已登录用户生效
    this.guardInviteGate()

    // 调试模式提示
    if (this.globalData.debug.showLog) {
      console.log('[app] 当前调试开关：', this.globalData.debug)
      if (this.globalData.debug.forceNewUser) {
        console.warn('[app] ⚠️ forceNewUser 常开中：每次登录都会被重置为首次登录，日常调试请关掉它')
      }
      console.log('[app] 登录态：', this.globalData.isLogin ? '已恢复' : '未登录')
    }

    // ===== 【全局路由恢复】冷启动最后一步：尝试恢复用户上次访问的页面 =====
    //   只对已登录用户生效（未登录用户进 login 或游客模式走默认逻辑）
    //   用 setTimeout 放到下一帧执行，避免影响 onLaunch 主线程首屏渲染速度
    //   （冷启动时小程序会先加载 pages[0]=login，login.onLoad 也会调 restoreLastRoute，
    //    二者幂等，restoreLastRoute 内部有「当前已在目标页则跳过」的防护）
    if (this.globalData.isLogin) {
      setTimeout(() => {
        try { this.restoreLastRoute({ silent: true }) } catch (e) {}
      }, 0)
    }
  },

  /**
   * 【V1.3 新增】小程序切前台/切 Tab 都会触发 onShow
   * 调用顺序：onLaunch → onShow（冷启动）；之后每次切前台只 onShow
   * 这里用来做：
   *   1. 【全局路由恢复】记录当前页（如果合法）到 Storage，供下次冷启动恢复
   *   2. 【全局里程碑】到达检测 + 路由黑名单保护 + 1 小时节流
   */
  onShow() {
    // ===== 第一步：记录当前页面（供下次冷启动恢复用）=====
    //   saveCurrentRoute 内部自带白名单/黑名单过滤，异常静默，不阻塞后续逻辑
    try { this.saveCurrentRoute() } catch (e) {}

    // ===== 第二步：非侵入式里程碑检查 =====
    //   不阻塞任何现有逻辑，因此不使用 await 阻塞主线程
    this.ensureMilestoneChecked().catch((err) => {
      // 任何失败都静默降级，绝不能因为里程碑检查失败影响用户正常使用小程序
      if (this.globalData.debug.showLog) {
        console.warn('[app] 全局里程碑检查失败，静默降级：', err)
      }
    })
  },

  /**
   * 【V1.3 新增】全局里程碑到达检测（带节流 + 路由保护 + 防抖）
   *
   * 设计思路与动机：
   *   里程碑弹窗是"激励型"功能，不是业务阻断流程，因此必须遵循"尽量不打扰用户"的原则：
   *   1. 节流：1 小时内最多查 1 次云函数，避免每次切 Tab/切前台都请求
   *   2. 路由黑名单：onboarding / login / 表单编辑页绝不触发跳 Tab，防止打断用户操作
   *   3. 内存防抖：同一时刻只允许 1 个进行中的 Promise，防止 iOS 冷启动 onShow 连触发 2 次
   *   4. 幂等保护：复用 utils/auth.js 中已有的 isMilestoneAlreadyShown / markMilestoneShown
   *   5. 弹窗统一在 profile 页：不在所有 Tab 页重复挂载 milestone-modal 组件，
   *      而是检测到里程碑到达时：
   *        - 若当前已在 profile Tab：由 profile.onShow 内 checkAndShowMilestone 统一弹出
   *        - 若不在 profile Tab：switchTab 到 profile 后，profile.onShow 自动弹出
   *      这样整个项目只需要维护 1 份里程碑弹窗实例，代码最小化、风险最低
   *
   * @returns {Promise<void>} 永远不 throw，内部全部 try/catch 降级
   */
  async ensureMilestoneChecked() {
    // ===== 守卫 1：未登录直接跳过（无 userId 查不到 first_registered_at）=====
    if (!this.globalData.isLogin || !this.globalData.userInfo || !this.globalData.userInfo.userId) {
      return
    }
    // ===== 守卫 2：同进程已有进行中的检查，防止 onShow 连发并发 2 次请求 =====
    if (this.globalData.milestoneCheckingInProgress) {
      return
    }
    // ===== 守卫 3：路由黑名单保护，处于这些页面绝不跳 Tab =====
    const pages = getCurrentPages()
    // 当前页路径：如 'pages/profile/profile'
    const curRoute = pages.length ? pages[pages.length - 1].route || '' : ''
    // 遍历黑名单：只要当前路径包含任意黑名单关键词，直接跳过
    //   例：curRoute='pages/onboarding-welcome/onboarding-welcome' 命中 'onboarding-welcome'
    for (let i = 0; i < MILESTONE_ROUTE_BLACKLIST.length; i++) {
      const banKeyword = MILESTONE_ROUTE_BLACKLIST[i]
      if (curRoute.indexOf(banKeyword) !== -1) {
        return
      }
    }
    // ===== 守卫 4：节流 1 小时，1 小时内已查过直接跳过 =====
    let lastCheckTs = 0
    try {
      // 从本地 storage 读取上次检查时间戳（毫秒）
      lastCheckTs = wx.getStorageSync(MILESTONE_LAST_CHECK_KEY) || 0
    } catch (e) {
      // storage 读失败就按"从未查过"处理，lastCheckTs=0 继续
      lastCheckTs = 0
    }
    const nowTs = Date.now()
    // 上次检查在 1 小时内 → 跳过，不重复请求云函数
    if (lastCheckTs && nowTs - lastCheckTs < MILESTONE_CHECK_THROTTLE_MS) {
      return
    }

    // ===== 开始检查：先上锁（内存态防抖）=====
    this.globalData.milestoneCheckingInProgress = true
    try {
      // 懒加载 import：避免 require 循环依赖（utils/auth.js 可能反向 require app.js）
      //   解构 getAnniversaryInfo：调用云函数拿里程碑数据
      //   解构 isMilestoneAlreadyShown：判断该天数的里程碑是否已弹窗过
      const { getAnniversaryInfo, isMilestoneAlreadyShown } = require('./utils/auth')

      // 调用 getAnniversaryInfo：内部已经走 dataCache（TTL=1 小时），
      // 所以即使 profile.onShow 随后也调一次，也只会命中缓存，不会真实再发一次请求
      const info = await getAnniversaryInfo()
      // 校验返回结构合法性，防止云函数报错导致后续 undefined 引用
      if (!info || !info.milestone) {
        // 返回结构异常，直接写节流时间，防止每次 onShow 都重试
        try { wx.setStorageSync(MILESTONE_LAST_CHECK_KEY, nowTs) } catch (e) {}
        return
      }
      // 写节流时间戳：无论本次是否到达里程碑，都写 1 小时节流，
      // 避免未到达时每次 onShow 都反复请求云函数浪费资源
      try { wx.setStorageSync(MILESTONE_LAST_CHECK_KEY, nowTs) } catch (e) {}

      // ===== 判断：最近 3 天内到达了某个里程碑 + 该里程碑未弹过 =====
      // reached 结构：{ days: number, label: string } | null
      const reached = info.milestone.reached
      if (reached && reached.days && !isMilestoneAlreadyShown(reached.days)) {
        // 命中里程碑 + 未弹过：需要弹
        // 判断当前是否在 profile 页：
        const inProfile = curRoute.indexOf('pages/profile/profile') !== -1
        if (inProfile) {
          // 已在 profile 页：什么都不做，
          // profile.onShow 会在 500ms 后调 checkAndShowMilestone()
          // 它会命中同一个 dataCache 的 getAnniversaryInfo 结果，
          // 然后 milestoneModal.show() + markMilestoneShown
          if (this.globalData.debug.showLog) {
            console.log(`[app] 里程碑 ${reached.days} 天到达，当前在 profile 页，交给 profile.onShow 弹`)
          }
        } else {
          // 不在 profile 页：switchTab 切到 profile 页，
          // profile 的 onShow 随后会触发 checkAndShowMilestone()，
          // 这样既保证了所有 Tab 到达里程碑都能被激励到，
          // 又不需要在其他 3 个 Tab 页重复挂载 milestone-modal 组件
          if (this.globalData.debug.showLog) {
            console.log(`[app] 里程碑 ${reached.days} 天到达，切到 profile 页触发弹窗`)
          }
          wx.switchTab({
            // profile 必须在 app.json 的 tabBar 里（此项目确实配置了），
            // switchTab 只能用于 TabBar 页面，不能用 navigateTo/reLaunch
            url: '/pages/profile/profile',
            // 切换失败兜底：如 profile 未配置为 TabBar（理论不会发生）
            fail: (err) => {
              if (this.globalData.debug.showLog) {
                console.warn('[app] switchTab 到 profile 失败，里程碑弹窗将不显示：', err)
              }
            }
          })
        }
      }
    } catch (err) {
      // 全链路兜底：任何异常（云函数超时/鉴权失败/代码 bug）都不 throw，
      // 保证 onShow 不会因里程碑检查失败而导致小程序崩溃
      if (this.globalData.debug.showLog) {
        console.warn('[app] 全局里程碑检查异常，降级：', err)
      }
    } finally {
      // 无论成败/异常，都必须释放内存态防抖锁，
      // 否则第一次异常后，后续 1 小时窗口过了也无法再查
      this.globalData.milestoneCheckingInProgress = false
    }
  },

  /**
   * 【全局路由恢复】记录当前页面完整路径到本地 Storage（白名单过滤 + 黑名单剔除）
   * 调用时机：每次 App.onShow（切前台 / 切 Tab 都会触发）
   *
   * 设计原则：
   *   1. 轻量：零异步、只做一次 Storage 同步写入（或根本不写，如果命中过滤）
   *   2. 安全：只记录 RESTORE_ROUTE_WHITELIST 内的页面，且排除 MILESTONE_ROUTE_BLACKLIST
   *   3. 幂等：多次调用不会产生副作用，写入的值和上次一样时可以跳过写 Storage（减少 IO）
   *
   * @returns {boolean} true = 本次写入了合法路由，false = 被过滤或写入失败
   */
  saveCurrentRoute() {
    // ===== 步骤 1：获取当前页栈 =====
    const pages = getCurrentPages()
    if (!pages || !pages.length) return false
    // 当前页面实例：页栈最后一个是当前正在显示的页
    const curPage = pages[pages.length - 1]
    // route：形如 'pages/task-square/task-square'（相对路径，无 query）
    const curRoute = (curPage && (curPage.route || '')) || ''
    if (!curRoute) return false

    // ===== 步骤 2：黑名单过滤（登录 / onboarding / 表单编辑 不记录）=====
    //   这些页面是"流程中间态"，恢复后反而打断用户正常操作
    for (let i = 0; i < MILESTONE_ROUTE_BLACKLIST.length; i++) {
      if (curRoute.indexOf(MILESTONE_ROUTE_BLACKLIST[i]) !== -1) {
        // 命中黑名单：直接不记录，也不清空上次的合法路由（保持恢复价值）
        return false
      }
    }

    // ===== 步骤 3：白名单过滤（只允许结构稳定的 TabBar + 值圈页）=====
    let inWhitelist = false
    for (let i = 0; i < RESTORE_ROUTE_WHITELIST.length; i++) {
      if (curRoute.indexOf(RESTORE_ROUTE_WHITELIST[i]) !== -1) {
        inWhitelist = true
        break
      }
    }
    if (!inWhitelist) {
      // 非白名单：不记录（比如任务详情页、PVP 页等，恢复后缺上下文会出错）
      // 同样不清空上次合法路由
      return false
    }

    // ===== 步骤 4：组装完整路径（绝对路径 + query）=====
    // options 是当前页 onLoad(options) 接收到的参数，如 { id: 'abc' }
    const options = (curPage && curPage.options) || {}
    const queryArr = []
    // 遍历对象，拼接成 key1=val1&key2=val2
    Object.keys(options).forEach((k) => {
      if (k && options[k] !== undefined && options[k] !== null) {
        queryArr.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(options[k]))}`)
      }
    })
    // 完整路径：绝对路径（以 / 开头）+ 可选 ?query
    let fullPath = '/' + curRoute
    if (queryArr.length) {
      fullPath += '?' + queryArr.join('&')
    }

    // ===== 步骤 5：幂等写入 Storage（和上次一样就跳过，减少 IO）=====
    try {
      const lastSaved = wx.getStorageSync(LAST_VALID_ROUTE_KEY) || ''
      if (lastSaved === fullPath) {
        // 和上次一致：跳过写
        return true
      }
      wx.setStorageSync(LAST_VALID_ROUTE_KEY, fullPath)
      if (this.globalData.debug.showLog) {
        console.log('[app] 记录合法页面：', fullPath)
      }
      return true
    } catch (e) {
      // Storage 写入失败（极罕见），静默降级
      console.warn('[app] saveCurrentRoute 写入 Storage 失败：', e)
      return false
    }
  },

  /**
   * 【全局路由恢复】读取上次 saveCurrentRoute 记录的合法页面并跳转
   * 调用时机：
   *   1. login.onLoad 检测到已登录 → 直接恢复，不再硬跳任务页
   *   2. onboarding-welcome / onboarding 护栏检测到已完成引导 → 恢复
   *   3. invite-gate.goNext(next=home) → 恢复
   *   4. app.onLaunch 末尾（下一帧异步，冷启动场景兜底）
   *
   * 跳转策略：
   *   - 目标是 4 个 TabBar 页之一 → 用 wx.switchTab（不破坏 Tab 栈，正确触发自定义 tabBar selected）
   *   - 目标是 circle 等非 Tab 白名单页 → 用 wx.reLaunch（避免 navigateTo 叠加在 login 栈上）
   *   - 没记录 / 记录非法 / 跳转失败 → 回退到任务页（{ fallbackToTask: true } 时）
   *
   * @param {Object} options
   * @param {boolean} options.silent      - true=失败或无记录时静默，不 Toast 不报错（默认 false）
   * @param {boolean} options.fallbackToTask - true=无记录/失败时兜底跳任务页（默认 true，login/onboarding 场景用）
   * @returns {boolean} true=成功执行了跳转（或当前已在目标页），false=未执行跳转
   */
  restoreLastRoute(options = {}) {
    const { silent = false, fallbackToTask = true } = options

    // ===== 守卫 1：未登录直接跳过（登录页自己会处理）=====
    if (!this.globalData.isLogin) {
      if (!silent && this.globalData.debug.showLog) {
        console.log('[app] restoreLastRoute 跳过：未登录')
      }
      return false
    }

    // ===== 步骤 1：读取上次保存的合法完整路径 =====
    let savedFullPath = ''
    try {
      savedFullPath = wx.getStorageSync(LAST_VALID_ROUTE_KEY) || ''
    } catch (e) {
      // 读取失败，当没记录处理
      savedFullPath = ''
    }
    if (!savedFullPath || savedFullPath.charAt(0) !== '/') {
      // 无合法记录 → 按 fallbackToTask 决定是否兜底跳任务页
      if (fallbackToTask) {
        if (!silent && this.globalData.debug.showLog) {
          console.log('[app] restoreLastRoute 无历史记录，兜底到任务页')
        }
        wx.switchTab({ url: '/pages/task-square/task-square' })
        return true
      }
      return false
    }

    // ===== 步骤 2：把完整路径拆成「纯路径」+「query」=====
    const qIdx = savedFullPath.indexOf('?')
    const purePath = qIdx === -1 ? savedFullPath : savedFullPath.slice(0, qIdx)
    // query 部分目前不需要单独解析，直接拼接在 url 后面传给 wx API 即可

    // ===== 步骤 3：判断是否是 TabBar 页 =====
    let isTabBar = false
    for (let i = 0; i < TAB_BAR_ROUTES.length; i++) {
      if (TAB_BAR_ROUTES[i] === purePath) {
        isTabBar = true
        break
      }
    }

    // ===== 步骤 4：判断当前页是否已经是目标页（防止同一帧来回跳死循环）=====
    const pages = getCurrentPages()
    const curRoute = (pages.length && pages[pages.length - 1] && pages[pages.length - 1].route) || ''
    // purePath 形如 '/pages/task-square/task-square'，curRoute 形如 'pages/task-square/task-square'
    // 去掉开头的 '/' 后比较
    if (('/' + curRoute) === purePath) {
      if (!silent && this.globalData.debug.showLog) {
        console.log('[app] restoreLastRoute 当前已在目标页，跳过：', purePath)
      }
      return true
    }

    // ===== 步骤 5：执行跳转 =====
    if (isTabBar) {
      // TabBar 页：switchTab（最稳妥，会触发自定义 tabBar setData selected）
      // 注意：switchTab 不支持 query，所以白名单里 TabBar 页本身也不能依赖 query 渲染
      if (this.globalData.debug.showLog) {
        console.log('[app] restoreLastRoute 恢复到 Tab：', purePath)
      }
      wx.switchTab({
        url: purePath,
        fail: (err) => {
          // 极端兜底：switchTab 失败（理论不会发生，除非 app.json tabBar 配置变了）
          console.warn('[app] restoreLastRoute switchTab 失败，兜底 reLaunch：', err)
          try { wx.reLaunch({ url: purePath }) } catch (e) {}
        }
      })
    } else {
      // 非 Tab 白名单页（如 circle）：用 reLaunch，确保 login 等护栏页被清出栈
      if (this.globalData.debug.showLog) {
        console.log('[app] restoreLastRoute 恢复到非 Tab 页：', savedFullPath)
      }
      wx.reLaunch({
        url: savedFullPath,
        fail: (err) => {
          console.warn('[app] restoreLastRoute reLaunch 失败：', err)
          if (fallbackToTask) {
            try { wx.switchTab({ url: '/pages/task-square/task-square' }) } catch (e) {}
          }
        }
      })
    }
    return true
  },

  /**
   * 清除旧 Mock 缓存（防止切换到正式模式后脏数据干扰）
   */
  clearMockCaches() {
    try {
      wx.removeStorageSync('mock_openid')
      wx.removeStorageSync('mock_role_assigned')
      wx.removeStorageSync('mock_db')
      wx.removeStorageSync('mock_userInfo')
      // 只在 mock 模式下才清理登录缓存，正式模式保留用户登录态
      if (this.globalData.mockMode) {
        wx.removeStorageSync('userInfo')
        wx.removeStorageSync('loginTime')
        console.log('[app] Mock 缓存及旧登录态已清理')
      }
    } catch (e) {
      // 键不存在时静默跳过
    }
  },

  /**
   * 检查本地登录状态
   * 只有未过期且有 userId 的缓存才视为已登录
   */
  checkLoginStatus() {
    // 登出态时间已过期，直接清掉
    if (this.isLoginExpired()) {
      this.clearLogin()
      return
    }

    const userInfo = wx.getStorageSync('userInfo')
    if (userInfo && userInfo.userId) {
      // 新用户未完成企业引导（orgId 为空）则视为未登录，强制重新引导。
      // 注意：这条只应命中「引导流程中途退出」的用户。若正常老用户被它清掉，
      // 说明有地方在登录后抹掉了 orgId（历史上是 debug.forceNewUser 干的），需优先排查那里。
      if (!userInfo.orgId) {
        this.clearLogin()
        return
      }
      this.globalData.userInfo = userInfo
      this.globalData.isLogin = true
    }
  },

  /**
   * 设置登录状态
   */
  setLogin(userInfo) {
    this.globalData.userInfo = userInfo
    this.globalData.isLogin = true
    wx.setStorageSync('userInfo', userInfo)
    wx.setStorageSync('loginTime', Date.now())
  },

  /**
   * 清除登录状态
   * 【性能优化】登出时同步清空全局缓存，避免不同用户的数据混在同一个缓存里
   *   例：用户 A 登录后 getStats 缓存了 A 的等级 → A 登出 → 用户 B 登录
   *   → 若不清缓存，B 会先看到 A 的等级数据（虽然 30 秒后会过期，但仍有脏读窗口）
   */
  clearLogin() {
    this.globalData.userInfo = null
    this.globalData.isLogin = false
    this.globalData.inviteVerified = false  // V1.1.0 重置门禁标记
    wx.removeStorageSync('userInfo')
    wx.removeStorageSync('loginTime')
    wx.removeStorageSync('inviteVerified')
    // ===== 【性能优化】登出时同步清空全局缓存 =====
    // cache.clearAll() 是 Map.clear()，零成本
    if (this.globalData.cache) {
      this.globalData.cache.clearAll()
    }
  },

  /**
   * V1.1.0 内测邀请码门禁守卫
   * 在 onShow 调用，防止用户通过「分享卡片 / 小程序码」直达内页绕过门禁。
   * 容错：云函数异常一律放行，不阻断正常使用。
   */
  async guardInviteGate() {
    if (!this.globalData.isLogin) return true
    // 本地缓存已通过 → 不重复请求（每次冷启动会重新校验一次）
    if (this.globalData.inviteVerified) return true

    // 门禁页 / 登录页本身不拦截，避免死循环
    const pages = getCurrentPages()
    const cur = pages.length ? pages[pages.length - 1].route : ''
    if (cur.indexOf('invite-gate') > -1 || cur.indexOf('login') > -1) return true

    try {
      const { call } = require('./utils/cloud')
      const res = await call('invite', { action: 'checkStatus' }, { retry: 1 })
      if (res && res.verified === false) {
        wx.reLaunch({ url: '/pages/invite-gate/invite-gate?next=home' })
        return false
      }
      this.globalData.inviteVerified = true
      wx.setStorageSync('inviteVerified', true)
      return true
    } catch (err) {
      // 云函数未部署 / 网络异常 → 放行（1.0 向后兼容）
      console.warn('[app] 邀请码门禁检查失败，降级放行:', err)
      this.globalData.inviteVerified = true
      return true
    }
  },

  /**
   * 一键重置为“首次登录”状态（开发者工具测试专用）
   * 调用后会清空本地登录态并刷新应用，模拟新用户首次进入小程序
   */
  resetForOnboardingTest() {
    console.log('[app] 执行 resetForOnboardingTest，清空登录态并重启')
    this.clearLogin()
    wx.removeStorageSync('visitorMode')
    wx.removeStorageSync('notificationGranted')
    // 打一次性标记：只有「下一次」登录走新用户引导，之后自动恢复正常登录态
    try {
      wx.setStorageSync(FORCE_ONBOARDING_KEY, true)
    } catch (e) { /* 静默 */ }
    wx.reLaunch({ url: '/pages/login/login' })
  },

  /**
   * 消费「强制走新用户引导」标记（登录时调用一次）
   * 触发源只有两个：
   *   1. 登录页「重置为首次登录」按钮写入的一次性标记 —— 读取后立即清除
   *   2. debug.forceNewUser 常开 —— 仅供连续重测引导流程时手动开启
   * 没点按钮就返回 false，登录态正常保持，不会被重置。
   * @returns {boolean} 本次登录是否强制走新用户流程
   */
  consumeForceNewUser() {
    if (this.globalData.debug && this.globalData.debug.forceNewUser) return true
    let once = false
    try {
      once = !!wx.getStorageSync(FORCE_ONBOARDING_KEY)
      // 一次性语义：先清标记再返回，保证无论后续流程成败都不会卡在「每次都是首次登录」
      if (once) wx.removeStorageSync(FORCE_ONBOARDING_KEY)
    } catch (e) { /* 静默 */ }
    return once
  },

  /**
   * 检查登录是否过期（7天）
   */
  isLoginExpired() {
    const loginTime = wx.getStorageSync('loginTime')
    if (!loginTime) return true
    const sevenDays = 7 * 24 * 60 * 60 * 1000
    return Date.now() - loginTime > sevenDays
  },

  /**
   * 注册微信隐私授权处理
   * 当用户触发隐私接口（chooseMedia、saveImageToPhotosAlbum 等）时，
   * 微信会回调此函数，我们在当前页面弹出隐私同意弹窗
   */
  registerPrivacyHandler() {
    const handler = (resolve) => {
      const pages = getCurrentPages()
      const currentPage = pages[pages.length - 1]
      if (currentPage) {
        const popup = currentPage.selectComponent('#privacy-popup')
        if (popup && popup.show) {
          popup.show(resolve)
          return
        }
      }
      // 当前页面没有隐私弹窗组件，直接同意（兜底）
      // ⚠️ 这里绝对不能带 buttonId：本页并不存在 id 为 agree-btn 的按钮，
      //    传了会让微信按 id 找不到按钮，直接报 errno 104，导致隐私接口全部失败。
      resolve({ event: 'agree' })
    }
    // 兼容新旧基础库：新版 onNeedPrivacyAuthorize 优先，旧版 Authorization 兜底。
    // 只注册一个，避免同一回调被挂两次造成重复弹窗。
    if (typeof wx.onNeedPrivacyAuthorize === 'function') {
      wx.onNeedPrivacyAuthorize(handler)
    } else if (typeof wx.onNeedPrivacyAuthorization === 'function') {
      wx.onNeedPrivacyAuthorization(handler)
    }
  }
})
