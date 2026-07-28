import React, { useState, useEffect } from 'react'
import { Table, Input, Button, Space, Popconfirm, Modal, Form, Select, Card } from 'antd'
import { SearchOutlined, EditOutlined, DeleteOutlined, EyeOutlined } from '@ant-design/icons'
import { styled } from 'styled-components'
import './index.css'

interface TaskManagementProps {
}

interface Task {
  id: string
  title: string
  category: string
  difficulty: number
  points: number
  status: 'open' | 'claimed' | 'in_progress' | 'pending' | 'completed' | 'canceled'
  publisher_id: string
  publisher_name: string
  claimer_id: string
  claimer_name: string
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

const TaskManagement: React.FC<TaskManagementProps> = () => {
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(false)
  // const [searchText, setSearchText] = useState('')
  const [isModalVisible, setIsModalVisible] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [form] = Form.useForm()

  useEffect(() => {
    loadTasks()
  }, [])

  const loadTasks = async () => {
    setLoading(true)
    try {
      // 模拟API请求
      await new Promise(resolve => setTimeout(resolve, 1000))

      const categories = ['basic', 'life', 'learn', 'sale', 'biz']
      const statuses = ['open', 'claimed', 'in_progress', 'pending', 'completed', 'canceled']

      const mockTasks: Task[] = Array.from({ length: 30 }, (_, index) => ({
        id: `task_${index + 1}`,
        title: `任务${index + 1}`,
        category: categories[Math.floor(Math.random() * categories.length)],
        difficulty: Math.floor(Math.random() * 5) + 1,
        points: Math.floor(Math.random() * 200) + 50,
        status: statuses[Math.floor(Math.random() * statuses.length)] as 'open' | 'claimed' | 'in_progress' | 'pending' | 'completed' | 'canceled',
        publisher_id: `user_${Math.floor(Math.random() * 20) + 1}`,
        publisher_name: `用户${Math.floor(Math.random() * 20) + 1}`,
        claimer_id: index % 3 === 0 ? `user_${Math.floor(Math.random() * 20) + 1}` : '',
        claimer_name: index % 3 === 0 ? `用户${Math.floor(Math.random() * 20) + 1}` : '',
        created_at: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000).toISOString()
      }))

      setTasks(mockTasks)
    } catch (error) {
      console.error('加载任务列表失败:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleSearch = (_value: string) => {
    // 这里可以添加搜索逻辑
  }

  const handleEdit = (task: Task) => {
    setEditingTask(task)
    form.setFieldsValue(task)
    setIsModalVisible(true)
  }

  const handleDelete = (taskId: string) => {
    // 这里添加删除任务的逻辑
    setTasks(tasks.filter(task => task.id !== taskId))
  }

  const handleModalOk = async () => {
    try {
      const values = await form.validateFields()
      // 这里添加更新任务信息的逻辑
      setTasks(tasks.map(task =>
        task.id === editingTask?.id ? { ...task, ...values } : task
      ))
      setIsModalVisible(false)
      setEditingTask(null)
    } catch (error) {
      console.error('表单验证失败:', error)
    }
  }

  const handleModalCancel = () => {
    setIsModalVisible(false)
    setEditingTask(null)
  }

  const columns = [
    {
      title: '任务ID',
      dataIndex: 'id',
      key: 'id',
      width: 80,
      render: (text: string) => <span style={{ fontSize: '12px' }}>{text}</span>
    },
    {
      title: '任务标题',
      dataIndex: 'title',
      key: 'title',
      width: 120
    },
    {
      title: '分类',
      dataIndex: 'category',
      key: 'category',
      width: 80,
      render: (category: string) => {
        const categoryMap = {
          basic: '基础任务',
          life: '生活任务',
          learn: '学习任务',
          sale: '销售任务',
          biz: '商业任务'
        }
        return categoryMap[category as keyof typeof categoryMap]
      }
    },
    {
      title: '难度',
      dataIndex: 'difficulty',
      key: 'difficulty',
      width: 60,
      render: (difficulty: number) => {
        const colors = ['green', 'blue', 'orange', 'red', 'purple']
        const stars = '★'.repeat(difficulty) + '☆'.repeat(5 - difficulty)
        return <span style={{ color: colors[difficulty - 1] }}>{stars}</span>
      }
    },
    {
      title: '积分',
      dataIndex: 'points',
      key: 'points',
      width: 80,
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
          open: { text: '待接单', color: 'blue' },
          claimed: { text: '已接单', color: 'orange' },
          in_progress: { text: '进行中', color: 'orange' },
          pending: { text: '待审核', color: 'orange' },
          completed: { text: '已完成', color: 'green' },
          canceled: { text: '已取消', color: 'red' }
        }
        return <span style={{ color: statusMap[status as keyof typeof statusMap].color }}>
          {statusMap[status as keyof typeof statusMap].text}
        </span>
      }
    },
    {
      title: '发布者',
      dataIndex: 'publisher_name',
      key: 'publisher_name',
      width: 100
    },
    {
      title: '接单人',
      dataIndex: 'claimer_name',
      key: 'claimer_name',
      width: 100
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
      render: (_: any, record: Task) => (
        <Space size="small">
          <Button
            icon={<EyeOutlined />}
            size="small"
            onClick={() => console.log('查看任务详情', record)}
          />
          <Button
            icon={<EditOutlined />}
            size="small"
            onClick={() => handleEdit(record)}
          />
          <Popconfirm
            title="确定要删除该任务吗？"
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
      <h1 style={{ marginBottom: '24px' }}>任务管理</h1>

      {/* 搜索和操作区域 */}
      <StyledCard>
        <Space>
          <Input.Search
            placeholder="搜索任务"
            allowClear
            enterButton={<Button icon={<SearchOutlined />}>搜索</Button>}
            size="middle"
            onSearch={handleSearch}
            onChange={(e) => handleSearch(e.target.value)}
            style={{ width: '300px' }}
          />
          <Button type="primary">添加任务</Button>
          <Button onClick={loadTasks}>刷新</Button>
        </Space>
      </StyledCard>

      {/* 任务列表 */}
      <StyledCard>
        <Table
          dataSource={tasks}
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

      {/* 编辑任务模态框 */}
      <Modal
        title="编辑任务信息"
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
            name="title"
            label="任务标题"
            rules={[{ required: true, message: '请输入任务标题' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="category"
            label="分类"
            rules={[{ required: true, message: '请选择任务分类' }]}
          >
            <Select>
              <Select.Option value="basic">基础任务</Select.Option>
              <Select.Option value="life">生活任务</Select.Option>
              <Select.Option value="learn">学习任务</Select.Option>
              <Select.Option value="sale">销售任务</Select.Option>
              <Select.Option value="biz">商业任务</Select.Option>
            </Select>
          </Form.Item>
          <Form.Item
            name="difficulty"
            label="难度"
            rules={[{ required: true, message: '请选择任务难度' }]}
          >
            <Select>
              <Select.Option value="1">★☆☆☆☆</Select.Option>
              <Select.Option value="2">★★☆☆☆</Select.Option>
              <Select.Option value="3">★★★☆☆</Select.Option>
              <Select.Option value="4">★★★★☆</Select.Option>
              <Select.Option value="5">★★★★★</Select.Option>
            </Select>
          </Form.Item>
          <Form.Item
            name="points"
            label="积分"
            rules={[{ required: true, message: '请输入任务积分' }]}
          >
            <Input type="number" min="1" max="1000" />
          </Form.Item>
          <Form.Item
            name="status"
            label="状态"
            rules={[{ required: true, message: '请选择任务状态' }]}
          >
            <Select>
              <Select.Option value="open">待接单</Select.Option>
              <Select.Option value="claimed">已接单</Select.Option>
              <Select.Option value="in_progress">进行中</Select.Option>
              <Select.Option value="pending">待审核</Select.Option>
              <Select.Option value="completed">已完成</Select.Option>
              <Select.Option value="canceled">已取消</Select.Option>
            </Select>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}

export default TaskManagement
