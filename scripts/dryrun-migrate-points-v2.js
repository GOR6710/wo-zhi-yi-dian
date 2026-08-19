/**
 * dryrun-migrate-points-v2.js — 积分体系 v2.0 迁移「影响面预览」（不写库）
 *
 * 数据来源：2026-08-14 通过 CloudBase MCP readNoSqlDatabaseContent 读取的 users 集合快照（共 12 条）。
 * 计算口径：require 真实的 backend/cloudfunctions/tasks/growth-rules.js（与云函数一致）。
 *
 * 输出：
 *   1) 逐用户「旧 → 新」对比表
 *   2) 影响面汇总
 *   3) 写 scripts/_migrate_updates.json（供确认后用 MCP writeNoSqlDatabaseContent 逐条 apply）
 *
 * 不调用任何数据库，纯本地计算。
 */
const fs = require('fs')
const path = require('path')
const growth = require('../backend/cloudfunctions/tasks/growth-rules')

// ===== 从 MCP 快照提取的 12 条（含迁移相关标量字段）=====
const USERS = [
  { _id: 'ff712f126a449014002bfcc774886dcb', nickname: 'Gordon',        role: 'admin',    orgId: '9c31a5d76a6e0a9d007b5da67de58517', points: 80, total_exp: 182, level: 2,   title: '初心者' },
  { _id: '032ada316a4ba9ec0072647131772624', nickname: '演示主管01',     role: 'leader',   orgId: '928b4f006a43634d001034dc30c105a0', points: 0,                    level: undefined, title: undefined },
  { _id: '99ee22d26a4ba9ec00745fd84fc0661b', nickname: '演示主管02',     role: 'leader',   orgId: '928b4f006a43634d001034dc30c105a0', points: 0,                    level: undefined, title: undefined },
  { _id: '032ada316a4ba9ec0072647770aa30ce', nickname: '演示主管03',     role: 'leader',   orgId: '928b4f006a43634d001034dc30c105a0', points: 0,                    level: undefined, title: undefined },
  { _id: '032ada316a4ba9ec007264fb1d8a622e', nickname: '演示主管04',     role: 'leader',   orgId: '928b4f006a43634d001034dc30c105a0', points: 0,                    level: undefined, title: undefined },
  { _id: '032ada316a5083ea0060c0e32ff13242', nickname: '演示员工01',     role: 'employee', orgId: '928b4f006a43634d001034dc30c105a0', points: 0,                    level: undefined, title: undefined },
  { _id: '786aa83e6a5083ea0060c0e32ff13242', nickname: '演示员工02',     role: 'employee', orgId: '928b4f006a43634d001034dc30c105a0', points: 5,  total_exp: 12,  level: 1,   title: '初心者' },
  { _id: '786aa83e6a5088570061ecdd610f8bba', nickname: '演示员工03',     role: 'employee', orgId: '928b4f006a43634d001034dc30c105a0', points: 0,  total_exp: 0,   level: 1,   title: '初心者' },
  { _id: '9c31a5d76a7056fb0092909911a6c02a', nickname: '',             role: 'employee', orgId: '',                                  points: 5,  total_exp: 12,  level: 1,   title: '初心者', status: 'incomplete' },
  { _id: '6d758f346a705c3c00afa6874890d2c4', nickname: '',             role: 'employee', orgId: '',                                  points: 0,  total_exp: 0,   level: 1,   title: '初心者', status: 'incomplete' },
  { _id: '53d569bd6a709fb901111f6419ae3948', nickname: 'GJ',            role: 'employee', orgId: '9c31a5d76a6e0a9d007b5da67de58517', points: 25, total_exp: 62,  level: 1,   title: '初心者' },
  { _id: 'developer_admin',                  nickname: '平台管理员',   role: 'developer', orgId: '',                                  points: 0,  total_exp: 0,   level: 1,   title: undefined },
]

// ===== 计算 =====
const updates = []
const rows = []
let changes = 0
let pointsMigrated = 0
let skippedNoOrg = 0

for (const u of USERS) {
  const totalExp = Number(u.total_exp) || 0
  const info = growth.getUserLevelInfo(totalExp)
  const update = {}

  // 1) points → pointsByOrg（仅当 orgId 非空；空 org 不建虚拟企业）
  if (u.orgId) {
    const balance = Number(u.points) || 0
    update.pointsByOrg = {
      [u.orgId]: {
        balance,
        history: balance > 0
          ? [{ amount: balance, earnedAt: null, expiresAt: null, spent: 0, migrated: true }]
          : [],
      },
    }
    pointsMigrated += balance
  } else {
    skippedNoOrg++
  }

  // 2) 值分初始化
  update.zhiScore = growth.ZHI_SCORE_INITIAL
  update.zhiScoreMeta = { consecutiveZeroWeeks: 0, lastUpdate: null, weekDim: {} }

  // 3) 等级 / 头衔按 50 级公式重算
  update.level = info.level
  update.title = info.title

  const changed =
    JSON.stringify(u.pointsByOrg) === undefined || // always new field
    u.level !== info.level ||
    u.title !== info.title ||
    !u.zhiScore
  if (changed) changes++

  updates.push({ _id: u._id, update })
  rows.push({
    nickname: u.nickname || '(空)',
    role: u.role,
    org: u.orgId ? '有' : '无',
    oldPoints: u.points,
    newPointsByOrg: u.orgId ? `${u.orgId.slice(0, 8)}…:${u.points}` : '—(跳过)',
    oldLevel: u.level ?? '—',
    newLevel: info.level,
    oldTitle: u.title ?? '—',
    newTitle: info.title,
    totalExp,
  })
}

// ===== 打印对比表 =====
console.log('\n========== 积分体系 v2.0 迁移 · 影响面预览（DRY-RUN，未写库）==========\n')
console.log('用户'.padEnd(12), '角色'.padEnd(10), '企业'.padEnd(4), '旧积分'.padEnd(7), '新积分(pointsByOrg)'.padEnd(22), '旧Lv'.padEnd(6), '新Lv'.padEnd(6), '旧头衔'.padEnd(8), '新头衔')
console.log('-'.repeat(110))
for (const r of rows) {
  console.log(
    String(r.nickname).padEnd(12),
    String(r.role).padEnd(10),
    String(r.org).padEnd(4),
    String(r.oldPoints).padEnd(7),
    String(r.newPointsByOrg).padEnd(22),
    String(r.oldLevel).padEnd(6),
    String(r.newLevel).padEnd(6),
    String(r.oldTitle).padEnd(8),
    String(r.newTitle)
  )
}

console.log('\n========== 汇总 ==========')
console.log(`  用户总数:        ${USERS.length}`)
console.log(`  将变更的用户:    ${changes} (全部，因新增 值分/pointsByOrg 字段)`)
console.log(`  积分迁移总额:    ${pointsMigrated} (并入对应企业 pointsByOrg)`)
console.log(`  跳过(无企业):    ${skippedNoOrg} (developer_admin + 2 条 incomplete，不建虚拟企业)`)
console.log(`  值分初始值:      全员 = ${growth.ZHI_SCORE_INITIAL} (萌芽)`)

fs.writeFileSync(path.join(__dirname, '_migrate_updates.json'), JSON.stringify(updates, null, 2))
console.log('\n✅ 已写出 scripts/_migrate_updates.json（供确认后用 MCP 逐条 apply）')
