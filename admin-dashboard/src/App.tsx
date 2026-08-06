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
import Layout from './components/Layout'
import './App.css'

interface AppProps {
}

const App: React.FC<AppProps> = () => {
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false)

  // 简单的登录状态模拟
  const handleLogin = () => {
    setIsLoggedIn(true)
  }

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
      <Router>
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
