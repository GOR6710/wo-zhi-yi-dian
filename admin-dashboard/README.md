# 我值一点 - 开发者后台

## 项目概述

这是一个为"我值一点"小程序开发的管理后台系统，提供全面的用户管理、企业管理、任务管理、积分管理等功能，以及实时数据可视化分析。

## 技术栈

### 前端技术
- React 18.2.0
- TypeScript 4.9.5
- Vite 4.3.9
- Ant Design 5.4.0
- ECharts 5.4.2
- Styled Components 5.3.9
- React Router 6.11.0

### 后端接口
- 使用腾讯云开发 (CloudBase) 提供的云函数
- MongoDB 数据库
- RESTful API

## 功能模块

### 1. 数据看板 (Dashboard)
- 实时展示平台关键指标
- 可视化数据图表
- 用户增长趋势分析
- 任务完成情况统计

### 2. 用户管理 (User Management)
- 用户列表查询和筛选
- 用户详细信息查看和编辑
- 用户状态管理（启用/禁用）
- 积分调整和管理

### 3. 企业管理 (Enterprise Management)
- 企业列表查询和筛选
- 企业信息管理
- 企业审核和状态管理
- 企业成员管理

### 4. 任务管理 (Task Management)
- 任务列表查询和筛选
- 任务信息管理
- 任务状态管理
- 任务分配和完成管理

### 5. 积分管理 (Point Management)
- 积分流水查询
- 积分调整和冻结
- 积分规则配置
- 积分消耗分析

### 6. 系统配置 (System Configuration)
- 平台基础信息配置
- 功能开关管理
- 通知配置
- 权限和角色管理

### 7. 权限管理 (Permission Management)
- 角色管理
- 用户角色分配
- 权限控制和验证
- 操作日志记录

### 8. 操作日志 (Log Management)
- 系统操作日志查询
- 操作记录分析
- 日志导出和管理
- 安全审计

## 项目结构

```
src/
├── components/          # 通用组件
│   ├── Layout/         # 布局组件
│   └── Chart/          # 图表组件
├── pages/              # 页面组件
│   ├── Login/          # 登录页面
│   ├── Dashboard/      # 数据看板
│   ├── UserManagement/ # 用户管理
│   ├── EnterpriseManagement/ # 企业管理
│   ├── TaskManagement/ # 任务管理
│   ├── PointManagement/ # 积分管理
│   ├── SystemConfig/   # 系统配置
│   ├── PermissionManagement/ # 权限管理
│   └── LogManagement/  # 操作日志
├── services/           # API 服务
│   └── api.ts          # API 接口定义
├── utils/              # 工具类
│   ├── auth.ts         # 认证工具
│   ├── request.ts      # 请求工具
│   └── storage.ts      # 存储工具
├── styles/             # 全局样式
├── assets/             # 静态资源
├── App.tsx             # 应用入口组件
└── main.tsx            # 应用主入口
```

## 开发命令

### 安装依赖
```bash
npm install
```

### 启动开发服务器
```bash
npm run dev
```

开发服务器将在 http://localhost:3001 上运行

### 构建生产版本
```bash
npm run build
```

### 预览生产版本
```bash
npm run preview
```

### 代码检查
```bash
npm run lint
```

## 部署方式

### 1. 构建
```bash
npm run build
```

### 2. 部署到服务器
- 将 `dist` 文件夹部署到任何静态资源服务器
- 配置反向代理到后端 API

### 3. 环境变量配置
在根目录创建 `.env.development` 和 `.env.production` 文件，配置后端 API 地址

## 开发规范

### 代码规范
- 使用 TypeScript 严格模式
- 遵循 ESLint 和 Prettier 配置
- 使用 OxLint 进行代码检查

### 组件规范
- 组件命名使用 PascalCase
- 通用组件放置在 `src/components` 目录
- 页面组件放置在 `src/pages` 目录

### 样式规范
- 使用 Styled Components 进行组件样式
- 使用 Ant Design 提供的设计系统
- 保持风格一致性

## 安全性

### 数据传输
- 使用 HTTPS 协议
- 数据加密传输

### 身份验证
- JWT Token 认证
- 刷新 Token 机制
- 登录超时和自动登出

### 权限控制
- 基于角色的访问控制 (RBAC)
- 接口权限验证
- 操作日志记录

## 浏览器支持

- Chrome (推荐)
- Firefox
- Safari
- Edge

## 开发团队

- 开发人员：[团队成员姓名]
- 技术架构：[架构师姓名]
- 项目经理：[项目经理姓名]

## 联系方式

- 技术支持：[邮箱地址]
- 问题反馈：[反馈邮箱]
- 文档地址：[文档链接]
