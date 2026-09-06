import React, { useCallback, useEffect, useState } from 'react';
import { Card, List, Avatar, Button, Tag, Modal, Input, Empty, Alert, Space, App } from 'antd';
import {
  CheckOutlined,
  CloseOutlined,
  UserOutlined,
  TeamOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import styled from 'styled-components';
import {
  getOrgRequests,
  reviewOrgJoin,
  reviewAdminRequest,
} from '../../services/api/enterpriseApi';
import type { OrgRequestItem } from '../../services/api/enterpriseApi';
import { useSession } from '../../contexts/SessionContext';

const Page = styled.div`
  .req-list {
    margin-bottom: var(--space-4);
  }

  .req-card {
    margin-bottom: var(--space-3);
    transition: var(--transition-base);

    &:hover {
      box-shadow: var(--shadow-2);
    }
  }

  .req-row {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }

  .req-avatar {
    flex-shrink: 0;
    background: var(--gradient-avatar) !important;
    color: var(--color-primary-foreground) !important;
  }

  .req-info {
    flex: 1;
    min-width: 0;
  }

  .req-name {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-body);
    font-weight: var(--font-weight-h4);
    color: var(--color-foreground);
    margin-bottom: var(--space-1);
  }

  .req-meta {
    font-size: var(--font-size-caption);
    color: var(--color-muted-foreground);
    line-height: 1.6;
  }

  .req-actions {
    display: flex;
    gap: var(--space-2);
    flex-shrink: 0;
  }

  @media (max-width: 768px) {
    .req-row {
      flex-direction: column;
      align-items: stretch;
    }

    .req-actions {
      width: 100%;
      flex-direction: column;
    }

    .req-actions .ant-btn {
      width: 100%;
    }
  }
`;

/** ISO / Date → 'YYYY-MM-DD HH:mm'（CST，固定 +8，避免服务器与浏览器时区不一致） */
function formatCST(v: string | null | undefined): string {
  if (!v) return '—';
  const d = new Date(v);
  if (isNaN(d.getTime())) return '—';
  const cst = new Date(d.getTime() + 8 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${cst.getUTCFullYear()}-${p(cst.getUTCMonth() + 1)}-${p(cst.getUTCDate())} ${p(
    cst.getUTCHours()
  )}:${p(cst.getUTCMinutes())}`;
}

type TabKey = 'join' | 'admin';

const MemberApproval: React.FC = () => {
  const { message, modal } = App.useApp();
  const { refresh: refreshSession } = useSession();

  const [tab, setTab] = useState<TabKey>('join');
  const [orgName, setOrgName] = useState('');
  const [joinRequests, setJoinRequests] = useState<OrgRequestItem[]>([]);
  const [adminRequests, setAdminRequests] = useState<OrgRequestItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [forbidden, setForbidden] = useState('');

  // 拒绝弹窗
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<OrgRequestItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchList = useCallback(async () => {
    setLoading(true);
    setForbidden('');
    try {
      const data = await getOrgRequests();
      setOrgName(data.orgName || '');
      setJoinRequests(data.joinRequests || []);
      setAdminRequests(data.adminRequests || []);
    } catch (error: any) {
      const msg = error?.message || '待审批列表加载失败';
      if (error?.code === 403) {
        setForbidden(msg);
      } else {
        message.error(msg);
      }
      console.error('[MemberApproval] 加载失败:', error);
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const currentList = tab === 'join' ? joinRequests : adminRequests;

  const handleApprove = (item: OrgRequestItem) => {
    modal.confirm({
      title: tab === 'join' ? '批准加入申请' : '批准管理员身份申请',
      icon: tab === 'join' ? <TeamOutlined /> : <SafetyCertificateOutlined />,
      content:
        tab === 'join'
          ? `确认批准「${item.nickname}」加入「${orgName}」？通过后他将正式成为企业员工。`
          : `确认授予「${item.nickname}」管理员身份？通过后他可管理企业成员与任务，同时保留员工身份，并自动开通企业后台账号。`,
      okText: '确认批准',
      cancelText: '再想想',
      onOk: async () => {
        await submitReview(item, 'approve', '');
      },
    });
  };

  const openReject = (item: OrgRequestItem) => {
    setRejectTarget(item);
    setRejectReason('');
    setRejectOpen(true);
  };

  const submitReview = async (
    item: OrgRequestItem,
    decision: 'approve' | 'reject',
    reason: string
  ) => {
    setSubmitting(true);
    try {
      const res =
        tab === 'join'
          ? await reviewOrgJoin(item.openid, decision, reason)
          : await reviewAdminRequest(item.openid, decision, reason);

      if (decision === 'approve') {
        if (res?.adminAccount) {
          modal.success({
            title: '已授予管理员身份',
            content: (
              <div>
                <p style={{ marginBottom: 8 }}>
                  已为「{item.nickname}」开通企业后台账号，请把初始密码交给他本人：
                </p>
                <p style={{ marginBottom: 4 }}>
                  账号：<b>{res.adminAccount.username}</b>
                </p>
                <p style={{ marginBottom: 4 }}>
                  初始密码：<b>{res.adminAccount.initialPassword}</b>
                </p>
                <p style={{ color: '#F79009', marginBottom: 0 }}>
                  首次登录后将强制修改密码。
                </p>
              </div>
            ),
            okText: '我已记录',
          });
        } else {
          message.success(res?.message || '已批准');
        }
      } else {
        const purge = res?.purge;
        const parts: string[] = [];
        if (purge) {
          if (purge.releasedTasks) parts.push(`释放任务 ${purge.releasedTasks} 个`);
          if (purge.pointsDeducted) parts.push(`扣回积分 ${purge.pointsDeducted}`);
          if (purge.expDeducted) parts.push(`扣回成长值 ${purge.expDeducted}`);
        }
        message.success(
          (res?.message || '已拒绝') + (parts.length ? `（${parts.join('，')}）` : '')
        );
      }

      setRejectOpen(false);
      setRejectTarget(null);
      await fetchList();
      await refreshSession();
    } catch (error: any) {
      message.error(error?.message || '操作失败，请稍后重试');
      console.error('[MemberApproval] 审批失败:', error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      message.error('请填写拒绝理由，该理由会同步给其他审批人');
      return;
    }
    await submitReview(rejectTarget, 'reject', rejectReason.trim());
  };

  const renderItem = (item: OrgRequestItem) => (
    <Card bordered={false} className="content-card req-card">
      <div className="req-row">
        <Avatar className="req-avatar" size={44} icon={<UserOutlined />}>
          {(item.nickname || '?').charAt(0)}
        </Avatar>
        <div className="req-info">
          <div className="req-name">
            <span>{item.nickname || '未命名用户'}</span>
            {tab === 'join' ? (
              <Tag color="blue">申请加入</Tag>
            ) : (
              <Tag color="purple">申请管理员</Tag>
            )}
          </div>
          <div className="req-meta">
            <div>
              部门：{item.dept || '—'} · 岗位：{item.position || '—'}
            </div>
            <div>
              申请时间：{formatCST(item.requestedAt)}
              {tab === 'join' ? ' · 未审批前可正常使用员工功能' : ''}
            </div>
          </div>
        </div>
        <div className="req-actions">
          <Button
            type="primary"
            icon={<CheckOutlined />}
            onClick={() => handleApprove(item)}
            disabled={submitting}
          >
            通过
          </Button>
          <Button danger icon={<CloseOutlined />} onClick={() => openReject(item)}>
            拒绝
          </Button>
        </div>
      </div>
    </Card>
  );

  return (
    <Page>
      <div className="page-header">
        <div>
          <h2 className="page-title">成员审批</h2>
          <div className="page-subtitle">
            {orgName ? `${orgName} · ` : ''}
            加入申请 {joinRequests.length} 条 · 管理员申请 {adminRequests.length} 条
          </div>
        </div>
        <Button onClick={fetchList} loading={loading}>
          刷新
        </Button>
      </div>

      {forbidden ? (
        <Alert
          type="warning"
          showIcon
          message={forbidden}
          description="只有企业创始人或管理员可以审批成员申请。如需权限，请联系企业创始人。"
          style={{ marginBottom: 'var(--space-4)' }}
        />
      ) : null}

      <div style={{ marginBottom: 'var(--space-4)' }}>
        <Space size="middle" wrap>
          <Button
            type={tab === 'join' ? 'primary' : 'default'}
            icon={<TeamOutlined />}
            onClick={() => setTab('join')}
          >
            加入申请（{joinRequests.length}）
          </Button>
          <Button
            type={tab === 'admin' ? 'primary' : 'default'}
            icon={<SafetyCertificateOutlined />}
            onClick={() => setTab('admin')}
          >
            管理员申请（{adminRequests.length}）
          </Button>
        </Space>
      </div>

      <List
        className="req-list"
        loading={loading}
        dataSource={currentList}
        locale={{
          emptyText: (
            <Empty
              description={
                loading ? '加载中…' : tab === 'join' ? '暂无加入申请' : '暂无管理员申请'
              }
            />
          ),
        }}
        renderItem={renderItem}
      />

      <Modal
        title={tab === 'join' ? '拒绝加入申请' : '拒绝管理员申请'}
        open={rejectOpen}
        onOk={handleReject}
        onCancel={() => {
          setRejectOpen(false);
          setRejectTarget(null);
        }}
        okText="确认拒绝"
        cancelText="取消"
        okButtonProps={{ danger: true, loading: submitting }}
        confirmLoading={submitting}
      >
        <p style={{ marginBottom: 12 }}>
          成员：<b>{rejectTarget?.nickname || '—'}</b>
        </p>
        {tab === 'join' ? (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 12 }}
            message="拒绝后不可撤销"
            description="该成员将失去本企业员工身份，他在本企业期间产生的任务、提交、笔记、打卡、积分与成长值净收益都会被清空（加入前的个人积累会保留），并会收到婉转通知。"
          />
        ) : (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            message="拒绝后他将保持员工身份，可稍后重新申请。"
          />
        )}
        <Input.TextArea
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder="请填写拒绝理由，会同步给其他审批人"
          rows={4}
          maxLength={100}
          showCount
        />
      </Modal>
    </Page>
  );
};

export default MemberApproval;
