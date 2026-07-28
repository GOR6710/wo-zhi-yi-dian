# 企业端网页开发文档

## 1. 项目概述

企业端网页是为"我值一点"应用的企业用户提供的管理平台，用于企业用户管理、任务管理、审批流程、数据分析等功能。

## 2. 技术栈

### 2.1 前端技术栈

- **框架**：React 18
- **语言**：TypeScript
- **构建工具**：Vite
- **UI组件库**：Ant Design
- **状态管理**：Redux Toolkit
- **图表库**：ECharts
- **HTTP请求**：Axios
- **路由**：React Router DOM
- **样式**：Styled Components

### 2.2 后端技术栈

- **服务端**：Node.js
- **数据库**：MongoDB
- **部署**：腾讯云 CloudBase

## 3. 项目结构

### 3.1 目录结构

```
enterprise-web/
├── src/
│   ├── components/        # 通用组件
│   │   ├── Chart/         # 图表组件
│   │   └── Layout/        # 布局组件
│   ├── pages/            # 页面组件
│   │   ├── Approval/     # 审批中心
│   │   ├── Dashboard/    # 数据总览
│   │   ├── Login/        # 登录页面
│   │   ├── Ranking/      # 排行榜
│   │   └── Tasks/        # 任务管理
│   ├── services/         # API服务
│   │   ├── api/          # API接口定义
│   │   └── cloud/        # CloudBase SDK 封装（callFunction 通道）
│   ├── styles/           # 全局样式
│   ├── utils/            # 工具函数
│   │   └── auth/         # 认证工具
│   ├── App.tsx           # 应用根组件
│   └── main.tsx          # 应用入口文件
├── public/               # 静态资源
├── package.json          # 项目依赖
├── tsconfig.json         # TypeScript配置
└── vite.config.ts        # Vite配置
```

## 4. 页面功能

### 4.1 登录页面 (Login)

- **功能**：企业用户登录
- **路由**：`/login`
- **组件**：`src/pages/Login/Login.tsx`

### 4.2 数据总览 (Dashboard)

- **功能**：企业数据统计和图表展示
- **路由**：`/dashboard`
- **组件**：`src/pages/Dashboard/Dashboard.tsx`
- **图表**：
  - 任务完成趋势图
  - 成长值发放趋势图

### 4.3 任务管理 (Tasks)

- **功能**：任务列表管理、查询、筛选
- **路由**：`/tasks`
- **组件**：`src/pages/Tasks/Tasks.tsx`

### 4.4 审批中心 (Approval)

- **功能**：任务审批、驳回、审批历史
- **路由**：`/approval`
- **组件**：`src/pages/Approval/Approval.tsx`

### 4.5 排行榜 (Ranking)

- **功能**：用户积分排行榜、成长值排行榜
- **路由**：`/ranking`
- **组件**：`src/pages/Ranking/Ranking.tsx`

## 5. 核心组件

### 5.1 布局组件 (Layout)

- **文件**：`src/components/Layout/Layout.tsx`
- **功能**：
  - 侧边栏导航
  - 顶部导航栏
  - 页面内容布局
  - 用户信息展示

### 5.2 图表组件 (Chart)

- **任务趋势图**：`src/components/Chart/TaskTrendChart.tsx`
- **成长值趋势图**：`src/components/Chart/GrowthTrendChart.tsx`

### 5.3 工具函数

#### 5.3.1 认证工具 (Auth)

- **文件**：`src/utils/auth/auth.ts`
- **功能**：
  - 用户信息存储和获取
  - Token管理
  - 登录状态检查

#### 5.3.2 云服务封装 (Cloud)

- **文件**：`src/services/cloud/cloud.ts`
- **功能**：
  - CloudBase SDK 初始化（env: cloud1-d9g1vi6iq988ea801）
  - 匿名登录管理
  - `callEnterprise` 统一调用 enterprise 云函数

## 6. API 接入方案

### 6.1 调用方式：@cloudbase/js-sdk（与小程序同一套后端）

企业端网页**不通过 HTTP 直连云函数**（微信云开发的云函数默认不支持 `service.tcloudbase.com` 直接 HTTP 访问），而是通过官方 `@cloudbase/js-sdk` 调用云函数，与小程序走同一套 CloudBase 后端、同一个鉴权通道。

- **SDK**：`@cloudbase/js-sdk`
- **环境 ID**：`cloud1-d9g1vi6iq988ea801`（与 `frontend/app.js` 中 `cloudEnv` 一致）
- **封装位置**：`src/services/cloud/cloud.ts`
- **登录方式**：匿名登录（`auth.anonymousAuthProvider().signIn()`）

#### 控制台前置配置（必须，一次性）

1. 打开 [CloudBase 控制台](https://console.cloud.tencent.com/tcb)，选择环境 `cloud1-d9g1vi6iq988ea801`
2. 进入「环境」→「登录授权」，开启**匿名登录**
3. 在「Web 安全域名」中添加开发域名：`http://localhost:3000`（以及生产域名）

#### 调用封装

```typescript
// src/services/cloud/cloud.ts
import cloudbase from '@cloudbase/js-sdk';

const app = cloudbase.init({ env: 'cloud1-d9g1vi6iq988ea801' });
const auth = app.auth();

export async function ensureLogin() {
  const state = await auth.getLoginState().catch(() => null);
  if (state) return;
  await auth.anonymousAuthProvider().signIn();
}

export async function callEnterprise(data) {
  await ensureLogin();
  const openid = localStorage.getItem('admin_openid') || '';
  const res = await app.callFunction({
    name: 'enterprise',
    data: { ...data, openid },
  });
  const result = res.result;
  if (result.code !== 0) throw new Error(result.message);
  return result.data;
}
```

#### 身份说明（重要）

网页端匿名登录后没有与 users 集合关联的 openid，后端 `enterprise` 云函数已支持 `event.openid` 兜底传参。**开发模式**下，在浏览器控制台执行一次即可：

```js
localStorage.setItem('admin_openid', '你的管理员openid')
```

管理员 openid 可在 CloudBase 数据库 `users` 集合中查看（需 role 为 `leader` 或 `admin` 的账号）。**生产环境**应替换为真实登录鉴权（如账号密码 + 自定义登录 ticket）。

### 6.2 接口列表

#### 6.2.1 数据总览接口

```typescript
// 获取数据总览统计
export const getDashboardStats = async () => {
  return await request.post('/', {
    action: 'dashboardStats'
  });
};
```

#### 6.2.2 任务管理接口

```typescript
// 获取任务列表
export const getTaskList = async (params: {
  status?: string;
  category?: string;
  page?: number;
  pageSize?: number;
}) => {
  return await request.post('/', {
    action: 'getTaskList',
    ...params
  });
};
```

#### 6.2.3 审批中心接口

```typescript
// 获取待审批任务列表
export const getApprovalList = async (params: {
  page?: number;
  pageSize?: number;
}) => {
  return await request.post('/', {
    action: 'getApprovalList',
    ...params
  });
};

// 审批通过任务
export const approveTask = async (taskId: string) => {
  return await request.post('/', {
    action: 'approveTask',
    taskId
  });
};

// 驳回任务
export const rejectTask = async (taskId: string, reason: string) => {
  return await request.post('/', {
    action: 'rejectTask',
    taskId,
    reason
  });
};
```

#### 6.2.4 排行榜接口

```typescript
// 获取排行榜数据
export const getRanking = async (params: {
  type?: string;
  page?: number;
  pageSize?: number;
}) => {
  return await request.post('/', {
    action: 'getRanking',
    ...params
  });
};
```

## 7. 部署说明

### 7.1 开发环境部署

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev
```

### 7.2 生产环境部署（静态托管子路径）

企业端部署到环境默认静态托管域名的 `/enterprise/` 子路径下（根路径为其他项目，不受影响）：

- **线上地址**：`https://cloud1-d9g1vi6iq988ea801-1448295420.tcloudbaseapp.com/enterprise/`
- **路由方案**：HashRouter（静态托管子路径无需服务端回退规则）
- **资源前缀**：生产构建时 `vite.config.ts` 的 `base` 自动设为 `/enterprise/`

```bash
# 一条命令：构建 + 部署到子路径
npm run deploy

# 等价于：
npm run build
tcb hosting deploy dist enterprise -e cloud1-d9g1vi6iq988ea801
```

> CDN 缓存提示：如页面未更新，用浏览器无痕模式验证，CDN 通常数分钟内刷新。

> 免费版（个人版）无法添加自定义 WEB 安全域名（如 localhost），因此本地 `npm run dev` 仅供 UI 调试；连真后端测试请用上述托管地址。

## 8. 配置说明

### 8.1 环境变量

无需环境变量文件，云开发环境 ID 直接写在 `src/services/cloud/cloud.ts` 中（与小程序 `frontend/app.js` 的 `cloudEnv` 保持一致）。

### 8.2 Vite配置

文件：`vite.config.ts`

```typescript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: '0.0.0.0',
    open: true
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'esbuild'
  },
  resolve: {
    alias: {
      '@': '/src'
    }
  }
})
```

## 9. 开发规范

### 9.1 组件开发规范

1. 使用 TypeScript 开发
2. 组件应该有明确的接口和类型定义
3. 组件应该是可复用的
4. 组件应该有适当的注释

### 9.2 代码规范

1. 遵守 ESLint 规范
2. 使用 Prettier 格式化代码
3. 函数和变量使用有意义的命名
4. 代码应该有适当的注释

## 10. 常见问题

### 10.1 云函数调用失败（AUTH_FAILED / 登录失败）

- 检查 CloudBase 控制台是否已开启「匿名登录」
- 检查「Web 安全域名」是否已添加当前访问域名（如 `http://localhost:3000`）
- 打开浏览器控制台执行 `localStorage.setItem('admin_openid', '你的管理员openid')` 后刷新页面

### 10.2 提示"用户不存在，请先登录"或"无企业端访问权限"

- 确认 `localStorage` 中的 `admin_openid` 正确（与 users 集合中某条记录一致）
- 确认该用户的 `role` 为 `leader` 或 `admin`

### 10.3 页面显示错误

- 检查控制台错误信息
- 检查代码逻辑
- 检查组件状态

### 10.4 打包构建失败

- 检查依赖是否完整
- 检查配置文件是否正确
- 检查 TypeScript 类型错误

## 11. 版本控制

- 使用 Git 进行版本管理
- 遵循语义化版本规范
- 每次提交需要有有意义的提交信息

---

**文档版本**：v1.0  
**创建日期**：2026-07-22  
**最后更新**：2026-07-22
