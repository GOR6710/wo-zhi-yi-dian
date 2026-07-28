# 我值一点

> 记录每一次成长，积累每一份成就

成就银行微信小程序 —— 让个人成就在企业内获得认证和积累，形成可追溯的能力档案。

## 项目结构

```
wo-zhi-yi-dian/
├── frontend/                    # 微信小程序前端
│   ├── app.js                   # 小程序入口
│   ├── app.json                 # 全局配置
│   ├── app.wxss                 # 全局样式
│   ├── sitemap.json             # 搜索索引配置
│   ├── pages/                   # 页面
│   │   ├── login/               # 登录页（微信授权 + 角色选择）
│   │   ├── task-square/         # 任务广场（首页，tabbar）
│   │   ├── task-detail/         # 任务详情
│   │   ├── task-create/         # 发布任务（管理者端）
│   │   ├── task-submit/         # 提交完成凭证（员工端）
│   │   ├── task-certify/        # 成就认证与评分（管理者端）
│   │   ├── achievements/        # 我的成就（tabbar）
│   │   ├── profile/             # 个人中心（tabbar）
│   │   ├── ranking/             # 排行榜（V0.0.2）
│   │   └── achievement-detail/  # 成就详情与分享海报（V0.0.2）
│   ├── components/              # 自定义组件
│   │   ├── task-card/           # 任务卡片
│   │   ├── achievement-card/    # 成就卡片
│   │   ├── empty-state/         # 空状态
│   │   └── star-rating/         # 星级评分
│   ├── utils/                   # 工具层
│   │   ├── cloud.js             # 云函数调用封装
│   │   ├── auth.js              # 登录与用户状态管理
│   │   └── format.js            # 日期/状态格式化
│   └── services/
│       └── api.js               # 业务 API 封装
│
├── backend/                     # 腾讯云 CloudBase 后端
│   ├── cloudfunctions/          # 云函数
│   │   ├── init-database/       # 数据库初始化（首次部署运行）
│   │   ├── auth/                # 微信登录与用户体系
│   │   ├── tasks/               # 任务管理（发布/认领/提交/查询/编辑/撤销）
│   │   ├── achievements/        # 成就认证、评分、驳回、分享卡片
│   │   ├── points/              # 积分记录、流水、排行榜
│   │   └── notification/        # 订阅消息发送与截止提醒（V0.0.2）
│   └── database/
│       └── init.js              # 集合与索引定义
│
├── project.config.json          # 微信开发者工具配置
├── cloudbaserc.json             # CloudBase 部署配置
└── .gitignore
```

## 技术架构

| 层级 | 技术选型 | 说明 |
|------|---------|------|
| 前端 | 微信小程序原生 | WXML + WXSS + JS |
| 后端 | 腾讯云 CloudBase | 云函数 + 云数据库 + 云存储 |
| 认证 | 微信登录 | wx.cloud 自动注入 openid |
| 存储 | CloudBase 云存储 | 提交凭证图片存储 |
| 消息 | 微信订阅消息 | 关键节点任务提醒 |

## 0.0.2 版本功能

### 新增能力

1. **任务驳回与重新提交** — 管理者可驳回员工提交并填写原因，员工补充材料后再次提交
2. **多次进度提交历史** — 一个任务支持多次提交，形成完整沟通记录
3. **排行榜** — 积分榜 / 成就榜，支持本周 / 本月 / 总榜
4. **成就分享海报** — 使用 canvas 生成成就卡片，支持保存相册和分享
5. **订阅消息提醒** — 任务被认领、提交、驳回、认证通过及截止前 24 小时自动提醒
6. **任务编辑 / 撤销** — 管理者可编辑未认领任务，可撤销已发布任务

### 0.0.2 前置条件

- 在微信小程序后台申请以下订阅消息模板，并将模板 ID 填入 `frontend/config/notification.js` 与 `cloudbaserc.json` 环境变量：
  - 任务被认领
  - 任务被提交
  - 任务被驳回
  - 任务认证通过
  - 任务即将截止

## 0.0.1 版本功能

### 核心闭环

```
管理者发布任务 → 员工认领任务 → 员工提交凭证 → 管理者评分认证 → 生成成就 + 结算积分
```

### 功能清单

1. **微信登录与用户体系** — 一键授权登录，角色区分（管理者/员工）
2. **任务发布（管理端）** — 创建任务，设置星级/积分/截止时间
3. **任务认领（员工端）** — 浏览任务广场，一键认领
4. **任务进度提交** — 文字说明 + 图片凭证（最多3张）
5. **成就认证与评分** — 1-5分评分 + 评语，通过后自动生成成就
6. **个人成就展示** — 成就列表，按时间倒序
7. **积分记录** — 认证通过后自动入账，余额展示

### 0.0.1 版本不做

- 企业注册流程（手动配置）
- 企业微信 OAuth 登录
- 任务驳回流程
- 多次进度提交
- 积分兑换和消费
- 排行榜 / PVP / 分享海报
- 微信支付 / 订阅消息

## 部署步骤

### 1. CloudBase 环境准备

1. 登录 [CloudBase 控制台](https://console.cloud.tencent.com/tcb)
2. 创建一个云开发环境，记下环境ID
3. 在 `frontend/app.js` 中填入 `cloudEnv` 环境ID
4. 在 `cloudbaserc.json` 中填入 `envId` 环境ID

### 2. 部署云函数

```bash
# 安装 CloudBase CLI
npm install -g @cloudbase/cli

# 登录
tcb login

# 部署所有云函数
tcb fn deploy init-database
tcb fn deploy auth
tcb fn deploy tasks
tcb fn deploy achievements
tcb fn deploy points
# 部署 notification 云函数（V0.0.2 新增）
tcb fn deploy notification
```

### 3. 配置订阅消息模板（V0.0.2 新增）

1. 登录 [微信小程序后台](https://mp.weixin.qq.com)
2. 进入「功能」→「订阅消息」，申请以下模板：
   - 任务被认领
   - 任务被提交
   - 任务被驳回
   - 任务认证通过
   - 任务即将截止
3. 将模板 ID 填入：
   - `frontend/config/notification.js`（前端授权用）
   - `cloudbaserc.json` 中 `notification` 云函数的环境变量（后端发送用）

### 4. 初始化数据库

在 CloudBase 控制台或通过 CLI 运行 `init-database` 云函数，创建所有集合和索引。

### 4. 小程序配置

1. 用微信开发者工具打开项目根目录
2. 在 `project.config.json` 中填入你的小程序 AppID
3. 编译运行

### 5. 配置用户角色

0.0.1 版本没有企业注册流程，首次登录后在个人中心手动切换角色：
- 创始人切换为「管理者」
- 技术合伙人切换为「员工」

## 开发说明

### 云函数调用约定

所有云函数通过 `wx.cloud.callFunction` 调用，参数格式统一为：

```javascript
{
  name: '云函数名',
  data: {
    action: '操作名',
    ...其他参数
  }
}
```

返回格式统一为：

```javascript
{
  code: 0,       // 0 表示成功，-1 表示失败
  message: '',
  data: {}       // 业务数据
}
```

### 数据库集合

| 集合 | 说明 |
|------|------|
| organizations | 企业/组织表 |
| users | 用户表（openid, role, points） |
| tasks | 任务表（状态机驱动） |
| task_submissions | 任务提交记录（支持多次提交，V0.0.2） |
| achievements | 成就记录 |
| point_transactions | 积分流水 |
| notification_records | 订阅消息发送记录（V0.0.2） |

## 版本计划

| 版本 | 功能 |
|------|------|
| 0.0.1 | 核心闭环：发榜→接榜→完成→提交→评分→颁发成就 |
| 0.0.2 | 任务驳回、多次提交、排行榜、成就分享海报、订阅消息 |
| 0.0.3 | PVP对战模式、热力图、养成类游戏风格界面 |
| 0.1.0 | 企业注册流程、企业管理后台 Web 版、微信支付 |

## License

MIT
