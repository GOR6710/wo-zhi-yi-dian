import React, { useEffect, useState, useCallback } from 'react';
import { Card, Tabs, List, Avatar, Tag, Space, Empty, Pagination, message } from 'antd';
import { TrophyOutlined, UserOutlined, RiseOutlined } from '@ant-design/icons';
import styled from 'styled-components';
import { getRanking } from '../../services/api/enterpriseApi';
import type { RankingItem } from '../../services/api/enterpriseApi';

const PAGE_SIZE = 50;

const RankingContainer = styled.div`
  .ranking-content {
    display: grid;
    grid-template-columns: 1fr 2fr;
    gap: var(--space-6);

    @media (max-width: 1200px) {
      grid-template-columns: 1fr;
    }
  }

  .leaderboard {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: var(--space-5);
    background: linear-gradient(135deg, var(--primary-50) 0%, var(--color-muted) 100%);
    border-radius: var(--radius-xl);

    h3 {
      margin-bottom: var(--space-5);
      color: var(--color-primary);
      font-size: var(--font-size-h4);
      font-weight: var(--font-weight-h4);
    }
  }

  .rank-item {
    display: flex;
    align-items: center;
    width: 100%;
    padding: var(--space-3);
    margin-bottom: var(--space-2);
    border-radius: var(--radius-md);
    background: var(--color-card);
    box-shadow: var(--shadow-1);
    transition: box-shadow 0.2s ease;

    &:hover {
      box-shadow: var(--shadow-2);
    }

    @media (max-width: 480px) {
      padding: var(--space-2);
      gap: var(--space-2);
    }
  }

  .rank-number {
    width: 32px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--font-size-body);
    font-weight: var(--font-weight-h4);
    margin-right: var(--space-3);
    border-radius: var(--radius-md);
    flex-shrink: 0;

    @media (max-width: 480px) {
      width: 28px;
      height: 28px;
      font-size: var(--font-size-caption);
      margin-right: var(--space-2);
    }
  }

  .rank-gold {
    background: var(--gradient-primary);
    color: #fff;
  }

  .rank-silver {
    background: linear-gradient(135deg, var(--neutral-200) 0%, var(--neutral-400) 100%);
    color: #fff;
  }

  .rank-bronze {
    background: linear-gradient(135deg, var(--warning-500) 0%, var(--warning-700) 100%);
    color: #fff;
  }

  .rank-normal {
    background: var(--color-muted);
    color: var(--color-muted-foreground);
  }

  .rank-avatar {
    margin-right: var(--space-3);
    flex-shrink: 0;

    @media (max-width: 480px) {
      margin-right: var(--space-2);
    }
  }

  .rank-info {
    flex: 1;
    min-width: 0;
  }

  .rank-name {
    font-size: var(--font-size-body);
    font-weight: var(--font-weight-h4);
    color: var(--color-foreground);
    margin-bottom: var(--space-1);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .rank-department {
    font-size: var(--font-size-caption);
    color: var(--color-muted-foreground);
  }

  .rank-score {
    font-size: var(--font-size-h4);
    font-weight: var(--font-weight-h2);
    color: var(--color-primary);
    margin-right: var(--space-2);
  }

  .rank-pagination {
    display: flex;
    justify-content: flex-end;
    margin-top: var(--space-6);
  }
`;

const tabItems = [
  {
    key: 'points',
    label: (
      <span>
        <TrophyOutlined />
        积分排行榜
      </span>
    ),
  },
  {
    key: 'exp',
    label: (
      <span>
        <RiseOutlined />
        成长值排行榜
      </span>
    ),
  },
  {
    key: 'pvp',
    label: (
      <span>
        <UserOutlined />
        PVP排行榜
      </span>
    ),
  },
];

const Ranking: React.FC = () => {
  const [rankingData, setRankingData] = useState<RankingItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('points');
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);

  const fetchRankingData = useCallback(async (nextPage = 1) => {
    setLoading(true);
    try {
      const response = await getRanking({ type: activeTab, page: nextPage, pageSize: PAGE_SIZE });
      setRankingData(response.rankingData || []);
      setTotal(response.total || 0);
    } catch (error: any) {
      message.error('获取排行榜失败：' + (error?.message || String(error)));
      console.error('获取排行榜数据失败:', error);
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    setPage(1);
    fetchRankingData(1);
  }, [fetchRankingData]);

  // 渲染排行榜前3名
  const renderLeaderboard = () => {
    const top3 = rankingData.slice(0, 3);

    return (
      <Card bordered={false} className="leaderboard">
        <h3>
          <TrophyOutlined style={{ marginRight: '8px' }} />
          排行榜前三名
        </h3>
        {top3.length === 0 ? (
          <Empty description="暂无数据" />
        ) : (
          top3.map((item) => (
            <div key={item.id} className="rank-item">
              <div
                className={`rank-number rank-${
                  item.rank === 1 ? 'gold' : item.rank === 2 ? 'silver' : 'bronze'
                }`}
              >
                {item.rank}
              </div>
              <Avatar
                className="rank-avatar"
                style={{
                  background:
                    item.rank === 1
                      ? 'var(--gradient-primary)'
                      : item.rank === 2
                      ? 'linear-gradient(135deg, var(--neutral-200), var(--neutral-400))'
                      : 'linear-gradient(135deg, var(--warning-500), var(--warning-700))',
                }}
                icon={<UserOutlined />}
              >
                {(item.name || '匿').charAt(0)}
              </Avatar>
              <div className="rank-info">
                <div className="rank-name">{item.name || '未设置昵称'}</div>
                <div className="rank-department">{item.department || '—'}</div>
              </div>
              <div className="rank-score">{Number(item.score) || 0}</div>
            </div>
          ))
        )}
      </Card>
    );
  };

  // 渲染排行榜列表
  const renderRankingList = () => {
    const rest = rankingData.slice(3);

    return (
      <Card bordered={false}>
        {rest.length === 0 ? (
          <Empty description="暂无更多排名" />
        ) : (
          <List
            loading={loading}
            dataSource={rest}
            renderItem={(item) => (
              <div className="rank-item">
                <div className="rank-number rank-normal">{item.rank}</div>
                <Avatar
                  className="rank-avatar"
                  style={{ background: 'var(--color-primary)' }}
                  icon={<UserOutlined />}
                >
                  {(item.name || '匿').charAt(0)}
                </Avatar>
                <div className="rank-info">
                  <div className="rank-name">{item.name || '未设置昵称'}</div>
                  <div className="rank-department">{item.department || '—'}</div>
                </div>
                <Space>
                  <div className="rank-score">{Number(item.score) || 0}</div>
                  <Tag color="purple">
                    {activeTab === 'points' ? '积分' : activeTab === 'exp' ? '成长值' : 'PVP'}
                  </Tag>
                </Space>
              </div>
            )}
          />
        )}
      </Card>
    );
  };

  return (
    <RankingContainer>
      <div className="page-header">
        <h2 className="page-title">排行榜</h2>
      </div>

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        style={{ marginBottom: 'var(--space-6)' }}
        items={tabItems}
      />

      {!loading && rankingData.length === 0 ? (
        <Empty description="暂无排行榜数据" style={{ padding: '60px 0' }} />
      ) : (
        <>
          <div className="ranking-content">
            {renderLeaderboard()}
            {renderRankingList()}
          </div>
          {total > PAGE_SIZE && (
            <div className="rank-pagination">
              <Pagination
                current={page}
                pageSize={PAGE_SIZE}
                total={total}
                onChange={(p) => {
                  setPage(p);
                  fetchRankingData(p);
                }}
              />
            </div>
          )}
        </>
      )}
    </RankingContainer>
  );
};

export default Ranking;
