/**
 * 我值一点 - 数据库集合初始化脚本
 * 在 CloudBase 控制台 -> 云函数 -> 运行此脚本即可创建所有集合和索引
 */

const collections = [
  {
    name: 'organizations',
    description: '企业/组织表',
    indexes: [
      { name: 'idx_name', keys: { name: 1 } }
    ]
  },
  {
    name: 'users',
    description: '用户表',
    indexes: [
      { name: 'idx_openid', keys: { openid: 1 }, unique: true },
      { name: 'idx_org_role', keys: { org_id: 1, role: 1 } }
    ]
  },
  {
    name: 'tasks',
    description: '任务表（V0.0.2 扩展：current_submission_id / rejected_count / cancelled_at / cancelled_reason）',
    indexes: [
      { name: 'idx_status', keys: { status: 1 } },
      { name: 'idx_publisher', keys: { publisher_id: 1 } },
      { name: 'idx_claimer', keys: { claimer_id: 1 } },
      { name: 'idx_org', keys: { org_id: 1 } }
    ]
  },
  {
    name: 'task_submissions',
    description: '任务提交记录表（V0.0.2 扩展：sequence / status / reject_reason / rejected_at / rejected_by / rejected_by_name）',
    indexes: [
      { name: 'idx_task', keys: { task_id: 1 } },
      { name: 'idx_submitter', keys: { submitter_id: 1 } },
      { name: 'idx_task_sequence', keys: { task_id: 1, sequence: -1 } }
    ]
  },
  {
    name: 'achievements',
    description: '成就记录表',
    indexes: [
      { name: 'idx_user', keys: { user_id: 1 } },
      { name: 'idx_task', keys: { task_id: 1 } }
    ]
  },
  {
    name: 'point_transactions',
    description: '积分流水表',
    indexes: [
      { name: 'idx_user', keys: { user_id: 1 } },
      { name: 'idx_task', keys: { task_id: 1 } }
    ]
  },
  {
    name: 'notification_records',
    description: '订阅消息发送记录表（V0.0.2 新增）',
    indexes: [
      { name: 'idx_user_scene_task', keys: { user_id: 1, scene: 1, task_id: 1 } },
      { name: 'idx_created_at', keys: { created_at: -1 } }
    ]
  }
]

// 初始化默认数据
const seedData = {
  organizations: [
    {
      _id: 'org_demo_001',
      name: '我值一点（演示企业）',
      created_at: new Date(),
      member_count: 2
    }
  ]
}

module.exports = { collections, seedData }
