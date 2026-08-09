import React, { useEffect, useState } from 'react';
import { Layout as AntdLayout, Menu, Avatar, Dropdown, Button, Drawer, Badge } from 'antd';
import {
  DashboardOutlined,
  TagsOutlined,
  CheckCircleOutlined,
  TrophyOutlined,
  UserOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
} from '@ant-design/icons';
import { useNavigate, useLocation } from 'react-router-dom';
import styled from 'styled-components';

const { Header, Sider, Content } = AntdLayout;

const StyledLayout = styled(AntdLayout)`
  min-height: 100vh;
  background: var(--color-background);

  .ant-layout-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: var(--color-card);
    padding: 0 var(--space-6);
    height: var(--size-nav-height);
    box-shadow: var(--shadow-1);
    z-index: 10;
  }

  .ant-layout-content {
    padding: var(--space-6);
    margin: 0;
    min-height: 280px;

    @media (max-width: 768px) {
      padding: var(--space-4);
    }
  }

  .ant-layout-sider {
    background: var(--neutral-900);
    box-shadow: 2px 0 8px rgba(30, 26, 46, 0.15);
  }
`;

const Logo = styled.div<{ $collapsed?: boolean }>`
  height: var(--size-nav-height);
  display: flex;
  align-items: center;
  justify-content: ${(props) => (props.$collapsed ? 'center' : 'flex-start')};
  padding: ${(props) => (props.$collapsed ? '0' : '0 var(--space-6)')};
  background: var(--neutral-800);
  color: #fff;
  font-size: var(--font-size-h4);
  font-weight: var(--font-weight-h4);
  gap: var(--space-2);
  overflow: hidden;
  white-space: nowrap;

  .logo-icon {
    font-size: 24px;
    flex-shrink: 0;
  }

  .logo-text {
    font-family: var(--font-heading);
  }
`;

const UserInfo = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-3);
  cursor: pointer;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-lg);
  transition: background 0.2s ease;

  &:hover {
    background: var(--color-muted);
  }

  .user-avatar {
    background: var(--gradient-secondary);
    color: #fff;
    font-weight: 600;
  }

  .user-name {
    font-size: var(--font-size-body);
    font-weight: var(--font-weight-h4);
    color: var(--color-foreground);
    line-height: 1.4;
  }

  .user-dept {
    font-size: var(--font-size-caption);
    color: var(--color-muted-foreground);
    line-height: 1.4;
  }

  @media (max-width: 480px) {
    .user-meta {
      display: none;
    }
  }
`;

const HeaderLeft = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-3);

  .mobile-menu-btn {
    display: none;

    @media (max-width: 768px) {
      display: inline-flex;
    }
  }

  .page-slogan {
    margin: 0;
    font-size: var(--font-size-h4);
    font-weight: var(--font-weight-h4);
    color: var(--color-foreground);

    @media (max-width: 480px) {
      font-size: var(--font-size-body);
    }
  }
`;

const StyledMenu = styled(Menu)`
  &.ant-menu-dark {
    background: var(--neutral-900);
    border-inline-end: none;

    .ant-menu-item {
      margin-inline: var(--space-2);
      margin-block: var(--space-1);
      border-radius: var(--radius-md);
      color: var(--neutral-300);

      &:hover {
        color: #fff;
        background: rgba(109, 74, 255, 0.15);
      }

      &.ant-menu-item-selected {
        color: #fff;
        background: var(--gradient-secondary);
        box-shadow: var(--btn-secondary-shadow);
      }

      .ant-menu-item-icon {
        color: inherit;
      }
    }

    .ant-menu-submenu {
      .ant-menu-submenu-title {
        color: var(--neutral-300);

        &:hover {
          color: #fff;
          background: rgba(109, 74, 255, 0.15);
        }
      }
    }
  }
`;

const menuItems = [
  {
    key: '/dashboard',
    icon: <DashboardOutlined />,
    label: '数据总览',
  },
  {
    key: '/tasks',
    icon: <TagsOutlined />,
    label: '任务管理',
  },
  {
    key: '/approval',
    icon: <CheckCircleOutlined />,
    label: '审批中心',
    badge: 3,
  },
  {
    key: '/ranking',
    icon: <TrophyOutlined />,
    label: '排行榜',
  },
];

interface LayoutProps {
  children: React.ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  // 响应式检测
  useEffect(() => {
    const checkMobile = () => {
      const mobile = window.innerWidth <= 768;
      setIsMobile(mobile);
      if (mobile && !collapsed) {
        setCollapsed(true);
      }
      if (!mobile && collapsed) {
        setCollapsed(false);
      }
    };

    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, [collapsed]);

  // 处理菜单点击
  const handleMenuClick = ({ key }: { key: string }) => {
    navigate(key);
    if (isMobile) {
      setMobileDrawerOpen(false);
    }
  };

  // 处理用户下拉菜单点击
  const handleUserMenuClick = ({ key }: { key: string }) => {
    if (key === 'logout') {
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

  const renderMenu = (mode: 'inline' | 'vertical' = 'inline') => (
    <StyledMenu
      theme="dark"
      mode={mode}
      selectedKeys={[location.pathname]}
      onClick={handleMenuClick}
      items={menuItems.map((item) => ({
        key: item.key,
        icon: item.icon,
        label: item.badge ? (
          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            {item.label}
            <Badge count={item.badge} size="small" style={{ background: '#F04438' }} />
          </span>
        ) : (
          item.label
        ),
      }))}
    />
  );

  return (
    <StyledLayout>
      {!isMobile && (
        <Sider
          collapsible
          collapsed={collapsed}
          onCollapse={setCollapsed}
          theme="dark"
          width={240}
          collapsedWidth={80}
          trigger={
            <div style={{ color: 'var(--neutral-300)' }}>
              {collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
            </div>
          }
        >
          <Logo $collapsed={collapsed}>
            <span className="logo-icon">💼</span>
            {!collapsed && <span className="logo-text">我值一点</span>}
          </Logo>
          {renderMenu('inline')}
        </Sider>
      )}

      <AntdLayout>
        <Header>
          <HeaderLeft>
            <Button
              className="mobile-menu-btn"
              type="text"
              icon={<MenuFoldOutlined />}
              onClick={() => setMobileDrawerOpen(true)}
            />
            <h1 className="page-slogan">让企业目标像游戏任务一样好玩</h1>
          </HeaderLeft>
          <Dropdown
            menu={{
              ...userMenu,
              onClick: handleUserMenuClick,
            }}
            placement="bottomRight"
          >
            <UserInfo>
              <Avatar className="user-avatar">王</Avatar>
              <div className="user-meta">
                <div className="user-name">王经理</div>
                <div className="user-dept">销售部·管理员</div>
              </div>
            </UserInfo>
          </Dropdown>
        </Header>
        <Content>{children}</Content>
      </AntdLayout>

      <Drawer
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>💼</span>
            <span>我值一点</span>
          </div>
        }
        placement="left"
        closable
        onClose={() => setMobileDrawerOpen(false)}
        open={mobileDrawerOpen}
        width={240}
        bodyStyle={{ padding: 0, background: 'var(--neutral-900)' }}
        headerStyle={{ background: 'var(--neutral-800)', color: '#fff' }}
      >
        {renderMenu('inline')}
      </Drawer>
    </StyledLayout>
  );
};

export default Layout;
