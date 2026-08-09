/**
 * seed-developer-demo.js - 开发者端演示数据生成脚本
 *
 * 用途：真实库当前只有 1 个组织 / 11 个用户，开发者端三个 Tab 看不出形态。
 * 本脚本生成 11 家 is_demo 企业 + 员工/任务/exp_logs/page_visits（覆盖最近 7 天），
 * 让柱状图、漏斗、九宫格卡片都有真实可查的数据。
 *
 * 用法（在 backend/tools 目录下）：
 *   node seed-developer-demo.js                       # 生成演示数据（幂等：先清除旧 demo 数据）
 *   node seed-developer-demo.js --account dev Dev@2026 <developer_openid>
 *                                                   # 仅创建开发者登录账号
 *   node seed-developer-demo.js --clean               # 清除全部 demo 数据（--yes 确认）
 *
 * 清除口径：所有 demo 数据带 is_demo:true 标记（page_visits 用 user_id 前缀 demo_）。
 */

require('dotenv').config({ path: require('path').join(__dirname, '.env') })
const cloud = require('@cloudbase/node-sdk')
const { hashPassword } = require('../cloudfunctions/developer/lib/auth')

const app = cloud.init({
  secretId: process.env.TCB_SECRET_ID,
  secretKey: process.env.TCB_SECRET_KEY,
  env: process.env.TCB_ENV_ID
})
const db = app.database()

// ============ 可复现随机数（种子固定，数据形态稳定） ============
let rngSeed = 20260806
function rand () {
  rngSeed = (rngSeed * 1103515245 + 12345) % 2147483648
  return rngSeed / 2147483648
}
const randInt = (min, max) => min + Math.floor(rand() * (max - min + 1))
const pick = (arr) => arr[Math.floor(rand() * arr.length)]

// ============ 演示企业（对照 Demo UI：互联网3/制造业2/商贸/教育/金融/医疗/其他3） ============
// 真实组织「我值一点（演示企业）」算 1 家互联网，故 demo 互联网只放 2 家
const DEMO_ORGS = [
  { name: '华胜科技', industry: 'internet', tier: 'key', contact_name: '刘总监', contact_phone: '13800000001', renewalDays: 45, members: 6, isMine: true },
  { name: '青云科技', industry: 'internet', tier: 'key', contact_name: '张CTO', contact_phone: '13800000002', renewalDays: 22, members: 4 },
  { name: '鼎峰制造', industry: 'mfg', tier: 'core', contact_name: '王经理', contact_phone: '13800000003', renewalDays: 18, members: 8 },
  { name: '丰源农业', industry: 'mfg', tier: 'key', contact_name: '赵场长', contact_phone: '', renewalDays: 30, members: 3 },
  { name: '蓝海贸易', industry: 'trade', tier: 'core', contact_name: '陈总', contact_phone: '13800000005', renewalDays: 62, members: 6 },
  { name: '启明教育', industry: 'edu', tier: 'core', contact_name: '李校长', contact_phone: '13800000006', renewalDays: 120, members: 5 },
  { name: '瑞丰银行', industry: 'fin', tier: 'normal', contact_name: '周行长', contact_phone: '13800000007', renewalDays: 12, members: 3 },
  { name: '康和医疗', industry: 'med', tier: 'normal', contact_name: '吴主任', contact_phone: '13800000008', renewalDays: 90, members: 3 },
  { name: '佳美物流', industry: 'other', tier: 'key', contact_name: '孙经理', contact_phone: '13800000009', renewalDays: 40, members: 4 },
  { name: '华联零售', industry: 'other', tier: 'normal', contact_name: '吴店长', contact_phone: '13800000010', renewalDays: 50, members: 2 },
  { name: '和煦传媒', industry: 'other', tier: 'normal', contact_name: '郑主编', contact_phone: '13800000011', renewalDays: 75, members: 3 }
]

const DEPTS = ['销售部', '市场部', '研发部', '运营部', '客服部']
const SURNAMES = ['王', '李', '张', '刘', '陈', '杨', '赵', '周', '吴', '郑', '孙', '钱']
const GIVEN = ['伟', '芳', '娜', '敏', '静', '磊', '洋', '勇', '艳', '杰', '涛', '雪']

// page_visits 的模块分布权重（让柱状图形态接近 Demo：task 最高，share 最低）
const MODULE_VISIT_WEIGHTS = [
  ['task', 40], ['growth', 22], ['signin', 18], ['achievements', 9],
  ['profile', 12], ['taskCreate', 4], ['other', 3]
]
const MODULE_PAGES = {
  task: ['pages/task-square/task-square', 'pages/task-detail/task-detail', 'pages/task-submit/task-submit'],
  growth: ['pages/growth/growth', 'pages/growth-report/growth-report'],
  signin: ['pages/signin/signin'],
  achievements: ['pages/achievements/achievements'],
  profile: ['pages/profile/profile', 'pages/points-history/points-history'],
  taskCreate: ['pages/task-create/task-create'],
  other: ['pages/pvp-home/pvp-home']
}

function dateStr (d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

async function removeWhere (col, where) {
  const { total } = await db.collection(col).where(where).count()
  if (!total) return 0
  const res = await db.collection(col).where(where).remove()
  return res.removed || 0
}

async function clean () {
  console.log('清除旧 demo 数据...')
  // demo 用户 _id 前缀 demo_user_，其关联数据用 user_id 前缀清理
  const demoId = db.RegExp({ regexp: '^demo_user_' })
  console.log('  users:', await removeWhere('users', { _id: demoId }))
  console.log('  organizations:', await removeWhere('organizations', { is_demo: true }))
  console.log('  tasks:', await removeWhere('tasks', { is_demo: true }))
  console.log('  exp_logs:', await removeWhere('exp_logs', { user_id: demoId }))
  console.log('  page_visits:', await removeWhere('page_visits', { user_id: demoId }))
}

async function createAccount (username, password, openid) {
  username = String(username).trim().toLowerCase()
  const { data: existing } = await db.collection('developer_accounts').where({ username }).limit(1).get()
  const { salt, hash, iterations } = hashPassword(password)
  const data = {
    username,
    password_hash: hash,
    password_salt: salt,
    password_iterations: iterations,
    openid,
    status: 'active',
    failed_attempts: 0,
    locked_until: null,
    must_change_password: false,
    last_login_at: null,
    updated_at: new Date()
  }
  if (existing.length) {
    await db.collection('developer_accounts').doc(existing[0]._id).update({ data })
    console.log(`开发者账号已更新: ${username}（关联 openid: ${openid}）`)
  } else {
    await db.collection('developer_accounts').add(Object.assign({ created_at: new Date() }, data))
    console.log(`开发者账号已创建: ${username}（关联 openid: ${openid}）`)
  }
  console.log('⚠️ 请确认该 openid 对应的 users 记录 role === "developer"，否则登录会被 403 拒绝')
}

async function seed (developerOpenid) {
  await clean()

  const now = new Date()
  const todayZero = new Date(now); todayZero.setHours(0, 0, 0, 0)

  // ---------- 1. 演示企业 + 员工 ----------
  const orgDocs = []
  const userDocs = []

  DEMO_ORGS.forEach((cfg, oi) => {
    const orgId = `demo_org_${String(oi + 1).padStart(2, '0')}`
    const renewalDate = new Date(todayZero.getTime() + cfg.renewalDays * 86400000)
    orgDocs.push({
      _id: orgId,
      name: cfg.name,
      industry: cfg.industry,
      tier: cfg.tier,
      developer_openid: cfg.isMine ? (developerOpenid || 'demo_developer') : '',
      contact_name: cfg.contact_name,
      contact_phone: cfg.contact_phone,
      renewal_date: dateStr(renewalDate),
      member_count: cfg.members,
      status: 'active',
      is_demo: true,
      created_at: new Date(now.getTime() - randInt(60, 180) * 86400000)
    })

    for (let mi = 0; mi < cfg.members; mi++) {
      const uid = `demo_user_${String(oi + 1).padStart(2, '0')}_${String(mi + 1).padStart(2, '0')}`
      // 休眠分布：约 1/4 休眠（3~70 天前活跃），其余近 3 天内活跃
      const isDormant = rand() < 0.25
      const dormantDays = isDormant ? randInt(3, 70) : randInt(0, 2)
      const lastActive = new Date(todayZero.getTime() - dormantDays * 86400000)
      userDocs.push({
        _id: uid,
        openid: `demo_openid_${uid}`,
        nickname: pick(SURNAMES) + pick(GIVEN),
        org_id: orgId,
        org_name: cfg.name,
        role: mi === 0 ? 'admin' : 'employee',
        dept: pick(DEPTS),
        level: randInt(1, 12),
        title: '奋进者',
        points: randInt(0, 2000),
        total_exp: randInt(100, 5000),
        last_active_at: lastActive,
        last_sign_in: dateStr(lastActive),
        last_login_at: lastActive,
        is_demo: true,
        created_at: new Date(now.getTime() - randInt(30, 150) * 86400000)
      })
    }
  })

  for (const o of orgDocs) {
    await db.collection('organizations').add({ data: o }).catch(e => console.error('add org fail:', o.name, e.message))
  }
  console.log(`organizations: +${orgDocs.length}`)

  for (const u of userDocs) {
    await db.collection('users').add({ data: u }).catch(e => console.error('add user fail:', u._id, e.message))
  }
  console.log(`users: +${userDocs.length}`)

  // ---------- 2. 任务（近 30 天，约 70% 完成） ----------
  const taskDocs = []
  for (const u of userDocs) {
    const n = randInt(1, 3)
    for (let i = 0; i < n; i++) {
      const createdDaysAgo = randInt(0, 29)
      const created = new Date(todayZero.getTime() - createdDaysAgo * 86400000)
      const completed = rand() < 0.7
      taskDocs.push({
        org_id: u.org_id,
        title: pick(['客户回访', '周报整理', '产品演示', '数据录入', '方案撰写', '团队分享']),
        category: 'basic',
        status: completed ? 'completed' : 'open',
        approval_status: 'approved',
        publisher_id: u._id,
        publisher_name: u.nickname,
        reward_amount: randInt(10, 200),
        reward_points: randInt(5, 50),
        reward_exp: randInt(10, 100),
        claimer_id: completed || rand() < 0.5 ? pick(userDocs.filter(x => x.org_id === u.org_id))._id : '',
        claimed_at: new Date(created.getTime() + randInt(1, 48) * 3600000),
        created_at: created,
        completed_at: completed ? new Date(created.getTime() + randInt(2, 96) * 3600000) : null,
        is_demo: true
      })
    }
  }
  for (const t of taskDocs) {
    await db.collection('tasks').add({ data: t }).catch(e => console.error('add task fail:', e.message))
  }
  console.log(`tasks: +${taskDocs.length}`)

  // ---------- 3. exp_logs（本月成长值） ----------
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const expDocs = []
  for (const u of userDocs) {
    const n = randInt(1, 6)
    for (let i = 0; i < n; i++) {
      expDocs.push({
        user_id: u._id,
        amount: randInt(10, 120),
        reason: pick(['完成任务', '每日签到', '成就解锁']),
        created_at: new Date(monthStart.getTime() + rand() * (now.getTime() - monthStart.getTime())),
        is_demo: true
      })
    }
  }
  for (const e of expDocs) {
    await db.collection('exp_logs').add({ data: e }).catch(err => console.error('add exp fail:', err.message))
  }
  console.log(`exp_logs: +${expDocs.length}`)

  // ---------- 4. page_visits（最近 7 天，含漏斗形态） ----------
  const visitDocs = []
  const activeUsers = userDocs.filter(u => {
    const last = new Date(u.last_active_at)
    return last.getTime() >= todayZero.getTime() - 7 * 86400000
  })

  for (let d = 6; d >= 0; d--) {
    const day = new Date(todayZero.getTime() - d * 86400000)
    const ds = dateStr(day)
    // 每天约 60%~100% 的活跃用户产生访问（形成 revisit_7d ≥2 天的群体）
    const dayUsers = activeUsers.filter(() => rand() < 0.8)
    for (const u of dayUsers) {
      // 漏斗：task-square(首页) 90% → task-detail 70% → dwell≥10s 50%
      const pages = ['pages/task-square/task-square']
      if (rand() < 0.9) pages.push('pages/task-square/task-square')
      if (rand() < 0.7) pages.push('pages/task-detail/task-detail')

      // 板块访问
      const visitCount = randInt(3, 12)
      for (let i = 0; i < visitCount; i++) {
        // 按权重挑模块
        const totalW = MODULE_VISIT_WEIGHTS.reduce((s, x) => s + x[1], 0)
        let r = rand() * totalW
        let module = 'other'
        for (const [m, w] of MODULE_VISIT_WEIGHTS) {
          r -= w
          if (r <= 0) { module = m; break }
        }
        visitDocs.push({
          user_id: u._id,
          openid: u.openid,
          org_id: u.org_id,
          module,
          page: pick(MODULE_PAGES[module] || MODULE_PAGES.other),
          event: 'view',
          date: ds,
          created_at: new Date(day.getTime() + randInt(8, 22) * 3600000)
        })
      }

      // 首页/详情页的 view + dwell（漏斗口径依赖）
      for (const p of pages) {
        visitDocs.push({
          user_id: u._id, openid: u.openid, org_id: u.org_id,
          module: 'task', page: p, event: 'view', date: ds,
          created_at: new Date(day.getTime() + randInt(8, 22) * 3600000)
        })
        if (p === 'pages/task-detail/task-detail' && rand() < 0.7) {
          visitDocs.push({
            user_id: u._id, openid: u.openid, org_id: u.org_id,
            module: 'task', page: p, event: 'dwell',
            dwell_ms: rand() < 0.75 ? randInt(10000, 60000) : randInt(1000, 9000),
            date: ds,
            created_at: new Date(day.getTime() + randInt(8, 22) * 3600000)
          })
        }
      }
    }
  }

  console.log(`page_visits: 待写入 ${visitDocs.length} 条（批量中，约需 ${Math.ceil(visitDocs.length / 50)} 轮）...`)
  let savedVisits = 0
  for (const v of visitDocs) {
    await db.collection('page_visits').add({ data: v }).catch(err => console.error('add visit fail:', err.message))
    if (++savedVisits % 200 === 0) console.log(`  已写入 ${savedVisits}/${visitDocs.length}`)
  }
  console.log(`page_visits: +${savedVisits}`)

  console.log('\n✅ 演示数据生成完成：')
  console.log(`   企业 ${orgDocs.length} 家（is_demo:true），员工 ${userDocs.length} 人`)
  console.log(`   任务 ${taskDocs.length} 条，exp_logs ${expDocs.length} 条，page_visits ${savedVisits} 条`)
  console.log('   清除方式：node seed-developer-demo.js --clean --yes')
}

async function main () {
  const args = process.argv.slice(2)

  if (args[0] === '--clean') {
    if (args[1] !== '--yes') {
      console.log('将删除全部 demo 数据（is_demo:true / demo_user_ 前缀），追加 --yes 确认执行')
      return
    }
    await clean()
    console.log('✅ demo 数据已清除')
    return
  }

  if (args[0] === '--account') {
    const [, username, password, openid] = args
    if (!username || !password || !openid) {
      console.log('用法: node seed-developer-demo.js --account <username> <password> <developer_openid>')
      return
    }
    await createAccount(username, password, openid)
    return
  }

  // 默认：生成演示数据。可选传入开发者 openid 让「华胜科技」打上「我的」标签
  const developerOpenid = args[0] || ''
  await seed(developerOpenid)
}

main().catch(err => {
  console.error('出错:', err.message || err)
  process.exit(1)
})
