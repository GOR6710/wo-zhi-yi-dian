const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const collections = [
  {
    name: 'organizations',
    indexes: [
      { name: 'idx_name', keys: { name: 1 } }
    ]
  },
  {
    name: 'users',
    indexes: [
      { name: 'idx_openid', keys: { openid: 1 }, unique: true },
      { name: 'idx_org_role', keys: { org_id: 1, role: 1 } }
    ]
  },
  {
    name: 'tasks',
    indexes: [
      { name: 'idx_status', keys: { status: 1 } },
      { name: 'idx_publisher', keys: { publisher_id: 1 } },
      { name: 'idx_claimer', keys: { claimer_id: 1 } },
      { name: 'idx_org', keys: { org_id: 1 } },
      { name: 'idx_category', keys: { category: 1 } },
      { name: 'idx_approval_status', keys: { approval_status: 1 } }
    ]
  },
  {
    name: 'task_submissions',
    indexes: [
      { name: 'idx_task', keys: { task_id: 1 } },
      { name: 'idx_submitter', keys: { submitter_id: 1 } },
      { name: 'idx_task_sequence', keys: { task_id: 1, sequence: -1 } }
    ]
  },
  {
    name: 'achievements',
    indexes: [
      { name: 'idx_user', keys: { user_id: 1 } },
      { name: 'idx_task', keys: { task_id: 1 } }
    ]
  },
  {
    name: 'point_transactions',
    indexes: [
      { name: 'idx_user', keys: { user_id: 1 } },
      { name: 'idx_task', keys: { task_id: 1 } }
    ]
  },
  {
    name: 'notification_records',
    indexes: [
      { name: 'idx_user_scene_task', keys: { user_id: 1, scene: 1, task_id: 1 } },
      { name: 'idx_created_at', keys: { created_at: -1 } }
    ]
  },
  // ===== V1.1.0 新增：内测邀请码 =====
  {
    name: 'invite_codes',
    indexes: [
      // code 唯一索引：并发生成 / 校验的正确性依赖它
      { name: 'idx_code', keys: { code: 1 }, unique: true },
      { name: 'idx_status', keys: { status: 1 } },
      { name: 'idx_batch', keys: { batch: 1 } },
      { name: 'idx_created_at', keys: { created_at: -1 } }
    ]
  },
  // ===== V1.1.0 新增：客户端错误日志（排查鸿蒙/安卓端故障） =====
  {
    name: 'client_logs',
    indexes: [
      // 按场景 + 时间倒序查询（最常用：看某功能最近报错）
      { name: 'idx_scene_created', keys: { scene: 1, created_at: -1 } },
      // 按平台聚合（对比 ios / android / ohos 失败率）
      { name: 'idx_platform_created', keys: { platform: 1, created_at: -1 } },
      { name: 'idx_openid_scene', keys: { openid: 1, scene: 1 } },
      // 清理任务按时间扫描
      { name: 'idx_created_at', keys: { created_at: -1 } }
    ]
  },
  // ===== V0.0.3 新增集合 =====
  {
    name: 'exp_logs',
    indexes: [
      { name: 'idx_user_created', keys: { user_id: 1, created_at: -1 } },
      { name: 'idx_user_type', keys: { user_id: 1, type: 1 } }
    ]
  },
  {
    name: 'sign_in_records',
    indexes: [
      { name: 'idx_user_date', keys: { user_id: 1, sign_in_date: 1 }, unique: true }
    ]
  },
  {
    name: 'achievement_catalog',
    indexes: [
      { name: 'idx_category_sort', keys: { category: 1, sort_order: 1 } },
      { name: 'idx_code', keys: { code: 1 }, unique: true }
    ]
  },
  {
    name: 'pvp_battles',
    indexes: [
      { name: 'idx_challenger', keys: { challenger_id: 1, status: 1 } },
      { name: 'idx_opponent', keys: { opponent_id: 1, status: 1 } },
      { name: 'idx_certifier', keys: { certifier_id: 1, status: 1 } },
      { name: 'idx_status_created', keys: { status: 1, created_at: -1 } }
    ]
  },
  {
    name: 'pvp_records',
    indexes: [
      { name: 'idx_winner', keys: { winner_id: 1, settled_at: -1 } },
      { name: 'idx_loser', keys: { loser_id: 1, settled_at: -1 } }
    ]
  },
  // ===== V0.1.0 新增集合 =====
  {
    name: 'categories',
    indexes: [
      { name: 'idx_code', keys: { code: 1 }, unique: true }
    ]
  },
  {
    name: 'approvals',
    indexes: [
      { name: 'idx_task', keys: { task_id: 1 } },
      { name: 'idx_approver_status', keys: { approver_id: 1, status: 1 } }
    ]
  },
  {
    name: 'notes',
    indexes: [
      { name: 'idx_user', keys: { user_id: 1, created_at: -1 } },
      { name: 'idx_task', keys: { task_id: 1 } }
    ]
  },
  {
    name: 'reports',
    indexes: [
      { name: 'idx_user_period', keys: { user_id: 1, period: 1 } }
    ]
  },
  {
    name: 'medals',
    indexes: [
      { name: 'idx_code', keys: { code: 1 }, unique: true }
    ]
  },
  {
    name: 'products',
    indexes: [
      { name: 'idx_active', keys: { is_active: 1 } }
    ]
  },
  {
    name: 'ai_logs',
    indexes: [
      { name: 'idx_org', keys: { org_id: 1, created_at: -1 } }
    ]
  },
  {
    name: 'medal_exchanges',
    indexes: [
      { name: 'idx_user_medal', keys: { user_id: 1, medal_code: 1 } },
      { name: 'idx_status', keys: { status: 1, created_at: -1 } }
    ]
  },
  {
    name: 'shop_exchanges',
    indexes: [
      { name: 'idx_user', keys: { user_id: 1, created_at: -1 } },
      { name: 'idx_status', keys: { status: 1, created_at: -1 } }
    ]
  },
  // ===== 打卡功能集合（拍照/定位/文字三种打卡方式共用，tasks.createCheckinRecord 写入） =====
  {
    name: 'checkin_records',
    indexes: [
      // 去重「今日已打卡」+ 按任务/用户查询（前导列覆盖），与线上 MCP 已建索引同名避免重复
      { name: 'task_user_date', keys: { task_id: 1, user_id: 1, checkin_date: 1 } },
      // 按任务列出打卡记录并倒序（listCheckinRecordsByTask: where(task_id).orderBy(checkin_date,'desc')）
      { name: 'idx_task_date', keys: { task_id: 1, checkin_date: -1 } }
    ]
  },
  // ===== 里程碑节点凭证集合（三段叠加完成条件：tasks.submitMilestone 写入，逐节点审核） =====
  {
    name: 'milestone_submissions',
    indexes: [
      // 某用户某任务的全部节点提交（computeCompletion 聚合）
      { name: 'idx_task_user', keys: { task_id: 1, user_id: 1 } },
      // 某用户某任务某节点的最新提交（submitMilestone 并发闸门 + 驳回重提）
      { name: 'task_user_milestone', keys: { task_id: 1, user_id: 1, milestone_order: 1 } },
      // 发布者/leader 查任务的待审核节点凭证列表
      { name: 'idx_task_status', keys: { task_id: 1, status: 1 } }
    ]
  }
]

exports.main = async (event, context) => {
  const results = []

  for (const col of collections) {
    try {
      // 尝试创建集合
      await db.createCollection(col.name)
      results.push({ collection: col.name, status: 'created' })
    } catch (err) {
      if (err.errCode === -502001 || (err.message && err.message.includes('already exists'))) {
        results.push({ collection: col.name, status: 'already exists' })
      } else {
        results.push({ collection: col.name, status: 'error', error: err.message })
      }
    }

    // 创建索引
    // 注：wx-server-sdk 的 collection 对象没有 createIndex 方法（调用会报 not a function），
    // 因此索引统一通过 CloudBase MCP / 控制台创建。这里做能力探测：支持则建，不支持则跳过并提示，避免错误噪声。
    const coll = db.collection(col.name)
    for (const idx of (col.indexes || [])) {
      if (typeof coll.createIndex === 'function') {
        try {
          await coll.createIndex({
            name: idx.name,
            keys: idx.keys,
            unique: idx.unique || false
          })
          results.push({ collection: col.name, index: idx.name, status: 'index created' })
        } catch (err) {
          results.push({ collection: col.name, index: idx.name, status: 'index exists', error: err.message })
        }
      } else {
        results.push({ collection: col.name, index: idx.name, status: 'skipped (create via MCP/console)' })
      }
    }
  }

  // 写入演示企业数据
  try {
    const orgCount = await db.collection('organizations').count()
    if (orgCount.total === 0) {
      await db.collection('organizations').add({
        data: {
          name: '我值一点（演示企业）',
          created_at: db.serverDate(),
          member_count: 2
        }
      })
      results.push({ seed: 'demo organization', status: 'created' })
    }
  } catch (err) {
    results.push({ seed: 'demo organization', status: 'error', error: err.message })
  }

  // 写入任务分类种子数据（V0.1.0）
  try {
    const catCount = await db.collection('categories').count()
    if (catCount.total === 0) {
      const categories = [
        { code: 'flash', name: '限时任务', icon: '⚡', sort_order: 0, is_active: true },
        { code: 'life', name: '生活任务', icon: '🏠', sort_order: 1, is_active: true },
        { code: 'basic', name: '基础任务', icon: '📌', sort_order: 2, is_active: true },
        { code: 'biz', name: '商业任务', icon: '🎯', sort_order: 3, is_active: true },
        { code: 'sale', name: '销售任务', icon: '💼', sort_order: 4, is_active: true },
        { code: 'project', name: '项目任务', icon: '📁', sort_order: 5, is_active: true },
        { code: 'learn', name: '学习任务', icon: '📚', sort_order: 6, is_active: true }
      ]
      for (const cat of categories) {
        await db.collection('categories').add({ data: { ...cat, created_at: db.serverDate() } })
      }
      results.push({ seed: 'categories', status: 'created', count: categories.length })
    } else {
      results.push({ seed: 'categories', status: 'already exists' })
    }
  } catch (err) {
    results.push({ seed: 'categories', status: 'error', error: err.message })
  }

  // 写入演示任务种子数据
  try {
    const taskCount = await db.collection('tasks').count()
    if (taskCount.total === 0) {
      // 首先获取演示企业ID
      const { data: orgs } = await db.collection('organizations').get()
      const demoOrgId = orgs.length > 0 ? orgs[0]._id : null

      if (demoOrgId) {
        // 首先创建一个演示用户（管理者）
        const demoUser = {
          openid: 'demo_leader',
          nickname: '演示管理者',
          avatar: '',
          role: 'leader',
          org_id: demoOrgId,
          org_name: '我值一点（演示企业）',
          level: 10,
          points: 10000,
          total_sign_ins: 365,
          consecutive_days: 7,
          achievement_count: 50,
          pvp_wins: 10,
          created_at: db.serverDate()
        }
        const { _id: demoUserId } = await db.collection('users').add({ data: demoUser })
        results.push({ seed: 'demo user', status: 'created' })

        // 创建演示任务
        const tasks = [
          {
            title: '完善个人资料',
            description: '上传头像，设置昵称，让同事认识你',
            requirement: '上传清晰头像，填写真实姓名和职位',
            star_level: 1,
            difficulty: 1,
            category: 'basic',
            points_reward: 50,
            reward_amount: 0,
            reward_points: 50,
            reward_exp: 10,
            publisher_dept: '人力资源部',
            milestones: [],
            approval_status: 'approved',
            status: 'open',
            publisher_id: demoUserId,
            publisher_name: demoUser.nickname,
            publisher_avatar: demoUser.avatar,
            claimer_id: '',
            claimer_name: '',
            claimer_avatar: '',
            org_id: demoOrgId,
            org_name: '我值一点（演示企业）',
            created_at: db.serverDate(),
            updated_at: db.serverDate()
          },
          {
            title: '首次签到',
            description: '完成首次签到，开启你的学习之旅',
            requirement: '点击签到按钮，完成当日签到',
            star_level: 1,
            difficulty: 1,
            category: 'basic',
            points_reward: 30,
            reward_amount: 0,
            reward_points: 30,
            reward_exp: 5,
            publisher_dept: '学习发展部',
            milestones: [],
            approval_status: 'approved',
            status: 'open',
            publisher_id: demoUserId,
            publisher_name: demoUser.nickname,
            publisher_avatar: demoUser.avatar,
            claimer_id: '',
            claimer_name: '',
            claimer_avatar: '',
            org_id: demoOrgId,
            org_name: '我值一点（演示企业）',
            created_at: db.serverDate(),
            updated_at: db.serverDate()
          },
          {
            title: '发布第一篇学习笔记',
            description: '在成长中心发布你的第一篇学习笔记',
            requirement: '字数不少于100字，内容真实有价值',
            star_level: 2,
            difficulty: 2,
            category: 'learn',
            points_reward: 100,
            reward_amount: 0,
            reward_points: 100,
            reward_exp: 20,
            publisher_dept: '学习发展部',
            milestones: [],
            approval_status: 'approved',
            status: 'open',
            publisher_id: demoUserId,
            publisher_name: demoUser.nickname,
            publisher_avatar: demoUser.avatar,
            claimer_id: '',
            claimer_name: '',
            claimer_avatar: '',
            org_id: demoOrgId,
            org_name: '我值一点（演示企业）',
            created_at: db.serverDate(),
            updated_at: db.serverDate()
          },
          {
            title: '完成一个生活任务',
            description: '记录一件生活中的小事，分享你的生活态度',
            requirement: '上传照片或文字描述，真实记录生活',
            star_level: 2,
            difficulty: 1,
            category: 'life',
            points_reward: 80,
            reward_amount: 0,
            reward_points: 80,
            reward_exp: 15,
            publisher_dept: '企业文化部',
            milestones: [],
            approval_status: 'approved',
            status: 'open',
            publisher_id: demoUserId,
            publisher_name: demoUser.nickname,
            publisher_avatar: demoUser.avatar,
            claimer_id: '',
            claimer_name: '',
            claimer_avatar: '',
            org_id: demoOrgId,
            org_name: '我值一点（演示企业）',
            created_at: db.serverDate(),
            updated_at: db.serverDate()
          },
          {
            title: '销售技能培训',
            description: '完成销售技能在线培训课程',
            requirement: '观看完整课程视频，完成课后测试',
            star_level: 3,
            difficulty: 3,
            category: 'sale',
            points_reward: 200,
            reward_amount: 0,
            reward_points: 200,
            reward_exp: 40,
            publisher_dept: '销售部',
            milestones: [],
            approval_status: 'approved',
            status: 'open',
            publisher_id: demoUserId,
            publisher_name: demoUser.nickname,
            publisher_avatar: demoUser.avatar,
            claimer_id: '',
            claimer_name: '',
            claimer_avatar: '',
            org_id: demoOrgId,
            org_name: '我值一点（演示企业）',
            created_at: db.serverDate(),
            updated_at: db.serverDate()
          }
        ]

        for (const task of tasks) {
          await db.collection('tasks').add({ data: task })
        }
        results.push({ seed: 'demo tasks', status: 'created', count: tasks.length })
      }
    } else {
      results.push({ seed: 'demo tasks', status: 'already exists' })
    }
  } catch (err) {
    results.push({ seed: 'demo tasks', status: 'error', error: err.message })
  }

  return {
    code: 0,
    message: '数据库初始化完成',
    details: results
  }
}
