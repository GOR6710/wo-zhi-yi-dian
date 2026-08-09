import React, { useEffect, useState } from 'react';
import { Card, Form, Input, Button, Alert, App as AntdApp } from 'antd';
import { UserOutlined, LockOutlined } from '@ant-design/icons';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import styled from 'styled-components';
import { saveSession, clearSession, isLoggedIn } from '../../utils/auth/auth';
import { login } from '../../services/api/enterpriseApi';

const LoginContainer = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  /* 移动端浏览器地址栏会吃掉 100vh，用 dvh 更准确 */
  min-height: 100dvh;
  background: var(--gradient-secondary);
  padding: var(--space-5);

  @media (max-width: 480px) {
    padding: var(--space-4);
  }
`;

const LoginCard = styled(Card)`
  width: 100%;
  max-width: 420px;
  box-shadow: var(--shadow-4);
  border-radius: var(--radius-xl);

  .ant-card-head {
    background: var(--gradient-primary);
    border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    text-align: center;
    border-bottom: none;
  }

  .ant-card-head-title {
    color: var(--color-primary-foreground);
    font-size: var(--font-size-h4);
    font-weight: var(--font-weight-h3);
    padding: var(--space-5) 0;
  }

  .ant-card-body {
    padding: var(--space-8);
  }

  @media (max-width: 480px) {
    .ant-card-body {
      padding: var(--space-5);
    }
  }
`;

const StyledForm = styled(Form)`
  .ant-form-item {
    margin-bottom: var(--space-5);
  }

  .ant-input-affix-wrapper {
    border-radius: var(--radius-md);
  }

  .ant-btn-primary {
    width: 100%;
  }
`;

const Footer = styled.div`
  margin-top: var(--space-5);
  text-align: center;
  font-size: var(--font-size-caption);
  color: var(--color-muted-foreground);
  line-height: 1.8;
`;

const Login: React.FC = () => {
  const navigate = useNavigate();
  const locationHook = useLocation();
  const { message } = AntdApp.useApp();
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    // 被动跳转过来时给出原因提示（如登录过期）
    const params = new URLSearchParams(locationHook.search);
    const reason = params.get('reason');
    if (reason === 'expired') {
      setNotice('登录状态已失效，请重新登录');
    }
    // 进入登录页即清理残留会话，避免半登录状态
    if (!isLoggedIn()) {
      clearSession();
    }
  }, [locationHook.search]);

  const handleSubmit = async (values: any) => {
    setLoading(true);
    setNotice('');
    try {
      const res = await login(String(values.username).trim(), String(values.password));
      saveSession(res.token, res.expiresAt, res.user);
      message.success(`欢迎回来，${res.user.name}`);
      if (res.mustChangePassword) {
        message.warning('您正在使用初始密码，请尽快在「个人设置」中修改', 6);
      }
      navigate('/dashboard', { replace: true });
    } catch (error: any) {
      const msg = error?.message || '登录失败，请稍后重试';
      setNotice(msg);
      message.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <LoginContainer>
      <LoginCard
        variant="borderless"
        title={
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <span>💼</span>
            我值一点 · 企业后台
          </div>
        }
      >
        {notice && (
          <Alert
            type="error"
            message={
              <div>
                <div>{notice}</div>
                {String(notice).includes('EXCEED_AUTHORITY') && (
                  <div style={{ marginTop: 8 }}>
                    浏览器可能缓存了旧版本，请
                    <Button
                      type="link"
                      size="small"
                      onClick={() => window.location.reload()}
                      style={{ padding: 0, margin: '0 4px' }}
                    >
                      刷新页面
                    </Button>
                    或按 Ctrl+F5（Mac Cmd+Shift+R）强制刷新后再试。
                  </div>
                )}
              </div>
            }
            showIcon
            style={{ marginBottom: 20, borderRadius: 8 }}
          />
        )}

        <StyledForm name="login" onFinish={handleSubmit} autoComplete="off" size="large">
          <Form.Item
            name="username"
            rules={[{ required: true, message: '请输入账号' }]}
          >
            <Input prefix={<UserOutlined />} placeholder="管理员账号" autoComplete="username" />
          </Form.Item>

          <Form.Item name="password" rules={[{ required: true, message: '请输入密码' }]}>
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="密码"
              autoComplete="current-password"
            />
          </Form.Item>

          <Form.Item style={{ marginBottom: 0 }}>
            <Button type="primary" htmlType="submit" loading={loading}>
              登录
            </Button>
          </Form.Item>
        </StyledForm>

        <Footer>
          仅限企业管理员（主管 / 管理员角色）登录
          <br />
          还没有企业账号？<Link to="/register">立即注册开通</Link>
          <br />
          忘记密码请联系系统管理员重置
        </Footer>
      </LoginCard>
    </LoginContainer>
  );
};

export default Login;
