import React, { useEffect, useState, useCallback } from 'react';
import { Card, Table, Select, Input, Button, Space, Tag, Progress, message } from 'antd';
import { SearchOutlined, ReloadOutlined } from '@ant-design/icons';
import styled from 'styled-components';
import { getTaskList } from '../../services/api/enterpriseApi';

const { Search } = Input;
const { Option } = Select;

const TasksContainer = styled.div`
  .filter-section {
    display: flex;
    gap: var(--space-4);
    margin-bottom: var(--space-6);
    flex-wrap: wrap;
    align-items: center;
  }

  .search-input {
    max-width: 360px;
    width: 100%;
  }

  .filter-select {
    max-width: 160px;
    width: 100%;
  }

  .task-card {
    margin-bottom: var(--space-4);
  }

  .task-title {
    font-weight: 500;
  }

  .reward-amount {
    color: var(--color-accent);
    font-weight: 600;
  }

  .progress-bar {
    margin-top: var(--space-2);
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

  const fetchTasks = useCallback(async () => {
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
  }, [filters]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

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
      render: (text: string) => <span className="task-title">{text}</span>,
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
        return <Tag className="category-tag">{categoryMap[category] || category}</Tag>;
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
        const statusMap: Record<string, { className: string; text: string }> = {
          open: { className: 'status-badge--default', text: '待认领' },
          in_progress: { className: 'status-badge--info', text: '进行中' },
          pending: { className: 'status-badge--warning', text: '待认证' },
          completed: { className: 'status-badge--success', text: '已完成' },
          cancelled: { className: 'status-badge--error', text: '已取消' },
        };
        const { className, text } = statusMap[status] || { className: 'status-badge--default', text: '未知' };
        return <Tag className={`status-badge ${className}`}>{text}</Tag>;
      },
    },
    {
      title: '进度',
      dataIndex: 'progress',
      key: 'progress',
      width: '15%',
      render: (progress: number) => (
        <Progress
          className="progress-bar"
          percent={progress}
          size="small"
          strokeColor={
            progress < 30
              ? 'var(--color-error)'
              : progress < 70
              ? 'var(--color-warning)'
              : 'var(--color-success)'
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
        <span className="reward-amount">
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
      <div className="page-header">
        <h2 className="page-title">任务管理</h2>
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
          className="search-input"
        />
        <Select
          placeholder="任务状态"
          size="middle"
          value={filters.status}
          onChange={handleStatusChange}
          className="filter-select"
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
          className="filter-select"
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
        <div className="table-responsive">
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
        </div>
      </Card>
    </TasksContainer>
  );
};

export default Tasks;
