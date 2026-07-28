import React, { useState, useEffect } from 'react'
import { Table, Input, Button, Space, Popconfirm, Modal, Form, Select, Card } from 'antd'
import { SearchOutlined, EditOutlined, DeleteOutlined, EyeOutlined } from '@ant-design/icons'
import { styled } from 'styled-components'
import './index.css'

interface PermissionManagementProps {
}

interface Role {
  id: string
  name: string
  description: string
  permissions: string[]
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

const PermissionManagement: React.FC<PermissionManagementProps> = () => {
  const [roles, setRoles] = useState<Role[]>([])
  const [loading, setLoading] = useState(false)
  // const [searchText, setSearchText] = useState('')
  const [isModalVisible, setIsModalVisible] = useState(false)
  const [editingRole, setEditingRole] = useState<Role | null>(null)
  const [form] = Form.useForm()

  useEffect(() => {
    loadRoles()
  }, [])

  const loadRoles = async () => {
    setLoading(true)
    try {
      // 模拟API请求
      await new Promise(resolve => setTimeout(resolve, 1000))

      const mockRoles: Role[] = [
        {
          id: 'role_1',
          name: '系统管理员',
          description: '拥有系统所有权限',
          permissions: ['用户管理', '企业管理', '任务管理', '积分管理', '系统配置', '权限管理', '操作日志'],
          created_at: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
        },
        {
          id: 'role_2',
          name: '运营人员',
          description: '负责用户和企业管理',
          permissions: ['用户管理', '企业管理', '任务管理', '积分管理'],
          created_at: new Date(Date.now() - 25 * 24 * 60 * 60 * 1000).toISOString()
        },
        {
          id: 'role_3',
          name: '数据分析人员',
          description: '负责数据查看和分析',
          permissions: ['数据看板', '用户管理', '企业管理', '任务管理', '积分管理'],
          created_at: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString()
        },
        {
          id: 'role_4',
          name: '开发人员',
          description: '负责系统开发和测试',
          permissions: ['系统配置', '权限管理', '操作日志'],
          created_at: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString()
        }
      ]

      setRoles(mockRoles)
    } catch (error) {
      console.error('加载角色列表失败:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleSearch = (_value: string) => {
    // 这里可以添加搜索逻辑
  }

  const handleEdit = (role: Role) => {
    setEditingRole(role)
    form.setFieldsValue(role)
    setIsModalVisible(true)
  }

  const handleDelete = (roleId: string) => {
    // 这里添加删除角色的逻辑
    setRoles(roles.filter(role => role.id !== roleId))
  }

  const handleModalOk = async () => {
    try {
      const values = await form.validateFields()
      // 这里添加更新角色信息的逻辑
      setRoles(roles.map(role =>
        role.id === editingRole?.id ? { ...role, ...values } : role
      ))
      setIsModalVisible(false)
      setEditingRole(null)
    } catch (error) {
      console.error('表单验证失败:', error)
    }
  }

  const handleModalCancel = () => {
    setIsModalVisible(false)
    setEditingRole(null)
  }

  const columns = [
    {
      title: '角色ID',
      dataIndex: 'id',
      key: 'id',
      width: 80,
      render: (text: string) => <span style={{ fontSize: '12px' }}>{text}</span>
    },
    {
      title: '角色名称',
      dataIndex: 'name',
      key: 'name',
      width: 100
    },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      width: 150
    },
    {
      title: '权限列表',
      dataIndex: 'permissions',
      key: 'permissions',
      width: 200,
      render: (permissions: string[]) => (
        <div>
          {permissions.slice(0, 3).map((perm, index) => (
            <span key={index} style={{ display: 'inline-block', marginRight: '8px' }}>
              <span style={{
                backgroundColor: '#e6f7ff',
                color: '#1890ff',
                padding: '2px 6px',
                borderRadius: '4px',
                fontSize: '12px'
              }}>
                {perm}
              </span>
            </span>
          ))}
          {permissions.length > 3 && (
            <span style={{ fontSize: '12px', color: '#8c8c8c' }}>
              等{permissions.length}个权限
            </span>
          )}
        </div>
      )
    },
    {
      title: '创建时间',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 120,
      render: (time: string) => new Date(time).toLocaleString()
    },
    {
      title: '操作',
      key: 'actions',
      width: 120,
      render: (_: any, record: Role) => (
        <Space size="small">
          <Button
            icon={<EyeOutlined />}
            size="small"
            onClick={() => console.log('查看角色详情', record)}
          />
          <Button
            icon={<EditOutlined />}
            size="small"
            onClick={() => handleEdit(record)}
          />
          <Popconfirm
            title="确定要删除该角色吗？"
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
      <h1 style={{ marginBottom: '24px' }}>权限管理</h1>

      {/* 搜索和操作区域 */}
      <StyledCard>
        <Space>
          <Input.Search
            placeholder="搜索角色"
            allowClear
            enterButton={<Button icon={<SearchOutlined />}>搜索</Button>}
            size="middle"
            onSearch={handleSearch}
            onChange={(e) => handleSearch(e.target.value)}
            style={{ width: '300px' }}
          />
          <Button type="primary">添加角色</Button>
          <Button onClick={loadRoles}>刷新</Button>
        </Space>
      </StyledCard>

      {/* 角色列表 */}
      <StyledCard>
        <Table
          dataSource={roles}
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

      {/* 编辑角色模态框 */}
      <Modal
        title="编辑角色信息"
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
            label="角色名称"
            rules={[{ required: true, message: '请输入角色名称' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="description"
            label="描述"
            rules={[{ required: true, message: '请输入角色描述' }]}
          >
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item
            name="permissions"
            label="权限"
            rules={[{ required: true, message: '请选择角色权限' }]}
          >
            <Select mode="multiple">
              <Select.Option value="用户管理">用户管理</Select.Option>
              <Select.Option value="企业管理">企业管理</Select.Option>
              <Select.Option value="任务管理">任务管理</Select.Option>
              <Select.Option value="积分管理">积分管理</Select.Option>
              <Select.Option value="系统配置">系统配置</Select.Option>
              <Select.Option value="权限管理">权限管理</Select.Option>
              <Select.Option value="操作日志">操作日志</Select.Option>
              <Select.Option value="数据看板">数据看板</Select.Option>
            </Select>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}

export default PermissionManagement
