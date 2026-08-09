import React, { useState } from 'react';
import { Card, Form, Input, Button, Alert, App as AntdApp, Modal } from 'antd';
import { BankOutlined, UserOutlined } from '@ant-design/icons';
import { useNavigate, Link } from 'react-router-dom';
import styled from 'styled-components';
import { register } from '../../services/api/enterpriseApi';

const RegisterContainer = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100dvh;
  background: var(--gradient-secondary);
  padding: var(--space-5);

  @media (max-width: 480px) {
    padding: var(--space-4);
  }
`;

const RegisterCard = styled(Card)`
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

const Register: React.FC = () => {
  const navigate = useNavigate();
  const { message } = AntdApp.useApp();
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [form] = Form.useForm();

  const handleSubmit = async (values: any) => {
    setLoading(true);
    setNotice('');
    try {
      const res = await register(String(values.orgName), String(values.nickname));
      if (!res.adminAccount) {
        throw new Error('注册成功但未返回管理员账号，请联系客服');
      }
      const { username, initialPassword } = res.adminAccount;

      Modal.success({
        title: '企业注册成功',
        width: 420,
        content: (
          <div style={{ lineHeight: 1.8 }}>
            <p>
              <strong>企业名称：</strong>
              {res.orgName}
            </p>
            <p>
              <strong>后台登录账号：</strong>
              <span style={{ userSelect: 'all', fontFamily: 'monospace' }}>{username}</span>
            </p>
            <p>
              <strong>初始密码：</strong>
              <span style={{ userSelect: 'all', fontFamily: 'monospace' }}>{initialPassword}</span>
            </p>
            <p style={{ color: '#d46b08' }}>
              请妥善保存以上信息，首次登录后请立即修改密码。
            </p>
          </div>
        ),
        okText: '去登录',
        onOk: () => navigate('/login', { replace: true }),
      });
    } catch (error: any) {
      const msg = error?.message || '注册失败，请稍后重试';
      setNotice(msg);
      message.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <RegisterContainer>
      <RegisterCard
        variant="borderless"
        title={
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <span>🏢</span>
            我值一点 · 企业注册
          </div>
        }
      >
        {notice && (
          <Alert
            type="error"
            message={notice}
            showIcon
            style={{ marginBottom: 20, borderRadius: 8 }}
          />
        )}

        <StyledForm
          form={form}
          name="register"
          onFinish={handleSubmit}
          autoComplete="off"
          size="large"
        >
          <Form.Item
            name="orgName"
            rules={[{ required: true, message: '请输入企业名称' }]}
          >
            <Input prefix={<BankOutlined />} placeholder="企业名称" autoComplete="organization" />
          </Form.Item>

          <Form.Item
            name="nickname"
            rules={[{ required: true, message: '请输入管理员姓名' }]}
          >
            <Input prefix={<UserOutlined />} placeholder="管理员姓名" autoComplete="name" />
          </Form.Item>

          <Form.Item style={{ marginBottom: 0 }}>
            <Button type="primary" htmlType="submit" loading={loading}>
              创建企业并开通后台账号
            </Button>
          </Form.Item>
        </StyledForm>

        <Footer>
          已有账号？<Link to="/login">立即登录</Link>
          <br />
          注册即创建新企业，您将成为企业管理员
        </Footer>
      </RegisterCard>
    </RegisterContainer>
  );
};

export default Register;
