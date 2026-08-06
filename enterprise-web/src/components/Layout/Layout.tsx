import React, { useState } from 'react';
import { Layout as AntdLayout, Menu, Avatar, Dropdown } from 'antd';
import {
  DashboardOutlined,
  TagsOutlined,
  CheckCircleOutlined,
  TrophyOutlined,
  UserOutlined,
  LogoutOutlined,
} from '@ant-design/icons';
import { useNavigate, useLocation } from 'react-router-dom';
import styled from 'styled-components';

const { Header, Sider, Content } = AntdLayout;

const StyledLayout = styled(AntdLayout)`
  min-height: 100vh;
  background: #F6F4FC;

  .ant-layout-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: #fff;
    padding: 0 24px;
    box-shadow: 0 1px 4px rgba(0, 21, 41, 0.08);
    z-index: 1;
  }

  .ant-layout-sider {
    background: #1E1A2E;
    box-shadow: 2px 0 8px rgba(0, 0, 0, 0.15);
  }

  .ant-layout-content {
    padding: 24px;
    margin: 0;
    min-height: 280px;
  }
`;

const Logo = styled.div`
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #2A2540;
  color: #fff;
  font-size: 18px;
  font-weight: 600;

  .logo-icon {
    margin-right: 8px;
    font-size: 24px;
  }
`;

const UserInfo = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;

  .user-avatar {
    background: linear-gradient(135deg, #8E6BFF, #6D4AFF);
  }

  .user-name {
    font-size: 14px;
    font-weight: 500;
  }

  .user-dept {
    font-size: 12px;
    color: #666;
  }
`;

const menuItems = [
  {
    key: '1',
    icon: <DashboardOutlined />,
    label: '数据总览',
    path: '/dashboard',
  },
  {
    key: '2',
    icon: <TagsOutlined />,
    label: '任务管理',
    path: '/tasks',
  },
  {
    key: '3',
    icon: <CheckCircleOutlined />,
    label: '审批中心',
    path: '/approval',
    badge: 3,
  },
  {
    key: '4',
    icon: <TrophyOutlined />,
    label: '排行榜',
    path: '/ranking',
  },
];

interface LayoutProps {
  children: React.ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);

  // 处理菜单点击
  const handleMenuClick = ({ key }: { key: string }) => {
    navigate(key);
  };

  // 处理用户下拉菜单点击
  const handleUserMenuClick = ({ key }: { key: string }) => {
    if (key === 'logout') {
      // 清除用户信息并跳转到登录页
      localStorage.removeItem('userInfo');
      localStorage.removeItem('token');
      navigate('/login');
    }
  };

  // 用户下拉菜单
  const userMenu = {
    items: [
      {
        key: 'profile',
        icon: <UserOutlined />,
        label: '个人设置',
      },
      {
        key: 'logout',
        icon: <LogoutOutlined />,
        label: '退出登录',
      },
    ],
  };

  return (
    <StyledLayout>
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        theme="dark"
      >
        <Logo>
          <span className="logo-icon">💼</span>
          {!collapsed && '我值一点·企业后台'}
        </Logo>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[location.pathname]}
          onClick={handleMenuClick}
          items={menuItems.map((item) => ({
            key: item.path,
            icon: item.icon,
            label: item.label,
            badge: item.badge,
          }))}
        />
      </Sider>
      <AntdLayout>
        <Header>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <h1 style={{ margin: 0, fontSize: '20px', color: '#1a1a1a' }}>
              让企业目标像游戏任务一样好玩
            </h1>
          </div>
          <Dropdown
            menu={{
              ...userMenu,
              onClick: handleUserMenuClick,
            }}
            placement="bottomRight"
          >
            <UserInfo>
              <Avatar className="user-avatar">王</Avatar>
              <div>
                <div className="user-name">王经理</div>
                <div className="user-dept">销售部·管理员</div>
              </div>
            </UserInfo>
          </Dropdown>
        </Header>
        <Content>{children}</Content>
      </AntdLayout>
    </StyledLayout>
  );
};

export default Layout;
