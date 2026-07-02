// utils/mock-data.js - Mock 数据层（无云开发环境时使用）
// 模拟完整的后端数据，支持增删改查，让前端可以独立调试

const STORAGE_KEY = 'mock_db'

// Mock 请求延迟（开发环境默认 50ms，保留轻微延迟便于验证 loading 状态）
// 如需模拟弱网，可在 app.js 中设置 globalData.mockDelay = 500
const DEFAULT_MOCK_DELAY = 50
const MAX_RANDOM_DELAY = 30

function getMockDelay() {
  try {
    const app = getApp()
    if (app && app.globalData && typeof app.globalData.mockDelay === 'number') {
      return app.globalData.mockDelay
    }
  } catch (e) {}
  return DEFAULT_MOCK_DELAY
}

// 初始化 Mock 数据库
function initDB() {
  const db = {
    currentUser: null,
    users: [
      {
        _id: 'u_001',
        _openid: 'mock_openid_001',
        nickname: '测试领导',
        avatar: '',
        role: 'leader',
        orgId: 'org_001',
        orgName: '我值一点',
        points: 0,
        createdAt: Date.now()
      },
      {
        _id: 'u_002',
        _openid: 'mock_openid_002',
        nickname: '测试员工',
        avatar: '',
        role: 'employee',
        orgId: 'org_001',
        orgName: '我值一点',
        points: 0,
        createdAt: Date.now()
      }
    ],
    tasks: [
      {
        _id: 't_001',
        title: '完成产品需求文档V1.0',
        description: '梳理成就银行核心功能，输出完整PRD文档，包含用户流程图和交互说明',
        starLevel: 4,
        pointsReward: 200,
        deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'open',
        publisherId: 'u_001',
        publisherName: '测试领导',
        claimerId: null,
        claimerName: null,
        claimedAt: null,
        submission: null,
        createdAt: Date.now() - 2 * 24 * 60 * 60 * 1000
      },
      {
        _id: 't_002',
        title: '设计小程序首页UI',
        description: '根据品牌色系设计任务广场页，输出Figma设计稿',
        starLevel: 3,
        pointsReward: 150,
        deadline: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'in_progress',
        publisherId: 'u_001',
        publisherName: '测试领导',
        claimerId: 'u_002',
        claimerName: '测试员工',
        claimedAt: Date.now() - 24 * 60 * 60 * 1000,
        submission: null,
        createdAt: Date.now() - 3 * 24 * 60 * 60 * 1000
      },
      {
        _id: 't_003',
        title: '编写云函数单元测试',
        description: '为 auth、tasks、achievements、points 四个云函数编写测试用例',
        starLevel: 5,
        pointsReward: 300,
        deadline: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'open',
        publisherId: 'u_001',
        publisherName: '测试领导',
        claimerId: null,
        claimerName: null,
        claimedAt: null,
        submission: null,
        createdAt: Date.now() - 1 * 24 * 60 * 60 * 1000
      },
      {
        _id: 't_004',
        title: '准备项目演示PPT',
        description: '整理 v0.0.1 功能演示流程，制作10页以内PPT',
        starLevel: 2,
        pointsReward: 100,
        deadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'pending',
        publisherId: 'u_001',
        publisherName: '测试领导',
        claimerId: 'u_002',
        claimerName: '测试员工',
        claimedAt: Date.now() - 2 * 24 * 60 * 60 * 1000,
        submission: {
          content: 'PPT已完成，共8页，包含产品定位、功能演示、技术架构三部分',
          images: [],
          submittedAt: Date.now() - 12 * 60 * 60 * 1000
        },
        createdAt: Date.now() - 4 * 24 * 60 * 60 * 1000
      },
      {
        _id: 't_005',
        title: '完成竞品分析报告',
        description: '分析市面上3款同类产品，输出对比表格和差异化建议',
        starLevel: 3,
        pointsReward: 150,
        deadline: null,
        status: 'completed',
        publisherId: 'u_001',
        publisherName: '测试领导',
        claimerId: 'u_002',
        claimerName: '测试员工',
        claimedAt: Date.now() - 6 * 24 * 60 * 60 * 1000,
        submission: {
          content: '已输出竞品分析报告，覆盖钉钉、飞书、企业微信的任务模块',
          images: [],
          submittedAt: Date.now() - 5 * 24 * 60 * 60 * 1000
        },
        certification: {
          score: 5,
          comment: '分析全面，差异化建议有参考价值',
          certifiedAt: Date.now() - 4 * 24 * 60 * 60 * 1000,
          certifiedBy: 'u_001'
        },
        createdAt: Date.now() - 7 * 24 * 60 * 60 * 1000
      }
    ],
    achievements: [
      {
        _id: 'a_001',
        userId: 'u_002',
        taskId: 't_005',
        taskTitle: '完成竞品分析报告',
        score: 5,
        comment: '分析全面，差异化建议有参考价值',
        starLevel: 3,
        pointsEarned: 150,
        certifiedAt: Date.now() - 4 * 24 * 60 * 60 * 1000,
        certifiedBy: 'u_001'
      }
    ],
    pointTransactions: [
      {
        _id: 'p_001',
        userId: 'u_002',
        type: 'earn',
        amount: 150,
        reason: '任务认证通过：完成竞品分析报告',
        taskId: 't_005',
        createdAt: Date.now() - 4 * 24 * 60 * 60 * 1000
      }
    ]
  }
  return db
}

// 读取/初始化 Mock DB
function getDB() {
  let db = wx.getStorageSync(STORAGE_KEY)
  if (!db) {
    db = initDB()
    saveDB(db)
  }
  return db
}

// 保存 Mock DB
function saveDB(db) {
  wx.setStorageSync(STORAGE_KEY, db)
}

// 重置 Mock DB（开发调试用）
function resetDB() {
  const db = initDB()
  saveDB(db)
  return db
}

// 生成简单 ID
function genId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`
}

// ========== Auth 处理 ==========
function handleAuth(data, db) {
  switch (data.action) {
    case 'login': {
      // 模拟登录：首次登录返回新用户（触发角色选择），选完角色后映射到预置用户
      let openid = wx.getStorageSync('mock_openid')
      let roleAssigned = wx.getStorageSync('mock_role_assigned')

      if (!openid) {
        // 首次登录：返回临时新用户，触发角色选择
        return {
          userId: 'temp_new_user',
          nickname: '新用户',
          avatar: '',
          role: '',
          orgId: 'org_001',
          orgName: '我值一点',
          points: 0,
          isNewUser: true
        }
      }

      // 已分配角色：返回对应的预置用户
      const user = db.users.find(u => u._openid === openid)
      if (!user) throw { code: -1, message: '用户不存在' }
      const { _openid: _op, _id, ...rest } = user
      return { userId: _id, ...rest }
    }

    case 'getUserInfo': {
      const openid = wx.getStorageSync('mock_openid')
      if (!openid) throw { code: -1, message: '未登录' }
      const user = db.users.find(u => u._openid === openid)
      if (!user) throw { code: -1, message: '用户不存在' }
      const { _openid: _op, _id, ...rest } = user
      return { userId: _id, ...rest }
    }

    case 'updateRole': {
      // 角色选择：根据选的角色映射到预置测试用户
      const roleMap = {
        leader: 'mock_openid_001',
        employee: 'mock_openid_002'
      }
      const newOpenid = roleMap[data.role]
      if (!newOpenid) throw { code: -1, message: '无效角色' }

      wx.setStorageSync('mock_openid', newOpenid)
      wx.setStorageSync('mock_role_assigned', true)

      const user = db.users.find(u => u._openid === newOpenid)
      if (!user) throw { code: -1, message: '用户不存在' }
      user.role = data.role
      saveDB(db)
      const { _openid: _op, _id, ...rest } = user
      return { userId: _id, ...rest }
    }

    case 'setUserProfile': {
      const openid = wx.getStorageSync('mock_openid')
      if (!openid) throw { code: -1, message: '未登录' }
      const user = db.users.find(u => u._openid === openid)
      if (!user) throw { code: -1, message: '用户不存在' }
      if (data.nickname !== undefined) user.nickname = data.nickname
      if (data.avatar !== undefined) user.avatar = data.avatar
      saveDB(db)
      const { _openid: _op, _id, ...rest } = user
      return { userId: _id, ...rest }
    }

    default:
      throw { code: -1, message: `Unknown auth action: ${data.action}` }
  }
}

// ========== Tasks 处理 ==========
function handleTasks(data, db) {
  const openid = wx.getStorageSync('mock_openid')
  if (!openid) throw { code: -1, message: '未登录' }
  const currentUser = db.users.find(u => u._openid === openid)
  if (!currentUser) throw { code: -1, message: '用户不存在' }

  switch (data.action) {
    case 'create': {
      const task = {
        _id: genId('t'),
        title: data.title,
        description: data.description,
        starLevel: data.starLevel,
        pointsReward: data.pointsReward,
        deadline: data.deadline ? new Date(data.deadline).toISOString() : null,
        status: 'open',
        publisherId: currentUser._id,
        publisherName: currentUser.nickname,
        claimerId: null,
        claimerName: null,
        claimedAt: null,
        submission: null,
        createdAt: Date.now()
      }
      db.tasks.unshift(task)
      saveDB(db)
      return { taskId: task._id }
    }

    case 'listOpen': {
      return db.tasks
        .filter(t => t.status === 'open' && t.publisherId !== currentUser._id)
        .map(formatTask)
    }

    case 'listMine': {
      return db.tasks
        .filter(t => t.publisherId === currentUser._id)
        .map(formatTask)
    }

    case 'listClaimed': {
      return db.tasks
        .filter(t => t.claimerId === currentUser._id)
        .map(formatTask)
    }

    case 'listPending': {
      return db.tasks
        .filter(t => t.status === 'pending' && t.publisherId === currentUser._id)
        .map(formatTask)
    }

    case 'getDetail': {
      const task = db.tasks.find(t => t._id === data.taskId)
      if (!task) throw { code: -1, message: '任务不存在' }
      return formatTask(task)
    }

    case 'claim': {
      const task = db.tasks.find(t => t._id === data.taskId)
      if (!task) throw { code: -1, message: '任务不存在' }
      if (task.status !== 'open') throw { code: -1, message: '任务已被认领' }
      task.status = 'in_progress'
      task.claimerId = currentUser._id
      task.claimerName = currentUser.nickname
      task.claimedAt = Date.now()
      saveDB(db)
      return { success: true }
    }

    case 'unclaim': {
      const task = db.tasks.find(t => t._id === data.taskId)
      if (!task) throw { code: -1, message: '任务不存在' }
      task.status = 'open'
      task.claimerId = null
      task.claimerName = null
      task.claimedAt = null
      saveDB(db)
      return { success: true }
    }

    case 'submit': {
      const task = db.tasks.find(t => t._id === data.taskId)
      if (!task) throw { code: -1, message: '任务不存在' }
      task.status = 'pending'
      task.submission = {
        content: data.content,
        images: data.images || [],
        submittedAt: Date.now()
      }
      saveDB(db)
      return { success: true }
    }

    default:
      throw { code: -1, message: `Unknown tasks action: ${data.action}` }
  }
}

// ========== Achievements 处理 ==========
function handleAchievements(data, db) {
  const openid = wx.getStorageSync('mock_openid')
  if (!openid) throw { code: -1, message: '未登录' }
  const currentUser = db.users.find(u => u._openid === openid)
  if (!currentUser) throw { code: -1, message: '用户不存在' }

  switch (data.action) {
    case 'certify': {
      const task = db.tasks.find(t => t._id === data.taskId)
      if (!task) throw { code: -1, message: '任务不存在' }
      if (task.status !== 'pending') throw { code: -1, message: '任务状态不允许认证' }

      // 更新任务状态
      task.status = 'completed'
      task.certification = {
        score: data.score,
        comment: data.comment,
        certifiedAt: Date.now(),
        certifiedBy: currentUser._id
      }

      // 创建成就记录
      const achievement = {
        _id: genId('a'),
        userId: task.claimerId,
        taskId: task._id,
        taskTitle: task.title,
        score: data.score,
        comment: data.comment,
        starLevel: task.starLevel,
        pointsEarned: task.pointsReward,
        certifiedAt: Date.now(),
        certifiedBy: currentUser._id
      }
      db.achievements.unshift(achievement)

      // 更新用户积分
      const claimer = db.users.find(u => u._id === task.claimerId)
      if (claimer) {
        claimer.points = (claimer.points || 0) + task.pointsReward
      }

      // 创建积分流水
      db.pointTransactions.unshift({
        _id: genId('p'),
        userId: task.claimerId,
        type: 'earn',
        amount: task.pointsReward,
        reason: `任务认证通过：${task.title}`,
        taskId: task._id,
        createdAt: Date.now()
      })

      saveDB(db)
      return { achievementId: achievement._id, pointsEarned: task.pointsReward }
    }

    case 'listMine': {
      return db.achievements
        .filter(a => a.userId === currentUser._id)
        .map(formatAchievement)
    }

    case 'getDetail': {
      const ach = db.achievements.find(a => a._id === data.achievementId)
      if (!ach) throw { code: -1, message: '成就不存在' }
      return formatAchievement(ach)
    }

    default:
      throw { code: -1, message: `Unknown achievements action: ${data.action}` }
  }
}

// ========== Points 处理 ==========
function handlePoints(data, db) {
  const openid = wx.getStorageSync('mock_openid')
  if (!openid) throw { code: -1, message: '未登录' }
  const currentUser = db.users.find(u => u._openid === openid)
  if (!currentUser) throw { code: -1, message: '用户不存在' }

  switch (data.action) {
    case 'getBalance': {
      return { points: currentUser.points || 0 }
    }

    case 'listTransactions': {
      return db.pointTransactions
        .filter(t => t.userId === currentUser._id)
    }

    default:
      throw { code: -1, message: `Unknown points action: ${data.action}` }
  }
}

// 格式化任务（将 _id 映射为 id，方便前端使用）
function formatTask(task) {
  return {
    id: task._id,
    title: task.title,
    description: task.description,
    starLevel: task.starLevel,
    pointsReward: task.pointsReward,
    deadline: task.deadline,
    status: task.status,
    publisherId: task.publisherId,
    publisherName: task.publisherName,
    claimerId: task.claimerId,
    claimerName: task.claimerName,
    claimedAt: task.claimedAt,
    submission: task.submission,
    certification: task.certification,
    createdAt: task.createdAt
  }
}

// 格式化成就（将 _id 映射为 id，方便前端使用）
function formatAchievement(ach) {
  return {
    id: ach._id,
    userId: ach.userId,
    taskId: ach.taskId,
    taskTitle: ach.taskTitle,
    score: ach.score,
    comment: ach.comment,
    starLevel: ach.starLevel,
    pointsEarned: ach.pointsEarned,
    certifiedAt: ach.certifiedAt,
    certifiedBy: ach.certifiedBy
  }
}

// ========== Mock 路由入口 ==========
function mockCall(name, data = {}) {
  return new Promise((resolve, reject) => {
    // 模拟网络延迟
    setTimeout(() => {
      try {
        const db = getDB()
        let result
        switch (name) {
          case 'auth':
            result = handleAuth(data, db)
            break
          case 'tasks':
            result = handleTasks(data, db)
            break
          case 'achievements':
            result = handleAchievements(data, db)
            break
          case 'points':
            result = handlePoints(data, db)
            break
          default:
            throw { code: -1, message: `Unknown function: ${name}` }
        }
        resolve(result)
      } catch (err) {
        reject(err)
      }
    }, getMockDelay() + Math.random() * MAX_RANDOM_DELAY) // 默认 50-80ms，可在 app.globalData.mockDelay 覆盖
  })
}

module.exports = { mockCall, resetDB, getDB, saveDB }
