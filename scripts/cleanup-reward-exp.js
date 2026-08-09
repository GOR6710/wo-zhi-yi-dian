/**
 * cleanup-reward-exp.js — 任务奖励成长值(reward_exp)异常数据清理脚本
 *
 * 背景：
 *   1.0 时期任务创建/重新提交接口对 reward_exp 没有上限校验，曾出现某基础任务
 *   reward_exp=3100 被任务卡片渲染成"+3100 成长值"的误导徽标（实际从未发放到用户余额）。
 *   V1.1 已通过 growth-rules.js 的 sanitizeRewardExp 在写入时封顶 + 默认化，本脚本用于
 *   对存量脏数据做一次性兜底修正，并扫描潜在异常。
 *
 * 规则（与 backend/cloudfunctions/*/growth-rules.js 保持一致）：
 *   - 合法区间：0 ~ REWARD_EXP_CAP(500)
 *   - 越上限：规整为 min(star_level × 20, 500)
 *   - 负数：归零后再按星级给默认值
 *   - 为 0（未设置）：按星级给默认值 star_level × 20（与新建任务逻辑一致）
 *
 * 运行方式（任选其一）：
 *   方式 A（推荐，零凭证）：把本文件内容贴进一个临时云函数，或直接在微信开发者工具
 *           云开发「数据库」面板用「高级操作」执行等价逻辑；也可在 CloudBase 云函数内 require 后调用 main()。
 *   方式 B（本地）：需已配置 CloudBase 私钥环境变量，且本目录 npm i wx-server-sdk：
 *           CLOUDBASE_ENV=cloud1-d9g1vi6iq988ea801 node cleanup-reward-exp.js
 *
 * 注意：本脚本只读 + 受控更新，不会删除任何任务；每次更新都会打印前后值，便于审计。
 */

const cloud = require('wx-server-sdk')
const env = process.env.CLOUDBASE_ENV || 'cloud1-d9g1vi6iq988ea801'
cloud.init({ env })

const db = cloud.database()
const _ = db.command

const REWARD_EXP_CAP = 500
const REWARD_EXP_DEFAULT_MULTIPLIER = 20

function calcDefaultRewardExp(starLevel) {
  const star = Number(starLevel) || 1
  return Math.min(star * REWARD_EXP_DEFAULT_MULTIPLIER, REWARD_EXP_CAP)
}

function normalize(rewardExp, starLevel) {
  let v = Number(rewardExp) || 0
  if (v < 0) v = 0
  if (v > REWARD_EXP_CAP) v = Math.min(calcDefaultRewardExp(starLevel), REWARD_EXP_CAP)
  if (v === 0) v = calcDefaultRewardExp(starLevel)
  return v
}

async function main() {
  console.log(`[cleanup] env=${env} target=reward_exp cap=${REWARD_EXP_CAP}`)

  // 1) 扫描越上限（含负数经规整后也合法，但先捞出原始异常）
  const { data: anomalies } = await db.collection('tasks')
    .where(_.or([
      { reward_exp: _.gt(REWARD_EXP_CAP) },
      { reward_exp: _.lt(0) }
    ]))
    .limit(1000)
    .get()

  console.log(`[cleanup] 发现越界记录 ${anomalies.length} 条`)

  let fixed = 0
  for (const t of anomalies) {
    const before = t.reward_exp
    const after = normalize(before, t.star_level)
    if (before === after) continue
    await db.collection('tasks').doc(t._id).update({
      data: { reward_exp: after, updated_at: db.serverDate() }
    })
    fixed++
    console.log(`[cleanup] 修正 ${t._id} (${t.title || ''}): ${before} -> ${after}`)
  }

  // 2) 扫描 reward_exp 为 0 的任务，按星级补默认值（保持卡片展示与实发一致；可选，默认开启）
  const { data: zeros } = await db.collection('tasks')
    .where({ reward_exp: 0 })
    .limit(1000)
    .get()

  console.log(`[cleanup] reward_exp=0 任务 ${zeros.length} 条，按星级补默认`)
  for (const t of zeros) {
    const after = calcDefaultRewardExp(t.star_level)
    await db.collection('tasks').doc(t._id).update({
      data: { reward_exp: after, updated_at: db.serverDate() }
    })
    console.log(`[cleanup] 补默认 ${t._id} (${t.title || ''}): 0 -> ${after}`)
  }

  console.log(`[cleanup] 完成。越界修正 ${fixed} 条，补默认 ${zeros.length} 条`)
  return { anomalies: anomalies.length, fixed, zeroFilled: zeros.length }
}

// 云函数内调用入口
exports.main = main

// 本地直接运行
if (require.main === module) {
  main()
    .then(r => { console.log('[cleanup] DONE', JSON.stringify(r)); process.exit(0) })
    .catch(e => { console.error('[cleanup] ERROR', e); process.exit(1) })
}
