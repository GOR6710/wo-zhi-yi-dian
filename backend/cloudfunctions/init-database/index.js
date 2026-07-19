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
    for (const idx of (col.indexes || [])) {
      try {
        await db.collection(col.name).createIndex({
          name: idx.name,
          keys: idx.keys,
          unique: idx.unique || false
        })
        results.push({ collection: col.name, index: idx.name, status: 'index created' })
      } catch (err) {
        results.push({ collection: col.name, index: idx.name, status: 'index exists or error', error: err.message })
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
        { code: 'life', name: '生活任务', icon: '🌱', sort_order: 1, is_active: true },
        { code: 'basic', name: '基础任务', icon: '📋', sort_order: 2, is_active: true },
        { code: 'biz', name: '商业任务', icon: '💼', sort_order: 3, is_active: true },
        { code: 'sale', name: '销售任务', icon: '📈', sort_order: 4, is_active: true },
        { code: 'project', name: '项目任务', icon: '🚀', sort_order: 5, is_active: true },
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

  return {
    code: 0,
    message: '数据库初始化完成',
    details: results
  }
}
