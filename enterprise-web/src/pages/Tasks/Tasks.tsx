import React, { useEffect, useState } from 'react';
import { Card, Table, Select, Input, Button, Space, Tag, Progress, message } from 'antd';
import { SearchOutlined, ReloadOutlined } from '@ant-design/icons';
import styled from 'styled-components';
import { getTaskList } from '../../services/api/enterpriseApi';

const { Search } = Input;
const { Option } = Select;

const TasksContainer = styled.div`
  .tasks-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 24px;
  }

  .filter-section {
    display: flex;
    gap: 16px;
    margin-bottom: 24px;
    flex-wrap: wrap;
  }

  .task-card {
    margin-bottom: 16px;
  }

  .status-tag {
    border-radius: 4px;
    font-size: 12px;
    padding: 2px 8px;
  }

  .progress-bar {
    margin-top: 8px;
  }
`;

const Tasks: React.FC = () => {
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState({
    status: 'all',
    category: 'all',
    search: '',
  });

  useEffect(() => {
    fetchTasks();
  }, [filters]);

  const fetchTasks = async () => {
    setLoading(true);
    try {
      const params: any = {};
      if (filters.status !== 'all') params.status = filters.status;
      if (filters.category !== 'all') params.category = filters.category;

      const response = await getTaskList(params);
      const data = response as any;
      setTasks(data.list || []);
    } catch (error: any) {
      const msg = error?.message || String(error);
      message.error('获取任务列表失败：' + msg);
      console.error('获取任务列表失败:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (value: string) => {
    setFilters((prev) => ({ ...prev, search: value }));
  };

  const handleStatusChange = (value: string) => {
    setFilters((prev) => ({ ...prev, status: value }));
  };

  const handleCategoryChange = (value: string) => {
    setFilters((prev) => ({ ...prev, category: value }));
  };

  // 表格列配置
  const columns = [
    {
      title: '任务名称',
      dataIndex: 'title',
      key: 'title',
      width: '25%',
      render: (text: string) => <span style={{ fontWeight: 500 }}>{text}</span>,
    },
    {
      title: '分类',
      dataIndex: 'category',
      key: 'category',
      width: '12%',
      render: (category: string) => {
        const categoryMap: Record<string, string> = {
          basic: '基础任务',
          business: '商业任务',
          sale: '销售任务',
          project: '项目任务',
          learn: '学习任务',
          life: '生活任务',
          flash: '限时任务',
        };
        return <Tag color="blue">{categoryMap[category] || category}</Tag>;
      },
    },
    {
      title: '星级',
      dataIndex: 'starLevel',
      key: 'starLevel',
      width: '10%',
      render: (starLevel: number) => '⭐'.repeat(starLevel),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: '12%',
      render: (status: string) => {
        const statusMap: Record<string, { color: string; text: string }> = {
          open: { color: 'green', text: '进行中' },
          in_progress: { color: 'blue', text: '进行中' },
          pending: { color: 'orange', text: '待认证' },
          completed: { color: 'purple', text: '已完成' },
          cancelled: { color: 'red', text: '已取消' },
        };
        const { color, text } = statusMap[status] || { color: 'gray', text: '未知' };
        return <Tag color={color} className="status-tag">{text}</Tag>;
      },
    },
    {
      title: '进度',
      dataIndex: 'progress',
      key: 'progress',
      width: '15%',
      render: (progress: number) => (
        <Progress
          percent={progress}
          size="small"
          strokeColor={
            progress < 30 ? '#ef4444' : progress < 70 ? '#fbbf24' : '#10b981'
          }
        />
      ),
    },
    {
      title: '悬赏',
      dataIndex: 'rewardAmount',
      key: 'rewardAmount',
      width: '10%',
      render: (amount: number) => (
        <span style={{ color: '#ff6b35', fontWeight: 600 }}>
          ¥{amount.toLocaleString()}
        </span>
      ),
    },
    {
      title: '操作',
      key: 'action',
      width: '16%',
      render: (_: any, record: any) => (
        <Space size="middle">
          <Button size="small" type="link">
            查看详情
          </Button>
          {record.status === 'pending' && (
            <Button size="small" type="primary">
              认证
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <TasksContainer>
      <div className="tasks-header">
        <h2 style={{ margin: 0 }}>任务管理</h2>
        <Button
          type="default"
          icon={<ReloadOutlined />}
          onClick={fetchTasks}
          loading={loading}
        >
          刷新
        </Button>
      </div>

      <div className="filter-section">
        <Search
          placeholder="搜索任务名称"
          allowClear
          enterButton={<SearchOutlined />}
          size="middle"
          onSearch={handleSearch}
          style={{ width: 300 }}
        />
        <Select
          placeholder="任务状态"
          size="middle"
          value={filters.status}
          onChange={handleStatusChange}
          style={{ width: 150 }}
        >
          <Option value="all">全部状态</Option>
          <Option value="open">待认领</Option>
          <Option value="in_progress">进行中</Option>
          <Option value="pending">待认证</Option>
          <Option value="completed">已完成</Option>
          <Option value="cancelled">已取消</Option>
        </Select>
        <Select
          placeholder="任务分类"
          size="middle"
          value={filters.category}
          onChange={handleCategoryChange}
          style={{ width: 150 }}
        >
          <Option value="all">全部分类</Option>
          <Option value="basic">基础任务</Option>
          <Option value="business">商业任务</Option>
          <Option value="sale">销售任务</Option>
          <Option value="project">项目任务</Option>
          <Option value="learn">学习任务</Option>
          <Option value="life">生活任务</Option>
          <Option value="flash">限时任务</Option>
        </Select>
      </div>

      <Card bordered={false} className="task-card">
        <Table
          columns={columns}
          dataSource={tasks}
          rowKey="id"
          loading={loading}
          pagination={{
            pageSize: 10,
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total, range) =>
              `第 ${range[0]}-${range[1]} 条，共 ${total} 条`,
          }}
        />
      </Card>
    </TasksContainer>
  );
};

export default Tasks;
