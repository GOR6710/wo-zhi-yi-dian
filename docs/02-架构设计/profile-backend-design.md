# 个人中心页面后端设计方案

## 一、页面按钮/选项 与 后端需求对照

| 按钮/选项 | 当前后端状态 | 需要后端 | 说明 |
|----------|------------|---------|------|
| 顶部信息（昵称、企业、角色、ID） | ✅ 已有 `auth.getUserInfo` | — | 登录时缓存，刷新时调用 |
| **总积分** | ✅ 已有 `points.getBalance` | — | 调用 points 云函数 |
| **成就数** | ✅ 已有 `achievements.listMine` | — | 取返回数组的 length |
| **发布任务** | ⚠️ 缺失 | 需要新增 | 需统计当前用户发布的任务数量 |
| 积分记录 | ✅ 已有 `points.listTransactions` | 前端未调用 | 后端已就绪，前端需要跳转页面 |
| 我发布的任务 | ✅ 已有 `tasks.listMine` | 前端未调用 | 后端已就绪，前端需要跳转页面 |
| 我认领的任务 | ✅ 已有 `tasks.listClaimed` | 前端未调用 | 后端已就绪，前端需要跳转页面 |
| 认证管理 | ✅ 已有 `tasks.listPending` | 前端跳转不完整 | 后端已就绪 |
| 编辑资料 | ✅ 已有 `auth.setUserProfile` | — | 更新昵称和头像 |
| 切换角色 | ✅ 已有 `auth.updateRole` | — | leader ↔ employee |
| 帮助与反馈 | — | 纯前端 | 不需要后端 |
| 退出登录 | — | 纯前端 | 清缓存即可 |

## 二、结论

**80% 的后端已经写好了**，只有一个新接口需要新增：

> **在 `auth` 云函数中新增 `getStats` action** — 返回个人中心统计概览（发布任务数、认领任务数、待认证数、成就数）

这样 `profile.js` 可以**一次请求拿到所有统计**，而不是分别调 4 个云函数。

## 三、新增后端：`auth.getStats`

在 `backend/cloudfunctions/auth/index.js` 的 switch-case 和 action 函数列表中新增：

```javascript
// 在 switch-case 中添加：
case 'getStats':
  return await getUserStats(OPENID)
```

```javascript
/**
 * 获取用户统计概览（个人中心卡片数据）
 */
async function getUserStats(openid) {
  const { data: users } = await db.collection('users').where({ openid }).get()
  if (users.length === 0) {
    return { code: -1, message: '用户不存在' }
  }
  const user = users[0]

  // 并行查询 4 个统计
  const [
    { total: publishedTotal },
    { total: claimedTotal },
    { total: pendingTotal },
    { total: achievementTotal }
  ] = await Promise.all([
    db.collection('tasks').where({ publisher_id: user._id }).count(),
    db.collection('tasks').where({ claimer_id: user._id }).count(),
    db.collection('tasks').where({ publisher_id: user._id, status: 'pending' }).count(),
    db.collection('achievements').where({ user_id: user._id }).count()
  ])

  return {
    code: 0,
    data: {
      points: user.points || 0,
      publishedCount: publishedTotal,
      claimedCount: claimedTotal,
      pendingCount: pendingTotal,
      achievementCount: achievementTotal
    }
  }
}
```

## 四、前端调用方式

在 `services/api.js` 中新增一行：

```javascript
const authApi = {
  // ... 已有
  getStats: () => call('auth', { action: 'getStats' })
}
```

在 `profile.js` 中替换现有的 `loadStats`：

```javascript
async loadStats() {
  try {
    const stats = await authApi.getStats()
    this.setData({
      'user.points': stats.points,
      publishedCount: stats.publishedCount,
      claimedCount: stats.claimedCount,
      achievementCount: stats.achievementCount,
      pendingCount: stats.pendingCount,
      statsLoadedAt: Date.now()
    })
  } catch (err) {
    console.error('[loadStats] error:', err)
  }
}
```

> ⚠️ `data` 中需要先增加 `publishedCount: 0` 和 `claimedCount: 0`

## 五、剩余按钮的后端调用

| 按钮 | 后端调用 | 建议前端操作 |
|------|----------|-------------|
| 积分记录 | `pointApi.listTransactions()` | 新建 `pages/points-history/points-history` 页面展示 |
| 我发布的任务 | `taskApi.listMine()` | 新建 `pages/my-tasks/my-tasks` 页面展示 |
| 我认领的任务 | `taskApi.listClaimed()` | 新建 `pages/claimed-tasks/claimed-tasks` 页面展示 |
| 认证管理 | `taskApi.listPending()` | 跳转到 `task-certify` 页面 |

## 六、部署步骤

1. 修改 `backend/cloudfunctions/auth/index.js`（添加 `getStats`）
2. 修改 `frontend/services/api.js`（添加 `getStats` 调用）
3. 修改 `frontend/pages/profile/profile.js`（替换 `loadStats`）
4. 重新部署 `auth` 云函数：`tcb fn deploy auth --force`
5. 微信开发者工具重新编译
