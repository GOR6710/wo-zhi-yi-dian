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
        currentSubmissionId: null,
        rejectedCount: 0,
        cancelledAt: null,
        cancelledReason: '',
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
        currentSubmissionId: null,
        rejectedCount: 0,
        cancelledAt: null,
        cancelledReason: '',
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
        currentSubmissionId: null,
        rejectedCount: 0,
        cancelledAt: null,
        cancelledReason: '',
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
        currentSubmissionId: 'sub_001',
        rejectedCount: 0,
        cancelledAt: null,
        cancelledReason: '',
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
        currentSubmissionId: 'sub_002',
        rejectedCount: 0,
        cancelledAt: null,
        cancelledReason: '',
        createdAt: Date.now() - 7 * 24 * 60 * 60 * 1000
      },
      {
        _id: 't_006',
        title: '整理季度汇报数据',
        description: '汇总 Q2 各部门关键数据，制作季度汇报材料',
        starLevel: 3,
        pointsReward: 180,
        deadline: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'in_progress',
        publisherId: 'u_001',
        publisherName: '测试领导',
        claimerId: 'u_002',
        claimerName: '测试员工',
        claimedAt: Date.now() - 2 * 24 * 60 * 60 * 1000,
        currentSubmissionId: 'sub_003',
        rejectedCount: 1,
        cancelledAt: null,
        cancelledReason: '',
        createdAt: Date.now() - 3 * 24 * 60 * 60 * 1000
      }
    ],
    achievements: [
      {
        _id: 'a_001',
        userId: 'u_002',
        userName: '测试员工',
        userAvatar: '',
        taskId: 't_005',
        taskTitle: '完成竞品分析报告',
        taskDescription: '分析市面上3款同类产品，输出对比表格和差异化建议',
        score: 5,
        comment: '分析全面，差异化建议有参考价值',
        starLevel: 3,
        pointsReward: 150,
        certifierId: 'u_001',
        certifierName: '测试领导',
        submissionContent: '已输出竞品分析报告，覆盖钉钉、飞书、企业微信的任务模块',
        submissionImages: [],
        certifiedAt: Date.now() - 4 * 24 * 60 * 60 * 1000,
        createdAt: Date.now() - 4 * 24 * 60 * 60 * 1000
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
    ],
    taskSubmissions: [
      {
        _id: 'sub_001',
        taskId: 't_004',
        taskTitle: '准备项目演示PPT',
        submitterId: 'u_002',
        submitterName: '测试员工',
        content: 'PPT已完成，共8页，包含产品定位、功能演示、技术架构三部分',
        images: [],
        sequence: 1,
        status: 'pending',
        rejectReason: '',
        rejectedAt: null,
        rejectedBy: '',
        rejectedByName: '',
        createdAt: Date.now() - 12 * 60 * 60 * 1000
      },
      {
        _id: 'sub_002',
        taskId: 't_005',
        taskTitle: '完成竞品分析报告',
        submitterId: 'u_002',
        submitterName: '测试员工',
        content: '已输出竞品分析报告，覆盖钉钉、飞书、企业微信的任务模块',
        images: [],
        sequence: 1,
        status: 'accepted',
        rejectReason: '',
        rejectedAt: null,
        rejectedBy: '',
        rejectedByName: '',
        createdAt: Date.now() - 5 * 24 * 60 * 60 * 1000
      },
      {
        _id: 'sub_003',
        taskId: 't_006',
        taskTitle: '整理季度汇报数据',
        submitterId: 'u_002',
        submitterName: '测试员工',
        content: '初版数据已整理，包含销售额和增长趋势',
        images: [],
        sequence: 1,
        status: 'rejected',
        rejectReason: '缺少环比数据，请补充各季度环比对比',
        rejectedAt: Date.now() - 12 * 60 * 60 * 1000,
        rejectedBy: 'u_001',
        rejectedByName: '测试领导',
        createdAt: Date.now() - 24 * 60 * 60 * 1000
      }
    ],
    notificationRecords: []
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

    case 'getStats': {
      const openid = wx.getStorageSync('mock_openid')
      if (!openid) throw { code: -1, message: '未登录' }
      const user = db.users.find(u => u._openid === openid)
      if (!user) throw { code: -1, message: '用户不存在' }
      return {
        points: user.points || 0,
        publishedCount: db.tasks.filter(t => t.publisherId === user._id).length,
        claimedCount: db.tasks.filter(t => t.claimerId === user._id).length,
        achievementCount: db.achievements.filter(a => a.userId === user._id).length,
        pendingCount: db.tasks.filter(t => t.status === 'pending' && t.publisherId === user._id).length
      }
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
        currentSubmissionId: null,
        rejectedCount: 0,
        cancelledAt: null,
        cancelledReason: '',
        createdAt: Date.now()
      }
      db.tasks.unshift(task)
      saveDB(db)
      return { taskId: task._id }
    }

    case 'listOpen': {
      return db.tasks
        .filter(t => t.status === 'open' && t.publisherId !== currentUser._id)
        .map(t => formatTask(t, db))
    }

    case 'listMine': {
      return db.tasks
        .filter(t => t.publisherId === currentUser._id)
        .map(t => formatTask(t, db))
    }

    case 'listClaimed': {
      return db.tasks
        .filter(t => t.claimerId === currentUser._id)
        .map(t => formatTask(t, db))
    }

    case 'listPending': {
      return db.tasks
        .filter(t => t.status === 'pending' && t.publisherId === currentUser._id)
        .map(t => formatTask(t, db))
    }

    case 'getDetail': {
      const task = db.tasks.find(t => t._id === data.taskId)
      if (!task) throw { code: -1, message: '任务不存在' }
      return formatTask(task, db)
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
      if (!['in_progress', 'pending'].includes(task.status)) throw { code: -1, message: '任务当前状态不可提交' }

      const existingCount = (db.taskSubmissions || []).filter(s => s.taskId === data.taskId).length
      const submission = {
        _id: genId('sub'),
        taskId: data.taskId,
        taskTitle: task.title,
        submitterId: currentUser._id,
        submitterName: currentUser.nickname,
        content: data.content,
        images: data.images || [],
        sequence: existingCount + 1,
        status: 'pending',
        rejectReason: '',
        rejectedAt: null,
        rejectedBy: '',
        rejectedByName: '',
        createdAt: Date.now()
      }
      db.taskSubmissions.unshift(submission)
      task.status = 'pending'
      task.currentSubmissionId = submission._id
      saveDB(db)
      return { submissionId: submission._id, sequence: submission.sequence }
    }

    case 'update': {
      const task = db.tasks.find(t => t._id === data.taskId)
      if (!task) throw { code: -1, message: '任务不存在' }
      if (task.publisherId !== currentUser._id) throw { code: -1, message: '只能编辑自己发布的任务' }
      if (task.status !== 'open') throw { code: -1, message: '只有未认领的任务可以编辑' }

      if (data.title !== undefined) task.title = data.title.trim()
      if (data.description !== undefined) task.description = data.description.trim()
      if (data.starLevel !== undefined) task.starLevel = parseInt(data.starLevel)
      if (data.deadline !== undefined) task.deadline = data.deadline ? new Date(data.deadline).toISOString() : null
      if (data.pointsReward !== undefined) task.pointsReward = parseInt(data.pointsReward)
      saveDB(db)
      return { taskId: task._id }
    }

    case 'cancel': {
      const task = db.tasks.find(t => t._id === data.taskId)
      if (!task) throw { code: -1, message: '任务不存在' }
      if (task.publisherId !== currentUser._id) throw { code: -1, message: '只能撤销自己发布的任务' }
      if (!['open', 'in_progress', 'pending'].includes(task.status)) throw { code: -1, message: '任务当前状态不可撤销' }

      task.status = 'cancelled'
      task.cancelledAt = Date.now()
      task.cancelledReason = data.reason ? data.reason.trim() : ''
      saveDB(db)
      return { taskId: task._id, status: 'cancelled' }
    }

    case 'getSubmissionHistory': {
      const task = db.tasks.find(t => t._id === data.taskId)
      if (!task) throw { code: -1, message: '任务不存在' }
      if (task.publisherId !== currentUser._id && task.claimerId !== currentUser._id) {
        throw { code: -1, message: '无权查看该任务的提交历史' }
      }
      return (db.taskSubmissions || [])
        .filter(s => s.taskId === data.taskId)
        .sort((a, b) => (b.sequence || 0) - (a.sequence || 0))
        .map(formatSubmission)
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

      // 标记当前提交为已接受
      const submissions = (db.taskSubmissions || []).filter(s => s.taskId === task._id)
      const currentSubmission = submissions
        .filter(s => s.status === 'pending')
        .sort((a, b) => (b.sequence || 0) - (a.sequence || 0))[0]
        || submissions.sort((a, b) => (b.sequence || 0) - (a.sequence || 0))[0]
      if (currentSubmission) {
        currentSubmission.status = 'accepted'
      }

      // 更新任务状态
      task.status = 'completed'

      // 创建成就记录
      const achievement = {
        _id: genId('a'),
        userId: task.claimerId,
        userName: task.claimerName,
        userAvatar: '',
        taskId: task._id,
        taskTitle: task.title,
        taskDescription: task.description,
        score: data.score,
        comment: data.comment,
        starLevel: task.starLevel,
        pointsReward: task.pointsReward,
        certifierId: currentUser._id,
        certifierName: currentUser.nickname,
        submissionContent: currentSubmission ? currentSubmission.content : '',
        submissionImages: currentSubmission ? currentSubmission.images || [] : [],
        certifiedAt: Date.now(),
        createdAt: Date.now()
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
      return { achievementId: achievement._id, pointsReward: task.pointsReward }
    }

    case 'reject': {
      const task = db.tasks.find(t => t._id === data.taskId)
      if (!task) throw { code: -1, message: '任务不存在' }
      if (task.status !== 'pending') throw { code: -1, message: '任务状态不允许驳回' }
      if (!data.reason || !data.reason.trim()) throw { code: -1, message: '请填写驳回原因' }

      const reasonText = data.reason.trim()
      if (reasonText.length < 10 || reasonText.length > 200) throw { code: -1, message: '驳回原因需在10-200字之间' }

      const submissions = (db.taskSubmissions || []).filter(s => s.taskId === task._id)
      const currentSubmission = submissions
        .filter(s => s.status === 'pending')
        .sort((a, b) => (b.sequence || 0) - (a.sequence || 0))[0]
        || submissions.sort((a, b) => (b.sequence || 0) - (a.sequence || 0))[0]

      if (currentSubmission) {
        currentSubmission.status = 'rejected'
        currentSubmission.rejectReason = reasonText
        currentSubmission.rejectedAt = Date.now()
        currentSubmission.rejectedBy = currentUser._id
        currentSubmission.rejectedByName = currentUser.nickname
      }

      task.status = 'in_progress'
      task.rejectedCount = (task.rejectedCount || 0) + 1
      saveDB(db)
      return { taskId: task._id, status: 'in_progress', rejectedCount: task.rejectedCount }
    }

    case 'getShareCard': {
      const ach = db.achievements.find(a => a._id === data.achievementId)
      if (!ach) throw { code: -1, message: '成就不存在' }
      return {
        achievementId: ach._id,
        taskTitle: ach.taskTitle,
        pointsReward: ach.pointsReward,
        score: ach.score,
        certifierName: ach.certifierName,
        certifiedAt: ach.certifiedAt,
        userName: ach.userName,
        sharePath: `/pages/achievement-detail/achievement-detail?id=${ach._id}`
      }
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

    case 'getRanking': {
      const type = data.type || 'points'
      const period = data.period || 'week'
      const page = data.page || 1
      const pageSize = data.pageSize || 20

      let list = []
      if (type === 'points') {
        if (period === 'all') {
          list = db.users
            .slice()
            .sort((a, b) => (b.points || 0) - (a.points || 0))
            .map((u, idx) => ({
              rank: idx + 1,
              userId: u._id,
              nickname: u.nickname,
              avatar: u.avatar || '',
              score: u.points || 0
            }))
        } else {
          const { start, end } = getMockPeriodRange(period)
          const scores = {}
          db.pointTransactions.forEach(t => {
            if (t.createdAt >= start && t.createdAt <= end) {
              scores[t.userId] = (scores[t.userId] || 0) + t.amount
            }
          })
          list = Object.entries(scores)
            .map(([userId, score]) => {
              const u = db.users.find(x => x._id === userId)
              return {
                rank: 0,
                userId,
                nickname: u ? u.nickname : '匿名用户',
                avatar: u ? u.avatar || '' : '',
                score
              }
            })
            .sort((a, b) => b.score - a.score)
            .map((item, idx) => ({ ...item, rank: idx + 1 }))
        }
      } else {
        const { start, end } = getMockPeriodRange(period)
        const scores = {}
        db.achievements.forEach(a => {
          const time = a.certifiedAt || 0
          if (period === 'all' || (time >= start && time <= end)) {
            scores[a.userId] = (scores[a.userId] || 0) + 1
          }
        })
        list = Object.entries(scores)
          .map(([userId, score]) => {
            const u = db.users.find(x => x._id === userId)
            return {
              rank: 0,
              userId,
              nickname: u ? u.nickname : '匿名用户',
              avatar: u ? u.avatar || '' : '',
              score
            }
          })
          .sort((a, b) => b.score - a.score)
          .map((item, idx) => ({ ...item, rank: idx + 1 }))
      }

      const startIdx = (page - 1) * pageSize
      const pagedList = list.slice(startIdx, startIdx + pageSize)

      const myItem = list.find(item => item.userId === currentUser._id)
      const myRank = myItem
        ? { rank: myItem.rank, score: myItem.score }
        : { rank: 0, score: 0 }

      return { list: pagedList, myRank }
    }

    default:
      throw { code: -1, message: `Unknown points action: ${data.action}` }
  }
}

function getMockPeriodRange(period) {
  const now = Date.now()
  let start, end
  if (period === 'week') {
    const day = new Date(now).getDay() || 7
    start = now - (day - 1) * 24 * 60 * 60 * 1000
    end = start + 7 * 24 * 60 * 60 * 1000 - 1
  } else if (period === 'month') {
    const d = new Date(now)
    start = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
    end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999).getTime()
  } else {
    start = 0
    end = Number.MAX_SAFE_INTEGER
  }
  return { start, end }
}

// 格式化任务（将 _id 映射为 id，方便前端使用）
function formatTask(task, db) {
  const submissions = (db.taskSubmissions || [])
    .filter(s => s.taskId === task._id)
    .sort((a, b) => (b.sequence || 0) - (a.sequence || 0))

  const currentSubmission = submissions.length > 0 ? formatSubmission(submissions[0]) : null
  const submissionHistory = submissions.map(formatSubmission)

  // 兼容 V0.0.1 旧数据
  const legacySubmission = task.submission
    ? { id: '', content: task.submission.content, images: task.submission.images || [], status: 'pending', submittedAt: task.submission.submittedAt }
    : null

  let achievement = null
  if (task.status === 'completed') {
    const ach = (db.achievements || []).find(a => a.taskId === task._id)
    if (ach) achievement = formatAchievement(ach)
  }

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
    currentSubmissionId: task.currentSubmissionId || '',
    rejectedCount: task.rejectedCount || 0,
    cancelledAt: task.cancelledAt || null,
    cancelledReason: task.cancelledReason || '',
    submission: currentSubmission || legacySubmission,
    submissionHistory,
    achievement,
    createdAt: task.createdAt
  }
}

// 格式化提交记录
function formatSubmission(sub) {
  return {
    id: sub._id,
    taskId: sub.taskId,
    sequence: sub.sequence || 1,
    content: sub.content,
    images: sub.images || [],
    status: sub.status || 'pending',
    rejectReason: sub.rejectReason || '',
    rejectedAt: sub.rejectedAt || null,
    rejectedBy: sub.rejectedByName || '',
    submittedAt: sub.createdAt
  }
}

// 格式化成就（将 _id 映射为 id，方便前端使用）
function formatAchievement(ach) {
  return {
    id: ach._id,
    userId: ach.userId,
    userName: ach.userName || '',
    userAvatar: ach.userAvatar || '',
    taskId: ach.taskId,
    taskTitle: ach.taskTitle,
    taskDescription: ach.taskDescription || '',
    starLevel: ach.starLevel,
    pointsReward: ach.pointsReward,
    score: ach.score,
    comment: ach.comment,
    certifierId: ach.certifierId || '',
    certifierName: ach.certifierName || '',
    submissionContent: ach.submissionContent || '',
    submissionImages: ach.submissionImages || [],
    certifiedAt: ach.certifiedAt,
    completedAt: ach.certifiedAt,
    createdAt: ach.createdAt
  }
}

// ========== Notification 处理（Mock 模式下仅记录，不真发）==========
function handleNotification(data, db) {
  switch (data.action) {
    case 'sendSubscribeMessage': {
      const record = {
        _id: genId('nr'),
        userId: data.userId || '',
        openid: data.touser,
        templateId: data.templateId || '',
        scene: data.scene,
        taskId: data.taskId || '',
        achievementId: data.achievementId || '',
        status: 'sent',
        result: { mock: true },
        createdAt: Date.now()
      }
      db.notificationRecords.unshift(record)
      saveDB(db)
      return { code: 0, message: 'Mock 消息已记录' }
    }
    case 'sendDeadlineReminders': {
      return { code: 0, message: 'Mock 截止提醒已跳过', data: { sent: 0, failed: 0 } }
    }
    default:
      throw { code: -1, message: `Unknown notification action: ${data.action}` }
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
          case 'notification':
            result = handleNotification(data, db)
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
