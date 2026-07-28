import React, { useState, useEffect } from 'react'
import { Table, Input, Button, Space, Popconfirm, Modal, Form, Select, Card } from 'antd'
import { SearchOutlined, EditOutlined, DeleteOutlined, EyeOutlined } from '@ant-design/icons'
import { styled } from 'styled-components'
import './index.css'

interface PointManagementProps {
}

interface PointTransaction {
  id: string
  user_id: string
  user_name: string
  amount: number
  type: 'income' | 'expense'
  category: string
  description: string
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

const PointManagement: React.FC<PointManagementProps> = () => {
  const [transactions, setTransactions] = useState<PointTransaction[]>([])
  const [loading, setLoading] = useState(false)
  // const [searchText, setSearchText] = useState('')
  const [isModalVisible, setIsModalVisible] = useState(false)
  const [editingTransaction, setEditingTransaction] = useState<PointTransaction | null>(null)
  const [form] = Form.useForm()

  useEffect(() => {
    loadTransactions()
  }, [])

  const loadTransactions = async () => {
    setLoading(true)
    try {
      // 模拟API请求
      await new Promise(resolve => setTimeout(resolve, 1000))

      const types = ['income', 'expense']
      const categories = ['任务奖励', '签到奖励', '商城兑换', '违规扣除', '其他']

      const mockTransactions: PointTransaction[] = Array.from({ length: 50 }, (_, index) => ({
        id: `transaction_${index + 1}`,
        user_id: `user_${Math.floor(Math.random() * 20) + 1}`,
        user_name: `用户${Math.floor(Math.random() * 20) + 1}`,
        amount: Math.floor(Math.random() * 500) + 10,
        type: types[Math.floor(Math.random() * types.length)] as 'income' | 'expense',
        category: categories[Math.floor(Math.random() * categories.length)],
        description: '描述信息',
        created_at: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000).toISOString()
      }))

      setTransactions(mockTransactions)
    } catch (error) {
      console.error('加载积分流水失败:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleSearch = (_value: string) => {
    // 这里可以添加搜索逻辑
  }

  const handleEdit = (transaction: PointTransaction) => {
    setEditingTransaction(transaction)
    form.setFieldsValue(transaction)
    setIsModalVisible(true)
  }

  const handleDelete = (transactionId: string) => {
    // 这里添加删除积分流水的逻辑
    setTransactions(transactions.filter(transaction => transaction.id !== transactionId))
  }

  const handleModalOk = async () => {
    try {
      const values = await form.validateFields()
      // 这里添加更新积分流水的逻辑
      setTransactions(transactions.map(transaction =>
        transaction.id === editingTransaction?.id ? { ...transaction, ...values } : transaction
      ))
      setIsModalVisible(false)
      setEditingTransaction(null)
    } catch (error) {
      console.error('表单验证失败:', error)
    }
  }

  const handleModalCancel = () => {
    setIsModalVisible(false)
    setEditingTransaction(null)
  }

  const columns = [
    {
      title: '流水ID',
      dataIndex: 'id',
      key: 'id',
      width: 80,
      render: (text: string) => <span style={{ fontSize: '12px' }}>{text}</span>
    },
    {
      title: '用户ID',
      dataIndex: 'user_id',
      key: 'user_id',
      width: 80,
      render: (text: string) => <span style={{ fontSize: '12px' }}>{text}</span>
    },
    {
      title: '用户姓名',
      dataIndex: 'user_name',
      key: 'user_name',
      width: 80
    },
    {
      title: '金额',
      dataIndex: 'amount',
      key: 'amount',
      width: 80,
      render: (amount: number, record: PointTransaction) => (
        <span style={{
          color: record.type === 'income' ? 'green' : 'red',
          fontWeight: 'bold'
        }}>
          {record.type === 'income' ? '+' : '-'}{amount.toLocaleString()}
        </span>
      )
    },
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      width: 60,
      render: (type: string) => (
        <span style={{
          color: type === 'income' ? 'green' : 'red'
        }}>
          {type === 'income' ? '收入' : '支出'}
        </span>
      )
    },
    {
      title: '分类',
      dataIndex: 'category',
      key: 'category',
      width: 80
    },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      width: 120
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
      render: (_: any, record: PointTransaction) => (
        <Space size="small">
          <Button
            icon={<EyeOutlined />}
            size="small"
            onClick={() => console.log('查看流水详情', record)}
          />
          <Button
            icon={<EditOutlined />}
            size="small"
            onClick={() => handleEdit(record)}
          />
          <Popconfirm
            title="确定要删除该流水吗？"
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
      <h1 style={{ marginBottom: '24px' }}>积分管理</h1>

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
          <Button type="primary">手动调整积分</Button>
          <Button onClick={loadTransactions}>刷新</Button>
        </Space>
      </StyledCard>

      {/* 积分流水列表 */}
      <StyledCard>
        <Table
          dataSource={transactions}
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

      {/* 编辑积分流水模态框 */}
      <Modal
        title="编辑积分流水"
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
            name="user_name"
            label="用户姓名"
            rules={[{ required: true, message: '请输入用户姓名' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="amount"
            label="金额"
            rules={[{ required: true, message: '请输入金额' }]}
          >
            <Input type="number" min="1" max="10000" />
          </Form.Item>
          <Form.Item
            name="type"
            label="类型"
            rules={[{ required: true, message: '请选择类型' }]}
          >
            <Select>
              <Select.Option value="income">收入</Select.Option>
              <Select.Option value="expense">支出</Select.Option>
            </Select>
          </Form.Item>
          <Form.Item
            name="category"
            label="分类"
            rules={[{ required: true, message: '请选择分类' }]}
          >
            <Select>
              <Select.Option value="任务奖励">任务奖励</Select.Option>
              <Select.Option value="签到奖励">签到奖励</Select.Option>
              <Select.Option value="商城兑换">商城兑换</Select.Option>
              <Select.Option value="违规扣除">违规扣除</Select.Option>
              <Select.Option value="其他">其他</Select.Option>
            </Select>
          </Form.Item>
          <Form.Item
            name="description"
            label="描述"
            rules={[{ required: true, message: '请输入描述' }]}
          >
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}

export default PointManagement
