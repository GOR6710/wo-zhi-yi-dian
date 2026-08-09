import React, { useEffect, useState } from 'react';
import { Card, List, Avatar, Button, Tag, Modal, Form, Input, message } from 'antd';
import { CheckOutlined, CloseOutlined, UserOutlined } from '@ant-design/icons';
import styled from 'styled-components';
import { getApprovalList, approveTask, rejectTask } from '../../services/api/enterpriseApi';

const ApprovalContainer = styled.div`
  .approval-list {
    margin-bottom: var(--space-6);
  }

  .task-card {
    margin-bottom: var(--space-3);
    transition: var(--transition-base);

    &:hover {
      box-shadow: var(--shadow-2);
    }
  }

  .task-content {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }

  .task-avatar {
    flex-shrink: 0;
    background: var(--gradient-avatar) !important;
    color: var(--color-primary-foreground) !important;
  }

  .task-info {
    flex: 1;
    min-width: 0;
  }

  .task-title {
    font-size: var(--font-size-body);
    font-weight: var(--font-weight-h4);
    color: var(--color-foreground);
    margin-bottom: var(--space-2);
  }

  .task-meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    margin-bottom: var(--space-3);
    font-size: var(--font-size-body);
    color: var(--color-muted-foreground);
  }

  .task-description {
    font-size: var(--font-size-body);
    color: var(--color-muted-foreground);
    line-height: var(--line-height-body);
    margin-bottom: var(--space-3);
  }

  .approval-actions {
    display: flex;
    gap: var(--space-2);
    flex-shrink: 0;
  }

  @media (max-width: 768px) {
    .task-content {
      flex-direction: column;
      align-items: stretch;
    }

    .task-info {
      margin-top: var(--space-4);
    }

    .approval-actions {
      width: 100%;
      margin-top: var(--space-4);
      flex-direction: column;
    }

    .approval-actions .ant-btn {
      width: 100%;
    }
  }
`;

const Approval: React.FC = () => {
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [rejectModalVisible, setRejectModalVisible] = useState(false);
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState('');

  useEffect(() => {
    fetchApprovalTasks();
  }, []);

  const fetchApprovalTasks = async () => {
    setLoading(true);
    try {
      const response = await getApprovalList({});
      const data = response as any;
      setTasks(data.list || []);
    } catch (error) {
      message.error('获取待审批任务失败');
      console.error('获取待审批任务失败:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (taskId: string) => {
    try {
      await approveTask(taskId);
      message.success('任务审批通过');
      fetchApprovalTasks();
    } catch (error) {
      message.error('审批失败');
      console.error('审批失败:', error);
    }
  };

  const handleReject = async () => {
    if (!selectedTask || !rejectReason.trim()) {
      message.error('请填写驳回原因');
      return;
    }

    try {
      await rejectTask(selectedTask._id, rejectReason);
      message.success('任务已驳回');
      setRejectModalVisible(false);
      setSelectedTask(null);
      setRejectReason('');
      fetchApprovalTasks();
    } catch (error) {
      message.error('驳回失败');
      console.error('驳回失败:', error);
    }
  };

  const openRejectModal = (task: any) => {
    setSelectedTask(task);
    setRejectModalVisible(true);
  };

  return (
    <ApprovalContainer>
      <div className="page-header">
        <h2 className="page-title">审批中心</h2>
        <Button type="default" onClick={fetchApprovalTasks} loading={loading}>
          刷新
        </Button>
      </div>

      <List
        className="approval-list"
        loading={loading}
        dataSource={tasks}
        renderItem={(task) => (
          <Card
            bordered={false}
            bodyStyle={{ padding: 0 }}
            className="content-card task-card"
          >
            <div className="task-content">
              <Avatar
                className="task-avatar"
                icon={<UserOutlined />}
              >
                {task.publisherName?.charAt(0)}
              </Avatar>
              <div className="task-info">
                <div className="task-title">{task.title}</div>
                <div className="task-meta">
                  <span>
                    发布者：{task.publisherName || '匿名'}
                  </span>
                  <span>
                    部门：{task.publisherDept || '—'}
                  </span>
                  <span>
                    悬赏：¥{task.rewardAmount.toLocaleString()}
                  </span>
                  <Tag color="blue">
                    {task.starLevel}星任务
                  </Tag>
                </div>
                {task.description && (
                  <div className="task-description">
                    {task.description}
                  </div>
                )}
              </div>
              <div className="approval-actions">
                <Button
                  type="primary"
                  icon={<CheckOutlined />}
                  onClick={() => handleApprove(task._id)}
                >
                  通过
                </Button>
                <Button
                  danger
                  icon={<CloseOutlined />}
                  onClick={() => openRejectModal(task)}
                >
                  驳回
                </Button>
              </div>
            </div>
          </Card>
        )}
      />

      {/* 驳回任务模态框 */}
      <Modal
        title="驳回任务"
        visible={rejectModalVisible}
        onOk={handleReject}
        onCancel={() => setRejectModalVisible(false)}
        okText="确认驳回"
        cancelText="取消"
        okButtonProps={{ danger: true }}
      >
        <Form layout="vertical">
          <Form.Item
            label="任务名称"
            name="taskName"
            initialValue={selectedTask?.title}
          >
            <Input disabled />
          </Form.Item>
          <Form.Item
            label="驳回原因"
            name="rejectReason"
            rules={[{ required: true, message: '请填写驳回原因' }]}
          >
            <Input.TextArea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="请输入驳回原因..."
              rows={4}
            />
          </Form.Item>
        </Form>
      </Modal>
    </ApprovalContainer>
  );
};

export default Approval;
