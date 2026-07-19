const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

/**
 * shop 云函数 - 成就点商城（V0.1.0 P2）
 *
 * actions:
 *   - listProducts:     商品列表（上架商品 + 用户积分余额）
 *   - exchangeProduct:  积分兑换商品（校验余额/库存 → 扣积分 → 减库存 → 写流水）
 *   - listOrders:       我的兑换记录
 *   - initSeed:         初始化商品种子数据（仅 products 集合为空时）
 *
 * 返回结构与前端 mock-data.js handleShop 完全对齐（同一契约），
 * 前端将 config/backend-status.js 的 shop 置 true 即可无缝切换。
 */

// ========== 商品种子数据 ==========
const PRODUCT_SEEDS = [
  { name: '咖啡兑换券', description: '企业茶水间现磨咖啡一杯', image: '☕', points_price: 200, stock: 50, is_active: true, sort_order: 1 },
  { name: '京东礼品卡 50 元', description: '京东 E 卡 50 元面值', image: '🎁', points_price: 1000, stock: 20, is_active: true, sort_order: 2 },
  { name: '京东礼品卡 100 元', description: '京东 E 卡 100 元面值', image: '💳', points_price: 1900, stock: 10, is_active: true, sort_order: 3 },
  { name: '定制徽章', description: '我值一点定制金属徽章', image: '🎖', points_price: 500, stock: 30, is_active: true, sort_order: 4 },
  { name: '定制笔记本', description: '企业定制皮质笔记本', image: '📓', points_price: 800, stock: 15, is_active: true, sort_order: 5 },
  { name: '带薪休假 0.5 天', description: '兑换半天带薪调休（需主管确认）', image: '🏖', points_price: 5000, stock: 5, is_active: true, sort_order: 6 }
]

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { action } = event

  try {
    const user = await getUserByOpenid(OPENID)
    if (!user && action !== 'initSeed') {
      return { code: -1, message: '用户不存在，请先登录' }
    }

    switch (action) {
      case 'listProducts':
        return await listProducts(user, event)
      case 'exchangeProduct':
        return await exchangeProduct(user, event)
      case 'listOrders':
        return await listOrders(user, event)
      case 'initSeed':
        return await initSeed()
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[shop] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

// ========== 工具函数 ==========

async function getUserByOpenid(openid) {
  if (!openid) return null
  const { data: users } = await db.collection('users').where({ openid }).get()
  return users.length > 0 ? users[0] : null
}

// ========== 商品列表 ==========

async function listProducts(user, event) {
  let products = []
  try {
    const { data } = await db.collection('products')
      .where({ is_active: true })
      .orderBy('sort_order', 'asc')
      .limit(100).get()
    products = data
  } catch (err) {
    console.warn('[listProducts] read products failed:', err.message)
  }

  // 集合为空时返回内置种子（保证新环境可用）
  if (products.length === 0) {
    products = PRODUCT_SEEDS.map((p, i) => ({ _id: `seed_${i}`, ...p }))
  }

  return {
    code: 0,
    data: {
      list: products.map(p => ({
        id: p._id,
        name: p.name,
        description: p.description || '',
        image: p.image || '🎁',
        pointsPrice: p.points_price || 0,
        stock: p.stock || 0,
        isActive: !!p.is_active
      })),
      points: user ? (user.points || 0) : 0
    }
  }
}

// ========== 兑换商品 ==========

async function exchangeProduct(user, event) {
  const { productId } = event
  if (!productId) {
    return { code: -1, message: '缺少 productId' }
  }

  const { data: product } = await db.collection('products').doc(productId).get().catch(() => ({ data: null }))
  if (!product || !product.is_active) {
    return { code: -1, message: '商品不存在或已下架' }
  }
  if ((product.stock || 0) <= 0) {
    return { code: -1, message: '商品已兑完' }
  }

  const price = product.points_price || 0
  const balance = user.points || 0
  if (balance < price) {
    return { code: -1, message: `积分不足，还差 ${price - balance} 积分` }
  }

  // 1. 扣减库存（条件更新防超卖）
  const stockRes = await db.collection('products').where({
    _id: productId,
    stock: _.gt(0)
  }).update({
    data: { stock: _.inc(-1), updated_at: db.serverDate() }
  }).catch(err => ({ stats: { updated: 0 }, error: err }))

  if (!stockRes.stats || stockRes.stats.updated === 0) {
    return { code: -1, message: '商品刚被兑完，请刷新重试' }
  }

  // 2. 扣减用户积分
  await db.collection('users').doc(user._id).update({
    data: { points: _.inc(-price), updated_at: db.serverDate() }
  })

  const remainingPoints = balance - price

  // 3. 写积分流水
  try {
    await db.collection('point_transactions').add({
      data: {
        user_id: user._id,
        amount: -price,
        type: 'shop_exchange',
        remark: `商城兑换：${product.name}`,
        balance_after: remainingPoints,
        created_at: db.serverDate()
      }
    })
  } catch (err) {
    console.error('[exchangeProduct] point_transactions error:', err)
  }

  // 4. 写兑换订单
  const { _id: orderId } = await db.collection('shop_exchanges').add({
    data: {
      user_id: user._id,
      nickname: user.nickname || '匿名',
      org_id: user.org_id || '',
      product_id: productId,
      product_name: product.name,
      points_cost: price,
      status: 'exchanged', // exchanged / delivered / done
      created_at: db.serverDate()
    }
  })

  return {
    code: 0,
    message: '兑换成功',
    data: {
      orderId,
      productId,
      pointsCost: price,
      remainingPoints,
      message: '兑换成功'
    }
  }
}

// ========== 我的兑换记录 ==========

async function listOrders(user, event) {
  const { data: orders } = await db.collection('shop_exchanges')
    .where({ user_id: user._id })
    .orderBy('created_at', 'desc')
    .limit(100)
    .get().catch(() => ({ data: [] }))

  return {
    code: 0,
    data: {
      list: (orders || []).map(o => ({
        id: o._id,
        productId: o.product_id,
        productName: o.product_name,
        pointsCost: o.points_cost,
        status: o.status,
        createdAt: o.created_at
      }))
    }
  }
}

// ========== 种子数据初始化 ==========

async function initSeed() {
  const { total } = await db.collection('products').count().catch(() => ({ total: 0 }))
  if (total > 0) {
    return { code: 0, message: 'products 集合已有数据，跳过初始化', data: { total } }
  }

  let created = 0
  for (const item of PRODUCT_SEEDS) {
    try {
      await db.collection('products').add({ data: { ...item, created_at: db.serverDate() } })
      created++
    } catch (err) {
      console.error('[initSeed] add failed:', item.name, err.message)
    }
  }

  return { code: 0, message: `商品初始化完成，共 ${created} 条`, data: { created } }
}
