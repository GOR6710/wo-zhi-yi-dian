import React, { useEffect, useState } from 'react';
import { Card, List, Avatar, Button, Tag, Modal, Form, Input, message } from 'antd';
import { CheckOutlined, CloseOutlined, UserOutlined } from '@ant-design/icons';
import styled from 'styled-components';
import { getApprovalList, approveTask, rejectTask } from '../../services/api/enterpriseApi';

const ApprovalContainer = styled.div`
  .approval-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 24px;
  }

  .approval-list {
    margin-bottom: 24px;
  }

  .task-card {
    display: flex;
    align-items: center;
    padding: 16px;
    margin-bottom: 12px;
    border-radius: 8px;
    background: #fff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
    transition: all 0.2s;

    &:hover {
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    }
  }

  .task-info {
    flex: 1;
    margin-left: 16px;
  }

  .task-title {
    font-size: 16px;
    font-weight: 600;
    color: #1a1a1a;
    margin-bottom: 8px;
  }

  .task-meta {
    display: flex;
    gap: 16px;
    margin-bottom: 12px;
    font-size: 14px;
    color: #666;
  }

  .task-description {
    font-size: 14px;
    color: #888;
    line-height: 1.5;
    margin-bottom: 12px;
  }

  .approval-actions {
    display: flex;
    gap: 8px;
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
      <div className="approval-header">
        <h2 style={{ margin: 0 }}>审批中心</h2>
        <Button type="default" onClick={fetchApprovalTasks} loading={loading}>
          刷新
        </Button>
      </div>

      <List
        className="approval-list"
        loading={loading}
        dataSource={tasks}
        renderItem={(task) => (
          <Card bordered={false} className="task-card">
            <div style={{ display: 'flex', alignItems: 'center', width: '100%' }}>
              <Avatar
                className="task-avatar"
                style={{ backgroundColor: '#7c3aed' }}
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
                  type="default"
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
