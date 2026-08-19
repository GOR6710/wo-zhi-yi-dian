# 开发者后台系统设计文档

## 1. 项目概述

### 1.1 背景
为了更好地管理和监控"我值一点"小程序的运营情况，需要开发一个专门的开发者后台系统。该后台将提供全面的数据可视化、用户管理、系统配置等功能，帮助运营人员和开发团队高效地管理平台。

### 1.2 目标用户
- 系统管理员
- 运营人员
- 开发人员
- 数据分析人员

### 1.3 核心价值
- 实时监控平台运营数据
- 可视化展示关键指标
- 提供便捷的用户管理功能
- 支持系统配置和权限管理
- 辅助决策制定

## 2. 系统架构设计

### 2.1 整体架构
```
┌─────────────────────────────────────────────────────────────────────┐
│                     开发者后台 (Admin Dashboard)                    │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │                     前端应用 (React/Vue3)                      │
│  │  ┌──────────────────────────────────────────────────────────┐  │
│  │  │  数据可视化模块 │ 用户管理模块 │ 系统配置模块 │ 权限管理模块 │  │
│  │  └──────────────────────────────────────────────────────────┘  │
│  │                          API 层                               │
│  └──────────────────────────────────────────────────────────────┘  │
│                           ↓ (HTTP/HTTPS)                            │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │                  腾讯云开发 (CloudBase)                        │
│  │  ┌──────────────────────────────────────────────────────────┐  │
│  │  │  云函数 (Cloud Functions)  │  数据库 (Cloud Database)     │  │
│  │  └──────────────────────────────────────────────────────────┘  │
│  └──────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
```

### 2.2 技术栈

#### 前端技术栈
- **框架**: React 18 或 Vue 3
- **UI组件库**: Ant Design 或 Element Plus
- **图表库**: ECharts 或 AntV G2
- **状态管理**: Redux Toolkit 或 Pinia
- **HTTP客户端**: Axios
- **构建工具**: Vite
- **样式**: Tailwind CSS 或 CSS Modules

#### 后端技术栈
- **运行环境**: Node.js (腾讯云开发)
- **数据库**: 云开发数据库 (MongoDB 兼容)
- **身份验证**: 微信小程序登录 + 自定义登录
- **云存储**: 云开发存储

## 3. 功能模块设计

### 3.1 数据可视化模块

#### 3.1.1 首页仪表盘
- **用户增长趋势**: 折线图展示每日/每周/每月新增用户数
- **活跃用户统计**: 饼图展示日活跃、周活跃、月活跃用户比例
- **任务完成情况**: 柱状图展示各任务状态分布
- **积分消耗分析**: 饼图展示积分消耗渠道分布
- **企业入驻情况**: 折线图展示企业注册趋势
- **关键指标卡片**:
  - 总用户数
  - 总企业数
  - 总任务数
  - 总积分发放量
  - 今日活跃用户数
  - 今日新增用户数

#### 3.1.2 用户数据分析
- **用户画像**: 用户年龄、性别、地域分布
- **用户行为路径**: 漏斗图展示用户从注册到完成任务的转化路径
- **留存分析**: 折线图展示用户留存率
- **活跃时段分析**: 热力图展示用户活跃时段分布

#### 3.1.3 任务数据分析
- **任务类型分布**: 饼图展示各任务分类占比
- **任务完成率**: 柱状图展示各难度任务的完成率
- **任务发布趋势**: 折线图展示任务发布数量趋势
- **任务奖励分析**: 柱状图展示不同类型任务的奖励分布

#### 3.1.4 积分数据分析
- **积分发放趋势**: 折线图展示每日积分发放量
- **积分消耗分布**: 饼图展示积分消耗渠道占比
- **积分排名**: 表格展示用户积分排名
- **积分流水查询**: 支持按用户、时间、类型查询积分流水

### 3.2 用户管理模块

#### 3.2.1 个人用户管理
- **用户列表**: 展示所有注册用户信息
- **搜索筛选**: 支持按昵称、手机号、企业名称搜索
- **用户详情**: 查看用户完整信息和行为记录
- **编辑用户**: 修改用户信息、积分、等级等
- **用户操作**: 禁用/启用用户、重置密码、发送通知

#### 3.2.2 企业用户管理
- **企业列表**: 展示所有入驻企业信息
- **企业详情**: 查看企业基本信息、成员列表、任务数据
- **企业操作**: 审核企业入驻、禁用/启用企业、编辑企业信息

#### 3.2.3 用户行为记录
- **登录记录**: 记录用户登录时间和地点
- **操作记录**: 记录用户关键操作
- **任务记录**: 记录用户任务完成情况
- **积分记录**: 记录用户积分变动

### 3.3 任务管理模块

#### 3.3.1 任务列表
- **任务展示**: 展示所有任务信息
- **搜索筛选**: 支持按任务标题、发布者、状态筛选
- **任务详情**: 查看任务完整信息和提交记录

#### 3.3.2 任务操作
- **编辑任务**: 修改任务信息
- **删除任务**: 删除违规任务
- **审核任务**: 审核企业发布的任务
- **任务统计**: 统计任务完成情况

### 3.4 积分管理模块

#### 3.4.1 积分规则配置
- **积分发放规则**: 设置任务完成、签到等场景的积分发放规则
- **积分消耗规则**: 设置积分兑换、商城等场景的积分消耗规则

#### 3.4.2 积分操作
- **手动调整**: 直接增加/减少用户积分
- **积分冻结**: 冻结用户积分账户
- **积分解冻**: 解冻用户积分账户

#### 3.4.3 积分流水
- **流水查询**: 按用户、时间、类型查询积分流水
- **流水导出**: 支持Excel导出

### 3.5 系统配置模块

#### 3.5.1 基础配置
- **平台信息**: 设置平台名称、LOGO、联系方式
- **运营配置**: 设置首页轮播图、公告信息

#### 3.5.2 业务配置
- **任务分类**: 管理任务分类
- **成就配置**: 管理成就系统配置
- **商城配置**: 管理商城商品配置

#### 3.5.3 通知配置
- **消息模板**: 设置系统通知模板
- **推送配置**: 配置消息推送规则

### 3.6 权限管理模块

#### 3.6.1 角色管理
- **角色列表**: 展示系统预设角色和自定义角色
- **角色创建**: 创建新角色并分配权限
- **角色编辑**: 修改角色权限
- **角色删除**: 删除不需要的角色

#### 3.6.2 用户角色管理
- **分配角色**: 为用户分配角色
- **角色变更**: 修改用户角色

#### 3.6.3 权限细分
- **菜单权限**: 控制用户可见的菜单项
- **操作权限**: 控制用户可执行的操作
- **数据权限**: 控制用户可访问的数据范围

## 4. 数据库设计

### 4.1 现有集合扩展

#### 4.1.1 用户集合 (users)
```javascript
{
  _id: ObjectId,
  openid: String,
  nickname: String,
  avatar: String,
  role: String, // 'admin', 'operator', 'developer', 'user'
  org_id: ObjectId,
  org_name: String,
  level: Number,
  points: Number,
  total_sign_ins: Number,
  consecutive_days: Number,
  achievement_count: Number,
  pvp_wins: Number,
  created_at: Date,
  updated_at: Date,
  last_login_at: Date,
  last_login_ip: String,
  status: String // 'active', 'disabled', 'frozen'
}
```

#### 4.1.2 管理员集合 (admins)
```javascript
{
  _id: ObjectId,
  username: String,
  password: String, // 加密存储
  real_name: String,
  email: String,
  phone: String,
  role: String, // 'super_admin', 'admin', 'operator', 'viewer'
  avatar: String,
  last_login_at: Date,
  last_login_ip: String,
  created_at: Date,
  updated_at: Date,
  status: String // 'active', 'disabled'
}
```

#### 4.1.3 操作日志集合 (admin_logs)
```javascript
{
  _id: ObjectId,
  admin_id: ObjectId,
  admin_name: String,
  action: String,
  target_type: String,
  target_id: ObjectId,
  target_name: String,
  details: String,
  ip_address: String,
  user_agent: String,
  created_at: Date
}
```

## 5. API接口设计

### 5.1 认证接口
```javascript
// 登录
POST /api/admin/login
{
  username: String,
  password: String
}

// 获取当前用户信息
GET /api/admin/me

// 刷新token
POST /api/admin/refresh-token
{
  refresh_token: String
}
```

### 5.2 数据统计接口
```javascript
// 获取仪表盘数据
GET /api/admin/dashboard/stats

// 获取用户增长趋势
GET /api/admin/stats/user-growth?period=week

// 获取任务完成情况
GET /api/admin/stats/task-completion?period=month

// 获取积分消耗分析
GET /api/admin/stats/point-consumption?period=year
```

### 5.3 用户管理接口
```javascript
// 获取用户列表
GET /api/admin/users?page=1&pageSize=20&keyword=xxx

// 获取用户详情
GET /api/admin/users/:id

// 编辑用户
PUT /api/admin/users/:id
{
  nickname: String,
  points: Number,
  level: Number,
  status: String
}

// 禁用用户
PUT /api/admin/users/:id/disable

// 启用用户
PUT /api/admin/users/:id/enable

// 删除用户
DELETE /api/admin/users/:id
```

### 5.4 企业管理接口
```javascript
// 获取企业列表
GET /api/admin/organizations?page=1&pageSize=20&keyword=xxx

// 获取企业详情
GET /api/admin/organizations/:id

// 编辑企业
PUT /api/admin/organizations/:id
{
  name: String,
  status: String
}

// 审核企业入驻
PUT /api/admin/organizations/:id/approve

// 拒绝企业入驻
PUT /api/admin/organizations/:id/reject
{
  reason: String
}
```

### 5.5 任务管理接口
```javascript
// 获取任务列表
GET /api/admin/tasks?page=1&pageSize=20&keyword=xxx&status=open

// 获取任务详情
GET /api/admin/tasks/:id

// 编辑任务
PUT /api/admin/tasks/:id
{
  title: String,
  description: String,
  status: String
}

// 删除任务
DELETE /api/admin/tasks/:id
```

### 5.6 积分管理接口
```javascript
// 调整用户积分
POST /api/admin/users/:id/adjust-points
{
  amount: Number,
  reason: String
}

// 冻结用户积分
PUT /api/admin/users/:id/freeze-points

// 解冻用户积分
PUT /api/admin/users/:id/unfreeze-points
```

### 5.7 操作日志接口
```javascript
// 获取操作日志
GET /api/admin/logs?page=1&pageSize=20&admin_id=xxx&action=xxx

// 导出操作日志
GET /api/admin/logs/export
```

## 6. 安全设计

### 6.1 身份验证
- 使用 JWT (JSON Web Token) 进行身份验证
- 支持账号密码登录
- 登录失败次数限制
- 密码加密存储 (bcrypt)

### 6.2 权限控制
- 基于角色的访问控制 (RBAC)
- 菜单权限、操作权限、数据权限三级控制
- 敏感操作需要二次验证

### 6.3 数据安全
- 数据传输加密 (HTTPS)
- 敏感数据加密存储
- 数据库访问权限控制
- 定期数据备份

### 6.4 安全审计
- 操作日志记录所有敏感操作
- 支持按时间、用户、操作类型查询
- 操作日志不可篡改

## 7. 非功能性需求

### 7.1 性能要求
- 页面加载时间 < 2秒
- 数据查询响应时间 < 500ms
- 支持同时在线用户数 > 100

### 7.2 可用性要求
- 系统可用性 > 99.5%
- 数据备份和恢复机制
- 系统监控和告警

### 7.3 扩展性要求
- 模块化架构，易于扩展
- 支持第三方服务集成
- 可配置化程度高

### 7.4 用户体验要求
- 界面简洁美观
- 操作流程直观
- 响应式设计，支持不同屏幕尺寸
- 提供操作指引和帮助文档
