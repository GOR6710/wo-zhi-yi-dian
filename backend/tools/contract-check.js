// tools/contract-check.js - 云函数返回结构与前端 mock 契约一致性校验
// 用法: node backend/tools/contract-check.js
// 原理: mock 掉 wx-server-sdk 的数据库层，调用云函数 main，比对返回结构的 key

const path = require('path')

// ========== 测试用户与数据 ==========
const TEST_USER = {
  _id: 'user_001',
  openid: 'mock_openid_001',
  nickname: '测试用户',
  org_id: 'org_001',
  role: 'leader',
  points: 2000,
  level: 5,
  title: '进取者',
  total_exp: 600,
  consecutive_days: 10,
  total_sign_ins: 150,
  pvp_wins: 2
}

// ========== Mock wx-server-sdk ==========
function makeCollection(name) {
  const handler = {
    where: () => handler,
    orderBy: () => handler,
    skip: () => handler,
    limit: () => handler,
    field: () => handler,
    count: async () => ({ total: 3 }),
    get: async () => ({ data: seedData(name) }),
    add: async () => ({ _id: 'new_id_001' }),
    update: async () => ({ stats: { updated: 1 } }),
    remove: async () => ({ stats: { removed: 1 } }),
    doc: () => ({
      get: async () => ({ data: name === 'products' ? { _id: 'p1', name: '咖啡券', points_price: 200, stock: 5, is_active: true } : null }),
      update: async () => ({ stats: { updated: 1 } }),
      remove: async () => ({ stats: { removed: 1 } })
    }),
    createIndex: async () => ({})
  }
  return handler
}

function seedData(name) {
  switch (name) {
    case 'users': return [TEST_USER]
    case 'achievements': return [{ user_id: 'user_001', points_reward: 30 }]
    case 'point_transactions': return [{ user_id: 'user_001', amount: 50 }]
    case 'medals': return [] // 空则走内置种子
    case 'products': return [{ _id: 'p1', name: '咖啡券', points_price: 200, stock: 5, is_active: true, sort_order: 1 }]
    case 'medal_exchanges': return []
    case 'shop_exchanges': return []
    case 'reports': return []
    case 'tasks': return []
    default: return []
  }
}

const mockDb = {
  collection: makeCollection,
  serverDate: () => new Date(),
  command: new Proxy({}, { get: () => () => ({}) }),
  createCollection: async () => ({})
}
mockDb.command = {
  gte: v => ({ $gte: v }), gt: v => ({ $gt: v }),
  in: v => ({ $in: v }), inc: v => ({ $inc: v }),
  push: v => ({ $push: v }), pull: v => ({ $pull: v })
}

const mockSdk = {
  init: () => {},
  DYNAMIC_CURRENT_ENV: 'test',
  database: () => mockDb,
  getWXContext: () => ({ OPENID: TEST_USER.openid }),
  callFunction: async () => ({ result: { code: 0 } })
}

// 注入模块加载拦截：所有云函数 require('wx-server-sdk') 都返回 mockSdk
const Module = require('module')
const originalLoad = Module._load
Module._load = function (request, parent, isMain) {
  if (request === 'wx-server-sdk') return mockSdk
  return originalLoad.apply(this, arguments)
}

// ========== 契约定义（与前端 mock-data.js 对齐） ==========
const CONTRACTS = {
  'report.get': {
    fn: 'report', action: 'get', params: { period: 'week' },
    topKeys: ['id', 'period', 'startDate', 'endDate', 'data', 'aiSummary', 'aiTips', 'createdAt'],
    dataKeys: ['consecutiveDays', 'doneCount', 'periodPoints', 'beatPercent', 'activeDays', 'totalDaysInPeriod', 'totalExp', 'points', 'inProgressCount', 'level', 'title', 'stageName']
  },
  'medals.listMedals': {
    fn: 'medals', action: 'listMedals', params: {},
    topKeys: ['medals', 'unlocked', 'total'],
    itemKeys: { medals: ['code', 'name', 'icon', 'gradient', 'condition', 'desc', 'unlocked', 'progress', 'remaining'] }
  },
  'medals.listMaterial': {
    fn: 'medals', action: 'listMaterial', params: {},
    topKeys: ['list'],
    itemKeys: { list: ['code', 'name', 'price', 'gradient', 'condition', 'conditionDesc', 'unlocked', 'progress', 'remaining', 'exchanged'] }
  },
  'medals.exchangeMedal': {
    fn: 'medals', action: 'exchangeMedal', params: { medalId: 'bronze_100' },
    topKeys: ['exchanged', 'medalId', 'message']
  },
  'shop.listProducts': {
    fn: 'shop', action: 'listProducts', params: {},
    topKeys: ['list', 'points'],
    itemKeys: { list: ['id', 'name', 'description', 'image', 'pointsPrice', 'stock', 'isActive'] }
  },
  'shop.listOrders': {
    fn: 'shop', action: 'listOrders', params: {},
    topKeys: ['list']
  }
}

// ========== 执行校验 ==========
async function check(name, contract) {
  const fnPath = path.join(__dirname, '../cloudfunctions', contract.fn, 'index.js')
  delete require.cache[require.resolve(fnPath)]
  const fn = require(fnPath)

  const res = await fn.main({ action: contract.action, ...contract.params }, {})
  if (res.code !== 0) {
    return { name, ok: false, error: `code=${res.code} message=${res.message}` }
  }

  const data = res.data || {}
  const problems = []

  for (const k of contract.topKeys) {
    if (!(k in data)) problems.push(`缺少顶层字段: ${k}`)
  }
  if (contract.dataKeys && data.data) {
    for (const k of contract.dataKeys) {
      if (!(k in data.data)) problems.push(`缺少 data 字段: ${k}`)
    }
  }
  if (contract.itemKeys) {
    for (const [listKey, keys] of Object.entries(contract.itemKeys)) {
      const list = data[listKey]
      if (Array.isArray(list) && list.length > 0) {
        for (const k of keys) {
          if (!(k in list[0])) problems.push(`${listKey}[0] 缺少字段: ${k}`)
        }
      }
    }
  }

  return { name, ok: problems.length === 0, problems }
}

;(async () => {
  let pass = 0, fail = 0
  for (const [name, contract] of Object.entries(CONTRACTS)) {
    try {
      const r = await check(name, contract)
      if (r.ok) {
        console.log(`✓ ${name}`)
        pass++
      } else {
        console.log(`✗ ${name}`)
        ;(r.problems || [r.error]).forEach(p => console.log(`    - ${p}`))
        fail++
      }
    } catch (err) {
      console.log(`✗ ${name} 执行异常: ${err.message}`)
      fail++
    }
  }
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`)
  process.exit(fail > 0 ? 1 : 0)
})()
