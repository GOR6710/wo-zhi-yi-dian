# 我值一点 - 企业端网页版

## 项目概述

这是一个基于 React + TypeScript + Vite 开发的企业端网页版应用，用于管理任务、审批和查看数据统计。

## 技术栈

- **前端框架**：React 18
- **语言**：TypeScript
- **构建工具**：Vite
- **UI 组件库**：Ant Design
- **状态管理**：React Context API（或其他状态管理库）
- **样式**：styled-components
- **图表**：ECharts
- **HTTP 请求**：Axios
- **路由**：React Router DOM

## 项目结构

```
src/
├── components/          # 通用组件
│   ├── Chart/           # 图表组件
│   └── Layout/          # 布局组件
├── pages/               # 页面组件
│   ├── Approval/        # 审批中心页面
│   ├── Dashboard/       # 数据总览页面
│   ├── Login/           # 登录页面
│   ├── Ranking/         # 排行榜页面
│   └── Tasks/           # 任务管理页面
├── services/            # API 服务
│   └── api/             # API 接口定义
├── styles/              # 全局样式
├── utils/               # 工具函数
│   ├── auth/            # 认证工具
│   └── request/         # HTTP 请求工具
├── App.tsx              # 应用根组件
└── main.tsx             # 应用入口文件
```

## 功能特性

### 数据总览
- 显示关键业务指标（任务完成数、打卡伙伴数、奖金池、日活率）
- 任务完成趋势图（最近 7 天）
- 成长值发放趋势图（最近 6 个月）
- AI 建议功能

### 任务管理
- 任务列表展示
- 任务筛选（状态、分类）
- 任务搜索
- 任务详情查看
- 任务状态管理

### 审批中心
- 待审批任务列表
- 任务审批操作（通过/驳回）
- 审批历史记录
- 任务详情查看

### 排行榜
- 积分排行榜
- 成长值排行榜
- PVP 排行榜
- 前三名展示

### 其他功能
- 用户登录/登出
- 侧边栏导航
- 响应式设计

## 开发环境

### 安装依赖

```bash
npm install
```

### 启动开发服务器

```bash
npm run dev
```

### 构建生产版本

```bash
npm run build
```

### 预览生产版本

```bash
npm run preview
```

## 配置

### 后端 API 配置

在 `src/utils/request/request.ts` 文件中，修改以下配置：

```typescript
const request = axios.create({
  baseURL: process.env.NODE_ENV === 'production'
    ? 'https://your-cloudbase-api-url'  // 生产环境 API 地址
    : '/api',                           // 开发环境 API 地址
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});
```

### 环境变量

在项目根目录创建 `.env` 文件，并添加以下内容：

```env
VITE_API_BASE_URL=https://your-cloudbase-api-url
```

## 部署

### 开发环境

```bash
npm run dev
```

### 生产环境

```bash
npm run build
```

然后将 `dist` 目录部署到服务器。

## 注意事项

1. 该项目需要与后端 API 配合使用，请确保后端服务已正常运行。
2. 开发过程中可能会遇到跨域问题，可以通过配置代理解决。
3. 该项目使用了 Ant Design 组件库，可能会有一些组件警告。
4. 图表组件使用了 ECharts，需要确保图表数据格式正确。

## 许可证

MIT License
