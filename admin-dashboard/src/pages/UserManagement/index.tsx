import React, { useState, useEffect } from 'react'
import { Table, Input, Button, Space, Popconfirm, Modal, Form, Select, Card } from 'antd'
import { SearchOutlined, EditOutlined, DeleteOutlined, EyeOutlined } from '@ant-design/icons'
import { styled } from 'styled-components'
import './index.css'

interface UserManagementProps {
}

interface User {
  id: string
  nickname: string
  avatar: string
  role: 'user' | 'leader' | 'admin'
  level: number
  points: number
  totalSignIns: number
  consecutiveDays: number
  achievementCount: number
  status: 'active' | 'disabled'
  lastLoginAt: string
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

const UserManagement: React.FC<UserManagementProps> = () => {
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(false)
  // const [searchText, setSearchText] = useState('')
  const [isModalVisible, setIsModalVisible] = useState(false)
  const [editingUser, setEditingUser] = useState<User | null>(null)
  const [form] = Form.useForm()

  useEffect(() => {
    loadUsers()
  }, [])

  const loadUsers = async () => {
    setLoading(true)
    try {
      // 模拟API请求
      await new Promise(resolve => setTimeout(resolve, 1000))

      const mockUsers: User[] = Array.from({ length: 20 }, (_, index) => ({
        id: `user_${index + 1}`,
        nickname: `用户${index + 1}`,
        avatar: '',
        role: index % 3 === 0 ? 'leader' : 'user',
        level: Math.floor(Math.random() * 20) + 1,
        points: Math.floor(Math.random() * 10000),
        totalSignIns: Math.floor(Math.random() * 365),
        consecutiveDays: Math.floor(Math.random() * 30),
        achievementCount: Math.floor(Math.random() * 50),
        status: index % 10 === 0 ? 'disabled' : 'active',
        lastLoginAt: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000).toISOString()
      }))

      setUsers(mockUsers)
    } catch (error) {
      console.error('加载用户列表失败:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleSearch = (_value: string) => {
    // 这里可以添加搜索逻辑
  }

  const handleEdit = (user: User) => {
    setEditingUser(user)
    form.setFieldsValue(user)
    setIsModalVisible(true)
  }

  const handleDelete = (userId: string) => {
    // 这里添加删除用户的逻辑
    setUsers(users.filter(user => user.id !== userId))
  }

  const handleModalOk = async () => {
    try {
      const values = await form.validateFields()
      // 这里添加更新用户信息的逻辑
      setUsers(users.map(user =>
        user.id === editingUser?.id ? { ...user, ...values } : user
      ))
      setIsModalVisible(false)
      setEditingUser(null)
    } catch (error) {
      console.error('表单验证失败:', error)
    }
  }

  const handleModalCancel = () => {
    setIsModalVisible(false)
    setEditingUser(null)
  }

  const columns = [
    {
      title: '用户ID',
      dataIndex: 'id',
      key: 'id',
      width: 80,
      render: (text: string) => <span style={{ fontSize: '12px' }}>{text}</span>
    },
    {
      title: '昵称',
      dataIndex: 'nickname',
      key: 'nickname',
      width: 120
    },
    {
      title: '角色',
      dataIndex: 'role',
      key: 'role',
      width: 80,
      render: (role: string) => {
        const colors = {
          user: 'blue',
          leader: 'orange',
          admin: 'red'
        }
        return <span style={{ color: colors[role as keyof typeof colors] }}>
          {role === 'user' ? '用户' : role === 'leader' ? '管理者' : '管理员'}
        </span>
      }
    },
    {
      title: '等级',
      dataIndex: 'level',
      key: 'level',
      width: 60,
      render: (level: number) => <span style={{ color: '#faad14', fontWeight: 'bold' }}>
        Lv.{level}
      </span>
    },
    {
      title: '积分',
      dataIndex: 'points',
      key: 'points',
      width: 100,
      render: (points: number) => <span style={{ color: '#f5222d' }}>
        {points.toLocaleString()}
      </span>
    },
    {
      title: '签到天数',
      dataIndex: 'totalSignIns',
      key: 'totalSignIns',
      width: 80
    },
    {
      title: '连续签到',
      dataIndex: 'consecutiveDays',
      key: 'consecutiveDays',
      width: 80
    },
    {
      title: '成就数',
      dataIndex: 'achievementCount',
      key: 'achievementCount',
      width: 80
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
      title: '最后登录',
      dataIndex: 'lastLoginAt',
      key: 'lastLoginAt',
      width: 120,
      render: (time: string) => new Date(time).toLocaleString()
    },
    {
      title: '操作',
      key: 'actions',
      width: 120,
      render: (_: any, record: User) => (
        <Space size="small">
          <Button
            icon={<EyeOutlined />}
            size="small"
            onClick={() => console.log('查看用户详情', record)}
          />
          <Button
            icon={<EditOutlined />}
            size="small"
            onClick={() => handleEdit(record)}
          />
          <Popconfirm
            title="确定要删除该用户吗？"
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
      <h1 style={{ marginBottom: '24px' }}>用户管理</h1>

      {/* 搜索和操作区域 */}
      <StyledCard>
        <Space>
          <Input.Search
            placeholder="搜索用户"
            allowClear
            enterButton={<Button icon={<SearchOutlined />}>搜索</Button>}
            size="middle"
            onSearch={handleSearch}
            onChange={(e) => handleSearch(e.target.value)}
            style={{ width: '300px' }}
          />
          <Button type="primary">添加用户</Button>
          <Button onClick={loadUsers}>刷新</Button>
        </Space>
      </StyledCard>

      {/* 用户列表 */}
      <StyledCard>
        <Table
          dataSource={users}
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

      {/* 编辑用户模态框 */}
      <Modal
        title="编辑用户信息"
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
            name="nickname"
            label="昵称"
            rules={[{ required: true, message: '请输入用户昵称' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="role"
            label="角色"
            rules={[{ required: true, message: '请选择用户角色' }]}
          >
            <Select>
              <Select.Option value="user">用户</Select.Option>
              <Select.Option value="leader">管理者</Select.Option>
              <Select.Option value="admin">管理员</Select.Option>
            </Select>
          </Form.Item>
          <Form.Item
            name="level"
            label="等级"
            rules={[{ required: true, message: '请输入用户等级' }]}
          >
            <Input type="number" min="1" max="100" />
          </Form.Item>
          <Form.Item
            name="points"
            label="积分"
            rules={[{ required: true, message: '请输入用户积分' }]}
          >
            <Input type="number" min="0" />
          </Form.Item>
          <Form.Item
            name="status"
            label="状态"
            rules={[{ required: true, message: '请选择用户状态' }]}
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

export default UserManagement
