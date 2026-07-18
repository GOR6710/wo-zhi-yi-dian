// 本地直连腾讯云开发数据库的管理脚本
// 用法: node db.js <命令> [参数...]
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

const pretty = (v) => JSON.stringify(v, null, 2)

async function main() {
  switch (cmd) {
    // 统计集合文档数: count <collection> [whereJSON]
    case 'count': {
      const [col, where] = args
      const res = await db.collection(col).where(where ? JSON.parse(where) : {}).count()
      console.log(`${col}: ${res.total} 条`)
      break
    }

    // 查询: query <collection> [whereJSON] [limit] [orderByJSON]
    // 例: node db.js query users '{"role":"admin"}' 10 '{"created_at":-1}'
    case 'query': {
      const [col, where, limit, orderBy] = args
      let q = db.collection(col).where(where ? JSON.parse(where) : {})
      if (orderBy) {
        const ob = JSON.parse(orderBy)
        for (const [field, dir] of Object.entries(ob)) {
          q = q.orderBy(field, dir === -1 || dir === 'desc' ? 'desc' : 'asc')
        }
      }
      q = q.limit(limit ? parseInt(limit) : 20)
      const res = await q.get()
      console.log(pretty(res.data))
      console.log(`共 ${res.data.length} 条`)
      break
    }

    // 按 ID 取单条: get <collection> <docId>
    case 'get': {
      const [col, id] = args
      const res = await db.collection(col).doc(id).get()
      console.log(pretty(res.data))
      break
    }

    // 新增: add <collection> <dataJSON>
    case 'add': {
      const [col, data] = args
      const res = await db.collection(col).add(JSON.parse(data))
      console.log('已插入, _id =', res.id)
      break
    }

    // 按 ID 更新: update <collection> <docId> <dataJSON>
    case 'update': {
      const [col, id, data] = args
      const res = await db.collection(col).doc(id).update(JSON.parse(data))
      console.log(`已更新 ${res.updated} 条`)
      break
    }

    // 条件批量更新: update-where <collection> <whereJSON> <dataJSON>
    case 'update-where': {
      const [col, where, data] = args
      const res = await db.collection(col).where(JSON.parse(where)).update(JSON.parse(data))
      console.log(`已更新 ${res.updated} 条`)
      break
    }

    // 按 ID 删除: remove <collection> <docId>
    case 'remove': {
      const [col, id] = args
      const res = await db.collection(col).doc(id).remove()
      console.log(`已删除 ${res.deleted} 条`)
      break
    }

    // 条件批量删除（危险，会先打印条数确认）: remove-where <collection> <whereJSON> --yes
    case 'remove-where': {
      const [col, where, yes] = args
      const w = JSON.parse(where)
      const cnt = await db.collection(col).where(w).count()
      if (yes !== '--yes') {
        console.log(`将删除 ${col} 中 ${cnt.total} 条记录，追加 --yes 确认执行`)
        return
      }
      const res = await db.collection(col).where(w).remove()
      console.log(`已删除 ${res.deleted} 条`)
      break
    }

    default:
      console.log(`用法: node db.js <命令> [参数]

  count <集合> [whereJSON]                   统计文档数
  query <集合> [whereJSON] [limit] [排序JSON] 查询（默认20条）
  get <集合> <docId>                        按ID取单条
  add <集合> <dataJSON>                     新增
  update <集合> <docId> <dataJSON>          按ID更新
  update-where <集合> <whereJSON> <dataJSON> 条件批量更新
  remove <集合> <docId>                     按ID删除
  remove-where <集合> <whereJSON> [--yes]    条件批量删除（需--yes确认）

示例:
  node db.js query users '{"role":"admin"}' 5
  node db.js update tasks abc123 '{"status":"closed"}'`)
  }
}

main().catch(err => {
  console.error('出错:', err.message || err)
  process.exit(1)
})
