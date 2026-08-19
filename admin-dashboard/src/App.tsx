import React, { useState } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import UserManagement from './pages/UserManagement'
import EnterpriseManagement from './pages/EnterpriseManagement'
import TaskManagement from './pages/TaskManagement'
import PointManagement from './pages/PointManagement'
import SystemConfig from './pages/SystemConfig'
import PermissionManagement from './pages/PermissionManagement'
import LogManagement from './pages/LogManagement'
// 邀请码管理页（V1.1.0 内测邀请码机制，8/15 首发 20 个定向邀请码）
import InviteCodeManagement from './pages/InviteCodeManagement'
import Layout from './components/Layout'
// 导入 inviteApi 以便读取 USE_MOCK 开关，决定是否绕过登录
import { inviteApi } from './services/api'
import './App.css'

interface AppProps {
}

const App: React.FC<AppProps> = () => {
  // ============================================================
  // 初始登录态：根据环境开关 VITE_USE_INVITE_MOCK 动态决定
  // ============================================================
  // 规则：
  //   USE_MOCK === true（默认/预览模式）：初始 isLoggedIn = true，直接进后台，
  //     方便本地快速预览邀请码管理页，无需任何后端依赖。
  //   USE_MOCK === false（生产模式，真实 CloudBase）：初始 isLoggedIn = false，
  //     会先渲染 <Login />，由 Login 组件完成 CloudBase 匿名登录 + 管理员白名单校验后，
  //     再通过 onLogin 回调把这里置为 true 进入主 Layout。
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(inviteApi.USE_MOCK)

  /**
   * 登录成功回调：由 <Login /> 在校验通过后调用，把登录态置为 true
   */
  const handleLogin = () => {
    setIsLoggedIn(true)
  }

  /**
   * 登出回调：由 Layout 右上角「退出登录」按钮触发，回到登录页
   */
  const handleLogout = () => {
    setIsLoggedIn(false)
  }

  return (
    <ConfigProvider locale={zhCN} theme={{
      token: {
        colorPrimary: '#6D4AFF',
        colorLink: '#6D4AFF',
      }
    }}>
      {/* ============================================================
           BrowserRouter basename: 与 vite.config.ts 的 base 保持一致
           → 部署到 /admin-beta/ 子路径后，路由刷新 / 跳转都不会错跳到根路径
           ============================================================ */}
      <Router basename="/admin-beta">
        <Routes>
          <Route path="/login" element={<Login onLogin={handleLogin} />} />
          <Route
            path="/"
            element={
              isLoggedIn ? (
                <Layout onLogout={handleLogout} />
              ) : (
                <Navigate to="/login" />
              )
            }
          >
            <Route index element={<Navigate to="/dashboard" />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="users" element={<UserManagement />} />
            <Route path="enterprises" element={<EnterpriseManagement />} />
            <Route path="tasks" element={<TaskManagement />} />
            <Route path="points" element={<PointManagement />} />
            {/* V1.1.0 邀请码管理：放在"系统配置"前面，管理员上线前最先要用的页面 */}
            <Route path="invite-codes" element={<InviteCodeManagement />} />
            <Route path="config" element={<SystemConfig />} />
            <Route path="permissions" element={<PermissionManagement />} />
            <Route path="logs" element={<LogManagement />} />
          </Route>
        </Routes>
      </Router>
    </ConfigProvider>
  )
}

export default App
