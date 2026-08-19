/**
 * sync-growth-rules.js
 * 把 tasks/growth-rules.js（主本）同步到其余 4 个云函数副本，保证 5 份完全一致。
 *
 * 用法：node scripts/sync-growth-rules.js
 * 依赖：node fs（无需第三方包）
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', 'backend', 'cloudfunctions')
const TARGETS = ['exp', 'achievements', 'notes', 'zhiScore']
const SRC = path.join(ROOT, 'tasks', 'growth-rules.js')

if (!fs.existsSync(SRC)) {
  console.error('[sync-growth-rules] 主本不存在:', SRC)
  process.exit(1)
}

const content = fs.readFileSync(SRC, 'utf8')

let ok = 0
for (const t of TARGETS) {
  const dest = path.join(ROOT, t, 'growth-rules.js')
  if (!fs.existsSync(path.dirname(dest))) {
    console.warn('[sync-growth-rules] 跳过（目录不存在）:', t)
    continue
  }
  fs.writeFileSync(dest, content, 'utf8')
  ok++
}

console.log(`[sync-growth-rules] 已同步 ${ok} 份副本（${TARGETS.join(', ')}）`)
