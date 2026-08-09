import React from 'react';
import { Layout as AntdLayout, Avatar, Dropdown, Segmented, Tooltip } from 'antd';
import { UserOutlined, LogoutOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { getProfile, clearSession } from '../../utils/auth/auth';

const { Header, Content } = AntdLayout;

const StyledLayout = styled(AntdLayout)`
  min-height: 100vh;
  background: var(--color-background);

  .ant-layout-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: #fff;
    padding: 0 24px;
    box-shadow: 0 1px 4px rgba(22, 33, 62, 0.08);
    position: sticky;
    top: 0;
    z-index: 10;
  }

  .ant-layout-content {
    padding: 24px;
  }
`;

const Brand = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;

  .logo {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: var(--gradient-primary);
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    font-weight: 700;
  }

  .name {
    font-size: 17px;
    font-weight: 700;
    color: var(--color-foreground);
    line-height: 1.2;

    em {
      font-style: normal;
      color: var(--color-primary);
    }
  }

  .slogan {
    font-size: 12px;
    color: var(--color-muted-foreground);
  }
`;

const RightArea = styled.div`
  display: flex;
  align-items: center;
  gap: 20px;
`;

const UserChip = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: var(--radius-md);

  &:hover {
    background: var(--primary-50);
  }

  .uname {
    font-size: 14px;
    color: var(--color-foreground);
  }
`;

const ContentInner = styled.div`
  max-width: 1400px;
  margin: 0 auto;
`;

/** 三端切换：个人端走小程序（置灰），企业端另开标签页，开发者端为当前端 */
const PortalSwitch: React.FC = () => {
  return (
    <Segmented
      value="developer"
      options={[
        {
          label: (
            <Tooltip title="请使用小程序访问">
              <span style={{ padding: '0 8px' }}>个人端</span>
            </Tooltip>
          ),
          value: 'personal',
          disabled: true,
        },
        { label: <span style={{ padding: '0 8px' }}>企业端</span>, value: 'enterprise' },
        { label: <span style={{ padding: '0 8px' }}>🛡 开发者端</span>, value: 'developer' },
      ]}
      onChange={(val) => {
        if (val === 'enterprise') {
          // 与企业端同域不同子路径，新标签页打开
          window.open('/enterprise/', '_blank');
        }
      }}
    />
  );
};

const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const profile = getProfile();

  const handleLogout = () => {
    clearSession();
    navigate('/login', { replace: true });
  };

  return (
    <StyledLayout>
      <Header>
        <Brand>
          <div className="logo">我</div>
          <div>
            <div className="name">
              我值一点<em>·开发者端</em>
            </div>
            <div className="slogan">客户成功看板</div>
          </div>
        </Brand>

        <RightArea>
          <PortalSwitch />
          <Dropdown
            menu={{
              items: [
                {
                  key: 'logout',
                  icon: <LogoutOutlined />,
                  label: '退出登录',
                  onClick: handleLogout,
                },
              ],
            }}
            placement="bottomRight"
          >
            <UserChip>
              <Avatar style={{ background: 'var(--gradient-primary)' }} icon={<UserOutlined />}>
                {profile?.avatar || profile?.name?.charAt(0)}
              </Avatar>
              <span className="uname">{profile?.name || '开发者'}</span>
            </UserChip>
          </Dropdown>
        </RightArea>
      </Header>
      <Content>
        <ContentInner>{children}</ContentInner>
      </Content>
    </StyledLayout>
  );
};

export default Layout;
