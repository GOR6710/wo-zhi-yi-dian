// utils/cloud.js - 云函数调用统一封装
// 所有后端请求都通过 wx.cloud.callFunction 发送到 CloudBase 云函数
// 当 mockMode 开启时，自动走本地 Mock 数据，无需云开发环境

// ===== 【性能优化】Mock 数据延迟加载（111KB 文件不常驻内存）=====
// 原实现：顶层 const { mockCall } = require('./mock-data')
//   → 即使 mockMode=false（正式环境），111KB 的 mock-data.js 也会被解析+执行
//   → 增加启动时的脚本注入耗时（约 50~200ms，视设备性能而定）
// 优化后：用闭包 + 懒初始化，只有 mockMode=true 的第一次调用才 require
//   → 正式环境完全不加载 mock-data.js，节省 111KB 脚本体积 + 解析耗时
let _mockCallCache = null
/**
 * 【内部函数】懒加载获取 mockCall 函数
 * 只有 mockMode=true 时才会走到这里，首次调用 require mock-data.js 并缓存
 * @returns {Function} mockCall 函数（与原实现的 mockCall 签名完全一致）
 */
function _getMockCall() {
  // 用闭包变量 _mockCallCache 缓存，保证整个小程序生命周期只 require 一次
  if (_mockCallCache === null) {
    // 只在第一次进入 mock 分支时才解析 111KB 的 mock-data.js
    _mockCallCache = require('./mock-data').mockCall
  }
  return _mockCallCache
}

/**
 * 调用云函数（或 Mock）
 * @param {string} name - 云函数名 (auth / tasks / achievements / points)
 * @param {Object} data - 传入参数，必须包含 action 字段
 * @param {Object} options - 可选配置 { retry: 是否重试(默认true), maxRetries: 最大重试次数(默认1) }
 * @returns {Promise<Object>} 云函数返回结果
 */
const call = (name, data = {}, options = {}) => {
  const app = getApp()

  // Mock 模式：走本地数据（延迟加载 mockCall，正式环境永远不 require 111KB 的 mock-data.js）
  if (app && app.globalData && app.globalData.mockMode) {
    return _getMockCall()(name, data)
  }

  const { retry = true, maxRetries = 1, timeout = 30000 } = options

  return new Promise((resolve, reject) => {
    let retryCount = 0
    let timeoutTimer = null

    const doCall = () => {
      // 清除之前的超时定时器
      if (timeoutTimer) {
        clearTimeout(timeoutTimer)
        timeoutTimer = null
      }

      // 设置超时定时器
      timeoutTimer = setTimeout(() => {
        console.error(`[cloud] ${name} timeout`)
        if (retry && retryCount < maxRetries) {
          retryCount++
          console.log(`[cloud] ${name} 超时重试第${retryCount}次...`)
          doCall()
        } else {
          reject({ code: -1, message: '请求超时，请重试', detail: { errMsg: 'timeout' } })
        }
      }, timeout)

      wx.cloud.callFunction({
        name,
        data,
        success: (res) => {
          clearTimeout(timeoutTimer)
          const result = res.result
          if (result && result.code === 0) {
            resolve(result.data !== undefined ? result.data : result)
          } else {
            const errMsg = (result && result.message) || '请求失败'
            // 业务错误不重试
            reject(result || { code: -1, message: errMsg })
          }
        },
        fail: (err) => {
          clearTimeout(timeoutTimer)
          console.error(`[cloud] ${name} error:`, err)
          // 超时/网络错误重试一次（应对冷启动）
          if (retry && retryCount < maxRetries) {
            retryCount++
            console.log(`[cloud] ${name} 重试第${retryCount}次...`)
            setTimeout(doCall, 1000)
          } else {
            reject({ code: -1, message: '网络错误，请重试', detail: err })
          }
        }
      })
    }

    doCall()
  })
}

/**
 * 上传文件到云存储（Mock 模式下返回本地路径）
 *
 * V1.1 加固（修复安卓/鸿蒙「发布无反应」）：
 *  ① 强制超时 —— 部分安卓/鸿蒙机型下 wx.cloud.uploadFile 遇到弱网会
 *     既不回调 success 也不回调 fail，导致 Promise 永久 pending，
 *     上层的「提交中」状态锁死，用户再点按钮完全无反应。
 *  ② 失败自动重试（默认 1 次），应对移动网络瞬断。
 *  ③ 统一结构化错误对象 { code, message, errMsg, stage }，便于日志上报与分类提示。
 *  ④ 可选 onProgress 回调，供 UI 展示上传进度。
 *
 * @param {string} cloudPath 云存储路径
 * @param {string} filePath  本地临时文件路径
 * @param {Object} options   { timeout=60000, retry=true, maxRetries=1, onProgress, fileLabel='文件' }
 */
const uploadFile = (cloudPath, filePath, options = {}) => {
  const app = getApp()

  if (app && app.globalData && app.globalData.mockMode) {
    // Mock 模式：直接返回本地路径作为 fileID
    return Promise.resolve({ fileID: filePath, statusCode: 200 })
  }

  const { timeout = 60000, retry = true, maxRetries = 1, onProgress, fileLabel = '文件' } = options

  return new Promise((resolve, reject) => {
    let retryCount = 0
    let settled = false
    let timeoutTimer = null
    let task = null

    const finish = (fn, payload) => {
      if (settled) return
      settled = true
      if (timeoutTimer) clearTimeout(timeoutTimer)
      fn(payload)
    }

    const doUpload = () => {
      if (timeoutTimer) clearTimeout(timeoutTimer)

      // 超时看门狗：到点仍无回调则中断本次上传任务并重试/失败
      timeoutTimer = setTimeout(() => {
        console.error(`[cloud] uploadFile timeout: ${cloudPath}`)
        try { task && task.abort() } catch (e) {}
        if (retry && retryCount < maxRetries) {
          retryCount++
          console.log(`[cloud] uploadFile 超时重试第 ${retryCount} 次`)
          doUpload()
        } else {
          finish(reject, {
            code: 'UPLOAD_TIMEOUT',
            message: `${fileLabel}上传超时，请检查网络后重试`,
            errMsg: 'uploadFile:fail timeout',
            stage: 'upload'
          })
        }
      }, timeout)

      task = wx.cloud.uploadFile({
        cloudPath,
        filePath,
        success: (res) => {
          // 云存储偶发返回非 200，视为失败以免写入坏 fileID
          if (!res || !res.fileID) {
            finish(reject, {
              code: 'UPLOAD_NO_FILEID',
              message: `${fileLabel}上传失败（未返回文件标识）`,
              errMsg: JSON.stringify(res || {}),
              stage: 'upload'
            })
            return
          }
          finish(resolve, res)
        },
        fail: (err) => {
          if (timeoutTimer) clearTimeout(timeoutTimer)
          console.error(`[cloud] uploadFile error: ${cloudPath}`, err)
          if (retry && retryCount < maxRetries) {
            retryCount++
            setTimeout(doUpload, 800)
          } else {
            finish(reject, {
              code: 'UPLOAD_FAIL',
              message: mapUploadError(err, fileLabel),
              errMsg: (err && err.errMsg) || String(err),
              stage: 'upload'
            })
          }
        }
      })

      // onProgressUpdate 在部分低版本基础库上不存在，需保护
      if (task && typeof task.onProgressUpdate === 'function' && typeof onProgress === 'function') {
        try {
          task.onProgressUpdate((p) => onProgress(p.progress))
        } catch (e) {}
      }
    }

    doUpload()
  })
}

/**
 * 上传错误 → 用户可读提示（安卓/鸿蒙的 errMsg 文案与 iOS 不同，统一归类）
 * @param {Object} err 原始错误
 * @param {string} fileLabel 文件类型文案（图片/录音/文件…），默认「文件」
 */
const mapUploadError = (err, fileLabel = '文件') => {
  const msg = ((err && err.errMsg) || '').toLowerCase()
  if (msg.indexOf('exceed') > -1 || msg.indexOf('size') > -1) return `${fileLabel}过大，请压缩后重试`
  if (msg.indexOf('timeout') > -1) return '上传超时，请检查网络后重试'
  if (msg.indexOf('network') > -1 || msg.indexOf('fail') > -1) return `网络不稳定，${fileLabel}上传失败`
  if (msg.indexOf('permission') > -1 || msg.indexOf('denied') > -1) return '没有存储权限，请检查小程序权限设置'
  if (msg.indexOf('abort') > -1) return '上传已中断，请重试'
  return `${fileLabel}上传失败，请重试`
}

/**
 * 从本地临时路径安全提取扩展名。
 * 微信 chooseMedia/chooseMessageFile 在不同机型上返回的临时路径差异很大：
 * 安卓常见 wxfile://tmp_xxx.jpg，部分机型无扩展名，鸿蒙可能带 query 串。
 * 直接 split('.').pop() 在无扩展名时会拿到整段路径，拼进 cloudPath 后
 * 含 : / ? 等非法字符，上传必然失败 —— 这里统一做白名单校验。
 * @param {string} path 本地临时路径
 * @param {string[]} allowed 允许的扩展名（小写），为空则不限制
 * @param {string} fallback 提取失败时的兜底扩展名
 */
const extractSafeExt = (path, allowed, fallback = 'jpg') => {
  const clean = String(path || '').split('?')[0]
  const seg = clean.split('.')
  const ext = seg.length > 1 ? (seg.pop() || '').toLowerCase() : ''
  // 扩展名只能是字母数字且长度合理，防止把路径片段当扩展名
  if (!ext || !/^[a-z0-9]{1,8}$/.test(ext)) return fallback
  if (Array.isArray(allowed) && allowed.length && allowed.indexOf(ext) === -1) return fallback
  return ext
}

/**
 * 大图二次压缩；压缩不可用/失败时静默回退原路径，绝不阻断流程。
 * 安卓/鸿蒙 chooseMedia 默认返回原图（单张 5-12MB），弱网上传极易超时。
 * @param {string} path 本地图片路径
 * @param {number} size 文件字节数（chooseMedia 的 tempFiles[].size）
 * @param {Object} options { threshold=1.5MB, quality=80 }
 */
const compressImageIfNeeded = (path, size, options = {}) => {
  const { threshold = 1.5 * 1024 * 1024, quality = 80 } = options
  if (!path || !size || size <= threshold) return Promise.resolve(path)
  if (typeof wx.compressImage !== 'function') return Promise.resolve(path)
  return new Promise((resolve) => {
    wx.compressImage({
      src: path,
      quality,
      success: (res) => resolve((res && res.tempFilePath) || path),
      fail: (err) => {
        console.warn('[cloud] compressImage 失败，使用原图:', err && err.errMsg)
        resolve(path)
      }
    })
  })
}

/**
 * 批量调用工具
 */
const batch = async (calls) => {
  const results = await Promise.allSettled(calls)
  return results.map(r => {
    if (r.status === 'fulfilled') return { success: true, data: r.value }
    return { success: false, error: r.reason }
  })
}

/**
 * 请求订阅消息授权
 * @param {string[]} tmplIds - 模板 ID 数组
 * @returns {Promise<Object>} wx.requestSubscribeMessage 结果
 */
// 微信 wx.requestSubscribeMessage 限制：
// ① 单次最多 3 个模板 ID；② 必须在用户点击手势的【同步栈】里调用，
//    绝不能被 Promise.then / setTimeout 等异步包裹（否则报
//    "can only be invoked by user TAP gesture"）。
// 因此第一组（≤3）同步发起；若超过 3 个，剩余分片只能异步补发（可能失败，静默处理）。
// 返回 { granted: boolean, result: Object } —— granted 表示用户至少接受 1 个模板。

// ── 跨登录周期的「已授权」持久化标记 ──
// 只要用户曾经成功授权过任意订阅模板，就不再在登录时重复弹窗提醒。
const NOTIFY_GRANTED_KEY = 'notification_granted'

const isNotificationGranted = () => {
  try {
    return !!wx.getStorageSync(NOTIFY_GRANTED_KEY)
  } catch (e) {
    return false
  }
}

const markNotificationGranted = () => {
  try {
    wx.setStorageSync(NOTIFY_GRANTED_KEY, true)
  } catch (e) {}
}

const requestSubscribeMessage = (tmplIds = []) => {
  // 去重：部分模板 ID 复用（如 CLAIMED/SUBMITTED 同 ID），避免重复传同一 ID
  const ids = [...new Set(tmplIds.filter(Boolean))]
  if (!ids.length) return Promise.resolve({ granted: false, result: {} })

  return new Promise((resolve) => {
    const first = ids.slice(0, 3)
    const rest = ids.slice(3)
    const merged = {}

    const finish = () => {
      const granted = Object.values(merged).some(v => v === 'accept')
      if (granted) markNotificationGranted()
      resolve({ granted, result: merged })
    }

    const handleRest = () => {
      if (!rest.length) return finish()
      // 剩余分片无法保证在手势栈中，fail 静默，不阻断流程
      setTimeout(() => {
        wx.requestSubscribeMessage({
          tmplIds: rest,
          success: (r) => Object.assign(merged, r),
          fail: (e) => console.warn('[requestSubscribeMessage] 后续分片未授权（非致命）:', e),
          complete: () => finish()
        })
      }, 0)
    }

    // 同步调用：必须在 bindtap 等用户手势的同步栈里执行
    wx.requestSubscribeMessage({
      tmplIds: first,
      success: (res) => { Object.assign(merged, res); handleRest() },
      fail: (err) => {
        console.error('[requestSubscribeMessage] error:', err)
        handleRest()
      }
    })
  })
}

/**
 * 权限被拒时的统一引导弹窗：告诉用户「去哪里 / 怎么开」，并提供「去设置」按钮
 * 解决用户看到 "请在设置-隐私中开启" 但不知道点哪里去设置、点哪里开的问题
 *
 * @param {Object} options
 * @param {'album'|'camera'|'record'|'location'|'all'} options.type - 哪种权限被拒，决定文案
 * @param {Function} [options.onGoSetting] - 用户点击「去设置」后的额外回调（可选）
 */
const showPermissionGuide = (options = {}) => {
  const { type = 'album', onGoSetting } = options

  // 根据权限类型给出分步骤、可执行的操作指引
  const guideMap = {
    // 相册/照片 —— 用户截图里的那个场景
    album: {
      title: '需要相册权限',
      // 分 2 步写清楚：先小程序内部设置 → 再系统设置（双重保险
      content: '照片无法读取，需要开启相册访问权限：\n\n① 点击下方「去设置」进入小程序设置页\n② 在「相册」项选择「允许」\n\n如仍无法访问，请进入手机系统「设置」→ 找到「微信」→「照片」→ 选择「所有照片」',
      confirmText: '去设置'
    },
    // 相机
    camera: {
      title: '需要相机权限',
      content: '无法打开相机拍照，需要开启相机权限：\n\n① 点击下方「去设置」进入小程序设置页\n② 在「相机」项选择「允许」\n\n如仍无法访问，请进入手机系统「设置」→ 找到「微信」→「相机」→ 打开开关',
      confirmText: '去设置'
    },
    // 录音/麦克风
    record: {
      title: '需要录音权限',
      content: '无法使用录音功能，需要开启麦克风权限：\n\n① 点击下方「去设置」进入小程序设置页\n② 在「麦克风」项选择「允许」\n\n如仍无法录音，请进入手机系统「设置」→ 找到「微信」→「麦克风」→ 打开开关',
      confirmText: '去设置'
    },
    // 定位
    location: {
      title: '需要位置权限',
      content: '无法获取当前位置，需要开启位置权限：\n\n① 点击下方「去设置」进入小程序设置页\n② 在「位置信息」项选择「仅使用期间允许」\n\n如仍无法定位，请进入手机系统「设置」→ 找到「微信」→「位置」→ 选择「使用 App 期间」',
      confirmText: '去设置'
    }
  }
  const guide = guideMap[type] || guideMap.album

  wx.showModal({
    title: guide.title,
    content: guide.content,
    confirmText: guide.confirmText,
    cancelText: '知道了',
    success: (res) => {
      if (res.confirm) {
        // wx.openSetting 打开小程序设置页，用户可手动开启对应权限开关
        wx.openSetting({
          complete: () => { if (typeof onGoSetting === 'function') try { onGoSetting() } catch (e) {} }
        })
      }
    }
  })
}

/**
 * 文件类型统一配置（与后端白名单严格对齐，前后端双重校验
 * 每个场景：是否压缩、最大大小、允许的扩展名、预览方式、图标
 */
const FILE_TYPE_CONFIG = {
  // —— 图片类（wx.chooseMedia 选择，支持相册+相机
  image: {
    label: '图片',
    icon: '🖼️',
    // 单张图片硬上限 10MB（超过前端直接拒绝，避免必超时的无效上传
    maxSize: 10 * 1024 * 1024,
    // 允许的扩展名（白名单，提取失败兜底为 jpg
    allowedExt: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic'],
    // 支持 wx.compressImage 二次压缩（1.5MB 阈值
    compressible: true,
    // 预览方式：wx.previewImage
    openWith: 'previewImage'
  },
  // —— 文档类（wx.chooseMessageFile 从聊天/文件中选）
  document: {
    label: '文档',
    icon: '📄',
    // 单文档硬上限 10MB（与后端 tasks.createCheckinRecord 对齐
    maxSize: 10 * 1024 * 1024,
    // Word / PDF / Excel / PPT / 纯文本 / 压缩包（办公+打包交付常用格式
    allowedExt: [
      'doc', 'docx',
      'pdf',
      'xls', 'xlsx', 'csv',
      'ppt', 'pptx',
      'txt', 'md',
      'zip', 'rar', '7z'
    ],
    compressible: false,
    // 预览方式：wx.openDocument（仅支持 doc/xls/ppt/pdf/txt 等，压缩包会提示不支持预览但仍可下载
    openWith: 'openDocument'
  },
  // —— 音频类（笔记中使用，已有 chooseAudioFile + 按住录音
  audio: {
    label: '音频',
    icon: '🎵',
    maxSize: 20 * 1024 * 1024,
    allowedExt: ['mp3', 'm4a', 'aac', 'wav', 'amr'],
    compressible: false,
    openWith: 'innerAudio'
  }
}

/**
 * 字节数转人类可读文本
 * @param {number} bytes 字节数（0 ~ 数 GB
 * @returns {string} 如 "1.2MB" / "500KB" / "1.5GB"
 */
const formatBytes = (bytes) => {
  const n = Number(bytes) || 0
  if (n < 1024) return n + 'B'
  if (n < 1024 * 1024) return Math.max(1, Math.ceil(n / 1024)) + 'KB'
  return (n / 1024 / 1024).toFixed(n >= 10 * 1024 * 1024 ? 0 : 1) + 'MB'
}

/**
 * 根据扩展名判断属于哪种文件大类
 * @param {string} ext 小写扩展名
 * @returns {'image'|'document'|'audio'|'unknown'}
 */
const detectKindByExt = (ext) => {
  const e = String(ext || '').toLowerCase()
  if (FILE_TYPE_CONFIG.image.allowedExt.indexOf(e) > -1) return 'image'
  if (FILE_TYPE_CONFIG.document.allowedExt.indexOf(e) > -1) return 'document'
  if (FILE_TYPE_CONFIG.audio.allowedExt.indexOf(e) > -1) return 'audio'
  return 'unknown'
}

/**
 * 从路径或文件名安全提取扩展名（白名单校验
 * @param {string} pathOrName 本地临时路径或文件名
 * @param {'image'|'document'|'audio'|'all'} kind 允许的文件大类
 * @param {string} fallback 提取失败或不在白名单时的兜底
 */
const extractKindSafeExt = (pathOrName, kind = 'all', fallback = 'jpg') => {
  const ext = extractSafeExt(pathOrName, null, fallback)
  if (kind === 'all') return ext
  const cfg = FILE_TYPE_CONFIG[kind]
  if (!cfg) return fallback
  if (cfg.allowedExt.indexOf(ext) === -1) return fallback
  return ext
}

/**
 * 【V1.2 合规兜底】检测 errno === 112：微信隐私协议未声明此接口
 * 背景：2023-09 起微信强制，所有接口（如 wx.chooseMessageFile、wx.chooseMedia、
 *       wx.startRecord、wx.getLocation 等）都必须在「微信公众平台 → 小程序后台
 *       → 设置 → 用户隐私保护指引」里**勾选声明对应接口**，否则调用直接返回
 *       errno 112，即使用户点了「同意」隐私弹窗也没用（这是平台配置层面）
 *
 * 本函数作用：
 *   1. 识别传入的 err 对象里的 errno === 112
 *   2. 若是，弹出专属 Modal 给「开发者/管理员」看的分步配置说明（普通用户修不了
 *      这个问题，必须由小程序管理员到后台操作，所以明确写清楚谁做）
 *   3. 返回 true：已识别并弹出引导；false：不是 112，调用方走原错误分支
 *
 * 影响的接口（本项目已用到） → 后台指引里必须勾选的 「接口类型」：
 *   - wx.chooseMessageFile（文档/聊天文件）→ 「选中的文件或消息内容」
 *   - wx.chooseMedia / wx.chooseImage（相册/相机）→ 「相册信息」「摄像头」
 *   - wx.startRecord / wx.getRecorderManager.start（录音）→ 「麦克风」
 *   - wx.getLocation（定位）→ 「位置信息」
 *
 * @param {Object|undefined|null} err - wx.* 接口 fail 回调返回的错误对象
 * @param {'chooseMessageFile'|'chooseMedia'|'chooseImage'|'startRecord'|'getLocation'|string} [apiName] - 可选：调用的接口名，让文案更精准
 * @returns {boolean} true：errno===112，已弹窗；false：其他错误，需上层自行处理
 */
const detectAndShowPrivacyDeclare = (err, apiName = '') => {
  // 1. 识别 errno === 112（以及常见文案兜底，防未来微信改字段名
  const errno = (err && err.errno) || 0
  const msg = String((err && err.errMsg) || '')
  const is112 = errno === 112
    || msg.indexOf('privacy agreement') > -1
    || msg.indexOf('scope is not declared') > -1

  if (!is112) return false

  // 2. 根据调用的接口给出「后台必须勾选哪一项」的精准指引
  //    这是微信公众平台后台「更新用户隐私保护指引」里的标准选项名
  const apiGuideMap = {
    chooseMessageFile: {
      apiLabel: '上传聊天文件（文档/音频）',
      // 微信后台界面的标准勾选项名
      needCheck: [
        '【开发者处理的信息】→ 选中的文件或消息内容（chooseMessageFile）',
        '【目的】用于用户上传 PDF/Word/Excel 学习资料附件、音频附件，绑定到任务打卡或学习笔记中'
      ]
    },
    chooseMedia: {
      apiLabel: '上传图片（相册/相机）',
      needCheck: [
        '【开发者处理的信息】→ 相册信息（chooseMedia / chooseImage）',
        '【开发者处理的信息】→ 摄像头（chooseMedia sourceType=camera）',
        '【目的】用于用户上传任务打卡凭证照片、笔记配图、个人头像'
      ]
    },
    chooseImage: {
      apiLabel: '上传图片（相册）',
      needCheck: [
        '【开发者处理的信息】→ 相册信息（chooseImage）',
        '【目的】用于用户上传任务打卡凭证照片、笔记配图、个人头像'
      ]
    },
    startRecord: {
      apiLabel: '按住录音（麦克风）',
      needCheck: [
        '【开发者处理的信息】→ 麦克风（RecorderManager / startRecord）',
        '【目的】用于「写笔记」页面的语音笔记功能，用户按住录制学习语音笔记'
      ]
    },
    getLocation: {
      apiLabel: '获取位置（定位打卡）',
      needCheck: [
        '【开发者处理的信息】→ 位置信息（getLocation / chooseLocation）',
        '【目的】用于任务「位置打卡」方式，校验用户是否在指定的学习地点完成打卡'
      ]
    }
  }
  const g = apiGuideMap[apiName] || { apiLabel: apiName || '当前使用的功能', needCheck: [] }

  // 3. 组装分步骤说明（可执行，非抽象，给管理员/开发者一步一步照抄
  const needText = g.needCheck.length > 0
    ? g.needCheck.map((line, i) => `  ${i + 1}. ${line}`).join('\n')
    : '  —（请根据实际功能勾选对应接口）'
  const content =
    '【后台配置问题，需小程序管理员操作】\n\n' +
    '微信要求：此功能接口必须在「用户隐私保护指引」里声明后才能调用。\n\n' +
    '操作步骤（需管理员登录 mp.weixin.qq.com）：\n' +
    '1. 小程序后台 →「设置」→「基础设置」或「合规」\n' +
    '2. 找到「用户隐私保护指引」→ 点击「更新」/「去完善」\n' +
    '3. 到「1. 开发者处理的信息及对应目的」步骤勾选以下项：\n' +
    needText + '\n\n' +
    `（当前触发：${g.apiLabel}）\n` +
    '4. 一路下一步直到「提交审核」，审核通过后重新打开小程序即可'

  // 4. 弹出 Modal（这是平台级阻断问题，必须用 Modal 而非 Toast 吸引管理员注意）
  wx.showModal({
    title: '功能暂不可用（需后台配置）',
    content,
    // 只有一个「知道了」按钮，因为是配置层问题，没法一键跳
    showCancel: false,
    confirmText: '我知道了',
    success: () => {
      // 额外 console 输出一份给开发者工具看，方便复制粘贴
      console.warn('[隐私指引未声明 errno=112] 触发接口:', apiName, '\n后台指引勾选清单:\n' + needText)
    }
  })

  return true
}

module.exports = {
  call,
  uploadFile,
  mapUploadError,
  extractSafeExt,
  compressImageIfNeeded,
  batch,
  requestSubscribeMessage,
  isNotificationGranted,
  markNotificationGranted,
  showPermissionGuide,
  detectAndShowPrivacyDeclare,
  FILE_TYPE_CONFIG,
  formatBytes,
  detectKindByExt,
  extractKindSafeExt
}
