import React, { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Layout as AntdLayout, Menu, Dropdown, Avatar } from 'antd'
import {
  DashboardOutlined,
  UserOutlined,
  TeamOutlined,
  ProjectOutlined,
  MoneyCollectOutlined,
  SettingOutlined,
  PartitionOutlined,
  HistoryOutlined,
  LogoutOutlined,
  UserAddOutlined
} from '@ant-design/icons'
import { styled } from 'styled-components'
import './index.css'

const { Header, Sider, Content } = AntdLayout

interface LayoutProps {
  onLogout: () => void
}

const StyledHeader = styled(Header)`
  display: flex;
  justify-content: space-between;
  align-items: center;
  background-color: #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1);
  padding: 0 24px;
  height: 64px;
  line-height: 64px;
`

const StyledSider = styled(Sider)`
  background-color: #1E1A2E;
`

const StyledContent = styled(Content)`
  background-color: #F6F4FC;
  min-height: calc(100vh - 64px);
  padding: 24px;
`

const Logo = styled.div`
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 18px;
  font-weight: 600;
  background-color: #6D4AFF;
`

const UserMenu = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
`

const Layout: React.FC<LayoutProps> = ({ onLogout }) => {
  const [collapsed, setCollapsed] = useState(false)
  const location = useLocation()

  const menuItems = [
    {
      key: '/dashboard',
      icon: <DashboardOutlined />,
      label: '数据看板',
    },
    {
      key: '/users',
      icon: <UserOutlined />,
      label: '用户管理',
    },
    {
      key: '/enterprises',
      icon: <TeamOutlined />,
      label: '企业管理',
    },
    {
      key: '/tasks',
      icon: <ProjectOutlined />,
      label: '任务管理',
    },
    {
      key: '/points',
      icon: <MoneyCollectOutlined />,
      label: '积分管理',
    },
    {
      key: '/config',
      icon: <SettingOutlined />,
      label: '系统配置',
    },
    {
      key: '/permissions',
      icon: <PartitionOutlined />,
      label: '权限管理',
    },
    {
      key: '/logs',
      icon: <HistoryOutlined />,
      label: '操作日志',
    },
  ]

  const handleMenuClick = (_: { key: string }) => {
    // 路由跳转已通过 react-router 处理
  }

  const userDropdownMenu = {
    items: [
      {
        key: '1',
        label: '个人中心',
        icon: <UserAddOutlined />
      },
      {
        key: '2',
        label: '退出登录',
        icon: <LogoutOutlined />,
        onClick: onLogout
      }
    ]
  }

  return (
    <AntdLayout>
      <StyledHeader>
        <div className="logo">
          <h1 style={{ margin: 0, fontSize: '20px' }}>我值一点</h1>
        </div>
        <UserMenu>
          <span style={{ fontSize: '14px', color: 'rgba(0, 0, 0, 0.65)' }}>欢迎，管理员</span>
          <Dropdown menu={userDropdownMenu} placement="bottomRight">
            <Avatar size="large" icon={<UserOutlined />} />
          </Dropdown>
        </UserMenu>
      </StyledHeader>
      <AntdLayout>
        <StyledSider
          width={200}
          theme="dark"
          collapsed={collapsed}
          onCollapse={(value) => setCollapsed(value)}
        >
          <Logo>
            {collapsed ? '我' : '我值一点'}
          </Logo>
          <Menu
            mode="inline"
            selectedKeys={[location.pathname]}
            onClick={handleMenuClick}
            items={menuItems}
            style={{ height: '100%', borderRight: 0 }}
          />
        </StyledSider>
        <StyledContent>
          <Outlet />
        </StyledContent>
      </AntdLayout>
    </AntdLayout>
  )
}

export default Layout
