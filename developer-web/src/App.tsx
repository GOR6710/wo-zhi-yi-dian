/**
 * App.tsx — 开发者端应用根组件
 *
 * 功能概述：
 *   1. 配置 Ant Design 的中文语言包和自定义主题
 *   2. 初始化 HashRouter（静态托管子路径无需服务端回退）
 *   3. 定义受保护路由（ProtectedRoute）：本地 token 预检，未登录跳转登录页
 *   4. 声明三条路由：/login（登录）、/dashboard（看板主容器）、/org/:id（企业详情）
 *   5. 默认重定向：/ 与未知路径均跳转到 /dashboard
 *
 * 设计要点：
 *   - 受保护路由只是"前端预检"，服务端仍会用 token 二次校验，收到 401 会自动跳登录
 *   - 使用 HashRouter 避免生产环境静态托管时刷新 404（部署子路径 /developer/）
 *   - AntdApp 包裹后可通过 App.useApp() 在任意子组件中拿到 message/notification/modal 实例
 */

import React from 'react'; // 导入 React 核心库，用于 JSX 语法和组件声明
import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom'; // 导入 Hash 路由容器、路由匹配组件、重定向组件
import { ConfigProvider, App as AntdApp } from 'antd'; // 导入 AntD 全局配置提供器和 AntD 应用包裹组件（用于 useApp 获取全局方法）
import zhCN from 'antd/locale/zh_CN'; // 导入 AntD 中文语言包（日期、表单占位符等本地化）
import 'antd/dist/reset.css'; // 导入 AntD v6 的全局重置样式（清除浏览器默认样式、统一基础排版）
import './styles/global.css'; // 导入项目全局样式（设计变量、卡片、提示条、表格响应式等）
import { antdTheme } from './styles/antd-theme'; // 导入自定义 AntD 主题配置（主色、圆角、字号等 tokens）
import { isLoggedIn } from './utils/auth/auth'; // 导入登录态判断函数：本地 token + 过期时间预检
import Layout from './components/Layout/Layout'; // 导入全局布局组件：顶部品牌栏 + 三端切换 + 用户菜单
import Login from './pages/Login/Login'; // 导入登录页组件：账号密码登录表单
import Dashboard from './pages/Dashboard/Dashboard'; // 导入看板主容器：头部大数字横幅 + 三个业务 Tab
import OrgDetail from './pages/OrgDetail/OrgDetail'; // 导入企业详情页组件：企业信息卡 + 员工明细表

/**
 * 受保护路由组件（本地 token 预检）
 *
 * 功能：在渲染子页面之前先检查本地是否存在有效登录态，
 *      若未登录则立即重定向到登录页，避免发出注定失败的 API 请求。
 *
 * 参数：
 *   @param children React.ReactNode — 被保护的子组件内容（通常是 Layout + 业务页面）
 *
 * 返回值：
 *   - 已登录：返回 {children} 原样渲染
 *   - 未登录：返回 <Navigate to="/login" replace /> 立即跳转，且不保留历史记录
 *
 * 注意：服务端仍会对 token 做二次校验（HMAC 验签 + 过期判断），
 *       这里只是"前端快筛"，真正的权限边界始终在后端。
 */
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 调用 isLoggedIn() 读取 localStorage 中的 token 和过期时间，判断当前是否处于登录态
  if (!isLoggedIn()) {
    // 未登录或 token 已过期：使用 replace=true 重定向到登录页，替换当前历史栈，避免"返回又被踢回"
    return <Navigate to="/login" replace />;
  }
  // 登录态有效：渲染受保护的子组件内容，用 Fragment 包裹保持 DOM 结构扁平
  return <>{children}</>;
};

/**
 * 应用根组件 App
 *
 * 功能：
 *   - 用 ConfigProvider 包裹整棵组件树，注入中文语言包 + 自定义主题 tokens
 *   - 用 AntdApp 包裹，让任意深层子组件可通过 AntdApp.useApp() 直接调用 message.success() 等方法
 *   - 用 HashRouter 作为路由容器（适配静态托管子路径场景）
 *   - 声明三条业务路由及默认重定向规则
 *
 * 路由表：
 *   /login                  → Login（公开，免鉴权）
 *   /dashboard              → ProtectedRoute → Layout → Dashboard（受保护，看板主容器）
 *   /org/:id                → ProtectedRoute → Layout → OrgDetail（受保护，企业详情下钻页）
 *   /                       → 重定向到 /dashboard
 *   其他任意未匹配路径        → 重定向到 /dashboard（兜底，避免空白 404）
 */
const App: React.FC = () => {
  return (
    // ConfigProvider：AntD 全局配置注入，所有子组件共享 locale 和 theme
    <ConfigProvider locale={zhCN} theme={antdTheme}>
      {/* AntdApp：AntD 应用级上下文包裹器，启用 useApp API 来获取 message/modal 等实例 */}
      <AntdApp>
        {/* Router（HashRouter）：Hash 模式路由容器，URL 形如 /developer/#/dashboard */}
        <Router>
          {/* Routes：React Router v6+ 的路由匹配容器，按声明顺序匹配第一个命中的 Route */}
          <Routes>
            {/* Route /login：登录页路由，公开访问，无需鉴权 */}
            <Route path="/login" element={<Login />} />
            {/* Route /dashboard：看板主容器路由，需受保护，受保护组件外层嵌套全局布局 Layout */}
            <Route
              path="/dashboard"
              element={
                // ProtectedRoute：包裹 Layout + Dashboard，进入前做登录态预检
                <ProtectedRoute>
                  {/* Layout：全局布局组件（顶部品牌栏 + 三端切换 + 用户菜单），children 被渲染到内容区 */}
                  <Layout>
                    {/* Dashboard：看板主容器，展示 HeaderBanner + 三个业务 Tab */}
                    <Dashboard />
                  </Layout>
                </ProtectedRoute>
              }
            />
            {/* Route /org/:id：企业详情下钻路由，路径参数 id 为 organizations._id */}
            <Route
              path="/org/:id"
              element={
                // ProtectedRoute：受保护，未登录跳登录页
                <ProtectedRoute>
                  {/* Layout：同样使用全局布局，保持顶部栏一致 */}
                  <Layout>
                    {/* OrgDetail：企业详情页组件，内部通过 useParams() 读取 :id 拉取数据 */}
                    <OrgDetail />
                  </Layout>
                </ProtectedRoute>
              }
            />
            {/* Route /：根路径重定向到 /dashboard，replace 不保留历史栈 */}
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            {/* Route *：通配符兜底，所有未在上方声明的路径统一跳转到 /dashboard */}
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </Router>
      </AntdApp>
    </ConfigProvider>
  );
};

// 默认导出 App 组件，供 main.tsx 中 createRoot 挂载到 DOM 节点
export default App;
