import React, { useCallback, useEffect, useState } from 'react';
import { Card, List, Badge, Button, Empty, Pagination, Tag, Switch, Space, App } from 'antd';
import { ReloadOutlined, CheckOutlined, ArrowRightOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import {
  getMessages,
  markMessageRead,
  markAllMessagesRead,
} from '../../services/api/enterpriseApi';
import type { MessageCategory, MessageItem } from '../../services/api/enterpriseApi';
import { useSession } from '../../contexts/SessionContext';

const Page = styled.div`
  .msg-filter-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    flex-wrap: wrap;
    margin-bottom: var(--space-4);
  }

  .msg-list {
    margin-bottom: var(--space-4);
  }

  .msg-card {
    margin-bottom: var(--space-3);
    transition: var(--transition-base);
    cursor: pointer;

    &:hover {
      box-shadow: var(--shadow-2);
    }
  }

  .msg-card--unread {
    border-left: 3px solid var(--color-primary);
  }

  .msg-row {
    display: flex;
    align-items: flex-start;
    gap: var(--space-4);
  }

  .msg-icon {
    flex-shrink: 0;
    width: 40px;
    height: 40px;
    border-radius: var(--radius-lg);
    background: var(--color-muted);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 20px;
  }

  .msg-body {
    flex: 1;
    min-width: 0;
  }

  .msg-title {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-body);
    font-weight: var(--font-weight-h4);
    color: var(--color-foreground);
    margin-bottom: var(--space-1);
  }

  .msg-content {
    font-size: var(--font-size-body);
    color: var(--color-muted-foreground);
    line-height: var(--line-height-body);
    word-break: break-word;
  }

  .msg-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-top: var(--space-3);
    flex-wrap: wrap;
  }

  .msg-time {
    font-size: var(--font-size-caption);
    color: var(--color-text-quaternary, var(--color-muted-foreground));
  }

  .unread-dot {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--color-primary);
    flex-shrink: 0;
  }

  .msg-note {
    margin-top: var(--space-2);
    font-size: var(--font-size-caption);
    color: var(--color-muted-foreground);
    background: var(--color-muted);
    border-radius: var(--radius-md);
    padding: var(--space-2) var(--space-3);
  }
`;

/** 分类标签 ↔ 后端 category 参数 */
const TABS: Array<{ key: 'all' | MessageCategory; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'review', label: '待处理审批' },
  { key: 'cert', label: '认证通知' },
  { key: 'system', label: '系统通知' },
];

const PAGE_SIZE = 10;

const Messages: React.FC = () => {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const { unreadMessages, refresh: refreshSession } = useSession();

  const [list, setList] = useState<MessageItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState<'all' | MessageCategory>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getMessages({ page, pageSize: PAGE_SIZE, category, unreadOnly });
      setList(data.list || []);
      setTotal(data.total || 0);
      setUnreadCount(data.unreadCount || 0);
    } catch (error: any) {
      message.error(error?.message || '消息列表加载失败');
      console.error('[Messages] 加载失败:', error);
    } finally {
      setLoading(false);
    }
  }, [page, category, unreadOnly, message]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const handleRead = async (item: MessageItem) => {
    if (item.read) return;
    try {
      const res = await markMessageRead(item.id);
      setList((prev) => prev.map((m) => (m.id === item.id ? { ...m, read: true } : m)));
      if (res?.unreadCount !== undefined) setUnreadCount(res.unreadCount);
      refreshSession();
    } catch (error) {
      console.error('[Messages] 标记已读失败:', error);
    }
  };

  const handleReadAll = async () => {
    try {
      await markAllMessagesRead();
      message.success('已将全部消息标记为已读');
      setUnreadCount(0);
      setList((prev) => prev.map((m) => ({ ...m, read: true })));
      refreshSession();
    } catch (error) {
      message.error('操作失败，请稍后重试');
      console.error('[Messages] 全部已读失败:', error);
    }
  };

  /** 消息里的跳转入口：网页端能处理的就跳，不能处理的给出提示 */
  const renderAction = (item: MessageItem) => {
    if (item.action === 'org_join_review' || item.action === 'admin_request_review') {
      return (
        <Button
          type="link"
          size="small"
          onClick={(e) => {
            e.stopPropagation();
            navigate('/members');
          }}
        >
          {item.action === 'org_join_review' ? '去审批加入申请' : '去审批管理员申请'}
          <ArrowRightOutlined />
        </Button>
      );
    }
    if (item.action === 'org_cert' || item.action === 'org_rejoin') {
      return (
        <div className="msg-note">
          {item.action === 'org_cert'
            ? '企业认证需上传营业执照，请在「我值一点」小程序中完成。'
            : '请让该成员在小程序中重新加入或创建企业。'}
        </div>
      );
    }
    return null;
  };

  return (
    <Page>
      <div className="page-header">
        <div>
          <h2 className="page-title">消息中心</h2>
          <div className="page-subtitle">
            {unreadMessages > 0 ? `当前有 ${unreadMessages} 条未读消息` : '暂无未读消息'}
          </div>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={fetchList} loading={loading}>
            刷新
          </Button>
          <Button
            icon={<CheckOutlined />}
            onClick={handleReadAll}
            disabled={unreadCount === 0}
          >
            全部已读
          </Button>
        </Space>
      </div>

      <div className="msg-filter-bar">
        <Space size="middle" wrap>
          {TABS.map((t) => (
            <Button
              key={t.key}
              type={category === t.key ? 'primary' : 'default'}
              size="small"
              onClick={() => {
                setCategory(t.key);
                setPage(1);
              }}
            >
              {t.label}
            </Button>
          ))}
        </Space>
        <Space size="small">
          <span style={{ fontSize: 14, color: 'var(--color-muted-foreground)' }}>仅看未读</span>
          <Switch
            checked={unreadOnly}
            onChange={(v) => {
              setUnreadOnly(v);
              setPage(1);
            }}
          />
        </Space>
      </div>

      <List
        className="msg-list"
        loading={loading}
        dataSource={list}
        locale={{
          emptyText: <Empty description={loading ? '加载中…' : '暂无消息'} />,
        }}
        renderItem={(item) => (
          <Card
            bordered={false}
            className={`content-card msg-card ${item.read ? '' : 'msg-card--unread'}`}
            onClick={() => handleRead(item)}
          >
            <div className="msg-row">
              <div className="msg-icon">{item.icon}</div>
              <div className="msg-body">
                <div className="msg-title">
                  {!item.read && <span className="unread-dot" />}
                  <span>{item.title}</span>
                  {item.category === 'review' && <Tag color="blue">待审批</Tag>}
                  {item.category === 'cert' && <Tag color="purple">企业认证</Tag>}
                  {item.read ? null : <Badge count="未读" style={{ backgroundColor: '#F79009' }} />}
                </div>
                <div className="msg-content">{item.content || '—'}</div>
                <div className="msg-footer">
                  <span className="msg-time">{item.createdAtText || ''}</span>
                  {renderAction(item)}
                </div>
              </div>
            </div>
          </Card>
        )}
      />

      {total > PAGE_SIZE && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Pagination
            current={page}
            pageSize={PAGE_SIZE}
            total={total}
            onChange={(p) => setPage(p)}
            showSizeChanger={false}
          />
        </div>
      )}
    </Page>
  );
};

export default Messages;
