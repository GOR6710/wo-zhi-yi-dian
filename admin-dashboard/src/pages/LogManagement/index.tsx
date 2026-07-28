import React, { useState, useEffect } from 'react'
import { Table, Input, Button, Space, Popconfirm, Modal, Form, Select, Card } from 'antd'
import { SearchOutlined, EditOutlined, DeleteOutlined, EyeOutlined } from '@ant-design/icons'
import { styled } from 'styled-components'
import './index.css'

interface LogManagementProps {
}

interface Log {
  id: string
  admin_id: string
  admin_name: string
  action: string
  target_type: string
  target_id: string
  target_name: string
  details: string
  ip_address: string
  user_agent: string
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

const LogManagement: React.FC<LogManagementProps> = () => {
  const [logs, setLogs] = useState<Log[]>([])
  const [loading, setLoading] = useState(false)
  // const [searchText, setSearchText] = useState('')
  const [isModalVisible, setIsModalVisible] = useState(false)
  const [editingLog, setEditingLog] = useState<Log | null>(null)
  const [form] = Form.useForm()

  useEffect(() => {
    loadLogs()
  }, [])

  const loadLogs = async () => {
    setLoading(true)
    try {
      // 模拟API请求
      await new Promise(resolve => setTimeout(resolve, 1000))

      const actions = ['登录', '查看', '编辑', '删除', '搜索', '导出', '导入']
      const targetTypes = ['用户', '企业', '任务', '积分', '系统']

      const mockLogs: Log[] = Array.from({ length: 50 }, (_, index) => ({
        id: `log_${index + 1}`,
        admin_id: `admin_${Math.floor(Math.random() * 5) + 1}`,
        admin_name: `管理员${Math.floor(Math.random() * 5) + 1}`,
        action: actions[Math.floor(Math.random() * actions.length)],
        target_type: targetTypes[Math.floor(Math.random() * targetTypes.length)],
        target_id: `target_${Math.floor(Math.random() * 100) + 1}`,
        target_name: `目标${Math.floor(Math.random() * 100) + 1}`,
        details: '详细操作记录',
        ip_address: `192.168.1.${Math.floor(Math.random() * 255)}`,
        user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        created_at: new Date(Date.now() - Math.random() * 24 * 60 * 60 * 1000).toISOString()
      }))

      setLogs(mockLogs)
    } catch (error) {
      console.error('加载操作日志失败:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleSearch = (_value: string) => {
    // 这里可以添加搜索逻辑
  }

  const handleEdit = (log: Log) => {
    setEditingLog(log)
    form.setFieldsValue(log)
    setIsModalVisible(true)
  }

  const handleDelete = (logId: string) => {
    // 这里添加删除日志的逻辑
    setLogs(logs.filter(log => log.id !== logId))
  }

  const handleModalOk = async () => {
    try {
      const values = await form.validateFields()
      // 这里添加更新日志信息的逻辑
      setLogs(logs.map(log =>
        log.id === editingLog?.id ? { ...log, ...values } : log
      ))
      setIsModalVisible(false)
      setEditingLog(null)
    } catch (error) {
      console.error('表单验证失败:', error)
    }
  }

  const handleModalCancel = () => {
    setIsModalVisible(false)
    setEditingLog(null)
  }

  const columns = [
    {
      title: '日志ID',
      dataIndex: 'id',
      key: 'id',
      width: 80,
      render: (text: string) => <span style={{ fontSize: '12px' }}>{text}</span>
    },
    {
      title: '操作人',
      dataIndex: 'admin_name',
      key: 'admin_name',
      width: 80
    },
    {
      title: '操作类型',
      dataIndex: 'action',
      key: 'action',
      width: 60,
      render: (action: string) => {
        const colors = {
          '登录': 'blue',
          '查看': 'green',
          '编辑': 'orange',
          '删除': 'red',
          '搜索': 'blue',
          '导出': 'green',
          '导入': 'orange'
        }
        return <span style={{ color: colors[action as keyof typeof colors] }}>
          {action}
        </span>
      }
    },
    {
      title: '目标类型',
      dataIndex: 'target_type',
      key: 'target_type',
      width: 60
    },
    {
      title: '目标ID',
      dataIndex: 'target_id',
      key: 'target_id',
      width: 80,
      render: (text: string) => <span style={{ fontSize: '12px' }}>{text}</span>
    },
    {
      title: '目标名称',
      dataIndex: 'target_name',
      key: 'target_name',
      width: 80
    },
    {
      title: '详细信息',
      dataIndex: 'details',
      key: 'details',
      width: 120
    },
    {
      title: 'IP地址',
      dataIndex: 'ip_address',
      key: 'ip_address',
      width: 80
    },
    {
      title: '操作时间',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 120,
      render: (time: string) => new Date(time).toLocaleString()
    },
    {
      title: '操作',
      key: 'actions',
      width: 120,
      render: (_: any, record: Log) => (
        <Space size="small">
          <Button
            icon={<EyeOutlined />}
            size="small"
            onClick={() => console.log('查看日志详情', record)}
          />
          <Button
            icon={<EditOutlined />}
            size="small"
            onClick={() => handleEdit(record)}
          />
          <Popconfirm
            title="确定要删除该日志吗？"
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
      <h1 style={{ marginBottom: '24px' }}>操作日志</h1>

      {/* 搜索和操作区域 */}
      <StyledCard>
        <Space>
          <Input.Search
            placeholder="搜索日志"
            allowClear
            enterButton={<Button icon={<SearchOutlined />}>搜索</Button>}
            size="middle"
            onSearch={handleSearch}
            onChange={(e) => handleSearch(e.target.value)}
            style={{ width: '300px' }}
          />
          <Button type="primary">导出日志</Button>
          <Button onClick={loadLogs}>刷新</Button>
        </Space>
      </StyledCard>

      {/* 操作日志列表 */}
      <StyledCard>
        <Table
          dataSource={logs}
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

      {/* 编辑操作日志模态框 */}
      <Modal
        title="编辑操作日志"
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
            name="admin_name"
            label="操作人"
            rules={[{ required: true, message: '请输入操作人' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="action"
            label="操作类型"
            rules={[{ required: true, message: '请选择操作类型' }]}
          >
            <Select>
              <Select.Option value="登录">登录</Select.Option>
              <Select.Option value="查看">查看</Select.Option>
              <Select.Option value="编辑">编辑</Select.Option>
              <Select.Option value="删除">删除</Select.Option>
              <Select.Option value="搜索">搜索</Select.Option>
              <Select.Option value="导出">导出</Select.Option>
              <Select.Option value="导入">导入</Select.Option>
            </Select>
          </Form.Item>
          <Form.Item
            name="target_type"
            label="目标类型"
            rules={[{ required: true, message: '请选择目标类型' }]}
          >
            <Select>
              <Select.Option value="用户">用户</Select.Option>
              <Select.Option value="企业">企业</Select.Option>
              <Select.Option value="任务">任务</Select.Option>
              <Select.Option value="积分">积分</Select.Option>
              <Select.Option value="系统">系统</Select.Option>
            </Select>
          </Form.Item>
          <Form.Item
            name="target_name"
            label="目标名称"
            rules={[{ required: true, message: '请输入目标名称' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="details"
            label="详细信息"
            rules={[{ required: true, message: '请输入详细信息' }]}
          >
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}

export default LogManagement
