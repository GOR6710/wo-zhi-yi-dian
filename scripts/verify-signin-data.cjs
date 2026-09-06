// 用真实后端返回数据，离线验证 signin.js 的 buildHistoryCalendar 逻辑
const fs = require('fs')
const path = require('path')

// —— 真实后端返回的 calendar（2026-09-03 拉取，25 条，来自 cloud1 exp.getSignInCalendar all:true）——
const realCalendar = [
  '2026-07-14','2026-07-19','2026-07-20','2026-07-21','2026-07-22','2026-07-24',
  '2026-07-27','2026-07-28','2026-07-30','2026-08-01','2026-08-03','2026-08-06',
  '2026-08-11','2026-08-13','2026-08-16','2026-08-17','2026-08-20','2026-08-23',
  '2026-08-24','2026-08-25','2026-08-26','2026-08-28','2026-08-29','2026-08-30',
  '2026-09-03'
].map(d => ({ date: d, signed: true }))

// ===== 复制 signin.js 的 buildHistoryCalendar 逻辑 =====
function buildHistoryCalendar(historyViewYear, historyViewMonth, historyAllRecords) {
  const ym = `${historyViewYear}-${String(historyViewMonth).padStart(2, '0')}`
  const signedSet = new Set()
  for (const r of (historyAllRecords || [])) {
    if (r.date && r.date.startsWith(ym)) {
      signedSet.add(Number(r.date.slice(8)))
    }
  }
  const firstDay = new Date(historyViewYear, historyViewMonth - 1, 1).getDay()
  const daysInMonth = new Date(historyViewYear, historyViewMonth, 0).getDate()
  const now = new Date()
  const isCurrentMonth = now.getFullYear() === historyViewYear && (now.getMonth() + 1) === historyViewMonth
  const todayDay = isCurrentMonth ? now.getDate() : -1
  const cells = []
  for (let i = 0; i < firstDay; i++) cells.push({ key: `pre-${i}`, empty: true, day: '' })
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ key: `d-${d}`, day: d, empty: false, signed: signedSet.has(d), isToday: d === todayDay, isFuture: isCurrentMonth && d > todayDay })
  }
  let signedCount = 0
  for (let d = 1; d <= daysInMonth; d++) if (signedSet.has(d)) signedCount++
  const missEnd = isCurrentMonth ? Math.max(todayDay - 1, 0) : daysInMonth
  let missedCount = 0
  for (let d = 1; d <= missEnd; d++) if (!signedSet.has(d)) missedCount++
  return {
    label: `${historyViewYear}年${historyViewMonth}月`,
    cells, signedCount, daysInMonth, missedCount,
    signedDays: [...signedSet].sort((a, b) => a - b)
  }
}

console.log('===== 前端日历构建逻辑验证（真实数据 25 条）=====\n')
for (const [y, m] of [[2026, 7], [2026, 8], [2026, 9]]) {
  const r = buildHistoryCalendar(y, m, realCalendar)
  console.log(`${r.label}: 已签 ${r.signedCount}/${r.daysInMonth} 天 · 漏签 ${r.missedCount} 天 · 格子 ${r.cells.length}`)
  console.log(`  已签日: ${r.signedDays.join(', ')}`)
  const orange = r.cells.filter(c => c.signed).length
  console.log(`  标橙格子数: ${orange}  ${orange === r.signedCount ? '✅ 一致' : '❌ 不一致'}`)
}

// ===== 关键检查：onLoad 的 loadData / loadHistory 是否共用缓存 =====
console.log('\n===== 检查 services/cloud.js 是否带缓存 =====')
const cloud = fs.readFileSync(path.join(__dirname, '../frontend/utils/cloud.js'), 'utf8')
const hasCache = /cache|getCache|setCache/.test(cloud)
console.log('cloud.js 内部是否有缓存逻辑:', hasCache ? '是' : '否 → 直连云函数，无参数级缓存污染')

// ===== 检查 exp 云函数线上是否支持 all =====
console.log('\n===== 后端 exp.getSignInCalendar all 分支 =====')
const exp = fs.readFileSync(path.join(__dirname, '../backend/cloudfunctions/exp/index.js'), 'utf8')
const m = exp.match(/const fetchAll = !!event\.all/)
console.log('本地代码含 all 分支:', m ? '是' : '否')
