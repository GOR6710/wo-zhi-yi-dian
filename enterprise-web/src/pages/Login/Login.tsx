import React, { useState } from 'react';
import { Card, Form, Input, Button, Checkbox, message } from 'antd';
import { UserOutlined, LockOutlined, WechatOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { setUserInfo, setToken } from '../../utils/auth/auth';

const LoginContainer = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  padding: 20px;
`;

const LoginCard = styled(Card)`
  width: 100%;
  max-width: 420px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  border-radius: 12px;

  .ant-card-head {
    background: linear-gradient(135deg, #ff6b35, #a855f7);
    color: #fff;
    border-radius: 12px 12px 0 0;
    text-align: center;
  }

  .ant-card-head-title {
    color: #fff;
    font-size: 20px;
    font-weight: 600;
  }

  .ant-card-body {
    padding: 32px;
  }
`;

const LoginForm = styled(Form)`
  .ant-form-item {
    margin-bottom: 20px;
  }

  .ant-form-item-label {
    font-weight: 500;
  }

  .ant-input-affix-wrapper {
    border-radius: 8px;
  }

  .ant-btn-primary {
    background: linear-gradient(135deg, #ff6b35, #a855f7);
    border: none;
    border-radius: 8px;
    height: 40px;
    font-size: 16px;
    font-weight: 600;
    width: 100%;
    margin-top: 8px;
  }

  .ant-btn-primary:hover {
    background: linear-gradient(135deg, #ff8c5a, #c084fc);
  }
`;

const WechatLoginButton = styled(Button)`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: #07c160;
  border: none;
  border-radius: 8px;
  height: 40px;
  font-size: 16px;
  font-weight: 600;
  width: 100%;
  margin-top: 16px;
  color: #fff;

  &:hover {
    background: #08974b;
    color: #fff;
  }
`;

const Separator = styled.div`
  display: flex;
  align-items: center;
  margin: 24px 0;

  .line {
    flex: 1;
    height: 1px;
    background: #e0e0e0;
  }

  .text {
    padding: 0 16px;
    color: #999;
    font-size: 14px;
  }
`;

const Login: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  // 表单提交
  const handleSubmit = async (values: any) => {
    setLoading(true);

    try {
      // 保存管理员 openid（后端 enterprise 云函数通过它识别管理员身份）
      const openid = (values.openid || '').trim();
      if (openid) {
        localStorage.setItem('admin_openid', openid);
      }

      // 模拟登录请求
      await new Promise((resolve) => setTimeout(resolve, 1000));

      // 模拟返回的用户信息和 token
      const userInfo = {
        id: '1',
        name: '王经理',
        avatar: '王',
        department: '销售部',
        role: 'admin',
      };
      const token = 'mock-token';

      // 存储用户信息和 token
      setUserInfo(userInfo);
      setToken(token);

      message.success('登录成功！');
      navigate('/dashboard');
    } catch (error) {
      message.error('登录失败，请检查用户名和密码');
      console.error('登录失败:', error);
    } finally {
      setLoading(false);
    }
  };

  // 微信登录
  const handleWechatLogin = () => {
    message.info('微信登录功能开发中...');
  };

  return (
    <LoginContainer>
      <LoginCard
        title={
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <span>💼</span>
            我值一点·企业后台
          </div>
        }
      >
        <LoginForm
          name="login"
          initialValues={{ remember: true, openid: localStorage.getItem('admin_openid') || '' }}
          onFinish={handleSubmit}
          autoComplete="off"
        >
          <Form.Item
            name="username"
            rules={[{ required: true, message: '请输入用户名' }]}
          >
            <Input
              prefix={<UserOutlined />}
              placeholder="用户名"
              size="large"
            />
          </Form.Item>

          <Form.Item
            name="password"
            rules={[{ required: true, message: '请输入密码' }]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="密码"
              size="large"
            />
          </Form.Item>

          <Form.Item
            name="openid"
            tooltip="开发模式必填：users 集合中 role 为 leader/admin 的账号 openid，用于后端识别管理员身份"
          >
            <Input
              prefix={<LockOutlined />}
              placeholder="管理员 OpenID（开发模式必填）"
              size="large"
            />
          </Form.Item>

          <Form.Item name="remember" valuePropName="checked">
            <Checkbox>记住我</Checkbox>
          </Form.Item>

          <Form.Item>
            <Button type="primary" htmlType="submit" loading={loading}>
              登录
            </Button>
          </Form.Item>

          <Separator>
            <div className="line" />
            <div className="text">或</div>
            <div className="line" />
          </Separator>

          <WechatLoginButton
            type="default"
            onClick={handleWechatLogin}
            icon={<WechatOutlined />}
          >
            微信快捷登录
          </WechatLoginButton>
        </LoginForm>
      </LoginCard>
    </LoginContainer>
  );
};

export default Login;
