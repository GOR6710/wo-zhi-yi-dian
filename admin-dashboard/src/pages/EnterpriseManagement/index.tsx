import React, { useState, useEffect } from 'react'
import { Table, Input, Button, Space, Popconfirm, Modal, Form, Select, Card } from 'antd'
import { SearchOutlined, EditOutlined, DeleteOutlined, EyeOutlined } from '@ant-design/icons'
import { styled } from 'styled-components'
import './index.css'

interface EnterpriseManagementProps {
}

interface Enterprise {
  id: string
  name: string
  memberCount: number
  taskCount: number
  totalPoints: number
  status: 'active' | 'disabled'
  created_at: string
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

const EnterpriseManagement: React.FC<EnterpriseManagementProps> = () => {
  const [enterprises, setEnterprises] = useState<Enterprise[]>([])
  const [loading, setLoading] = useState(false)
  // const [searchText, setSearchText] = useState('')
  const [isModalVisible, setIsModalVisible] = useState(false)
  const [editingEnterprise, setEditingEnterprise] = useState<Enterprise | null>(null)
  const [form] = Form.useForm()

  useEffect(() => {
    loadEnterprises()
  }, [])

  const loadEnterprises = async () => {
    setLoading(true)
    try {
      // 模拟API请求
      await new Promise(resolve => setTimeout(resolve, 1000))

      const mockEnterprises: Enterprise[] = Array.from({ length: 15 }, (_, index) => ({
        id: `enterprise_${index + 1}`,
        name: `企业${index + 1}`,
        memberCount: Math.floor(Math.random() * 200) + 10,
        taskCount: Math.floor(Math.random() * 500) + 50,
        totalPoints: Math.floor(Math.random() * 500000) + 10000,
        status: index % 15 === 0 ? 'disabled' : 'active',
        created_at: new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000).toISOString()
      }))

      setEnterprises(mockEnterprises)
    } catch (error) {
      console.error('加载企业列表失败:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleSearch = (_value: string) => {
    // 这里可以添加搜索逻辑
  }

  const handleEdit = (enterprise: Enterprise) => {
    setEditingEnterprise(enterprise)
    form.setFieldsValue(enterprise)
    setIsModalVisible(true)
  }

  const handleDelete = (enterpriseId: string) => {
    // 这里添加删除企业的逻辑
    setEnterprises(enterprises.filter(enterprise => enterprise.id !== enterpriseId))
  }

  const handleModalOk = async () => {
    try {
      const values = await form.validateFields()
      // 这里添加更新企业信息的逻辑
      setEnterprises(enterprises.map(enterprise =>
        enterprise.id === editingEnterprise?.id ? { ...enterprise, ...values } : enterprise
      ))
      setIsModalVisible(false)
      setEditingEnterprise(null)
    } catch (error) {
      console.error('表单验证失败:', error)
    }
  }

  const handleModalCancel = () => {
    setIsModalVisible(false)
    setEditingEnterprise(null)
  }

  const columns = [
    {
      title: '企业ID',
      dataIndex: 'id',
      key: 'id',
      width: 80,
      render: (text: string) => <span style={{ fontSize: '12px' }}>{text}</span>
    },
    {
      title: '企业名称',
      dataIndex: 'name',
      key: 'name',
      width: 120
    },
    {
      title: '成员数量',
      dataIndex: 'memberCount',
      key: 'memberCount',
      width: 80
    },
    {
      title: '任务数量',
      dataIndex: 'taskCount',
      key: 'taskCount',
      width: 80
    },
    {
      title: '总积分',
      dataIndex: 'totalPoints',
      key: 'totalPoints',
      width: 100,
      render: (points: number) => <span style={{ color: '#f5222d' }}>
        {points.toLocaleString()}
      </span>
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 80,
      render: (status: string) => {
        const statusMap = {
          active: { text: '正常', color: 'green' },
          disabled: { text: '禁用', color: 'red' }
        }
        return <span style={{ color: statusMap[status as keyof typeof statusMap].color }}>
          {statusMap[status as keyof typeof statusMap].text}
        </span>
      }
    },
    {
      title: '注册时间',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 120,
      render: (time: string) => new Date(time).toLocaleString()
    },
    {
      title: '操作',
      key: 'actions',
      width: 120,
      render: (_: any, record: Enterprise) => (
        <Space size="small">
          <Button
            icon={<EyeOutlined />}
            size="small"
            onClick={() => console.log('查看企业详情', record)}
          />
          <Button
            icon={<EditOutlined />}
            size="small"
            onClick={() => handleEdit(record)}
          />
          <Popconfirm
            title="确定要删除该企业吗？"
            onConfirm={() => handleDelete(record.id)}
            okText="确定"
            cancelText="取消"
          >
            <Button icon={<DeleteOutlined />} size="small" danger />
          </Popconfirm>
        </Space>
      )
    }
  ]

  return (
    <div>
      <h1 style={{ marginBottom: '24px' }}>企业管理</h1>

      {/* 搜索和操作区域 */}
      <StyledCard>
        <Space>
          <Input.Search
            placeholder="搜索企业"
            allowClear
            enterButton={<Button icon={<SearchOutlined />}>搜索</Button>}
            size="middle"
            onSearch={handleSearch}
            onChange={(e) => handleSearch(e.target.value)}
            style={{ width: '300px' }}
          />
          <Button type="primary">添加企业</Button>
          <Button onClick={loadEnterprises}>刷新</Button>
        </Space>
      </StyledCard>

      {/* 企业列表 */}
      <StyledCard>
        <Table
          dataSource={enterprises}
          columns={columns}
          rowKey="id"
          loading={loading}
          bordered
          pagination={{
            pageSize: 10,
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total) => `共 ${total} 条数据`,
            position: ['bottomRight']
          }}
        />
      </StyledCard>

      {/* 编辑企业模态框 */}
      <Modal
        title="编辑企业信息"
        visible={isModalVisible}
        onOk={handleModalOk}
        onCancel={handleModalCancel}
        width={600}
      >
        <Form
          form={form}
          layout="vertical"
        >
          <Form.Item
            name="name"
            label="企业名称"
            rules={[{ required: true, message: '请输入企业名称' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="memberCount"
            label="成员数量"
            rules={[{ required: true, message: '请输入成员数量' }]}
          >
            <Input type="number" min="1" max="10000" />
          </Form.Item>
          <Form.Item
            name="taskCount"
            label="任务数量"
            rules={[{ required: true, message: '请输入任务数量' }]}
          >
            <Input type="number" min="0" max="10000" />
          </Form.Item>
          <Form.Item
            name="totalPoints"
            label="总积分"
            rules={[{ required: true, message: '请输入总积分' }]}
          >
            <Input type="number" min="0" />
          </Form.Item>
          <Form.Item
            name="status"
            label="状态"
            rules={[{ required: true, message: '请选择企业状态' }]}
          >
            <Select>
              <Select.Option value="active">正常</Select.Option>
              <Select.Option value="disabled">禁用</Select.Option>
            </Select>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}

export default EnterpriseManagement
