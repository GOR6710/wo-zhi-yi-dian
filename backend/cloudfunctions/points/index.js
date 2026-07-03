const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const $ = db.command.aggregate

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
      case 'getRanking':
        return await getRanking(user, event)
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

// ========== 排行榜 ==========

async function getRanking(user, event) {
  const { type = 'points', period = 'week', page = 1, pageSize = 20 } = event
  const validTypes = ['points', 'achievements']
  const validPeriods = ['week', 'month', 'all']

  if (!validTypes.includes(type)) {
    return { code: -1, message: '排行榜类型错误' }
  }
  if (!validPeriods.includes(period)) {
    return { code: -1, message: '排行榜周期错误' }
  }

  const limit = Math.min(Math.max(parseInt(pageSize) || 20, 1), 50)
  const skip = Math.max((parseInt(page) || 1) - 1, 0) * limit

  let list = []

  if (type === 'points' && period === 'all') {
    // 总榜直接读用户积分缓存
    const { data: users } = await db.collection('users')
      .orderBy('points', 'desc')
      .skip(skip)
      .limit(limit)
      .get()
    list = users.map((u, idx) => ({
      rank: skip + idx + 1,
      userId: u._id,
      nickname: u.nickname || '匿名用户',
      avatar: u.avatar || '',
      score: u.points || 0
    }))
  } else {
    const { start, end } = getPeriodRange(period)

    if (type === 'points') {
      const { list: aggList } = await db.collection('point_transactions')
        .aggregate()
        .match({
          created_at: _.gte(start).lte(end)
        })
        .group({
          _id: '$user_id',
          score: $.sum('$amount')
        })
        .sort({
          score: -1
        })
        .skip(skip)
        .limit(limit)
        .end()
      list = aggList.map((item, idx) => ({
        rank: skip + idx + 1,
        userId: item._id,
        nickname: '',
        avatar: '',
        score: item.score || 0
      }))
    } else if (period === 'all') {
      const { list: aggList } = await db.collection('achievements')
        .aggregate()
        .group({
          _id: '$user_id',
          score: $.sum(1)
        })
        .sort({
          score: -1
        })
        .skip(skip)
        .limit(limit)
        .end()
      list = aggList.map((item, idx) => ({
        rank: skip + idx + 1,
        userId: item._id,
        nickname: '',
        avatar: '',
        score: item.score || 0
      }))
    } else {
      const { list: aggList } = await db.collection('achievements')
        .aggregate()
        .match({
          certified_at: _.gte(start).lte(end)
        })
        .group({
          _id: '$user_id',
          score: $.sum(1)
        })
        .sort({
          score: -1
        })
        .skip(skip)
        .limit(limit)
        .end()
      list = aggList.map((item, idx) => ({
        rank: skip + idx + 1,
        userId: item._id,
        nickname: '',
        avatar: '',
        score: item.score || 0
      }))
    }

    // 补充用户昵称和头像
    if (list.length > 0) {
      const userIds = list.map(item => item.userId)
      const { data: userInfos } = await db.collection('users')
        .where({
          _id: _.in(userIds)
        })
        .get()
      const userMap = {}
      userInfos.forEach(u => {
        userMap[u._id] = u
      })
      list.forEach(item => {
        const u = userMap[item.userId]
        if (u) {
          item.nickname = u.nickname || '匿名用户'
          item.avatar = u.avatar || ''
        } else {
          item.nickname = '匿名用户'
        }
      })
    }
  }

  // 计算我的排名
  const myRank = await getMyRank(user, type, period)

  return {
    code: 0,
    data: {
      list,
      myRank
    }
  }
}

async function getMyRank(user, type, period) {
  let score = 0
  let rank = 0

  if (type === 'points' && period === 'all') {
    score = user.points || 0
    const { total } = await db.collection('users')
      .where({
        points: _.gt(score)
      })
      .count()
    rank = total + 1
  } else {
    const { start, end } = getPeriodRange(period)

    if (type === 'points') {
      const { list } = await db.collection('point_transactions')
        .aggregate()
        .match({
          user_id: user._id,
          created_at: _.gte(start).lte(end)
        })
        .group({
          _id: '$user_id',
          total: $.sum('$amount')
        })
        .end()
      score = list.length > 0 ? (list[0].total || 0) : 0
      const { list: higherList } = await db.collection('point_transactions')
        .aggregate()
        .match({
          created_at: _.gte(start).lte(end)
        })
        .group({
          _id: '$user_id',
          total: $.sum('$amount')
        })
        .match({
          total: _.gt(score)
        })
        .group({
          _id: null,
          count: $.sum(1)
        })
        .end()
      rank = (higherList[0] && higherList[0].count || 0) + 1
    } else {
      const { total } = await db.collection('achievements')
        .where({
          user_id: user._id,
          certified_at: period === 'all' ? _.exists(true) : _.gte(start).lte(end)
        })
        .count()
      score = total
      const { list: higherList } = await db.collection('achievements')
        .aggregate()
        .match({
          certified_at: period === 'all' ? _.exists(true) : _.gte(start).lte(end)
        })
        .group({
          _id: '$user_id',
          total: $.sum(1)
        })
        .match({
          total: _.gt(score)
        })
        .group({
          _id: null,
          count: $.sum(1)
        })
        .end()
      rank = (higherList[0] && higherList[0].count || 0) + 1
    }
  }

  return { rank, score }
}

function getPeriodRange(period) {
  const now = new Date()
  let start, end

  if (period === 'week') {
    const day = now.getDay() || 7
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day + 1, 0, 0, 0, 0)
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (7 - day), 23, 59, 59, 999)
  } else if (period === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
    end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
  } else {
    start = new Date(0)
    end = new Date(9999, 11, 31, 23, 59, 59, 999)
  }

  return { start, end }
}
