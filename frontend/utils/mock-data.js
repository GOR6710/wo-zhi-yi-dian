// utils/mock-data.js - Mock 数据层（无云开发环境时使用）
// 模拟完整的后端数据，支持增删改查，让前端可以独立调试

const STORAGE_KEY = 'mock_db'

// 日期格式化辅助
function getTodayStr() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function getYesterdayStr() {
  const now = new Date()
  now.setDate(now.getDate() - 1)
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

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
        nickname: '测试管理者',
        avatar: '',
        role: 'leader',
        orgId: 'org_001',
        orgName: '我值一点',
        points: 350,
        level: 5,
        exp: 320,
        expToNext: 500,
        totalExp: 1000,
        title: '进取者',
        consecutiveDays: 3,
        totalSignIns: 15,
        lastSignIn: getTodayStr(),
        unlockedAchievements: [],
        pvpRank: 'bronze_iii',
        pvpRankScore: 0,
        pvpWins: 0,
        pvpLosses: 0,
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
        points: 150,
        level: 7,
        exp: 800,
        expToNext: 1000,
        totalExp: 2200,
        title: '突破者',
        consecutiveDays: 5,
        totalSignIns: 23,
        lastSignIn: getTodayStr(),
        unlockedAchievements: [],
        pvpRank: 'bronze_ii',
        pvpRankScore: 350,
        pvpWins: 3,
        pvpLosses: 2,
        createdAt: Date.now()
      }
    ],
    tasks: [
      {
        _id: 't_000',
        title: '每日健康打卡',
        description: '每天早上9点前打卡，记录当天的健康状态，包括体温、饮食、运动等信息',
        starLevel: 1,
        pointsReward: 30,
        category: 'life',
        difficulty: 1,
        reward_amount: 0,
        reward_points: 30,
        reward_exp: 10,
        taskType: 'checkin', // 时间打卡任务
        checkinConfig: {
          frequency: 'daily',
          checkinMethod: 'photo',
          customFrequency: 1,
          remindTime: '09:00',
          requiredCheckins: 7
        },
        deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'open',
        publisherId: 'u_001',
        publisherName: '测试管理者',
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
        _id: 't_001',
        title: '完成产品需求文档V1.0',
        description: '梳理成就银行核心功能，输出完整PRD文档，包含用户流程图和交互说明',
        starLevel: 4,
        pointsReward: 200,
        category: 'project',
        difficulty: 3,
        reward_amount: 500,
        reward_points: 200,
        reward_exp: 50,
        deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'open',
        publisherId: 'u_001',
        publisherName: '测试管理者',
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
        category: 'basic',
        difficulty: 2,
        reward_amount: 0,
        reward_points: 150,
        reward_exp: 30,
        deadline: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'open',
        publisherId: 'u_001',
        publisherName: '测试管理者',
        claimerId: '',
        claimerName: '',
        claimedAt: null,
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
        category: 'project',
        difficulty: 3,
        reward_amount: 800,
        reward_points: 300,
        reward_exp: 80,
        deadline: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'open',
        publisherId: 'u_001',
        publisherName: '测试管理者',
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
        category: 'basic',
        difficulty: 1,
        reward_amount: 0,
        reward_points: 100,
        reward_exp: 20,
        deadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'open',
        publisherId: 'u_001',
        publisherName: '测试管理者',
        claimerId: '',
        claimerName: '',
        claimedAt: null,
        currentSubmissionId: null,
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
        category: 'biz',
        difficulty: 2,
        reward_amount: 200,
        reward_points: 150,
        reward_exp: 30,
        deadline: null,
        status: 'completed',
        publisherId: 'u_001',
        publisherName: '测试管理者',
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
        category: 'sale',
        difficulty: 2,
        reward_amount: 300,
        reward_points: 180,
        reward_exp: 40,
        deadline: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'in_progress',
        publisherId: 'u_001',
        publisherName: '测试管理者',
        claimerId: 'u_002',
        claimerName: '测试员工',
        claimedAt: Date.now() - 2 * 24 * 60 * 60 * 1000,
        currentSubmissionId: 'sub_003',
        rejectedCount: 1,
        cancelledAt: null,
        cancelledReason: '',
        createdAt: Date.now() - 3 * 24 * 60 * 60 * 1000
      },
      {
        _id: 't_007',
        title: '每日晨跑 5 公里',
        description: '坚持健康生活方式，每天晨跑 5 公里并打卡记录',
        starLevel: 1,
        pointsReward: 60,
        category: 'life',
        difficulty: 1,
        reward_amount: 0,
        reward_points: 60,
        reward_exp: 20,
        deadline: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'open',
        publisherId: 'u_001',
        publisherName: '测试管理者',
        claimerId: null,
        claimerName: null,
        claimedAt: null,
        currentSubmissionId: null,
        rejectedCount: 0,
        cancelledAt: null,
        cancelledReason: '',
        createdAt: Date.now() - 12 * 60 * 60 * 1000
      },
      {
        _id: 't_008',
        title: '《销售心理学》读书笔记',
        description: '阅读《销售心理学》前三章，输出不少于 200 字的读书笔记',
        starLevel: 2,
        pointsReward: 80,
        category: 'learn',
        difficulty: 1,
        reward_amount: 0,
        reward_points: 80,
        reward_exp: 30,
        deadline: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'open',
        publisherId: 'u_001',
        publisherName: '测试管理者',
        claimerId: null,
        claimerName: null,
        claimedAt: null,
        currentSubmissionId: null,
        rejectedCount: 0,
        cancelledAt: null,
        cancelledReason: '',
        createdAt: Date.now() - 8 * 60 * 60 * 1000
      },
      {
        _id: 't_009',
        title: '本月签下 3 个新客户',
        description: '限时冲刺：本月新签 3 个客户合同，多领多涨',
        starLevel: 4,
        pointsReward: 260,
        category: 'flash',
        difficulty: 3,
        reward_amount: 3000,
        reward_points: 260,
        reward_exp: 60,
        deadline: new Date(Date.now() + 1.5 * 24 * 60 * 60 * 1000).toISOString(),
        status: 'open',
        publisherId: 'u_001',
        publisherName: '测试管理者',
        claimerId: null,
        claimerName: null,
        claimedAt: null,
        currentSubmissionId: null,
        rejectedCount: 0,
        cancelledAt: null,
        cancelledReason: '',
        createdAt: Date.now() - 4 * 60 * 60 * 1000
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
        certifierName: '测试管理者',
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
    checkinRecords: [
      {
        _id: 'c_001',
        taskId: 't_000',
        taskTitle: '每日健康打卡',
        userId: 'u_002',
        userName: '测试员工',
        userAvatar: '',
        content: '今天感觉很好，体温正常，饮食健康，完成了30分钟晨跑',
        images: [],
        checkinDate: getTodayStr(),
        checkinTime: '08:30',
        status: 'approved', // pending, approved, rejected
        reviewComment: '打卡内容完整，符合要求',
        reviewedAt: Date.now() - 1 * 60 * 60 * 1000,
        reviewedBy: 'u_001',
        reviewedByName: '测试管理者',
        createdAt: Date.now() - 2 * 60 * 60 * 1000
      },
      {
        _id: 'c_002',
        taskId: 't_000',
        taskTitle: '每日健康打卡',
        userId: 'u_002',
        userName: '测试员工',
        userAvatar: '',
        content: '昨天打卡内容',
        images: [],
        checkinDate: getYesterdayStr(),
        checkinTime: '08:45',
        status: 'approved',
        reviewComment: '很好，继续保持',
        reviewedAt: Date.now() - 25 * 60 * 60 * 1000,
        reviewedBy: 'u_001',
        reviewedByName: '测试管理者',
        createdAt: Date.now() - 26 * 60 * 60 * 1000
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
        rejectedByName: '测试管理者',
        createdAt: Date.now() - 24 * 60 * 60 * 1000
      }
    ],
    notificationRecords: [],
    pvpBattles: [
      {
        _id: 'pvb_001',
        challenger_id: 'u_001',
        opponent_id: 'u_002',
        certifier_id: 'u_002',
        status: 'created',
        bet: 100,
        battle_task: { title: '本周输出一篇行业洞察短文', description: '不少于800字，主题自定', type: 'custom', deadline: null },
        challenger_submitted: false,
        opponent_submitted: false,
        challenger_submit: null,
        opponent_submit: null,
        winner_side: null,
        winner_id: null,
        loser_id: null,
        rank_change: null,
        battle_log: [{ time: Date.now() - 3600000, action: 'created', by: 'u_001' }],
        created_at: Date.now() - 3600000
      },
      {
        _id: 'pvb_002',
        challenger_id: 'u_002',
        opponent_id: 'u_001',
        certifier_id: 'u_001',
        status: 'ongoing',
        bet: 50,
        battle_task: { title: '整理一份客户需求清单', description: '汇总本周收集的客户反馈并分类', type: 'custom', deadline: null },
        challenger_submitted: true,
        opponent_submitted: true,
        challenger_submit: { content: '已整理客户需求清单，分3类共12条', images: [], submitted_at: Date.now() - 1800000 },
        opponent_submit: { content: '已完成分类汇总，详见文档', images: [], submitted_at: Date.now() - 1200000 },
        winner_side: null,
        winner_id: null,
        loser_id: null,
        rank_change: null,
        battle_log: [
          { time: Date.now() - 7200000, action: 'created', by: 'u_002' },
          { time: Date.now() - 7000000, action: 'accepted', by: 'u_001' },
          { time: Date.now() - 1800000, action: 'submitted', by: 'u_002', side: 'challenger' },
          { time: Date.now() - 1200000, action: 'submitted', by: 'u_001', side: 'opponent' }
        ],
        created_at: Date.now() - 7200000,
        accepted_at: Date.now() - 7000000
      }
    ],
    pvpRecords: [
      {
        _id: 'pvr_001',
        battle_id: 'pvb_000',
        winner_id: 'u_002',
        loser_id: 'u_001',
        winner_side: 'challenger',
        bet: 100,
        rank_change: { winner: 30, loser: -20 },
        battle_task_title: '完成周报模板优化',
        settled_at: Date.now() - 3 * 24 * 60 * 60 * 1000
      }
    ],
    notes: [
      {
        _id: 'n_001',
        user_id: 'u_002',
        nickname: '测试员工',
        avatar: '',
        org_id: 'org_001',
        task_id: 't_008',
        task_title: '《销售心理学》读书笔记',
        content: '今天学到共情式提问的 3 个核心技巧：1. 先描述事实不评价；2. 反问"你当时怎么想的"；3. 不要急着给建议。下午在客户拜访中试用，反馈非常好。',
        images: [],
        likes: 12,
        liked_by: ['u_001'],
        comments: [
          { user_id: 'u_001', nickname: '测试管理者', content: '总结得很到位，继续保持！', created_at: Date.now() - 6 * 60 * 60 * 1000 }
        ],
        created_at: Date.now() - 20 * 60 * 60 * 1000
      },
      {
        _id: 'n_002',
        user_id: 'u_002',
        nickname: '测试员工',
        avatar: '',
        org_id: 'org_001',
        task_id: '',
        task_title: '',
        content: '《影响力》读书感悟：互惠原则是说服力的底层逻辑。今天先给客户提供免费试用，3 天后成单率明显提升。心理学真的是销售的底层能力。',
        images: [],
        likes: 8,
        liked_by: [],
        comments: [],
        created_at: Date.now() - 2 * 24 * 60 * 60 * 1000
      }
    ],
    // V0.1.0 成就点商城商品种子（对齐契约文档）
    products: [
      { _id: 'prod_001', name: '星巴克中杯券', description: '凭券兑换中杯手工调制饮品一杯', image: '🎁', points_price: 500, stock: 10, is_active: true },
      { _id: 'prod_002', name: '精选书籍一本', description: '《销售心理学》《影响力》等任选一本', image: '📚', points_price: 800, stock: 8, is_active: true },
      { _id: 'prod_003', name: '定制勋章盲盒', description: '我值一点限量实体勋章随机一枚', image: '🏅', points_price: 1500, stock: 6, is_active: true },
      { _id: 'prod_004', name: '京东E卡 ¥50', description: '京东商城 50 元电子礼品卡', image: '🧧', points_price: 2000, stock: 5, is_active: true },
      { _id: 'prod_005', name: '公司定制耳机', description: '定制款蓝牙降噪耳机', image: '🎧', points_price: 5000, stock: 3, is_active: true },
      { _id: 'prod_006', name: '额外调休 1 天', description: '可申请额外带薪调休一天', image: '🏖️', points_price: 8000, stock: 2, is_active: true }
    ],
    shopOrders: [],
    medalExchanges: [],
    reports: []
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
          level: 1,
          exp: 0,
          expToNext: 100,
          totalExp: 0,
          title: '初心者',
          consecutiveDays: 0,
          totalSignIns: 0,
          pvpRank: 'bronze_iii',
          pvpRankScore: 0,
          isNewUser: true
        }
      }

      // 已分配角色：返回对应的预置用户
      const user = db.users.find(u => u._openid === openid)
      if (!user) throw { code: -1, message: '用户不存在' }
      return {
        userId: user._id,
        nickname: user.nickname,
        avatar: user.avatar || '',
        role: user.role,
        orgId: user.orgId,
        orgName: user.orgName,
        points: user.points || 0,
        level: user.level || 1,
        exp: user.exp || 0,
        expToNext: user.expToNext || 100,
        totalExp: user.totalExp || 0,
        title: user.title || '初心者',
        consecutiveDays: user.consecutiveDays || 0,
        totalSignIns: user.totalSignIns || 0,
        pvpRank: user.pvpRank || 'bronze_iii',
        pvpRankScore: user.pvpRankScore || 0,
        isNewUser: false
      }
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
        pendingCount: db.tasks.filter(t => t.status === 'pending' && t.publisherId === user._id).length,
        level: user.level || 1,
        exp: user.exp || 0,
        expToNext: user.expToNext || 100,
        totalExp: user.totalExp || 0,
        title: user.title || '初心者',
        consecutiveDays: user.consecutiveDays || 0,
        totalSignIns: user.totalSignIns || 0,
        lastSignIn: user.lastSignIn || null,
        unlockedAchievements: (user.unlockedAchievements || []).length,
        pvpRank: user.pvpRank || 'bronze_iii',
        pvpRankScore: user.pvpRankScore || 0,
        pvpWins: user.pvpWins || 0,
        pvpLosses: user.pvpLosses || 0,
        pvpCurrentStreak: user.pvpCurrentStreak || 0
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

    case 'searchUsers': {
      const { keyword } = data
      if (!keyword) throw { code: -1, message: '缺少搜索关键词' }

      // 模拟搜索用户
      const filteredUsers = db.users.filter(user =>
        user.nickname && user.nickname.includes(keyword) ||
        user.name && user.name.includes(keyword)
      )

      return filteredUsers.map(user => ({
        id: user._id,
        nickname: user.nickname || user.name || '未知用户',
        avatar: user.avatar,
        level: user.level,
        title: user.title
      }))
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
      const isApprover = ['leader', 'admin'].includes(currentUser.role)
      const task = {
        _id: genId('t'),
        title: data.title,
        description: data.description,
        starLevel: data.starLevel,
        pointsReward: data.pointsReward,
        category: data.category || 'basic',
        difficulty: parseInt(data.difficulty) || 1,
        reward_amount: Number(data.rewardAmount) || 0,
        reward_points: Number(data.rewardPoints) || data.pointsReward || 0,
        reward_exp: Number(data.rewardExp) || 0,
        taskType: data.taskType || 'normal', // 任务类型
        checkinConfig: data.checkinConfig || null, // 时间打卡配置（仅任务类型为checkin时有效）
        approval_status: isApprover ? 'approved' : 'pending',
        deadline: data.deadline ? new Date(data.deadline).toISOString() : null,
        status: 'open',
        publisherId: currentUser._id,
        publisherName: currentUser.nickname,
        claimerId: null,
        claimerName: null,
        claimedAt: null,
        // V1.1 任务5：认领名额（1=单人任务，保持 1.0 行为）
        maxClaimants: Math.max(1, parseInt(data.maxClaimants) || 1),
        claimers: [],
        claimedCount: 0,
        currentSubmissionId: null,
        rejectedCount: 0,
        cancelledAt: null,
        cancelledReason: '',
        createdAt: Date.now()
      }
      db.tasks.unshift(task)
      saveDB(db)
      return { taskId: task._id, approvalStatus: task.approval_status }
    }

    case 'listOpen': {
      const tasks = db.tasks
        .filter(t => t.status === 'open' && t.publisherId !== currentUser._id)
        .filter(t => (t.approval_status || 'approved') === 'approved')
        .map(t => formatTask(t, db))
      return { code: 0, data: tasks }
    }

    case 'listByCategory': {
      const category = data.category
      const tasks = db.tasks
        .filter(t => t.status === 'open')
        .filter(t => !category || category === 'all' || (t.category || 'basic') === category)
        .filter(t => (t.approval_status || 'approved') === 'approved')
        .map(t => formatTask(t, db))
      return { code: 0, data: tasks }
    }

    case 'listMine': {
      const tasks = db.tasks
        .filter(t => t.publisherId === currentUser._id)
        .map(t => formatTask(t, db))
      return { code: 0, data: tasks }
    }

    case 'listClaimed': {
      // V1.1 任务5：多人任务的认领者在 claimers 数组里，需一并命中
      const tasks = db.tasks
        .filter(t => t.claimerId === currentUser._id
          || (Array.isArray(t.claimers) && t.claimers.some(c => c.userId === currentUser._id)))
        .map(t => formatTask(t, db))
      return { code: 0, data: tasks }
    }

    case 'listPending': {
      const tasks = db.tasks
        .filter(t => t.status === 'pending' && t.publisherId === currentUser._id)
        .map(t => formatTask(t, db))
      return { code: 0, data: tasks }
    }

    case 'getDetail': {
      const task = db.tasks.find(t => t._id === data.taskId)
      if (!task) throw { code: -1, message: '任务不存在' }
      return formatTask(task, db)
    }

    case 'claim': {
      const task = db.tasks.find(t => t._id === data.taskId)
      if (!task) throw { code: -1, message: '任务不存在' }

      // V1.1 任务5：与云函数保持同样的双轨逻辑（单人走原路径，多人走 claimers 数组）
      const maxClaimants = Math.max(1, parseInt(task.maxClaimants) || 1)
      const claimers = Array.isArray(task.claimers) ? task.claimers : []
      const already = task.claimerId === currentUser._id
        || claimers.some(c => c.userId === currentUser._id)
      if (already) throw { code: -1, message: '你已认领该任务' }

      if (maxClaimants <= 1) {
        if (task.status !== 'open') throw { code: -1, message: '任务已被认领' }
        task.status = 'in_progress'
        task.claimerId = currentUser._id
        task.claimerName = currentUser.nickname
        task.claimedAt = Date.now()
        task.claimers = [{ userId: currentUser._id, name: currentUser.nickname, avatar: currentUser.avatar || '', claimedAt: Date.now() }]
        task.claimedCount = 1
      } else {
        if (claimers.length >= maxClaimants) throw { code: -1, message: '认领名额已满' }
        if (!['open', 'in_progress'].includes(task.status)) throw { code: -1, message: '任务当前状态不可认领' }
        claimers.push({ userId: currentUser._id, name: currentUser.nickname, avatar: currentUser.avatar || '', claimedAt: Date.now() })
        task.claimers = claimers
        task.claimedCount = claimers.length
        if (!task.claimerId) {
          task.claimerId = currentUser._id
          task.claimerName = currentUser.nickname
          task.claimedAt = Date.now()
        }
        // 满员 → 关闭认领
        task.status = claimers.length >= maxClaimants ? 'in_progress' : 'open'
      }
      saveDB(db)
      const count = task.claimedCount || 1
      return { success: true, maxClaimants, claimedCount: count, remainingSlots: Math.max(0, maxClaimants - count) }
    }

    case 'unclaim': {
      const task = db.tasks.find(t => t._id === data.taskId)
      if (!task) throw { code: -1, message: '任务不存在' }

      const maxClaimants = Math.max(1, parseInt(task.maxClaimants) || 1)
      if (maxClaimants <= 1) {
        task.status = 'open'
        task.claimerId = null
        task.claimerName = null
        task.claimedAt = null
        task.claimers = []
        task.claimedCount = 0
      } else {
        // 多人任务：仅移除自己，名额释放后重新开放认领
        const rest = (Array.isArray(task.claimers) ? task.claimers : [])
          .filter(c => c.userId !== currentUser._id)
        task.claimers = rest
        task.claimedCount = rest.length
        task.status = 'open'
        if (task.claimerId === currentUser._id) {
          task.claimerId = rest.length ? rest[0].userId : null
          task.claimerName = rest.length ? rest[0].name : null
          task.claimedAt = rest.length ? rest[0].claimedAt : null
        }
      }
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
      const isApprover = ['leader', 'admin'].includes(currentUser.role)
      if (!isApprover && task.publisherId !== currentUser._id) throw { code: -1, message: '只能编辑自己发布的任务' }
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
      const isApprover = ['leader', 'admin'].includes(currentUser.role)
      if (!isApprover && task.publisherId !== currentUser._id) throw { code: -1, message: '只能撤销自己发布的任务' }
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

    // 打卡类 action：api.js 统一走 tasks 云函数路由，委托给 checkinRecords 处理器
    case 'createCheckin':
    case 'listCheckinRecordsByTask':
    case 'listCheckinRecordsByUserAndTask':
    case 'approveCheckin':
    case 'rejectCheckin': {
      const checkinActionMap = {
        createCheckin: 'create',
        listCheckinRecordsByTask: 'listByTask',
        listCheckinRecordsByUserAndTask: 'listByUserAndTask',
        approveCheckin: 'approve',
        rejectCheckin: 'reject'
      }
      return handleCheckinRecords({ ...data, action: checkinActionMap[data.action] }, db)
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
        sharePath: `/pkg-achv/achievement-detail/achievement-detail?id=${ach._id}`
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
      const currentBalance = currentUser.points || 0
      const transactions = db.pointTransactions
        .filter(t => t.userId === currentUser._id)
      return { currentBalance, transactions }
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

  // 获取打卡记录（仅时间打卡任务）
  let checkinRecords = []
  if (task.taskType === 'checkin') {
    checkinRecords = (db.checkinRecords || [])
      .filter(c => c.taskId === task._id)
      .sort((a, b) => new Date(b.checkinDate + ' ' + b.checkinTime) - new Date(a.checkinDate + ' ' + a.checkinTime))
      .map(formatCheckinRecord)
  }

  // V1.1 任务5：认领名额归一化（老 mock 数据无这些字段 → 按单人任务降级）
  const mockMaxClaimants = Math.max(1, parseInt(task.maxClaimants) || 1)
  const mockClaimers = (Array.isArray(task.claimers) && task.claimers.length > 0)
    ? task.claimers
    : (task.claimerId
      ? [{ userId: task.claimerId, name: task.claimerName || '', avatar: '', claimedAt: task.claimedAt || null }]
      : [])
  const mockClaimedCount = typeof task.claimedCount === 'number' ? task.claimedCount : mockClaimers.length

  return {
    id: task._id,
    title: task.title,
    description: task.description,
    starLevel: task.starLevel,
    pointsReward: task.pointsReward,
    category: task.category || 'basic',
    difficulty: task.difficulty || 1,
    rewardAmount: task.reward_amount || task.rewardAmount || 0,
    rewardPoints: task.reward_points || task.rewardPoints || task.pointsReward || 0,
    rewardExp: task.reward_exp || task.rewardExp || 0,
    taskType: task.taskType || 'normal', // 任务类型
    checkinConfig: task.checkinConfig || null, // 时间打卡配置
    checkinRecords, // 打卡记录
    approvalStatus: task.approval_status || 'approved',
    deadline: task.deadline,
    status: task.status,
    publisherId: task.publisherId,
    publisherName: task.publisherName,
    claimerId: task.claimerId,
    claimerName: task.claimerName,
    claimedAt: task.claimedAt,
    // V1.1 任务5：认领名额（与云函数 formatTask 输出保持一致）
    maxClaimants: mockMaxClaimants,
    isMultiClaim: mockMaxClaimants > 1,
    claimedCount: mockClaimedCount,
    remainingSlots: Math.max(0, mockMaxClaimants - mockClaimedCount),
    isFull: mockClaimedCount >= mockMaxClaimants,
    claimers: mockClaimers,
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

// 格式化打卡记录
function formatCheckinRecord(record) {
  return {
    id: record._id,
    taskId: record.taskId,
    taskTitle: record.taskTitle,
    userId: record.userId,
    userName: record.userName,
    userAvatar: record.userAvatar,
    content: record.content,
    images: record.images || [],
    location: record.location || null, // 定位打卡：{latitude, longitude, name, address}
    files: record.files || [], // 文字记录打卡附件：[{name, fileID, size}]
    checkinDate: record.checkinDate,
    checkinTime: record.checkinTime,
    status: record.status || 'pending', // pending, approved, rejected
    reviewComment: record.reviewComment || '',
    reviewedAt: record.reviewedAt || null,
    reviewedBy: record.reviewedBy || '',
    reviewedByName: record.reviewedByName || '',
    createdAt: record.createdAt
  }
}

// ========== CheckinRecords 处理 ==========
function handleCheckinRecords(data, db) {
  const openid = wx.getStorageSync('mock_openid')
  if (!openid) throw { code: -1, message: '未登录' }
  const currentUser = db.users.find(u => u._openid === openid)
  if (!currentUser) throw { code: -1, message: '用户不存在' }

  switch (data.action) {
    case 'create': {
      // 创建打卡记录（对齐后端 tasks.createCheckin：支持 location/files，按 checkinMethod 校验）
      const { taskId, content, images, location, files } = data

      const task = db.tasks.find(t => t._id === taskId)
      if (!task) throw { code: -1, message: '任务不存在' }

      const contentText = (content || '').trim()
      const imgList = Array.isArray(images) ? images.filter(s => typeof s === 'string' && s).slice(0, 3) : []
      let locationData = null
      if (location && Number.isFinite(Number(location.latitude)) && Number.isFinite(Number(location.longitude))) {
        locationData = {
          latitude: Number(location.latitude),
          longitude: Number(location.longitude),
          name: String(location.name || ''),
          address: String(location.address || '')
        }
      }
      const fileList = (Array.isArray(files) ? files : [])
        .filter(f => f && f.fileID)
        .slice(0, 1)
        .map(f => ({ name: String(f.name || ''), fileID: String(f.fileID), size: Number(f.size) || 0 }))

      const checkinMethod = (task.checkinConfig || {}).checkinMethod || 'photo'
      if (checkinMethod === 'photo' && imgList.length === 0) throw { code: -1, message: '请上传打卡照片' }
      if (checkinMethod === 'location' && !locationData) throw { code: -1, message: '请获取打卡位置' }
      if (checkinMethod === 'note' && !contentText && fileList.length === 0) throw { code: -1, message: '请填写打卡内容或上传文件' }

      // 检查是否已在今天打卡
      const today = getTodayStr()
      const existing = (db.checkinRecords || []).find(c =>
        c.taskId === taskId &&
        c.userId === currentUser._id &&
        c.checkinDate === today
      )
      if (existing) {
        throw { code: -1, message: '今天已经打卡过了' }
      }

      const record = {
        _id: genId('c'),
        taskId: taskId,
        taskTitle: task.title || '',
        userId: currentUser._id,
        userName: currentUser.nickname,
        userAvatar: currentUser.avatar || '',
        content: contentText,
        images: imgList,
        location: locationData,
        files: fileList,
        checkinDate: today,
        checkinTime: new Date().toTimeString().slice(0, 5),
        status: 'pending', // pending, approved, rejected
        reviewComment: '',
        reviewedAt: null,
        reviewedBy: '',
        reviewedByName: '',
        createdAt: Date.now()
      }
      db.checkinRecords.unshift(record)
      saveDB(db)
      return { recordId: record._id, ...formatCheckinRecord(record) }
    }

    case 'listByTask': {
      // 获取任务的打卡记录
      const { taskId } = data
      return (db.checkinRecords || [])
        .filter(c => c.taskId === taskId)
        .sort((a, b) => new Date(b.checkinDate + ' ' + b.checkinTime) - new Date(a.checkinDate + ' ' + a.checkinTime))
        .map(formatCheckinRecord)
    }

    case 'listByUserAndTask': {
      // 获取用户在任务中的打卡记录
      const { taskId } = data
      return (db.checkinRecords || [])
        .filter(c => c.taskId === taskId && c.userId === currentUser._id)
        .sort((a, b) => new Date(b.checkinDate + ' ' + b.checkinTime) - new Date(a.checkinDate + ' ' + a.checkinTime))
        .map(formatCheckinRecord)
    }

    case 'approve': {
      // 审批通过打卡记录
      const { recordId, comment } = data
      const record = (db.checkinRecords || []).find(c => c._id === recordId)
      if (!record) throw { code: -1, message: '打卡记录不存在' }

      // 只有任务发布者或领导可以审批
      const task = db.tasks.find(t => t._id === record.taskId)
      if (!['leader', 'admin'].includes(currentUser.role) && task.publisherId !== currentUser._id) {
        throw { code: -1, message: '无权审批该打卡记录' }
      }

      record.status = 'approved'
      record.reviewComment = comment || ''
      record.reviewedAt = Date.now()
      record.reviewedBy = currentUser._id
      record.reviewedByName = currentUser.nickname
      saveDB(db)
      return { status: 'approved' }
    }

    case 'reject': {
      // 驳回打卡记录
      const { recordId, comment } = data
      const record = (db.checkinRecords || []).find(c => c._id === recordId)
      if (!record) throw { code: -1, message: '打卡记录不存在' }

      // 只有任务发布者或领导可以审批
      const task = db.tasks.find(t => t._id === record.taskId)
      if (!['leader', 'admin'].includes(currentUser.role) && task.publisherId !== currentUser._id) {
        throw { code: -1, message: '无权审批该打卡记录' }
      }

      record.status = 'rejected'
      record.reviewComment = comment || ''
      record.reviewedAt = Date.now()
      record.reviewedBy = currentUser._id
      record.reviewedByName = currentUser.nickname
      saveDB(db)
      return { status: 'rejected' }
    }

    default:
      throw { code: -1, message: `Unknown checkin action: ${data.action}` }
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

// ========== Exp 处理（等级/经验/签到/热力图 Mock）==========
function handleExp(data, db) {
  const openid = wx.getStorageSync('mock_openid')
  if (!openid) throw { code: -1, message: '未登录' }
  const currentUser = db.users.find(u => u._openid === openid)
  if (!currentUser) throw { code: -1, message: '用户不存在' }

  switch (data.action) {
    case 'getExpInfo': {
      return {
        level: currentUser.level || 1,
        exp: currentUser.exp || 0,
        expToNext: currentUser.expToNext || 100,
        totalExp: currentUser.totalExp || 0,
        title: currentUser.title || '初心者',
        consecutiveDays: currentUser.consecutiveDays || 0,
        totalSignIns: currentUser.totalSignIns || 0,
        lastSignIn: currentUser.lastSignIn || null
      }
    }

    case 'addExp': {
      const amount = data.amount || 0
      if (amount <= 0) return { levelUp: false }

      const oldExp = currentUser.exp || 0
      const oldLevel = currentUser.level || 1
      const expToNext = currentUser.expToNext || 100
      let newExp = oldExp + amount
      let newLevel = oldLevel
      let levelUp = false

      while (newExp >= expToNext) {
        newExp -= expToNext
        newLevel++
        levelUp = true
      }

      currentUser.exp = newExp
      currentUser.totalExp = (currentUser.totalExp || 0) + amount
      currentUser.level = newLevel
      currentUser.expToNext = levelUp ? 100 + (newLevel - 1) * 200 : expToNext
      saveDB(db)

      return { levelUp, oldLevel, newLevel, exp: newExp }
    }

    case 'signIn': {
      const today = getTodayStr()
      const yesterday = getYesterdayStr()

      if (currentUser.lastSignIn === today) {
        throw { code: -1, message: '今天已经签到过了' }
      }

      let consecutiveDays = 1
      if (currentUser.lastSignIn === yesterday) {
        consecutiveDays = (currentUser.consecutiveDays || 0) + 1
      }

      const expReward = 10 + consecutiveDays * 2
      let pointsReward = 5
      if (consecutiveDays >= 30) pointsReward = 100
      else if (consecutiveDays >= 14) pointsReward = 50
      else if (consecutiveDays >= 7) pointsReward = 30
      else if (consecutiveDays >= 5) pointsReward = 15
      else if (consecutiveDays >= 3) pointsReward = 10

      currentUser.consecutiveDays = consecutiveDays
      currentUser.lastSignIn = today
      currentUser.totalSignIns = (currentUser.totalSignIns || 0) + 1
      currentUser.points = (currentUser.points || 0) + pointsReward

      // 增加经验
      const oldExp = currentUser.exp || 0
      const oldLevel = currentUser.level || 1
      let newExp = oldExp + expReward
      let newLevel = oldLevel
      let levelUp = false
      while (newExp >= (currentUser.expToNext || 100)) {
        newExp -= (currentUser.expToNext || 100)
        newLevel++
        levelUp = true
      }
      currentUser.exp = newExp
      currentUser.totalExp = (currentUser.totalExp || 0) + expReward
      currentUser.level = newLevel

      saveDB(db)

      let nextMilestone = null
      if (consecutiveDays < 7) nextMilestone = { days: 7, reward: '随机成就碎片 ×1' }
      else if (consecutiveDays < 14) nextMilestone = { days: 14, reward: '限定称号「坚持者」' }
      else if (consecutiveDays < 30) nextMilestone = { days: 30, reward: '限定角色形象' }

      return {
        signed: true,
        consecutiveDays,
        totalDays: currentUser.totalSignIns,
        rewards: { exp: expReward, points: pointsReward, special: null },
        levelUp,
        levelUpInfo: levelUp ? { from: oldLevel, to: newLevel, newTitle: newLevel >= 7 ? '突破者' : '进取者' } : null,
        nextMilestone
      }
    }

    case 'getSignInCalendar': {
      const month = data.month || getTodayStr().slice(0, 7)
      const today = new Date()
      const total = currentUser.totalSignIns || 0
      const streak = currentUser.consecutiveDays || 0

      // 生成全量历史签到记录（mock）：从今天往前推 total 天，覆盖所有月份
      const allRecords = []
      for (let i = 0; i < total; i++) {
        const d = new Date(today)
        d.setDate(d.getDate() - i)
        const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        allRecords.push({ date: dateStr, signed: true, consecutiveDays: total - i })
      }

      // 全量模式返回所有历史；否则仅返回当月记录（保持旧行为）
      const calendar = data.all ? allRecords : allRecords.filter(r => r.date.startsWith(month))

      let nextMilestone = null
      if (streak < 7) nextMilestone = { days: 7, reward: '随机成就碎片 ×1' }
      else if (streak < 14) nextMilestone = { days: 14, reward: '限定称号「坚持者」' }
      else if (streak < 30) nextMilestone = { days: 30, reward: '限定角色形象' }

      return {
        consecutiveDays: streak,
        totalDays: total,
        lastSignIn: currentUser.lastSignIn || null,
        calendar,
        historyCount: allRecords.length,
        fetchAll: !!data.all,
        nextMilestone
      }
    }

    case 'getHeatmap': {
      // 模拟热力图数据 —— 格式与后端 getHeatmap 对齐
      const WEIGHTS = { sign_in: 1, task_create: 2, task_claim: 1, task_submit: 3, checkin: 2, certify: 5, note: 2 }
      const LABELS = { sign_in: '签到', task_create: '发布任务', task_claim: '认领任务', task_submit: '提交任务', checkin: '打卡', certify: '认证通过', note: '写笔记' }
      const LEVEL_THRESHOLDS = [0, 2, 5, 10, 20]

      const year = data.year || new Date().getFullYear()
      const days = []
      const today = new Date()
      const streak = currentUser.consecutiveDays || 0
      const typeBreakdown = {}
      const monthLabels = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']
      const monthlyCounts = new Array(12).fill(0)

      // 模拟最近 120 天的活跃数据（覆盖多种活动类型）
      for (let i = 0; i < 120; i++) {
        const d = new Date(today)
        d.setDate(d.getDate() - i)
        const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

        const types = {}
        // 签到：连续天数内必有
        if (i < streak) types.sign_in = 1
        // 其他活动：随机生成
        const r = Math.random()
        if (r > 0.55) {
          const pool = ['task_submit', 'checkin', 'note', 'task_claim', 'certify', 'task_create']
          const numTypes = Math.floor(Math.random() * 3) + 1
          for (let j = 0; j < numTypes; j++) {
            const t = pool[Math.floor(Math.random() * pool.length)]
            types[t] = (types[t] || 0) + Math.floor(Math.random() * 2) + 1
          }
        }

        const count = Object.values(types).reduce((s, v) => s + v, 0)
        if (count === 0) continue

        let value = 0
        for (const t in types) value += types[t] * (WEIGHTS[t] || 1)
        let level = 0
        for (let li = LEVEL_THRESHOLDS.length - 1; li >= 0; li--) {
          if (value >= LEVEL_THRESHOLDS[li]) { level = li; break }
        }

        days.push({ date: dateStr, count, value, level, types })

        // 汇总
        for (const t in types) typeBreakdown[t] = (typeBreakdown[t] || 0) + types[t]
        const m = parseInt(dateStr.slice(5, 7), 10) - 1
        monthlyCounts[m] += count
      }

      days.sort((a, b) => a.date.localeCompare(b.date))

      const activeDays = days.length
      const totalActivities = days.reduce((s, d) => s + d.count, 0)

      // 最长连续天数
      let maxStreak = 0, cur = 0, prev = null
      for (const day of days) {
        if (prev) {
          const diff = (new Date(day.date) - new Date(prev)) / 86400000
          diff === 1 ? cur++ : (cur = 1)
        } else cur = 1
        maxStreak = Math.max(maxStreak, cur)
        prev = day.date
      }

      // 活动类型分布
      const activityTypes = Object.entries(typeBreakdown)
        .map(([type, count]) => ({
          type, label: LABELS[type] || type, count,
          percent: totalActivities > 0 ? Math.round((count / totalActivities) * 100) : 0
        }))
        .sort((a, b) => b.count - a.count)

      // 月度趋势
      const monthlyTrend = monthLabels.map((label, i) => ({ label, count: monthlyCounts[i] }))
      const monthlyMax = Math.max(...monthlyCounts, 1)

      return {
        year,
        days,
        activeDays,
        totalActivities,
        maxStreak: Math.max(maxStreak, streak),
        activityTypes,
        monthlyTrend,
        monthlyMax,
        summary: { activeDays, totalActivities, maxStreak, typeBreakdown }
      }
    }

    case 'getHeatmapMonth': {
      return { year: data.year, month: data.month, days: [] }
    }

    case 'getTeamHeatmap': {
      if (currentUser.role !== 'leader') throw { code: -1, message: '只有管理者可以查看团队热力图' }
      const members = db.users.map(u => ({
        userId: u._id,
        nickname: u.nickname,
        avatar: u.avatar || '',
        level: u.level || 1,
        title: u.title || '初心者',
        totalActivities: Math.floor(Math.random() * 40) + 5,
        breakdown: { taskSubmit: Math.floor(Math.random() * 15), signIn: Math.floor(Math.random() * 7), certify: Math.floor(Math.random() * 10) }
      }))
      members.sort((a, b) => b.totalActivities - a.totalActivities)
      const totalActivities = members.reduce((s, m) => s + m.totalActivities, 0)
      return {
        members,
        teamStats: {
          totalActivities,
          avgPerMember: Math.round(totalActivities / members.length * 10) / 10,
          memberCount: members.length,
          lowActivityMembers: members.filter(m => m.totalActivities < 10).map(m => m.nickname)
        }
      }
    }

    default:
      throw { code: -1, message: `Unknown exp action: ${data.action}` }
  }
}

// ========== Catalog 处理（成就图鉴 Mock）==========
const MOCK_CATALOG = [
  { id: 'cat_001', code: 'first_task', name: '初出茅庐', description: '完成你的第一个任务', category: 'task', rarity: 'common', icon: '🎯', unlocked: false, isHidden: false, sortOrder: 1 },
  { id: 'cat_002', code: 'ten_tasks', name: '小有所成', description: '完成10个任务', category: 'task', rarity: 'common', icon: '📋', unlocked: false, isHidden: false, sortOrder: 2 },
  { id: 'cat_003', code: 'hundred_tasks', name: '百任务成', description: '完成100个任务', category: 'task', rarity: 'rare', icon: '🏅', unlocked: false, isHidden: false, sortOrder: 3 },
  { id: 'cat_004', code: 'speed_king', name: '速度之王', description: '在任务发布后1小时内完成提交', category: 'task', rarity: 'epic', icon: '⚡', unlocked: false, isHidden: false, sortOrder: 4 },
  { id: 'cat_005', code: 'first_five_star', name: '五星好评', description: '获得首次5星认证', category: 'certify', rarity: 'rare', icon: '⭐', unlocked: true, isHidden: false, sortOrder: 5 },
  { id: 'cat_006', code: 'sign_in_7', name: '坚持7天', description: '连续签到7天', category: 'sign_in', rarity: 'common', icon: '📅', unlocked: false, isHidden: false, sortOrder: 9 },
  { id: 'cat_007', code: 'sign_in_14', name: '半月不停', description: '连续签到14天', category: 'sign_in', rarity: 'rare', icon: '🗓️', unlocked: false, isHidden: false, sortOrder: 10 },
  { id: 'cat_008', code: 'level_5', name: '初露锋芒', description: '达到等级 Lv.5', category: 'growth', rarity: 'common', icon: '🌱', unlocked: true, isHidden: false, sortOrder: 21 },
  { id: 'cat_009', code: 'level_10', name: '独当一面', description: '达到等级 Lv.10', category: 'growth', rarity: 'rare', icon: '🌳', unlocked: false, isHidden: false, sortOrder: 22 },
  { id: 'cat_010', code: 'pvp_first_win', name: '初战告捷', description: '赢得第一场PVP对战', category: 'pvp', rarity: 'rare', icon: '⚔️', unlocked: true, isHidden: false, sortOrder: 13 },
  { id: 'cat_011', code: 'first_share', name: '分享之星', description: '首次分享成就海报', category: 'social', rarity: 'common', icon: '📤', unlocked: false, isHidden: false, sortOrder: 17 },
  { id: 'cat_012', code: 'hidden_one', name: '???', description: '隐藏成就', category: 'task', rarity: 'legendary', icon: '🔒', unlocked: false, isHidden: true, sortOrder: 99 },
]

function handleCatalog(data, db) {
  const openid = wx.getStorageSync('mock_openid')
  if (!openid) throw { code: -1, message: '未登录' }
  const currentUser = db.users.find(u => u._openid === openid)
  if (!currentUser) throw { code: -1, message: '用户不存在' }

  switch (data.action) {
    case 'list': {
      const category = data.category || 'all'
      let list = MOCK_CATALOG
      if (category && category !== 'all') {
        list = list.filter(item => item.category === category)
      }
      // 根据用户已解锁列表标记
      const unlockedSet = new Set(currentUser.unlockedAchievements || [])
      return list.map(item => {
        const unlocked = unlockedSet.has(item.id) || item.unlocked
        return {
          ...item,
          icon: unlocked ? item.icon : '🔒',
          name: unlocked ? item.name : (item.isHidden ? '???' : item.name),
          description: unlocked ? item.description : (item.isHidden ? '隐藏成就' : item.description),
          rewards: unlocked ? { exp: 20, points: 10 } : null
        }
      })
    }

    case 'getProgress': {
      const unlockedSet = new Set(currentUser.unlockedAchievements || [])
      const mockUnlocked = MOCK_CATALOG.filter(item => item.unlocked).map(item => item.id)
      const allUnlocked = new Set([...unlockedSet, ...mockUnlocked])
      const total = MOCK_CATALOG.length
      const unlockedCount = MOCK_CATALOG.filter(item => allUnlocked.has(item.id) || item.unlocked).length

      const categoryStats = {}
      const rarityStats = { common: { total: 0, unlocked: 0 }, rare: { total: 0, unlocked: 0 }, epic: { total: 0, unlocked: 0 }, legendary: { total: 0, unlocked: 0 } }

      MOCK_CATALOG.forEach(item => {
        if (!categoryStats[item.category]) categoryStats[item.category] = { total: 0, unlocked: 0 }
        categoryStats[item.category].total++
        rarityStats[item.rarity].total++
        if (allUnlocked.has(item.id) || item.unlocked) {
          categoryStats[item.category].unlocked++
          rarityStats[item.rarity].unlocked++
        }
      })

      return {
        total,
        unlocked: unlockedCount,
        progress: Math.round(unlockedCount / total * 100),
        categoryStats,
        rarityStats
      }
    }

    case 'checkUnlock': {
      return { newlyUnlocked: [] }
    }

    case 'initSeed': {
      return { message: 'Mock 种子数据已就绪', data: [] }
    }

    default:
      throw { code: -1, message: `Unknown catalog action: ${data.action}` }
  }
}

// ========== PVP 处理（Mock）==========
const PVP_RANKS = [
  { key: 'bronze_iii', name: '青铜III', min: 0, icon: '🥉', color: '#CD7F32' },
  { key: 'bronze_ii', name: '青铜II', min: 300, icon: '🥉', color: '#B87333' },
  { key: 'bronze_i', name: '青铜I', min: 600, icon: '🥉', color: '#A0522D' },
  { key: 'silver_iii', name: '白银III', min: 1000, icon: '🥈', color: '#C0C0C0' },
  { key: 'silver_ii', name: '白银II', min: 1300, icon: '🥈', color: '#A8A8A8' },
  { key: 'silver_i', name: '白银I', min: 1600, icon: '🥈', color: '#909090' },
  { key: 'gold_iii', name: '黄金III', min: 2000, icon: '🥇', color: '#FFD700' },
  { key: 'gold_ii', name: '黄金II', min: 2500, icon: '🥇', color: '#FFC400' },
  { key: 'gold_i', name: '黄金I', min: 3000, icon: '🥇', color: '#FFB300' },
  { key: 'platinum', name: '铂金', min: 3600, icon: '💎', color: '#4A6CF7' },
  { key: 'diamond', name: '钻石', min: 4200, icon: '💠', color: '#00BCD4' }
]
const CONFIG_PVP = { betMin: 50, betMax: 200, dailyLimit: 5, minLevelForBet: 4, winRankScore: 30, loseRankScore: -20, drawRankScore: 0, expPerWin: 30 }

function getPvpTier(score) {
  let tier = PVP_RANKS[0]
  for (const r of PVP_RANKS) if (score >= r.min) tier = r
  const idx = PVP_RANKS.indexOf(tier)
  const next = PVP_RANKS[idx + 1]
  return { key: tier.key, name: tier.name, icon: tier.icon, color: tier.color, min: tier.min, next: next ? { key: next.key, name: next.name, min: next.min } : null, toNext: next ? Math.max(0, next.min - score) : 0 }
}
function mockUser(id, db) { return db.users.find(u => u._id === id) }
function updateMockPvpStat(db, userId, result) {
  const u = mockUser(userId, db)
  if (!u) return
  const score = u.pvpRankScore || 0
  if (result === 'win') {
    u.pvpRankScore = score + 30
    u.pvpWins = (u.pvpWins || 0) + 1
    u.pvpCurrentStreak = (u.pvpCurrentStreak || 0) + 1
  } else if (result === 'lose') {
    u.pvpRankScore = Math.max(0, score - 20)
    u.pvpLosses = (u.pvpLosses || 0) + 1
    u.pvpCurrentStreak = 0
  }
  u.pvpRank = getPvpTier(u.pvpRankScore).key
}
function formatMockBattle(b, uid, db) {
  if (!b) return null
  const isC = b.challenger_id === uid
  const isO = b.opponent_id === uid
  const isCert = b.certifier_id === uid
  const challenger = mockUser(b.challenger_id, db)
  const opponent = mockUser(b.opponent_id, db)
  const certifier = b.certifier_id ? mockUser(b.certifier_id, db) : null
  return {
    id: b._id,
    status: b.status,
    bet: b.bet || 0,
    battleTask: b.battle_task || {},
    challenger: { id: b.challenger_id, nickname: challenger ? challenger.nickname : '匿名', avatar: (challenger && challenger.avatar) || '', pvpRank: (challenger && challenger.pvpRank) || 'bronze_iii' },
    opponent: { id: b.opponent_id, nickname: opponent ? opponent.nickname : '匿名', avatar: (opponent && opponent.avatar) || '', pvpRank: (opponent && opponent.pvpRank) || 'bronze_iii' },
    certifier: certifier ? { id: certifier._id, nickname: certifier.nickname } : {},
    challengerSubmitted: !!b.challenger_submitted,
    opponentSubmitted: !!b.opponent_submitted,
    challengerSubmit: b.challenger_submit || null,
    opponentSubmit: b.opponent_submit || null,
    winnerSide: b.winner_side || null,
    winnerId: b.winner_id || null,
    loserId: b.loser_id || null,
    rankChange: b.rank_change || null,
    createdAt: b.created_at,
    acceptedAt: b.accepted_at || null,
    finishedAt: b.finished_at || null,
    isChallenger: isC,
    isOpponent: isO,
    isCertifier: isCert,
    mySide: isC ? 'challenger' : (isO ? 'opponent' : null),
    canAccept: isO && b.status === 'created',
    canCancel: isC && b.status === 'created',
    canSubmit: (isC || isO) && b.status === 'ongoing' && !((isC && b.challenger_submitted) || (isO && b.opponent_submitted)),
    canCertify: isCert && b.status === 'ongoing' && b.challenger_submitted && b.opponent_submitted
  }
}

function handlePvp(data, db) {
  const openid = wx.getStorageSync('mock_openid')
  if (!openid) throw { code: -1, message: '未登录' }
  const currentUser = db.users.find(u => u._openid === openid)
  if (!currentUser) throw { code: -1, message: '用户不存在' }
  const uid = currentUser._id

  switch (data.action) {
    case 'getConfig': {
      return { ...CONFIG_PVP, ranks: PVP_RANKS, tier: getPvpTier(currentUser.pvpRankScore || 0) }
    }
    case 'getPotentialOpponents': {
      return db.users.filter(u => u.orgId === currentUser.orgId && u._id !== uid).map(u => ({
        id: u._id, nickname: u.nickname, avatar: u.avatar || '', pvpRank: u.pvpRank || 'bronze_iii', pvpRankScore: u.pvpRankScore || 0, level: u.level || 1
      }))
    }
    case 'createBattle': {
      const { opponentId, bet = 0, taskTitle, taskDescription } = data
      if (!opponentId) throw { code: -1, message: '请选择对手' }
      if (!taskTitle || !taskTitle.trim()) throw { code: -1, message: '请填写对战任务标题' }
      const level = currentUser.level || 1
      const effectiveBet = level < 4 ? 0 : Math.min(Math.max(parseInt(bet) || 0, 0), 200)
      if (effectiveBet > 0 && effectiveBet < 50) throw { code: -1, message: '押注需在 50-200 之间' }
      const opponent = mockUser(opponentId, db)
      if (!opponent) throw { code: -1, message: '对手不存在' }
      const leader = db.users.find(u => u.orgId === currentUser.orgId && u.role === 'leader' && u._id !== uid)
      const certifierId = leader ? leader._id : opponentId
      const battle = {
        _id: genId('pvb'),
        challenger_id: uid, opponent_id: opponentId, certifier_id: certifierId,
        status: 'created', bet: effectiveBet,
        battle_task: { title: taskTitle.trim(), description: (taskDescription || '').trim(), type: 'custom', deadline: null },
        challenger_submitted: false, opponent_submitted: false,
        challenger_submit: null, opponent_submit: null,
        winner_side: null, winner_id: null, loser_id: null, rank_change: null,
        battle_log: [{ time: Date.now(), action: 'created', by: uid }],
        created_at: Date.now()
      }
      db.pvpBattles.unshift(battle)
      saveDB(db)
      return { battleId: battle._id, bet: effectiveBet }
    }
    case 'acceptBattle': {
      const b = db.pvpBattles.find(x => x._id === data.battleId)
      if (!b) throw { code: -1, message: '对战不存在' }
      if (b.opponent_id !== uid) throw { code: -1, message: '只有被邀请的对手可以接受' }
      if (b.status !== 'created') throw { code: -1, message: '该对战已不在待接受状态' }
      const bet = b.bet || 0
      if (bet > 0) {
        const ch = mockUser(b.challenger_id, db); if (ch) ch.points = (ch.points || 0) - bet
        const op = mockUser(b.opponent_id, db); if (op) op.points = (op.points || 0) - bet
        db.pointTransactions.unshift({ _id: genId('p'), userId: b.challenger_id, amount: -bet, type: 'pvp_bet', description: 'PVP押注', createdAt: Date.now() })
        db.pointTransactions.unshift({ _id: genId('p'), userId: b.opponent_id, amount: -bet, type: 'pvp_bet', description: 'PVP押注', createdAt: Date.now() })
      }
      b.status = 'ongoing'; b.accepted_at = Date.now()
      b.battle_log.push({ time: Date.now(), action: 'accepted', by: uid })
      saveDB(db)
      return { status: 'ongoing' }
    }
    case 'declineBattle': {
      const b = db.pvpBattles.find(x => x._id === data.battleId)
      if (!b) throw { code: -1, message: '对战不存在' }
      if (b.opponent_id !== uid) throw { code: -1, message: '无权操作' }
      b.status = 'declined'; b.battle_log.push({ time: Date.now(), action: 'declined', by: uid })
      saveDB(db)
      return { status: 'declined' }
    }
    case 'cancelBattle': {
      const b = db.pvpBattles.find(x => x._id === data.battleId)
      if (!b) throw { code: -1, message: '对战不存在' }
      if (b.challenger_id !== uid) throw { code: -1, message: '只有发起者可以取消' }
      if (b.status !== 'created') throw { code: -1, message: '对手已接受，无法取消' }
      b.status = 'cancelled'; b.battle_log.push({ time: Date.now(), action: 'cancelled', by: uid })
      saveDB(db)
      return { status: 'cancelled' }
    }
    case 'submitBattle': {
      const b = db.pvpBattles.find(x => x._id === data.battleId)
      if (!b) throw { code: -1, message: '对战不存在' }
      if (b.status !== 'ongoing') throw { code: -1, message: '当前状态不可提交' }
      if (b.challenger_id !== uid && b.opponent_id !== uid) throw { code: -1, message: '你不是该对战参与者' }
      if (!data.content || !data.content.trim()) throw { code: -1, message: '请填写完成说明' }
      const isC = b.challenger_id === uid
      const submit = { content: data.content.trim(), images: data.images || [], submitted_at: Date.now() }
      if (isC) { b.challenger_submitted = true; b.challenger_submit = submit }
      else { b.opponent_submitted = true; b.opponent_submit = submit }
      b.battle_log.push({ time: Date.now(), action: 'submitted', by: uid, side: isC ? 'challenger' : 'opponent' })
      saveDB(db)
      return { submitted: true }
    }
    case 'certifyBattle': {
      const { battleId, winnerSide } = data
      if (!['challenger', 'opponent', 'draw'].includes(winnerSide)) throw { code: -1, message: '请选择有效的判定结果' }
      const b = db.pvpBattles.find(x => x._id === battleId)
      if (!b) throw { code: -1, message: '对战不存在' }
      if (b.status !== 'ongoing') throw { code: -1, message: '该对战尚未进入可判定状态' }
      if (!b.challenger_submitted || !b.opponent_submitted) throw { code: -1, message: '双方都需提交凭证后才能判定' }
      if (b.certifier_id !== uid) throw { code: -1, message: '只有指定裁判可以判定' }
      const bet = b.bet || 0
      let winnerId = null, loserId = null, rankChange = null
      if (winnerSide === 'draw') {
        if (bet > 0) {
          const ch = mockUser(b.challenger_id, db); if (ch) ch.points = (ch.points || 0) + bet
          const op = mockUser(b.opponent_id, db); if (op) op.points = (op.points || 0) + bet
          db.pointTransactions.unshift({ _id: genId('p'), userId: b.challenger_id, amount: bet, type: 'pvp_reward', description: 'PVP平局退还', createdAt: Date.now() })
          db.pointTransactions.unshift({ _id: genId('p'), userId: b.opponent_id, amount: bet, type: 'pvp_reward', description: 'PVP平局退还', createdAt: Date.now() })
        }
        updateMockPvpStat(db, b.challenger_id, 'draw')
        updateMockPvpStat(db, b.opponent_id, 'draw')
        rankChange = { winner: 0, loser: 0 }
      } else {
        winnerId = winnerSide === 'challenger' ? b.challenger_id : b.opponent_id
        loserId = winnerSide === 'challenger' ? b.opponent_id : b.challenger_id
        if (bet > 0) {
          const w = mockUser(winnerId, db); if (w) w.points = (w.points || 0) + bet * 2
          db.pointTransactions.unshift({ _id: genId('p'), userId: winnerId, amount: bet * 2, type: 'pvp_reward', description: 'PVP获胜奖励', createdAt: Date.now() })
        }
        updateMockPvpStat(db, winnerId, 'win')
        updateMockPvpStat(db, loserId, 'lose')
        rankChange = { winner: 30, loser: -20 }
      }
      db.pvpRecords.unshift({ _id: genId('pvr'), battle_id: battleId, winner_id: winnerId, loser_id: loserId, winner_side: winnerSide, bet, rank_change: rankChange, battle_task_title: b.battle_task.title, settled_at: Date.now() })
      b.status = 'finished'; b.winner_side = winnerSide; b.winner_id = winnerId; b.loser_id = loserId; b.rank_change = rankChange; b.finished_at = Date.now()
      b.battle_log.push({ time: Date.now(), action: 'certified', by: uid, winnerSide })
      saveDB(db)
      return { winnerSide, winnerId, loserId, rankChange }
    }
    case 'getBattle': {
      const b = db.pvpBattles.find(x => x._id === data.battleId)
      if (!b) throw { code: -1, message: '对战不存在' }
      return formatMockBattle(b, uid, db)
    }
    case 'getBattleList': {
      const type = data.type || 'all'
      let list = db.pvpBattles
      if (type === 'inviting') list = list.filter(b => b.challenger_id === uid && b.status === 'created')
      else if (type === 'invited') list = list.filter(b => b.opponent_id === uid && b.status === 'created')
      else if (type === 'ongoing') list = list.filter(b => b.status === 'ongoing' && (b.challenger_id === uid || b.opponent_id === uid))
      else if (type === 'history') list = list.filter(b => b.status === 'finished' && (b.challenger_id === uid || b.opponent_id === uid))
      else list = list.filter(b => b.challenger_id === uid || b.opponent_id === uid)
      list = list.slice().sort((a, b) => b.created_at - a.created_at)
      return list.map(b => formatMockBattle(b, uid, db))
    }
    case 'getRankInfo': {
      const score = currentUser.pvpRankScore || 0
      const wins = currentUser.pvpWins || 0
      const losses = currentUser.pvpLosses || 0
      const total = wins + losses
      const winRate = total > 0 ? Math.round(wins / total * 100) : 0
      const pending = db.pvpBattles.filter(b => (b.status === 'created' && b.opponent_id === uid) || (b.status === 'ongoing' && (b.challenger_id === uid || b.opponent_id === uid))).length
      return { score, tier: getPvpTier(score), wins, losses, total, winRate, streak: currentUser.pvpCurrentStreak || 0, pendingBattles: pending }
    }
    case 'getTrend': {
      const days = data.days || 14
      const start = Date.now() - (days - 1) * 24 * 60 * 60 * 1000
      const byDate = {}
      db.pvpRecords.filter(r => r.settled_at >= start && (r.winner_id === uid || r.loser_id === uid)).forEach(r => {
        const d = new Date(r.settled_at)
        const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        if (!byDate[ds]) byDate[ds] = { date: ds, win: 0, lose: 0 }
        if (r.winner_id === uid) byDate[ds].win += 1
        else byDate[ds].lose += 1
      })
      return Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date))
    }
    default:
      throw { code: -1, message: `Unknown pvp action: ${data.action}` }
  }
}

// ========== Enterprise 处理（企业端 Mock）==========
const ENT_CATEGORY_NAME = { flash: '限时任务', life: '生活任务', basic: '基础任务', biz: '商业任务', sale: '销售任务', project: '项目任务', learn: '学习任务' }
const ENT_CATEGORY_COLOR = { flash: 'orange', life: 'green', basic: 'purple', biz: 'blue', sale: 'orange', project: 'blue', learn: 'purple' }

function entFormatTask(t) {
  return {
    id: t._id,
    title: t.title,
    category: t.category || 'basic',
    starLevel: t.star_level || t.starLevel || 1,
    difficulty: t.difficulty || 1,
    status: t.status,
    approvalStatus: t.approval_status || t.approvalStatus || 'approved',
    publisherName: t.publisher_name || t.publisherName || '管理者',
    publisherDept: t.publisher_dept || t.publisherDept || '总部',
    rewardAmount: t.reward_amount || t.rewardAmount || 0,
    rewardPoints: t.reward_points || t.rewardPoints || 0,
    rewardExp: t.reward_exp || t.rewardExp || 0,
    claimerId: t.claimer_id || t.claimerId || '',
    claimerName: t.claimer_name || t.claimerName || '',
    createdAt: t.created_at || t.createdAt || Date.now(),
    completedAt: t.completed_at || t.completedAt || null
  }
}

function handleEnterprise(data, db) {
  const openid = wx.getStorageSync('mock_openid')
  if (!openid) throw { code: -1, message: '未登录' }
  const currentUser = db.users.find(u => u._openid === openid)
  if (!currentUser) throw { code: -1, message: '用户不存在' }
  if (!['leader', 'admin'].includes(currentUser.role)) throw { code: -2, message: '无企业端访问权限' }

  switch (data.action) {
    case 'dashboardStats': {
      const taskTrend = [
        { label: '周一', value: 82 }, { label: '周二', value: 95 }, { label: '周三', value: 110 },
        { label: '周四', value: 125 }, { label: '周五', value: 98 }, { label: '周六', value: 68 }, { label: '周日', value: 75 }
      ]
      const growthTrend = [
        { label: '2月', value: 28000 }, { label: '3月', value: 35000 }, { label: '4月', value: 42000 },
        { label: '5月', value: 58000 }, { label: '6月', value: 65000 }, { label: '7月', value: 70000 }
      ]
      const pendingApproval = db.tasks.filter(t => (t.approval_status || 'approved') === 'pending').length
      return {
        completedTasks: 1280, activeUsers: 327, totalUsers: 412, bonusPool: 580000,
        dailyActiveRate: 0.65, pendingApproval: pendingApproval || 3,
        taskTrend, growthTrend
      }
    }
    case 'getTaskList': {
      const list = db.tasks.map(entFormatTask)
      return { list, total: list.length }
    }
    case 'getApprovalList': {
      const list = db.tasks.filter(t => (t.approval_status || 'approved') === 'pending').map(entFormatTask)
      return { list, total: list.length }
    }
    case 'approveTask': {
      const t = db.tasks.find(x => x._id === data.taskId)
      if (t) t.approval_status = 'approved'
      saveDB(db)
      return { message: '审批通过，任务已发布到任务广场' }
    }
    case 'rejectTask': {
      if (!data.reason || !data.reason.trim()) throw { code: -1, message: '请填写驳回原因' }
      const t = db.tasks.find(x => x._id === data.taskId)
      if (t) t.approval_status = 'rejected'
      saveDB(db)
      return { message: '已驳回任务' }
    }
    case 'getRanking': {
      const sorted = db.users.slice().sort((a, b) => (b.points || 0) - (a.points || 0))
      const rankingData = sorted.map((u, i) => {
        const rank = i + 1
        const rankType = rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'normal'
        return { id: u._id, rank, name: u.nickname || '匿名', avatar: (u.nickname || '匿').charAt(0), score: u.points || 0, department: u.orgName || '—', rankType }
      })
      const myRank = rankingData.find(r => r.id === currentUser._id)?.rank || 0
      return { rankingData, myRank, total: rankingData.length }
    }
    case 'getAIAdvice': {
      const adviceList = [
        { id: 1, type: 'analysis', title: '任务完成情况分析', content: `本组织共发布 ${db.tasks.length} 个任务，整体完成率良好，建议持续激励。` },
        { id: 2, type: 'analysis', title: '团队活跃度分析', content: `组织共 ${db.users.length} 人，活跃度稳定，保持当前激励节奏。` },
        { id: 3, type: 'suggestion', title: '审批效率建议', content: '及时处理待审批任务，避免阻塞员工任务推进与积分结算。' },
        { id: 4, type: 'suggestion', title: '任务分布优化建议', content: '建议将大目标拆分为更小的里程碑任务，并适当提高悬赏金与经验以提升积极性。' }
      ]
      return { adviceList }
    }
    case 'exportReport': {
      const csv = '指标,数值\n完成任务数,1280\n活跃用户,327\n总用户,412\n奖金池(元),580000\n日活率,65%\n待审批任务,3'
      return { type: data.type || 'overview', csv, note: '报表数据已生成（Mock）', stats: {} }
    }
    default:
      throw { code: -1, message: `Unknown enterprise action: ${data.action}` }
  }
}

// ========== Notes 处理（学习笔记 Mock，契约对齐 notes 云函数）==========
function formatMockNote(note) {
  return {
    id: note._id,
    taskId: note.task_id || '',
    taskTitle: note.task_title || '',
    content: note.content || '',
    images: note.images || [],
    audio: note.audio || '',
    likes: note.likes || 0,
    comments: (note.comments || []).map(c => ({
      userId: c.user_id,
      nickname: c.nickname || '匿名',
      content: c.content,
      createdAt: c.created_at
    })),
    createdAt: note.created_at
  }
}

function handleNotes(data, db) {
  const openid = wx.getStorageSync('mock_openid')
  if (!openid) throw { code: -1, message: '未登录' }
  const currentUser = db.users.find(u => u._openid === openid)
  if (!currentUser) throw { code: -1, message: '用户不存在' }
  if (!db.notes) db.notes = []

  switch (data.action) {
    case 'create': {
      if (!data.content || !data.content.trim()) throw { code: -1, message: '笔记内容不能为空' }
      if (data.content.trim().length > 2000) throw { code: -1, message: '笔记内容不能超过 2000 字' }
      const images = Array.isArray(data.images) ? data.images.slice(0, 9) : []

      let taskTitle = ''
      if (data.taskId) {
        const task = db.tasks.find(t => t._id === data.taskId)
        if (!task) throw { code: -1, message: '关联任务不存在' }
        taskTitle = task.title || ''
      }

      const note = {
        _id: genId('n'),
        user_id: currentUser._id,
        nickname: currentUser.nickname || '匿名',
        avatar: currentUser.avatar || '',
        org_id: currentUser.orgId || '',
        task_id: data.taskId || '',
        task_title: taskTitle,
        content: data.content.trim(),
        images,
        audio: data.audio || '',
        likes: 0,
        liked_by: [],
        comments: [],
        created_at: Date.now()
      }
      db.notes.unshift(note)

      // 关联任务奖励经验（对齐后端：+8 EXP）
      if (data.taskId) {
        currentUser.exp = (currentUser.exp || 0) + 8
        currentUser.totalExp = (currentUser.totalExp || 0) + 8
      }

      saveDB(db)
      return { noteId: note._id }
    }

    case 'listMine': {
      const page = data.page || 1
      const pageSize = data.pageSize || 20
      const mine = db.notes.filter(n => n.user_id === currentUser._id)
      const list = mine.slice((page - 1) * pageSize, page * pageSize).map(formatMockNote)
      return { list, total: mine.length, hasMore: page * pageSize < mine.length }
    }

    case 'listByTask': {
      if (!data.taskId) throw { code: -1, message: '缺少 taskId' }
      const page = data.page || 1
      const pageSize = data.pageSize || 20
      const list = db.notes
        .filter(n => n.task_id === data.taskId)
        .slice((page - 1) * pageSize, page * pageSize)
        .map(n => ({
          ...formatMockNote(n),
          nickname: n.nickname || '匿名',
          avatar: n.avatar || '',
          liked: (n.liked_by || []).includes(currentUser._id)
        }))
      const total = db.notes.filter(n => n.task_id === data.taskId).length
      return { list, total, hasMore: page * pageSize < total }
    }

    case 'delete': {
      const idx = db.notes.findIndex(n => n._id === data.noteId)
      if (idx < 0) throw { code: -1, message: '笔记不存在' }
      if (db.notes[idx].user_id !== currentUser._id) throw { code: -2, message: '只能删除自己的笔记' }
      db.notes.splice(idx, 1)
      saveDB(db)
      return { message: '笔记已删除' }
    }

    case 'like': {
      const note = db.notes.find(n => n._id === data.noteId)
      if (!note) throw { code: -1, message: '笔记不存在' }
      note.liked_by = note.liked_by || []
      const alreadyLiked = note.liked_by.includes(currentUser._id)
      if (alreadyLiked) {
        note.liked_by = note.liked_by.filter(id => id !== currentUser._id)
        note.likes = Math.max(0, (note.likes || 0) - 1)
      } else {
        note.liked_by.push(currentUser._id)
        note.likes = (note.likes || 0) + 1
      }
      saveDB(db)
      return { liked: !alreadyLiked, likes: note.likes }
    }

    case 'comment': {
      if (!data.content || !data.content.trim()) throw { code: -1, message: '评论内容不能为空' }
      const note = db.notes.find(n => n._id === data.noteId)
      if (!note) throw { code: -1, message: '笔记不存在' }
      const comment = {
        user_id: currentUser._id,
        nickname: currentUser.nickname || '匿名',
        content: data.content.trim(),
        created_at: Date.now()
      }
      note.comments = note.comments || []
      note.comments.push(comment)
      saveDB(db)
      return { comment }
    }

    default:
      throw { code: -1, message: `Unknown notes action: ${data.action}` }
  }
}

// ========== Report 处理（成长报告 Mock，契约见 V0.1.0前端接口契约.md）==========
const { MEDALS, MATERIAL_MEDALS, withUnlockState, getStageByScore } = require('../config/growth')

function getReportPeriodRange(period) {
  const now = new Date()
  const start = new Date(now)
  if (period === 'week') {
    const day = now.getDay() || 7
    start.setDate(now.getDate() - (day - 1))
  } else {
    start.setDate(1)
  }
  start.setHours(0, 0, 0, 0)
  return { start: start.getTime(), end: now.getTime() }
}

function buildMockReport(user, db, period) {
  const { start, end } = getReportPeriodRange(period)
  const dateStrOf = (ts) => {
    const d = new Date(ts)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }

  // 周期内成就
  const inPeriod = (db.achievements || []).filter(a => {
    const t = a.certifiedAt || a.createdAt || 0
    return a.userId === user._id && t >= start && t <= end
  })
  const doneCount = inPeriod.length
  const periodPoints = inPeriod.reduce((s, a) => s + (a.pointsReward || 0), 0)

  // 活跃天数（mock 无签到流水，用连续天数近似）
  const now = new Date()
  const totalDaysInPeriod = period === 'week' ? (now.getDay() || 7) : now.getDate()
  const activeDays = Math.min(user.consecutiveDays || 0, totalDaysInPeriod)

  // 超越同事：周期积分排名 / 组织人数
  const periodScores = {}
  ;(db.pointTransactions || []).forEach(t => {
    if (t.createdAt >= start && t.createdAt <= end && (t.amount || 0) > 0) {
      periodScores[t.userId] = (periodScores[t.userId] || 0) + t.amount
    }
  })
  const sorted = Object.entries(periodScores).sort((a, b) => b[1] - a[1])
  const myIdx = sorted.findIndex(([uid]) => uid === user._id)
  const totalUsers = Math.max(db.users.length, sorted.length)
  const beatPercent = myIdx >= 0 && totalUsers > 1
    ? Math.min(99, Math.max(1, Math.round((totalUsers - myIdx - 1) / totalUsers * 100)))
    : 0

  const totalExp = user.totalExp || 0
  const stageName = getStageByScore(totalExp).name
  const inProgressCount = (db.tasks || []).filter(t => t.claimerId === user._id && ['in_progress', 'pending'].includes(t.status)).length

  // 规则引擎 AI 分析
  const periodText = period === 'week' ? '本周' : '本月'
  const parts = []
  if ((user.consecutiveDays || 0) >= 7) {
    parts.push(`您已连续打卡学习 ${user.consecutiveDays} 天，自律已经成为您的习惯`)
  } else if ((user.consecutiveDays || 0) > 0) {
    parts.push(`您已连续打卡 ${user.consecutiveDays} 天，继续坚持，7 天是一个重要的里程碑`)
  } else {
    parts.push('今天还没有开始打卡，从一次签到开启新的连续记录')
  }
  if (doneCount > 0) {
    parts.push(`${periodText}完成 ${doneCount} 个任务，活跃 ${activeDays}/${totalDaysInPeriod} 天`)
  } else {
    parts.push(`${periodText}还没有完成任务认证，认领一个任务并提交成果，就能点亮这份报告`)
  }
  if (beatPercent) parts.push(`周期积分超越了 ${beatPercent}% 的同事`)
  parts.push(`当前处于「${stageName}」阶段，累计经验 ${totalExp}`)

  const aiTips = []
  if ((user.consecutiveDays || 0) < 3) aiTips.push('连续签到 3 天起就有额外积分奖励，先定一个小目标')
  if (inProgressCount > 0) aiTips.push(`您有 ${inProgressCount} 个进行中的任务，优先提交接近完成的那个`)
  if (doneCount === 0) aiTips.push('任务广场每日更新，挑一个星级合适的任务认领吧')
  if (aiTips.length === 0) aiTips.push('保持当前节奏，可以尝试挑战更高星级的任务')

  return {
    period,
    startDate: dateStrOf(start),
    endDate: dateStrOf(end),
    data: {
      consecutiveDays: user.consecutiveDays || 0,
      doneCount,
      periodPoints,
      beatPercent,
      activeDays,
      totalDaysInPeriod,
      totalExp,
      points: user.points || 0,
      inProgressCount,
      level: user.level || 1,
      title: user.title || '初心者',
      stageName
    },
    aiSummary: parts.join('，') + '。',
    aiTips,
    createdAt: Date.now()
  }
}

function handleReport(data, db) {
  const openid = wx.getStorageSync('mock_openid')
  if (!openid) throw { code: -1, message: '未登录' }
  const currentUser = db.users.find(u => u._openid === openid)
  if (!currentUser) throw { code: -1, message: '用户不存在' }
  if (!db.reports) db.reports = []

  switch (data.action) {
    case 'generate': {
      const period = data.period === 'month' ? 'month' : 'week'
      const report = { _id: genId('rpt'), user_id: currentUser._id, ...buildMockReport(currentUser, db, period) }
      db.reports.unshift(report)
      saveDB(db)
      return { id: report._id, period: report.period, startDate: report.startDate, endDate: report.endDate, data: report.data, aiSummary: report.aiSummary, aiTips: report.aiTips, createdAt: report.createdAt }
    }
    case 'get': {
      const period = data.period === 'month' ? 'month' : 'week'
      const existing = db.reports.find(r => r.user_id === currentUser._id && r.period === period)
      if (existing) {
        return { id: existing._id, period: existing.period, startDate: existing.startDate, endDate: existing.endDate, data: existing.data, aiSummary: existing.aiSummary, aiTips: existing.aiTips, createdAt: existing.createdAt }
      }
      const report = { _id: genId('rpt'), user_id: currentUser._id, ...buildMockReport(currentUser, db, period) }
      db.reports.unshift(report)
      saveDB(db)
      return { id: report._id, period: report.period, startDate: report.startDate, endDate: report.endDate, data: report.data, aiSummary: report.aiSummary, aiTips: report.aiTips, createdAt: report.createdAt }
    }
    case 'list': {
      const page = data.page || 1
      const pageSize = data.pageSize || 20
      const mine = db.reports.filter(r => r.user_id === currentUser._id)
      return {
        list: mine.slice((page - 1) * pageSize, page * pageSize).map(r => ({ id: r._id, period: r.period, startDate: r.startDate, endDate: r.endDate, createdAt: r.createdAt })),
        total: mine.length,
        hasMore: page * pageSize < mine.length
      }
    }
    default:
      throw { code: -1, message: `Unknown report action: ${data.action}` }
  }
}

// ========== Medals 处理（勋章与实体奖牌 Mock）==========
function buildMedalStats(user, db) {
  return {
    totalSignIns: user.totalSignIns || 0,
    consecutiveDays: user.consecutiveDays || 0,
    achievementCount: (db.achievements || []).filter(a => a.userId === user._id).length,
    noteCount: (db.notes || []).filter(n => n.user_id === user._id).length,
    level: user.level || 1,
    points: user.points || 0,
    pvpWins: user.pvpWins || 0
  }
}

function handleMedals(data, db) {
  const openid = wx.getStorageSync('mock_openid')
  if (!openid) throw { code: -1, message: '未登录' }
  const currentUser = db.users.find(u => u._openid === openid)
  if (!currentUser) throw { code: -1, message: '用户不存在' }
  if (!db.medalExchanges) db.medalExchanges = []

  switch (data.action) {
    case 'listMedals': {
      const stats = buildMedalStats(currentUser, db)
      const medals = withUnlockState(MEDALS, stats)
      return { medals, unlocked: medals.filter(m => m.unlocked).length, total: MEDALS.length }
    }
    case 'listMaterial': {
      const stats = buildMedalStats(currentUser, db)
      const list = withUnlockState(MATERIAL_MEDALS, stats).map(m => ({
        ...m,
        exchanged: db.medalExchanges.some(e => e.user_id === currentUser._id && e.medal_id === m.code)
      }))
      return { list }
    }
    case 'exchangeMedal': {
      const medal = MATERIAL_MEDALS.find(m => m.code === data.medalId)
      if (!medal) throw { code: -1, message: '奖牌不存在' }
      if (db.medalExchanges.some(e => e.user_id === currentUser._id && e.medal_id === medal.code)) {
        throw { code: -1, message: '已兑换过该奖牌' }
      }
      const stats = buildMedalStats(currentUser, db)
      const current = stats[medal.condition.type] || 0
      if (current < medal.condition.value) {
        throw { code: -1, message: `未满足兑换条件：${medal.conditionDesc}（还差 ${medal.condition.value - current}）` }
      }
      const record = { _id: genId('me'), user_id: currentUser._id, medal_id: medal.code, price: medal.price, status: 'registered', created_at: Date.now() }
      db.medalExchanges.push(record)
      saveDB(db)
      return { exchanged: true, medalId: medal.code, message: `已登记兑换「${medal.name}」，请联系企业管理员确认发货` }
    }
    case 'checkUnlock': {
      return { newlyUnlocked: [] }
    }
    default:
      throw { code: -1, message: `Unknown medals action: ${data.action}` }
  }
}

// ========== Shop 处理（成就点商城 Mock）==========
function handleShop(data, db) {
  const openid = wx.getStorageSync('mock_openid')
  if (!openid) throw { code: -1, message: '未登录' }
  const currentUser = db.users.find(u => u._openid === openid)
  if (!currentUser) throw { code: -1, message: '用户不存在' }
  if (!db.products) db.products = []
  if (!db.shopOrders) db.shopOrders = []

  switch (data.action) {
    case 'listProducts': {
      const list = db.products
        .filter(p => p.is_active)
        .map(p => ({
          id: p._id,
          name: p.name,
          description: p.description || '',
          image: p.image || '🎁',
          pointsPrice: p.points_price || 0,
          stock: p.stock || 0,
          isActive: !!p.is_active
        }))
      return { list, points: currentUser.points || 0 }
    }
    case 'exchangeProduct': {
      const product = db.products.find(p => p._id === data.productId)
      if (!product || !product.is_active) throw { code: -1, message: '商品不存在或已下架' }
      if ((product.stock || 0) <= 0) throw { code: -1, message: '商品已兑完' }
      const price = product.points_price || 0
      if ((currentUser.points || 0) < price) throw { code: -1, message: `积分不足，还差 ${price - (currentUser.points || 0)} 积分` }

      currentUser.points -= price
      product.stock -= 1
      const order = { _id: genId('ord'), user_id: currentUser._id, product_id: product._id, product_name: product.name, points_cost: price, status: 'exchanged', created_at: Date.now() }
      db.shopOrders.unshift(order)
      db.pointTransactions.unshift({
        _id: genId('p'),
        userId: currentUser._id,
        type: 'shop_exchange',
        amount: -price,
        reason: `商城兑换：${product.name}`,
        createdAt: Date.now()
      })
      saveDB(db)
      return { orderId: order._id, productId: product._id, pointsCost: price, remainingPoints: currentUser.points, message: '兑换成功' }
    }
    case 'listOrders': {
      const mine = db.shopOrders.filter(o => o.user_id === currentUser._id)
      return { list: mine.map(o => ({ id: o._id, productId: o.product_id, productName: o.product_name, pointsCost: o.points_cost, status: o.status, createdAt: o.created_at })) }
    }
    default:
      throw { code: -1, message: `Unknown shop action: ${data.action}` }
  }
}

// ========== Invite（V1.1.0 内测邀请码）==========
// Mock 门禁默认「关闭」，避免开发调试时每次都要输码。
// 需要联调门禁流程时把 MOCK_INVITE_GATE 改成 true，
// 内置测试码：DEV123（永久可用）、BETA01 / BETA02（一码一人）
const MOCK_INVITE_GATE = false
const MOCK_INVITE_CODES = {
  DEV123: { maxUses: 999, status: 'unused' },
  BETA01: { maxUses: 1, status: 'unused' },
  BETA02: { maxUses: 1, status: 'unused' }
}

function handleInvite(data, db) {
  const { action } = data
  if (!db.inviteState) {
    db.inviteState = { verified: !MOCK_INVITE_GATE, usedCodes: {} }
  }

  switch (action) {
    case 'checkStatus': {
      return {
        code: 0,
        data: {
          gateEnabled: MOCK_INVITE_GATE,
          verified: !MOCK_INVITE_GATE || !!db.inviteState.verified,
          reason: db.inviteState.verified ? 'verified' : 'need_invite'
        }
      }
    }

    case 'verify': {
      const code = (data.code || '').toUpperCase().trim()
      const def = MOCK_INVITE_CODES[code]
      if (!def) throw { code: 4004, message: '邀请码不存在' }
      const used = db.inviteState.usedCodes[code] || 0
      if (used >= def.maxUses) throw { code: 4006, message: '该邀请码名额已用完' }

      db.inviteState.usedCodes[code] = used + 1
      db.inviteState.verified = true
      saveDB(db)
      return { code: 0, message: '激活成功', data: { verified: true, inviteCode: code, boundOrgId: '', boundOrgName: '' } }
    }

    case 'stats': {
      const usedQuota = Object.values(db.inviteState.usedCodes).reduce((a, b) => a + b, 0)
      return {
        code: 0,
        data: {
          gateEnabled: MOCK_INVITE_GATE,
          totalQuota: 20,
          issuedQuota: 3,
          usedQuota,
          remainQuota: 17,
          codeCount: Object.keys(MOCK_INVITE_CODES).length,
          unusedCount: Object.keys(MOCK_INVITE_CODES).length - Object.keys(db.inviteState.usedCodes).length,
          usedCount: Object.keys(db.inviteState.usedCodes).length,
          disabledCount: 0,
          verifiedUsers: usedQuota
        }
      }
    }

    case 'list': {
      const list = Object.keys(MOCK_INVITE_CODES).map((code, i) => ({
        id: `mock_code_${i}`,
        code,
        status: (db.inviteState.usedCodes[code] || 0) >= MOCK_INVITE_CODES[code].maxUses ? 'used' : 'unused',
        maxUses: MOCK_INVITE_CODES[code].maxUses,
        usedCount: db.inviteState.usedCodes[code] || 0,
        usedBy: [],
        batch: 'mock-batch',
        note: 'Mock 数据',
        orgName: '演示企业',
        bindRole: '',
        expireAt: null,
        expired: false,
        createdAt: new Date().toISOString()
      }))
      return { code: 0, data: { total: list.length, page: 1, pageSize: 50, list } }
    }

    case 'generate': {
      const count = Math.min(data.count || 1, 20)
      const list = []
      for (let i = 0; i < count; i++) {
        const code = 'MK' + Math.random().toString(36).slice(2, 6).toUpperCase()
        MOCK_INVITE_CODES[code] = { maxUses: data.maxUses || 1, status: 'unused' }
        list.push({ id: `mock_${code}`, code, maxUses: data.maxUses || 1, expireAt: null })
      }
      return { code: 0, message: `成功生成 ${count} 个邀请码`, data: { list } }
    }

    case 'disable':
    case 'enable':
    case 'revoke':
      return { code: 0, message: 'Mock 操作成功', data: {} }

    default:
      throw { code: -1, message: `Unknown invite action: ${action}` }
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
          case 'exp':
            result = handleExp(data, db)
            break
          case 'catalog':
            result = handleCatalog(data, db)
            break
          case 'pvp':
            result = handlePvp(data, db)
            break
          case 'checkinRecords':
            result = handleCheckinRecords(data, db)
            break
          case 'enterprise':
            result = handleEnterprise(data, db)
            break
          case 'notes':
            result = handleNotes(data, db)
            break
          case 'report':
            result = handleReport(data, db)
            break
          case 'medals':
            result = handleMedals(data, db)
            break
          case 'shop':
            result = handleShop(data, db)
            break
          case 'invite':
            result = handleInvite(data, db)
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
