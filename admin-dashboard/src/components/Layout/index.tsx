import React, { useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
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
  UserAddOutlined,
  GiftOutlined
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
  // ============================================================
  // 原背景 #1E1A2E 是深紫黑，在 antd 6.x dark Menu 下图标/文字对比度极低（几乎看不见）。
  // 改为浅色主题 #fff：和顶部 Header 白色一致，符合主流 B 端后台"白侧栏 + 主色高亮"风格，
  // 可读性立刻提升；Menu theme 同步改 light 让图标/文字默认用深色。
  // ============================================================
  background-color: #fff;
  // 右侧一条 1px 浅灰色分割线，把侧栏和右侧浅紫色内容区分开
  border-right: 1px solid #EFEBF7;
`

const StyledContent = styled(Content)`
  background-color: #F6F4FC;
  min-height: calc(100vh - 64px);
  padding: 24px;
`

// ============================================================
// 原 Sider 顶部还有一个紫色 Logo 块，和 Header 里的「我值一点」完全重复，
// 导致截图里顶部出现两个"我值一点"。这里保留高度对齐（64px）即可，不做独立 Logo，
// 让视觉更简洁。折叠时高度不变（还是 64px）保持上下对齐。
// ============================================================
const SiderPlaceholder = styled.div`
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  // 用极淡的紫色底作为折叠/展开的视觉区，不会和 Header Logo 重复抢视觉
  background-color: #F6F2FF;
  color: #6D4AFF;
  font-size: 18px;
  font-weight: 600;
  // 底部一条和 Sider 相同的分割线，和 Menu 区域平滑衔接
  border-bottom: 1px solid #EFEBF7;
`

const UserMenu = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
`

const Layout: React.FC<LayoutProps> = ({ onLogout }) => {
  const [collapsed, setCollapsed] = useState(false)
  const location = useLocation()
  // useNavigate：点击左侧菜单跳转路由（原 handleMenuClick 是空函数，这才是正确做法）
  const navigate = useNavigate()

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
      key: '/invite-codes',
      icon: <GiftOutlined />,
      label: '邀请码管理',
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

  // 点击菜单项跳转：调用 useNavigate()，支持菜单点击真正切换页面
  const handleMenuClick = (info: { key: string }) => {
    navigate(info.key)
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
          // ============================================================
          // theme 从 dark 改成 light：
          //   - dark 模式下图标/文字默认浅色，在 #1E1A2E 深背景下 antd 6.x 实际渲染几乎看不见
          //   - light 模式下图标/文字默认深灰，配白色侧栏对比度 10/10，一眼能看清
          // ============================================================
          theme="light"
          collapsed={collapsed}
          onCollapse={(value) => setCollapsed(value)}
        >
          <SiderPlaceholder>
            {/* 折叠时只显示第一个字，展开时显示缩写（不写和 Header 一样的全名，防重复） */}
            {collapsed ? '值' : '我值一点 · 后台'}
          </SiderPlaceholder>
          <Menu
            mode="inline"
            selectedKeys={[location.pathname]}
            onClick={handleMenuClick}
            items={menuItems}
            style={{ height: 'calc(100% - 64px)', borderRight: 0 }}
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
