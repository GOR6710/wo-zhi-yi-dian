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
      width: '20%',
      render: (text: string) => <span className="task-title">{text}</span>,
    },
    {
      title: '分类',
      dataIndex: 'category',
      key: 'category',
      width: '9%',
      render: (category: string) => {
        // 分类编码到中文显示名的映射（小程序端真实编码为 biz；business 为历史别名兜底）
        const categoryMap: Record<string, string> = {
          basic: '基础任务',
          biz: '商业任务',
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
      width: '7%',
      // 按星级渲染对应数量的星号 emoji
      render: (starLevel: number) => '⭐'.repeat(starLevel),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: '10%',
      render: (status: string) => {
        // 状态编码到 Tag 样式与中文文本的映射
        const statusMap: Record<string, { className: string; text: string }> = {
          open: { className: 'status-badge--default', text: '待认领' },
          in_progress: { className: 'status-badge--info', text: '进行中' },
          pending: { className: 'status-badge--warning', text: '待认证' },
          completed: { className: 'status-badge--success', text: '已完成' },
          cancelled: { className: 'status-badge--error', text: '已取消' },
        };
        // 未知状态使用默认样式兜底
        const { className, text } = statusMap[status] || { className: 'status-badge--default', text: '未知' };
        return <Tag className={`status-badge ${className}`}>{text}</Tag>;
      },
    },
    {
      title: '认领进度',
      dataIndex: 'claimedCount',
      key: 'claimProgress',
      width: '14%',
      /**
       * 渲染认领进度列：显示「已认领/上限」文字 + 小型进度条 + 满员 Tag
       * @param {number} _claimedCount 已认领人数（使用 record 中的完整数据而非单字段）
       * @param {any} record 当前行任务数据
       * @returns {JSX.Element} 进度列 UI
       */
      render: (_claimedCount: number, record: any) => {
        // 从任务记录中解构多人认领字段（历史数据降级保护：缺省值为单人任务 0/1）
        const maxClaimants: number = Number(record.maxClaimants) || 1;
        const claimedCount: number = Number(record.claimedCount) || 0;
        const isFull: boolean = !!record.isFull || claimedCount >= maxClaimants;
        const isMultiClaim: boolean = !!record.isMultiClaim || maxClaimants > 1;
        // 计算进度百分比（0~100），避免除以 0
        const percent = maxClaimants > 0 ? Math.min(100, Math.round((claimedCount / maxClaimants) * 100)) : 0;

        return (
          <div style={{ minWidth: 0 }}>
            {/* 顶部状态栏：人数文字 + 多人/满员标签 */}
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 500 }}>
                {claimedCount}/{maxClaimants} 人
              </span>
              {/* 多人任务在人数旁显示「协作」标签，方便管理员识别 */}
              {isMultiClaim && (
                <Tag color="blue" style={{ margin: 0 }}>
                  协作
                </Tag>
              )}
              {/* 满员时显示「满员」红色标签，视觉上醒目 */}
              {isFull && (
                <Tag color="red" style={{ margin: 0 }}>
                  满员
                </Tag>
              )}
            </div>
            {/* 小型进度条：根据进度百分比显示不同颜色 */}
            <Progress
              className="progress-bar"
              percent={percent}
              size="small"
              showInfo={false}
              strokeColor={
                isFull
                  ? 'var(--color-success)'    // 满员 → 绿色（招募完成）
                  : percent < 30
                  ? 'var(--color-error)'      // 招募初期 → 红色（缺口大）
                  : percent < 70
                  ? 'var(--color-warning)'    // 招募中期 → 橙色
                  : 'var(--color-primary)'    // 招募后期 → 蓝色（即将满员）
              }
            />
          </div>
        );
      },
    },
    {
      title: '任务进度',
      dataIndex: 'progress',
      key: 'progress',
      width: '12%',
      /**
       * 渲染任务本身的里程碑/提交进度条（与认领进度区分）
       * @param {number} progress 任务内部进度百分比（0~100）
       * @returns {JSX.Element} 进度条 UI
       */
      render: (progress: number) => {
        // 老数据可能无 progress 字段，做 0 值兜底
        const p = Number(progress) || 0;
        return (
          <Progress
            className="progress-bar"
            percent={p}
            size="small"
            strokeColor={
              p < 30
                ? 'var(--color-error)'
                : p < 70
                ? 'var(--color-warning)'
                : 'var(--color-success)'
            }
          />
        );
      },
    },
    {
      title: '悬赏',
      dataIndex: 'rewardAmount',
      key: 'rewardAmount',
      width: '9%',
      render: (amount: number) => (
        <span className="reward-amount">
          ¥{Number(amount || 0).toLocaleString()}
        </span>
      ),
    },
    {
      title: '操作',
      key: 'action',
      width: '19%',
      render: (_: any, record: any) => (
        <Space size="middle">
          <Button size="small" type="link">
            查看详情
          </Button>
          {/* 多人任务补充「协作名单」入口按钮，后续可接入认领者列表弹窗 */}
          {record.isMultiClaim && (
            <Button size="small" type="link">
              协作名单({record.claimedCount})
            </Button>
          )}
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
          <Option value="biz">商业任务</Option>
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
