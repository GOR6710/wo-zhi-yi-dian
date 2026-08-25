// tools/fix-checkin-tasks.js - 修复「打卡任务被错误落库为 normal」的存量数据
//
// 背景：task-create.js 的 create/resubmit 分支曾不传 taskType/checkinConfig（V2.0 已修复），
// 导致此前创建的打卡任务全部是 task_type='normal' + checkin_config=null。
//
// 用法:
//   node fix-checkin-tasks.js scan                                      只读扫描，列出疑似任务（不落库）
//   node fix-checkin-tasks.js apply --methods=location,photo --required=7 --freq=daily --yes
//                                                                     批量修复（需 --yes 二次确认）
// 参数:
//   --method=photo|location|note   单一打卡方式（默认 photo）
//   --methods=location,photo       组合打卡方式（多选，优先于 --method；每次打卡需同时提供所有方式凭证）
//   --required=N                   总打卡次数要求（默认 7）
//   --freq=daily|weekly|custom     打卡频率（默认 daily）
//
// 识别规则（bug 产物特征）：task_type='normal' 且 checkin_config=null 且标题命中 /打卡|签到/
// 只处理 status 为 open/in_progress 且 approval_status='approved' 的任务，其余打印跳过原因人工处置。

require('dotenv').config({ path: require('path').join(__dirname, '.env') })
const cloud = require('@cloudbase/node-sdk')

const app = cloud.init({
  secretId: process.env.TCB_SECRET_ID,
  secretKey: process.env.TCB_SECRET_KEY,
  env: process.env.TCB_ENV_ID
})
const db = app.database()
const _ = db.command

const [,, cmd, ...args] = process.argv

function parseArgs(list) {
  const opts = { method: 'photo', methods: null, required: 7, freq: 'daily', yes: false }
  for (const a of list) {
    if (a === '--yes') opts.yes = true
    else if (a.startsWith('--method=')) opts.method = a.slice('--method='.length)
    else if (a.startsWith('--methods=')) opts.methods = a.slice('--methods='.length).split(',').map(s => s.trim()).filter(Boolean)
    else if (a.startsWith('--required=')) opts.required = parseInt(a.slice('--required='.length), 10)
    else if (a.startsWith('--freq=')) opts.freq = a.slice('--freq='.length)
  }
  return opts
}

const TITLE_PATTERN = /打卡|签到/
const FIXABLE_STATUS = ['open', 'in_progress']
const VALID_METHODS = ['photo', 'location', 'note']

async function findSuspects() {
  // 标题无法做正则查询，拉全量 normal + checkin_config 缺失的任务在内存过滤（任务量级小）
  const { data } = await db.collection('tasks')
    .where(_.or([
      { task_type: 'normal', checkin_config: _.exists(false) },
      { task_type: 'normal', checkin_config: null }
    ]))
    .limit(1000)
    .get()
  return data.filter(t => TITLE_PATTERN.test(t.title || ''))
}

function resolveMethods(opts) {
  // --methods 优先（组合打卡）；否则 --method 单方式包装成数组
  let methods = opts.methods && opts.methods.length > 0 ? opts.methods : [opts.method]
  methods = methods.filter(m => VALID_METHODS.includes(m))
  return methods.length > 0 ? [...new Set(methods)] : null
}

function buildCheckinConfig(opts, methods) {
  return {
    frequency: opts.freq,
    checkinMethod: methods[0], // 兼容字段：首个方式
    checkinMethods: methods,
    customFrequency: 1,
    remindTime: '09:00',
    requiredCheckins: opts.required
  }
}

async function main() {
  if (cmd === 'scan') {
    const suspects = await findSuspects()
    if (suspects.length === 0) {
      console.log('未发现疑似「伪 normal」打卡任务')
      return
    }
    console.log(`发现 ${suspects.length} 个疑似打卡任务（normal + 无打卡配置 + 标题命中 /打卡|签到/）：\n`)
    for (const t of suspects) {
      const fixable = FIXABLE_STATUS.includes(t.status) && t.approval_status === 'approved'
      console.log(`${fixable ? '✅ 可修复' : '⏭️  需人工'}  ${t._id}`)
      console.log(`   标题: ${t.title}`)
      console.log(`   状态: ${t.status} / 审批: ${t.approval_status} / 创建: ${t.created_at}`)
      if (!fixable) {
        const reasons = []
        if (!FIXABLE_STATUS.includes(t.status)) reasons.push(`任务状态 ${t.status} 不在 ${FIXABLE_STATUS.join('/')} 内`)
        if (t.approval_status !== 'approved') reasons.push(`审批状态 ${t.approval_status}`)
        console.log(`   跳过原因: ${reasons.join('；')}`)
      }
      console.log('')
    }
    console.log('确认无误后执行: node fix-checkin-tasks.js apply --method=photo --required=7 --freq=daily --yes')
    return
  }

  if (cmd === 'apply') {
    const opts = parseArgs(args)
    const methods = resolveMethods(opts)
    if (!methods) {
      console.error(`非法打卡方式: ${opts.methods ? opts.methods.join(',') : opts.method}（可选 photo/location/note）`)
      process.exit(1)
    }
    if (!['daily', 'weekly', 'custom'].includes(opts.freq)) {
      console.error(`非法 --freq: ${opts.freq}（可选 daily/weekly/custom）`)
      process.exit(1)
    }
    if (!(opts.required >= 1 && opts.required <= 365)) {
      console.error(`非法 --required: ${opts.required}（1-365）`)
      process.exit(1)
    }

    const suspects = (await findSuspects())
      .filter(t => FIXABLE_STATUS.includes(t.status) && t.approval_status === 'approved')

    if (suspects.length === 0) {
      console.log('没有可修复的任务（先运行 scan 查看详情）')
      return
    }

    console.log(`将修复 ${suspects.length} 个任务：`)
    suspects.forEach(t => console.log(`  - ${t._id}  ${t.title}`))
    console.log(`\n统一写入配置: task_type='checkin', checkin_config=${JSON.stringify(buildCheckinConfig(opts, methods))}`)

    if (!opts.yes) {
      console.log('\n未加 --yes，本次为预演（不落库）。确认后追加 --yes 执行。')
      return
    }

    let ok = 0
    let fail = 0
    for (const t of suspects) {
      try {
        await db.collection('tasks').doc(t._id).update({
          task_type: 'checkin',
          // 必须整体替换：存量文档 checkin_config 为 null，
          // 直接传对象会被 SDK 展开成 checkin_config.checkinMethod 点路径更新，
          // Mongo 无法在 null 上创建子字段（Cannot create field in element {checkin_config: null}）
          checkin_config: _.set(buildCheckinConfig(opts, methods)),
          updated_at: db.serverDate()
        })
        console.log(`✅ ${t._id}  ${t.title}`)
        ok++
      } catch (err) {
        console.error(`❌ ${t._id}  ${t.title} —— ${err.message || err}`)
        fail++
      }
    }
    console.log(`\n完成: ${ok} 修复, ${fail} 失败`)
    return
  }

  console.log(`用法:
  node fix-checkin-tasks.js scan                                        只读扫描疑似任务
  node fix-checkin-tasks.js apply [--method=photo | --methods=location,photo] [--required=7] [--freq=daily] [--yes]`)
}

main().catch(err => {
  console.error('出错:', err.message || err)
  process.exit(1)
})
