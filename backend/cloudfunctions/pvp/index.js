const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

// ============ V1.2 PvP 提交凭证图片校验（与 tasks 云函数对齐，防止伪造字符串入库）============
const PVP_IMAGE_WHITELIST = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic']
const PVP_FILE_ID_REGEX = /^cloud:\/\/[A-Za-z0-9._-]+\/[A-Za-z0-9._\-\/%?=&]+$/

function pvpSafeExt(nameOrPath) {
  const clean = String(nameOrPath || '').split('?')[0].split('#')[0]
  const dot = clean.lastIndexOf('.')
  if (dot < 0 || dot === clean.length - 1) return ''
  const ext = clean.slice(dot + 1).toLowerCase()
  return /^[a-z0-9]{1,8}$/.test(ext) ? ext : ''
}

/**
 * 校验 PvP 提交的凭证图片（最多 3 张，白名单 + fileID 格式正则
 * @param {string[]} images 提交的图片 fileID 数组
 * @returns {{ok:boolean,errors:string[],cleaned:string[]}}
 */
async function validatePvpImages(images = []) {
  const errors = []
  const cleaned = []
  if (!Array.isArray(images)) images = []
  for (const raw of images.slice(0, 3)) {
    if (typeof raw !== 'string' || !raw) continue
    const ext = pvpSafeExt(raw)
    if (!ext || PVP_IMAGE_WHITELIST.indexOf(ext) === -1) { errors.push('对战凭证图片格式不支持'); continue }
    if (!PVP_FILE_ID_REGEX.test(raw)) { errors.push('非法的对战凭证图片标识'); continue }
    cleaned.push(raw)
  }
  return { ok: errors.length === 0, errors, cleaned }
}

/**
 * pvp 云函数 - 1v1 任务竞速对战
 *
 * actions:
 *   - getConfig:            获取对战配置（押注区间/每日上限/最小等级/段位表/胜利经验）
 *   - getPotentialOpponents: 获取同组织可邀请对手列表
 *   - createBattle:         发起对战（邀请）
 *   - acceptBattle:         对手接受
 *   - declineBattle:        对手拒绝
 *   - cancelBattle:         发起者取消（接受前）
 *   - submitBattle:         某一方提交完成凭证
 *   - certifyBattle:        裁判判定胜负并结算
 *   - getBattle:            获取单场对战详情
 *   - getBattleList:        获取我的对战列表（按类型过滤）
 *   - getRankInfo:          获取我的段位信息
 *   - getTrend:             获取我的胜负走势
 */

// ========== 段位配置 ==========
const RANKS = [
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

const CONFIG = {
  betMin: 50,
  betMax: 200,
  dailyLimit: 5,        // 每日可发起对战上限
  minLevelForBet: 4,    // Lv.4 以下只能无押注体验赛
  winRankScore: 30,     // 胜利段位分
  loseRankScore: -20,   // 失败段位分
  drawRankScore: 0,     // 平局段位分
  expPerWin: 30         // 胜利获得经验
}

function getTier(score) {
  let tier = RANKS[0]
  for (const r of RANKS) {
    if (score >= r.min) tier = r
  }
  const idx = RANKS.indexOf(tier)
  const next = RANKS[idx + 1]
  return {
    key: tier.key,
    name: tier.name,
    icon: tier.icon,
    color: tier.color,
    min: tier.min,
    next: next ? { key: next.key, name: next.name, min: next.min } : null,
    toNext: next ? Math.max(0, next.min - score) : 0
  }
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  // 真实调用由微信注入 OPENID；MCP / 直接调用联调时可经 event.openid 指定（仅开发测试用，生产环境 wxContext.OPENID 必有值）
  const OPENID = wxContext.OPENID || event.openid || ''
  const { action } = event

  try {
    const user = await getUserByOpenid(OPENID)
    if (!user) {
      return { code: -1, message: '用户不存在，请先登录' }
    }

    switch (action) {
      case 'getConfig':
        return { code: 0, data: { ...CONFIG, ranks: RANKS, tier: getTier(user.pvp_rank_score || 0) } }
      case 'getPotentialOpponents':
        return await getPotentialOpponents(user)
      case 'createBattle':
        return await createBattle(user, event)
      case 'acceptBattle':
        return await acceptBattle(user, event)
      case 'declineBattle':
        return await declineBattle(user, event)
      case 'cancelBattle':
        return await cancelBattle(user, event)
      case 'submitBattle':
        return await submitBattle(user, event)
      case 'certifyBattle':
        return await certifyBattle(user, event)
      case 'getBattle':
        return await getBattle(user, event)
      case 'getBattleList':
        return await getBattleList(user, event)
      case 'getRankInfo':
        return await getRankInfo(user)
      case 'getTrend':
        return await getTrend(user, event)
      default:
        return { code: -1, message: `未知 action: ${action}` }
    }
  } catch (err) {
    console.error('[pvp] error:', err)
    return { code: -1, message: err.message || '服务器错误' }
  }
}

// ========== 工具函数 ==========

async function getUserByOpenid(openid) {
  const { data: users } = await db.collection('users')
    .where({ openid })
    .get()
  return users.length > 0 ? users[0] : null
}

async function getUserById(id) {
  const { data } = await db.collection('users').doc(id).get().catch(() => ({ data: null }))
  return data || null
}

function formatBattle(b, currentUserId) {
  if (!b) return null
  const isChallenger = b.challenger_id === currentUserId
  const isOpponent = b.opponent_id === currentUserId
  const isCertifier = b.certifier_id === currentUserId
  return {
    id: b._id,
    status: b.status,
    bet: b.bet || 0,
    battleTask: b.battle_task || {},
    challenger: b.challenger_info || {},
    opponent: b.opponent_info || {},
    certifier: b.certifier_info || {},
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
    // 当前用户视角
    isChallenger,
    isOpponent,
    isCertifier,
    mySide: isChallenger ? 'challenger' : (isOpponent ? 'opponent' : null),
    canAccept: isOpponent && b.status === 'created',
    canCancel: isChallenger && b.status === 'created',
    canSubmit: (isChallenger || isOpponent) && b.status === 'ongoing' &&
      !((isChallenger && b.challenger_submitted) || (isOpponent && b.opponent_submitted)),
    canCertify: isCertifier && b.status === 'ongoing' &&
      b.challenger_submitted && b.opponent_submitted
  }
}

// ========== 获取可邀请对手 ==========

async function getPotentialOpponents(user) {
  if (!user.org_id) {
    return { code: 0, data: [] }
  }
  const { data: users } = await db.collection('users')
    .where({ org_id: user.org_id, _id: _.neq(user._id) })
    .field({
      _id: true, nickname: true, avatar: true,
      pvp_rank: true, pvp_rank_score: true, level: true
    })
    .limit(50)
    .get()

  const list = users.map(u => ({
    id: u._id,
    nickname: u.nickname || '匿名用户',
    avatar: u.avatar || '',
    pvpRank: u.pvp_rank || 'bronze_iii',
    pvpRankScore: u.pvp_rank_score || 0,
    level: u.level || 1
  }))
  return { code: 0, data: list }
}

// ========== 发起对战 ==========

async function createBattle(user, event) {
  const { opponentId, bet = 0, taskTitle, taskDescription, taskType = 'custom', deadline } = event

  if (!opponentId) return { code: -1, message: '请选择对手' }
  if (!taskTitle || !taskTitle.trim()) return { code: -1, message: '请填写对战任务标题' }

  if (bet < 0) return { code: -1, message: '押注不能为负' }

  // 等级限制：Lv.4 以下只能体验赛（无押注）
  const level = user.level || 1
  const effectiveBet = level < CONFIG.minLevelForBet ? 0 : Math.min(Math.max(parseInt(bet) || 0, 0), CONFIG.betMax)
  if (level >= CONFIG.minLevelForBet && effectiveBet > 0 && effectiveBet < CONFIG.betMin) {
    return { code: -1, message: `押注需在 ${CONFIG.betMin}-${CONFIG.betMax} 之间` }
  }

  // 对手校验
  const opponent = await getUserById(opponentId)
  if (!opponent) return { code: -1, message: '对手不存在' }
  if (opponent._id === user._id) return { code: -1, message: '不能邀请自己' }
  if (opponent.org_id !== user.org_id) return { code: -1, message: '只能邀请同组织的成员' }

  // 余额校验（体验赛不校验）
  if (effectiveBet > 0 && (user.points || 0) < effectiveBet) {
    return { code: -1, message: '积分余额不足以支付押注' }
  }

  // 每日发起上限
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  const { total } = await db.collection('pvp_battles')
    .where({
      challenger_id: user._id,
      created_at: _.gte(todayStart),
      status: _.in(['created', 'ongoing', 'finished'])
    })
    .count()
  if (total >= CONFIG.dailyLimit) {
    return { code: -1, message: `每日最多发起 ${CONFIG.dailyLimit} 场对战` }
  }

  // 裁判：默认同组织管理者（org leader）；若找不到则取对手之外的成员
  const { data: leaders } = await db.collection('users')
    .where({ org_id: user.org_id, role: 'leader', _id: _.neq(user._id) })
    .limit(1)
    .get()
  let certifierId = leaders.length > 0 ? leaders[0]._id : opponent._id

  const battleData = {
    challenger_id: user._id,
    opponent_id: opponent._id,
    certifier_id: certifierId,
    status: 'created',
    bet: effectiveBet,
    battle_task: {
      title: taskTitle.trim(),
      description: (taskDescription || '').trim(),
      type: taskType,
      deadline: deadline ? new Date(deadline) : null
    },
    challenger_submitted: false,
    opponent_submitted: false,
    // 注：challenger_submit / opponent_submit / rank_change 为嵌套对象，
    // 不在创建时初始化为 null，否则后续 $set 嵌套字段会因「字段为 null」报错；由提交/结算时首次写入创建
    battle_log: [{ time: db.serverDate(), action: 'created', by: user._id }],
    created_at: db.serverDate(),
    updated_at: db.serverDate()
  }

  const { _id } = await db.collection('pvp_battles').add({ data: battleData })

  // 异步通知对手
  sendNotificationAsync('pvp_invited', opponent._id, {
    thing1: taskTitle.trim(),
    thing2: user.nickname || '同事',
    time3: formatTime(new Date())
  })

  return {
    code: 0,
    message: '对战已发起，等待对手接受',
    data: { battleId: _id, bet: effectiveBet }
  }
}

// ========== 接受对战 ==========

async function acceptBattle(user, event) {
  const { battleId } = event
  const battle = await getBattleDoc(battleId)
  if (!battle) return { code: -1, message: '对战不存在' }
  if (battle.opponent_id !== user._id) return { code: -1, message: '只有被邀请的对手可以接受' }
  if (battle.status !== 'created') return { code: -1, message: '该对战已不在待接受状态' }

  const bet = battle.bet || 0

  // 余额校验
  if (bet > 0 && (user.points || 0) < bet) {
    return { code: -1, message: '积分余额不足以支付押注' }
  }

  // 扣除双方押注（冻结到奖池）
  if (bet > 0) {
    await db.collection('users').doc(battle.challenger_id).update({
      data: { points: _.inc(-bet), updated_at: db.serverDate() }
    })
    await db.collection('users').doc(battle.opponent_id).update({
      data: { points: _.inc(-bet), updated_at: db.serverDate() }
    })
    await db.collection('point_transactions').add({
      data: {
        user_id: battle.challenger_id,
        amount: -bet,
        type: 'pvp_bet',
        description: `PVP对战押注（${battle.battle_task.title}）`,
        created_at: db.serverDate()
      }
    })
    await db.collection('point_transactions').add({
      data: {
        user_id: battle.opponent_id,
        amount: -bet,
        type: 'pvp_bet',
        description: `PVP对战押注（${battle.battle_task.title}）`,
        created_at: db.serverDate()
      }
    })
  }

  await db.collection('pvp_battles').doc(battleId).update({
    data: {
      status: 'ongoing',
      accepted_at: db.serverDate(),
      updated_at: db.serverDate(),
      battle_log: _.push({ time: db.serverDate(), action: 'accepted', by: user._id })
    }
  })

  return { code: 0, message: '已接受对战，开始冲刺吧！', data: { status: 'ongoing' } }
}

// ========== 拒绝对战 ==========

async function declineBattle(user, event) {
  const { battleId } = event
  const battle = await getBattleDoc(battleId)
  if (!battle) return { code: -1, message: '对战不存在' }
  if (battle.opponent_id !== user._id) return { code: -1, message: '无权操作' }
  if (battle.status !== 'created') return { code: -1, message: '该对战已不在待接受状态' }

  await db.collection('pvp_battles').doc(battleId).update({
    data: {
      status: 'declined',
      updated_at: db.serverDate(),
      battle_log: _.push({ time: db.serverDate(), action: 'declined', by: user._id })
    }
  })
  return { code: 0, message: '已拒绝该对战', data: { status: 'declined' } }
}

// ========== 取消对战（接受前） ==========

async function cancelBattle(user, event) {
  const { battleId } = event
  const battle = await getBattleDoc(battleId)
  if (!battle) return { code: -1, message: '对战不存在' }
  if (battle.challenger_id !== user._id) return { code: -1, message: '只有发起者可以取消' }
  if (battle.status !== 'created') return { code: -1, message: '对手已接受，无法取消' }

  await db.collection('pvp_battles').doc(battleId).update({
    data: {
      status: 'cancelled',
      updated_at: db.serverDate(),
      battle_log: _.push({ time: db.serverDate(), action: 'cancelled', by: user._id })
    }
  })
  return { code: 0, message: '已取消对战', data: { status: 'cancelled' } }
}

// ========== 提交完成凭证 ==========

async function submitBattle(user, event) {
  const { battleId, content, images } = event
  const battle = await getBattleDoc(battleId)
  if (!battle) return { code: -1, message: '对战不存在' }
  if (battle.status !== 'ongoing') return { code: -1, message: '当前状态不可提交' }
  if (battle.challenger_id !== user._id && battle.opponent_id !== user._id) {
    return { code: -1, message: '你不是该对战参与者' }
  }
  if (!content || !content.trim()) return { code: -1, message: '请填写完成说明' }

  // —— V1.2：提交凭证图片校验（白名单 + fileID 正则，防止伪造
  const v = await validatePvpImages(images)
  if (!v.ok) return { code: -1, message: v.errors.join('；') }

  const isChallenger = battle.challenger_id === user._id
  const submitData = {
    content: content.trim(),
    images: v.cleaned,   // —— V1.2：用校验后的纯净数组
    submitted_at: db.serverDate()
  }

  const updateData = isChallenger
    ? { challenger_submitted: true, challenger_submit: submitData, updated_at: db.serverDate() }
    : { opponent_submitted: true, opponent_submit: submitData, updated_at: db.serverDate() }

  updateData.battle_log = _.push({ time: db.serverDate(), action: 'submitted', by: user._id, side: isChallenger ? 'challenger' : 'opponent' })

  await db.collection('pvp_battles').doc(battleId).update({ data: updateData })

  // 双方都提交后，提醒裁判
  const refreshed = await getBattleDoc(battleId)
  if (refreshed.challenger_submitted && refreshed.opponent_submitted && refreshed.certifier_id) {
    sendNotificationAsync('pvp_ready_certify', refreshed.certifier_id, {
      thing1: refreshed.battle_task.title,
      time3: formatTime(new Date())
    })
  }

  return { code: 0, message: '提交成功，等待裁判判定', data: { submitted: true } }
}

// ========== 裁判判定 + 结算 ==========

async function certifyBattle(user, event) {
  const { battleId, winnerSide } = event
  if (!['challenger', 'opponent', 'draw'].includes(winnerSide)) {
    return { code: -1, message: '请选择有效的判定结果' }
  }

  const battle = await getBattleDoc(battleId)
  if (!battle) return { code: -1, message: '对战不存在' }
  if (battle.status !== 'ongoing') return { code: -1, message: '该对战尚未进入可判定状态' }
  if (!battle.challenger_submitted || !battle.opponent_submitted) {
    return { code: -1, message: '双方都需提交凭证后才能判定' }
  }
  if (battle.certifier_id !== user._id) {
    return { code: -1, message: '只有指定裁判可以判定' }
  }

  const bet = battle.bet || 0
  const challengerId = battle.challenger_id
  const opponentId = battle.opponent_id

  let winnerId = null
  let loserId = null
  let rankChange = null

  // 结算积分 + 段位
  if (winnerSide === 'draw') {
    // 平局：退还各自押注
    if (bet > 0) {
      await db.collection('users').doc(challengerId).update({ data: { points: _.inc(bet), updated_at: db.serverDate() } })
      await db.collection('users').doc(opponentId).update({ data: { points: _.inc(bet), updated_at: db.serverDate() } })
      await addPointTx(challengerId, bet, 'PVP平局退还押注')
      await addPointTx(opponentId, bet, 'PVP平局退还押注')
    }
    await updatePvpStat(challengerId, 'draw')
    await updatePvpStat(opponentId, 'draw')
    rankChange = { winner: 0, loser: 0 }
  } else {
    winnerId = winnerSide === 'challenger' ? challengerId : opponentId
    loserId = winnerSide === 'challenger' ? opponentId : challengerId

    // 赢家拿走奖池（自己的+对手的）
    if (bet > 0) {
      await db.collection('users').doc(winnerId).update({ data: { points: _.inc(bet * 2), updated_at: db.serverDate() } })
      await addPointTx(winnerId, bet * 2, 'PVP对战获胜奖励')
    }
    // 输家押注已冻结扣减，不再变动

    await updatePvpStat(winnerId, 'win')
    await updatePvpStat(loserId, 'lose')

    // 赢家获得经验
    try {
      await cloud.callFunction({
        name: 'exp',
        data: {
          action: 'addExp',
          amount: CONFIG.expPerWin,
          type: 'pvp_win',
          reason: `PVP对战获胜（${battle.battle_task.title}）`,
          relatedId: battleId
        }
      })
    } catch (e) {
      console.error('[certify] addExp error:', e)
    }

    // 赢家成就解锁：首胜
    try {
      await cloud.callFunction({
        name: 'catalog',
        data: { action: 'checkUnlock', conditionType: 'pvp_first_win', currentValue: 1 }
      })
    } catch (e) {
      console.error('[certify] checkUnlock error:', e)
    }

    rankChange = { winner: CONFIG.winRankScore, loser: CONFIG.loseRankScore }
  }

  // 写入战绩
  await db.collection('pvp_records').add({
    data: {
      battle_id: battleId,
      winner_id: winnerId,
      loser_id: loserId,
      winner_side: winnerSide,
      bet,
      rank_change: rankChange,
      battle_task_title: battle.battle_task.title,
      settled_at: db.serverDate()
    }
  })

  await db.collection('pvp_battles').doc(battleId).update({
    data: {
      status: 'finished',
      winner_side: winnerSide,
      winner_id: winnerId,
      loser_id: loserId,
      rank_change: rankChange,
      finished_at: db.serverDate(),
      updated_at: db.serverDate(),
      battle_log: _.push({ time: db.serverDate(), action: 'certified', by: user._id, winnerSide })
    }
  })

  // 通知双方
  sendNotificationAsync('pvp_result', challengerId, { thing1: battle.battle_task.title, thing2: winnerSide === 'draw' ? '平局' : (winnerId === challengerId ? '你获胜' : '你落败'), time3: formatTime(new Date()) })
  sendNotificationAsync('pvp_result', opponentId, { thing1: battle.battle_task.title, thing2: winnerSide === 'draw' ? '平局' : (winnerId === opponentId ? '你获胜' : '你落败'), time3: formatTime(new Date()) })

  return {
    code: 0,
    message: '判定完成，已结算',
    data: { winnerSide, winnerId, loserId, rankChange }
  }
}

// ========== 段位统计更新 ==========

async function updatePvpStat(userId, result) {
  const user = await getUserById(userId)
  if (!user) return
  const score = user.pvp_rank_score || 0
  let newScore = score
  let wins = user.pvp_wins || 0
  let losses = user.pvp_losses || 0
  let streak = user.pvp_current_streak || 0

  if (result === 'win') {
    newScore = score + CONFIG.winRankScore
    wins += 1
    streak += 1
  } else if (result === 'lose') {
    newScore = Math.max(0, score + CONFIG.loseRankScore)
    losses += 1
    streak = 0
  }
  // draw：段位分不变，连胜保留

  const tier = getTier(newScore)
  await db.collection('users').doc(userId).update({
    data: {
      pvp_rank_score: newScore,
      pvp_rank: tier.key,
      pvp_wins: wins,
      pvp_losses: losses,
      pvp_current_streak: streak,
      updated_at: db.serverDate()
    }
  })
}

async function addPointTx(userId, amount, desc) {
  await db.collection('point_transactions').add({
    data: {
      user_id: userId,
      amount,
      type: amount >= 0 ? 'pvp_reward' : 'pvp_bet',
      description: desc,
      created_at: db.serverDate()
    }
  })
}

// ========== 查询 ==========

async function getBattleDoc(battleId) {
  const { data } = await db.collection('pvp_battles').doc(battleId).get().catch(() => ({ data: null }))
  return data || null
}

async function attachUserInfo(battle) {
  if (!battle) return battle
  const [challenger, opponent, certifier] = await Promise.all([
    getUserById(battle.challenger_id),
    getUserById(battle.opponent_id),
    battle.certifier_id ? getUserById(battle.certifier_id) : Promise.resolve(null)
  ])
  battle.challenger_info = challenger ? { id: challenger._id, nickname: challenger.nickname || '匿名', avatar: challenger.avatar || '', pvpRank: challenger.pvp_rank || 'bronze_iii' } : {}
  battle.opponent_info = opponent ? { id: opponent._id, nickname: opponent.nickname || '匿名', avatar: opponent.avatar || '', pvpRank: opponent.pvp_rank || 'bronze_iii' } : {}
  battle.certifier_info = certifier ? { id: certifier._id, nickname: certifier.nickname || '匿名', avatar: certifier.avatar || '' } : {}
  return battle
}

async function getBattle(user, event) {
  const { battleId } = event
  let battle = await getBattleDoc(battleId)
  if (!battle) return { code: -1, message: '对战不存在' }
  battle = await attachUserInfo(battle)
  return { code: 0, data: formatBattle(battle, user._id) }
}

async function getBattleList(user, event) {
  const { type = 'all', page = 1, pageSize = 20 } = event
  const uid = user._id
  let where = {}

  if (type === 'inviting') {
    // 我发起、待接受
    where = { challenger_id: uid, status: 'created' }
  } else if (type === 'invited') {
    // 邀请我、待接受
    where = { opponent_id: uid, status: 'created' }
  } else if (type === 'ongoing') {
    where = _.or([
      { status: 'ongoing', challenger_id: uid },
      { status: 'ongoing', opponent_id: uid }
    ])
  } else if (type === 'history') {
    where = _.or([
      { status: 'finished', challenger_id: uid },
      { status: 'finished', opponent_id: uid }
    ])
  } else {
    // all：我参与的任意对战
    where = _.or([
      { challenger_id: uid },
      { opponent_id: uid }
    ])
  }

  const { data: list } = await db.collection('pvp_battles')
    .where(where)
    .orderBy('created_at', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get()

  const enriched = await Promise.all(list.map(async (b) => {
    const full = await attachUserInfo(b)
    return formatBattle(full, uid)
  }))

  return { code: 0, data: enriched }
}

async function getRankInfo(user) {
  const score = user.pvp_rank_score || 0
  const tier = getTier(score)
  const wins = user.pvp_wins || 0
  const losses = user.pvp_losses || 0
  const total = wins + losses
  const winRate = total > 0 ? Math.round((wins / total) * 100) : 0

  return {
    code: 0,
    data: {
      score,
      tier,
      wins,
      losses,
      total,
      winRate,
      streak: user.pvp_current_streak || 0,
      pendingBattles: await countPending(user._id)
    }
  }
}

async function countPending(uid) {
  const { total } = await db.collection('pvp_battles')
    .where(_.or([
      { status: 'created', opponent_id: uid },
      { status: 'ongoing', challenger_id: uid },
      { status: 'ongoing', opponent_id: uid }
    ]))
    .count()
  return total
}

async function getTrend(user, event) {
  const { days = 14 } = event
  const start = new Date()
  start.setDate(start.getDate() - (days - 1))
  start.setHours(0, 0, 0, 0)

  const { data } = await db.collection('pvp_records')
    .where(_.or([
      { settled_at: _.gte(start), winner_id: user._id },
      { settled_at: _.gte(start), loser_id: user._id }
    ]))
    .orderBy('settled_at', 'asc')
    .get()
    .catch(() => ({ data: [] }))

  // 按日期聚合
  const byDate = {}
  data.forEach(r => {
    const d = formatDate(r.settled_at)
    if (!byDate[d]) byDate[d] = { date: d, win: 0, lose: 0 }
    if (r.winner_id === user._id) byDate[d].win += 1
    else byDate[d].lose += 1
  })

  const trend = Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date))
  return { code: 0, data: trend }
}

// ========== 通知 ==========

function sendNotificationAsync(scene, userId, data) {
  if (!userId) return
  try {
    cloud.callFunction({
      name: 'notification',
      data: {
        action: 'sendSubscribeMessage',
        scene,
        userId,
        data
      }
    }).catch(err => console.error('[pvp sendNotification] error:', err))
  } catch (err) {
    console.error('[pvp sendNotification] error:', err)
  }
}

function formatTime(date) {
  if (!date) return ''
  const d = date instanceof Date ? date : new Date(date)
  if (isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function formatDate(date) {
  const d = date instanceof Date ? date : new Date(date)
  if (isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
