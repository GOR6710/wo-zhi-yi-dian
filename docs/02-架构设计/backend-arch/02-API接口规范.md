# 我值一点 — API 接口规范

> 版本：v0.1 | 基于现有云函数 action 梳理，统一前后端契约

---

## 一、调用规范

### 1.1 前端统一请求封装

```javascript
// utils/cloudRequest.js（前端封装，Mock/真实自动切换）
const app = getApp()

function cloudRequest({ name, action, data = {} }) {
  // Mock 模式：走本地 Mock
  if (app.globalData.mockMode) {
    return mockDispatch(name, action, data)
  }

  // 真实模式：调云函数
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name,
      data: { action, ...data }
    }).then(res => {
      const result = res.result || {}
      if (result.code === 0) {
        resolve(result.data)
      } else {
        reject(new Error(result.message || '服务异常'))
      }
    }).catch(reject)
  })
}

module.exports = { cloudRequest }
```

### 1.2 返回格式统一

```javascript
// 成功
{ code: 0, message: '操作说明', data: { ... } }

// 失败
{ code: -1, message: '错误描述', data: null }
```

**错误码规范：**
- `0`：成功
- `-1`：业务错误（参数校验失败、权限不足等）
- （未来）`401`：未登录
- （未来）`500`：服务器内部错误

---

## 二、接口清单

### 2.1 认证相关（`auth` 云函数）

| action | 需要登录 | 说明 | 参数 |
|--------|----------|------|------|
| `login` | ❌ | 微信登录，自动注册 | — |
| `getUserInfo` | ✅ | 获取当前用户信息 | — |
| `updateRole` | ✅ | 修改角色（手动配置） | `{ role: 'leader' }` |
| `setUserProfile` | ✅ | 设置昵称和头像 | `{ nickname, avatar }` |

**login 返回示例：**
```json
{
  "code": 0,
  "message": "登录成功",
  "data": {
    "userId": "xxx",
    "openid": "xxx",
    "nickname": "张三",
    "avatar": "https://...",
    "role": "employee",
    "orgId": "org_demo_001",
    "orgName": "我值一点（演示企业）",
    "points": 0,
    "isNewUser": false
  }
}
```

---

### 2.2 任务相关（`tasks` 云函数）

| action | 角色限制 | 说明 | 参数 |
|--------|----------|------|------|
| `create` | leader | 发布任务 | `{ title, description, starLevel, deadline, pointsReward }` |
| `listOpen` | 全部 | 开放认领任务列表 | `{ page, pageSize }` |
| `listMine` | leader | 我发布的任务 | — |
| `listClaimed` | employee | 我认领的任务 | — |
| `getDetail` | 全部 | 任务详情（含提交和成就） | `{ taskId }` |
| `claim` | employee | 认领任务 | `{ taskId }` |
| `unclaim` | employee | 取消认领 | `{ taskId }` |
| `submit` | employee | 提交完成凭证 | `{ taskId, content, images }` |
| `listPending` | leader | 待认证任务列表 | — |

**任务状态枚举：**
```
open → in_progress → pending → completed
```

**create 参数校验：**
| 参数 | 规则 |
|--------|------|
| `title` | 非空，最长 50 字 |
| `description` | 非空 |
| `starLevel` | 整数 1~5 |
| `deadline` | 可选，ISO 日期字符串 |
| `pointsReward` | 正整数 |

---

### 2.3 成就相关（`achievements` 云函数）

| action | 角色限制 | 说明 | 参数 |
|--------|----------|------|------|
| `certify` | leader | 认证任务（评分） | `{ taskId, score, comment }` |
| `listMine` | 全部 | 我的成就列表 | `{ page, pageSize }` |
| `getDetail` | 全部 | 成就详情 | `{ achievementId }` |

**certify 说明：**
- `score`：1~5 整数，管理者对任务完成质量的评分
- `comment`：必填，评语
- 执行后自动：创建成就记录 + 更新任务状态 + 创建积分流水 + 更新用户积分

---

### 2.4 积分相关（`points` 云函数）

| action | 角色限制 | 说明 | 参数 |
|--------|----------|------|------|
| `getBalance` | 全部 | 获取当前积分余额 | — |
| `listTransactions` | 全部 | 积分流水记录 | `{ page, pageSize }` |

**listTransactions 返回示例：**
```json
{
  "code": 0,
  "data": {
    "currentBalance": 150,
    "transactions": [
      {
        "id": "xxx",
        "taskId": "task_xxx",
        "taskTitle": "整理会议室",
        "amount": 50,
        "type": "earn",
        "description": "完成任务「整理会议室」获得积分",
        "createdAt": "2026-06-27T08:00:00.000Z"
      }
    ]
  }
}
```

---

## 三、Mock 层实现规范

### 3.1 Mock 数据文件结构

```
frontend/utils/mock/
├── auth.js          # 模拟登录、用户信息
├── tasks.js         # 模拟任务列表、详情
├── achievements.js  # 模拟成就列表
└── points.js        # 模拟积分余额和流水
```

### 3.2 Mock 函数路由

```javascript
// utils/mock/index.js
function mockDispatch(fnName, action, params) {
  const delay = getApp().globalData.mockDelay || 50
  return new Promise((resolve) => {
    setTimeout(() => {
      const handler = mockRoutes[fnName]?.[action]
      if (handler) {
        resolve(handler(params))
      } else {
        resolve({ code: -1, message: `Mock 未实现: ${fnName}.${action}` })
      }
    }, delay)
  })
}
```

> **Mock 数据需与真实后端返回格式完全一致**，确保切换时前端无需任何改动。

---

## 四、后续扩展接口（v0.2+）

| 云函数 | action | 说明 |
|--------|--------|------|
| `tasks` | `cancel` | 发布者取消任务 |
| `tasks` | `listByStatus` | 按状态筛选任务 |
| `achievements` | `getOrganizationStats` | 企业维度成就统计 |
| `points` | `spend` | 积分消费（兑换奖励） |
| `notification` | `subscribe` | 订阅消息通知 |
| `upload` | — | 图片上传到云存储 |

---
