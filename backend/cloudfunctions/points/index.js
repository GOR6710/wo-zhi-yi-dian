const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

/**
 * points 云函数 - 积分记录与流水查询
 *
 * actions:
 *   - getBalance:     获取当前积分余额
 *   - listTransactions: 获取积分流水记录
 */

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { action } = event

  try {
    const user = await getUserByOpenid(OPENID)
    if (!user) {
      return { code: -1, message: '用户不存在，请先登录' }
    }

    switch (action) {
      case 'getBalance':
        return { code: 0, data: { points: user.points || 0 } }
      case 'listTransactions':
        return await listTransactions(user, event)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[points] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

async function getUserByOpenid(openid) {
  const { data: users } = await db.collection('users')
    .where({ openid })
    .get()
  return users.length > 0 ? users[0] : null
}

async function listTransactions(user, event) {
  const page = event.page || 1
  const pageSize = event.pageSize || 20

  const { data: transactions } = await db.collection('point_transactions')
    .where({ user_id: user._id })
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()

  // 计算累计余额
  let runningBalance = user.points || 0
  // 从最新往前推算每条记录时的余额
  const formatted = transactions.map(t => {
    const item = {
      id: t._id,
      taskId: t.task_id,
      taskTitle: t.task_title,
      amount: t.amount,
      type: t.type,
      description: t.description,
      createdAt: t.created_at
    }
    return item
  })

  return {
    code: 0,
    data: {
      currentBalance: user.points || 0,
      transactions: formatted
    }
  }
}
