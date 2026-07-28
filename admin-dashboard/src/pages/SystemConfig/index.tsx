import React, { useState } from 'react'
import { Form, Input, Select, Switch, Button, Card } from 'antd'
import { SaveOutlined, ReloadOutlined } from '@ant-design/icons'
import { styled } from 'styled-components'
import './index.css'

interface SystemConfigProps {
}

const StyledCard = styled(Card)`
  margin-bottom: 24px;
  border-radius: 8px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1);

  .ant-card-head {
    border-bottom: 1px solid #f0f0f0;
  }

  .ant-card-head-title {
    font-size: 16px;
    font-weight: 600;
  }
`

const SystemConfig: React.FC<SystemConfigProps> = () => {
  const [form] = Form.useForm()
  const [loading, setLoading] = useState(false)

  // 初始化表单数据
  const initialValues = {
    platformName: '我值一点',
    platformDescription: '企业任务管理平台',
    customerServicePhone: '400-123-4567',
    customerServiceEmail: 'support@wzyi.com',
    maxPointsPerDay: 1000,
    signInPoints: 50,
    taskPointsRange: [10, 500],
    enableSignIn: true,
    enableShare: true,
    enableNotification: true,
    enableAI: false
  }

  const onFinish = async (values: any) => {
    setLoading(true)

    try {
      // 模拟保存请求
      await new Promise(resolve => setTimeout(resolve, 1000))

      console.log('保存成功:', values)
      // 这里可以添加成功提示
    } catch (error) {
      console.error('保存失败:', error)
      // 这里可以添加失败提示
    } finally {
      setLoading(false)
    }
  }

  const handleReset = () => {
    form.setFieldsValue(initialValues)
  }

  return (
    <div>
      <h1 style={{ marginBottom: '24px' }}>系统配置</h1>

      <StyledCard title="基本信息配置">
        <Form
          form={form}
          layout="vertical"
          onFinish={onFinish}
          initialValues={initialValues}
          size="middle"
        >
          <Form.Item
            name="platformName"
            label="平台名称"
            rules={[{ required: true, message: '请输入平台名称' }]}
          >
            <Input placeholder="请输入平台名称" />
          </Form.Item>

          <Form.Item
            name="platformDescription"
            label="平台描述"
            rules={[{ required: true, message: '请输入平台描述' }]}
          >
            <Input.TextArea rows={3} placeholder="请输入平台描述" />
          </Form.Item>

          <Form.Item
            name="customerServicePhone"
            label="客服电话"
            rules={[{ required: true, message: '请输入客服电话' }]}
          >
            <Input placeholder="请输入客服电话" />
          </Form.Item>

          <Form.Item
            name="customerServiceEmail"
            label="客服邮箱"
            rules={[{ required: true, message: '请输入客服邮箱' }]}
          >
            <Input placeholder="请输入客服邮箱" />
          </Form.Item>
        </Form>
      </StyledCard>

      <StyledCard title="积分规则配置">
        <Form
          form={form}
          layout="vertical"
          onFinish={onFinish}
          initialValues={initialValues}
          size="middle"
        >
          <Form.Item
            name="maxPointsPerDay"
            label="每日最大积分"
            rules={[{ required: true, message: '请输入每日最大积分' }]}
          >
            <Input type="number" min="1" max="10000" placeholder="请输入每日最大积分" />
          </Form.Item>

          <Form.Item
            name="signInPoints"
            label="签到积分"
            rules={[{ required: true, message: '请输入签到积分' }]}
          >
            <Input type="number" min="0" max="100" placeholder="请输入签到积分" />
          </Form.Item>

          <Form.Item
            name="taskPointsRange"
            label="任务积分范围"
            rules={[{ required: true, message: '请输入任务积分范围' }]}
          >
            <Select mode="multiple" placeholder="请输入任务积分范围">
              <Select.Option value="10-50">10-50积分</Select.Option>
              <Select.Option value="51-100">51-100积分</Select.Option>
              <Select.Option value="101-200">101-200积分</Select.Option>
              <Select.Option value="201-500">201-500积分</Select.Option>
            </Select>
          </Form.Item>
        </Form>
      </StyledCard>

      <StyledCard title="功能开关配置">
        <Form
          form={form}
          layout="vertical"
          onFinish={onFinish}
          initialValues={initialValues}
          size="middle"
        >
          <Form.Item
            name="enableSignIn"
            label="签到功能"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>

          <Form.Item
            name="enableShare"
            label="分享功能"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>

          <Form.Item
            name="enableNotification"
            label="通知功能"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>

          <Form.Item
            name="enableAI"
            label="AI功能"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
        </Form>
      </StyledCard>

      <div style={{ textAlign: 'center', marginTop: '32px' }}>
        <Button
          type="primary"
          icon={<SaveOutlined />}
          loading={loading}
          onClick={() => form.submit()}
          size="large"
          style={{ marginRight: '16px' }}
        >
          保存配置
        </Button>
        <Button
          icon={<ReloadOutlined />}
          onClick={handleReset}
          size="large"
        >
          重置
        </Button>
      </div>
    </div>
  )
}

export default SystemConfig
