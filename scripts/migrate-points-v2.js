/**
 * migrate-points-v2.js — 积分体系 v2.0 一次性迁移脚本（P0.3）
 *
 * 作用（幂等，可重跑）：
 *   1. users.points（全局旧值）→ users.pointsByOrg[当前orgId]
 *   2. 初始化 users.zhiScore = 100（文档初始值）
 *   3. 初始化 users.zhiScoreMeta = { consecutiveZeroWeeks:0, lastUpdate:null, weekDim:{} }
 *   4. 按 50 级公式重算 users.level / users.title（基于现有 total_exp）
 *
 * 安全：
 *   - 默认 --dry-run（只统计、不写库）。加 --apply 才真正写。
 *   - 已有 pointsByOrg / zhiScore 的用户跳过，不会覆盖。
 *
 * 运行：
 *   npm i @cloudbase/node-sdk   # 首次
 *   export CLOUDBASE_ENV=cloud1-d9g1vi6iq988ea801
 *   export TENCENT_SECRET_ID=xxx
 *   export TENCENT_SECRET_KEY=xxx
 *   node scripts/migrate-points-v2.js --dry-run
 *   node scripts/migrate-points-v2.js --apply
 */
const path = require('path')

// 复用主本 growth-rules（保证与云函数口径一致）
const growth = require('../backend/cloudfunctions/tasks/growth-rules')

// 延迟 require，便于在未装 SDK 时仍能 --help
let cloudbase
try {
  cloudbase = require('@cloudbase/node-sdk')
} catch (e) {
  console.error('[migrate] 未找到 @cloudbase/node-sdk，请先 npm i @cloudbase/node-sdk')
  process.exit(1)
}

const ENV = process.env.CLOUDBASE_ENV || 'cloud1-d9g1vi6iq988ea801'
const APPLY = process.argv.includes('--apply')
const DRY = !APPLY

async function main() {
  if (!process.env.TENCENT_SECRET_ID || !process.env.TENCENT_SECRET_KEY) {
    console.error('[migrate] 缺少 TENCENT_SECRET_ID / TENCENT_SECRET_KEY 环境变量')
    process.exit(1)
  }
  const app = cloudbase.init({
    env: ENV,
    secretId: process.env.TENCENT_SECRET_ID,
    secretKey: process.env.TENCENT_SECRET_KEY,
  })
  const db = app.database()

  console.log(`[migrate] 环境=${ENV} 模式=${DRY ? 'DRY-RUN(不写库)' : 'APPLY(写库)'} 开始...`)

  let skip = 0
  let processed = 0
  let migrated = 0
  let levelFixed = 0
  let errCount = 0
  const BATCH = 100

  while (true) {
    const res = await db.collection('users').skip(skip).limit(BATCH).get()
    const users = res.data || []
    if (users.length === 0) break

    for (const u of users) {
      processed++
      const updates = {}
      let needWrite = false

      // 1. points → pointsByOrg（仅当 pointsByOrg 不存在时）
      if (!u.pointsByOrg) {
        const orgId = u.orgId || u.currentOrgId || 'default'
        const balance = Number(u.points) || 0
        updates.pointsByOrg = {
          [orgId]: {
            balance,
            history: balance > 0 ? [{ amount: balance, earnedAt: u._createTime || null, expiresAt: null, spent: 0, migrated: true }] : [],
          },
        }
        migrated++
        needWrite = true
      }

      // 2. zhiScore 初始化
      if (u.zhiScore === undefined || u.zhiScore === null) {
        updates.zhiScore = growth.ZHI_SCORE_INITIAL
        updates.zhiScoreMeta = { consecutiveZeroWeeks: 0, lastUpdate: null, weekDim: {} }
        needWrite = true
      }

      // 3. level / title 按 50 级公式重算（始终对齐，幂等）
      const totalExp = Number(u.total_exp) || 0
      const info = growth.getUserLevelInfo(totalExp)
      if (u.level !== info.level || u.title !== info.title) {
        updates.level = info.level
        updates.title = info.title
        levelFixed++
        needWrite = true
      }

      if (needWrite) {
        if (APPLY) {
          try {
            await db.collection('users').doc(u._id).update({ data: updates })
          } catch (e) {
            errCount++
            console.error(`[migrate] 写失败 ${u._id}: ${e.message}`)
          }
        }
      }
    }

    skip += users.length
    if (users.length < BATCH) break
  }

  console.log('[migrate] 汇总:')
  console.log(`  扫描用户:   ${processed}`)
  console.log(`  迁移积分:   ${migrated}`)
  console.log(`  重算等级:   ${levelFixed}`)
  console.log(`  写库错误:   ${errCount}`)
  console.log(DRY ? '[migrate] DRY-RUN 完成，未改动数据。确认无误后加 --apply 执行。'
                 : '[migrate] APPLY 完成。')
}

main().catch(e => { console.error('[migrate] 致命错误:', e); process.exit(1) })
