import React, { useEffect, useState, useCallback } from 'react';
import { Avatar, Button, Empty, List, Skeleton, Tag, Tooltip, App as AntdApp } from 'antd';
import { PhoneOutlined, MessageOutlined } from '@ant-design/icons';
import styled from 'styled-components';
import { getFollowUpList, type FollowUpItem } from '../../services/api/developerApi';

const HeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--space-4);

  h3 {
    margin: 0;
    font-size: var(--font-size-h4);
    font-weight: var(--font-weight-h4);
    color: var(--color-foreground);
  }
`;

const FollowUpRow = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: 14px var(--space-5);
  background: #fff;
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-1);
  margin-bottom: var(--space-3);

  .info {
    flex: 1;
    min-width: 0;
  }

  .line1 {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 15px;
    font-weight: 600;
    color: var(--color-foreground);
  }

  .org {
    font-weight: 400;
    color: var(--color-muted-foreground);
    font-size: 13px;
  }

  .line2 {
    margin-top: 4px;
    font-size: 12px;
    color: var(--color-muted-foreground);
  }

  .actions {
    display: flex;
    gap: 8px;
    flex-shrink: 0;
  }
`;

/** 等级徽章配色（spec 8.4） */
const BADGE_COLORS: Record<string, string> = {
  C: 'default',
  B: 'blue',
  A: 'gold',
  S: 'red',
};

/** 最后活跃的人性化文案 */
function lastActiveText (iso: string | null, dormantDays: number): string {
  if (!iso) return '从未活跃';
  if (dormantDays <= 0) return '今天活跃';
  return `最后活跃：${dormantDays} 天前`;
}

/**
 * Tab2 跟进管理（Demo 图 3）：休眠员工清单，按休眠时长降序。
 * 「打电话」拨打的是该员工所属企业的联系人电话（users 无手机号字段，spec 6.6 注明）。
 */
const FollowUp: React.FC = () => {
  const { message } = AntdApp.useApp();
  const [list, setList] = useState<FollowUpItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getFollowUpList({ page: 1, pageSize: 50 });
      setList(res.list);
      setTotal(res.total);
    } catch (e: any) {
      setError(e?.message || '加载跟进列表失败');
      message.error(e?.message || '加载跟进列表失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <div className="data-banner">
        🔗 数据互通：待跟进员工来源于各企业活跃度上报（休眠 ≥ 3 天自动进入列表）。
      </div>

      <HeaderRow>
        <h3>📞 待跟进员工（按休眠时长排序）· {total} 人</h3>
      </HeaderRow>

      {loading ? (
        <div className="content-card">
          <Skeleton active avatar paragraph={{ rows: 2 }} />
          <Skeleton active avatar paragraph={{ rows: 2 }} />
          <Skeleton active avatar paragraph={{ rows: 2 }} />
        </div>
      ) : error ? (
        <div className="content-card" style={{ textAlign: 'center', padding: 60 }}>
          <Empty description={error}>
            <Button type="primary" onClick={load}>
              重试
            </Button>
          </Empty>
        </div>
      ) : list.length === 0 ? (
        <div className="content-card" style={{ textAlign: 'center', padding: 60 }}>
          <Empty description="暂无待跟进员工，所有用户保持活跃 🎉" />
        </div>
      ) : (
        <List
          dataSource={list}
          renderItem={(item) => (
            <FollowUpRow key={item.userId}>
              <Avatar size={44} style={{ background: 'var(--gradient-primary)', flexShrink: 0 }}>
                {item.avatar}
              </Avatar>
              <div className="info">
                <div className="line1">
                  {item.name}
                  <Tag color={BADGE_COLORS[item.levelBadge]}>{item.levelBadge}</Tag>
                  <span className="org">· {item.orgName}</span>
                </div>
                <div className="line2">
                  {item.dept || '未分配部门'} · 休眠 {item.dormantDays} 天 ·{' '}
                  {lastActiveText(item.lastActiveAt, item.dormantDays)}
                </div>
              </div>
              <div className="actions">
                {item.contactPhone ? (
                  <Button
                    type="primary"
                    shape="circle"
                    icon={<PhoneOutlined />}
                    href={`tel:${item.contactPhone}`}
                    title={`拨打企业联系人 ${item.contactPhone}`}
                  />
                ) : (
                  <Tooltip title="该企业未登记联系人电话">
                    <Button type="primary" shape="circle" icon={<PhoneOutlined />} disabled />
                  </Tooltip>
                )}
                <Tooltip title="请通过企业微信联系（站内消息二期接入）">
                  <Button shape="circle" icon={<MessageOutlined />} disabled />
                </Tooltip>
              </div>
            </FollowUpRow>
          )}
        />
      )}
    </div>
  );
};

export default FollowUp;
