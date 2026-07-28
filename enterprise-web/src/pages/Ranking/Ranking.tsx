import React, { useEffect, useState } from 'react';
import { Card, Tabs, List, Avatar, Tag, Space } from 'antd';
import { TrophyOutlined, UserOutlined, RiseOutlined } from '@ant-design/icons';
import styled from 'styled-components';
import { getRanking } from '../../services/api/enterpriseApi';

const RankingContainer = styled.div`
  .ranking-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 24px;
  }

  .ranking-content {
    display: grid;
    grid-template-columns: 1fr 2fr;
    gap: 24px;

    @media (max-width: 1200px) {
      grid-template-columns: 1fr;
    }
  }

  .leaderboard {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 20px;
    background: linear-gradient(135deg, #f9f5ff, #ede9fe);
    border-radius: 12px;
  }

  .rank-item {
    display: flex;
    align-items: center;
    width: 100%;
    padding: 12px;
    margin-bottom: 8px;
    border-radius: 8px;
    background: #fff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
    transition: all 0.2s;

    &:hover {
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
    }
  }

  .rank-number {
    width: 32px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 16px;
    font-weight: 600;
    margin-right: 12px;
    border-radius: 6px;
  }

  .rank-gold {
    background: linear-gradient(135deg, #fbbf24, #f59e0b);
    color: #fff;
  }

  .rank-silver {
    background: linear-gradient(135deg, #d1d5db, #9ca3af);
    color: #fff;
  }

  .rank-bronze {
    background: linear-gradient(135deg, #d97706, #b45309);
    color: #fff;
  }

  .rank-normal {
    background: #f3f4f6;
    color: #6b7280;
  }

  .rank-avatar {
    margin-right: 12px;
  }

  .rank-info {
    flex: 1;
  }

  .rank-name {
    font-size: 14px;
    font-weight: 600;
    color: #1a1a1a;
    margin-bottom: 4px;
  }

  .rank-department {
    font-size: 12px;
    color: #6b7280;
  }

  .rank-score {
    font-size: 16px;
    font-weight: 700;
    color: #7c3aed;
    margin-right: 8px;
  }
`;

const Ranking: React.FC = () => {
  const [rankingData, setRankingData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('points');

  useEffect(() => {
    fetchRankingData();
  }, [activeTab]);

  const fetchRankingData = async () => {
    setLoading(true);
    try {
      const response = await getRanking({ type: activeTab });
      const data = response as any;
      setRankingData(data.rankingData || []);
    } catch (error) {
      console.error('获取排行榜数据失败:', error);
    } finally {
      setLoading(false);
    }
  };

  // 渲染排行榜前3名
  const renderLeaderboard = () => {
    const top3 = rankingData.slice(0, 3);

    return (
      <Card bordered={false} className="leaderboard">
        <h3 style={{ marginBottom: '20px', color: '#7c3aed' }}>
          <TrophyOutlined style={{ marginRight: '8px' }} />
          排行榜前三名
        </h3>
        {top3.map((item) => (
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
                backgroundColor: item.rank === 1 ? '#fbbf24' : item.rank === 2 ? '#d1d5db' : '#d97706',
              }}
              icon={<UserOutlined />}
            >
              {item.name.charAt(0)}
            </Avatar>
            <div className="rank-info">
              <div className="rank-name">{item.name}</div>
              <div className="rank-department">{item.department}</div>
            </div>
            <div className="rank-score">{item.score}</div>
          </div>
        ))}
      </Card>
    );
  };

  // 渲染排行榜列表
  const renderRankingList = () => {
    const rest = rankingData.slice(3);

    return (
      <Card bordered={false}>
        <List
          loading={loading}
          dataSource={rest}
          renderItem={(item) => (
            <div className="rank-item">
              <div className={`rank-number rank-normal`}>{item.rank}</div>
              <Avatar
                className="rank-avatar"
                style={{ backgroundColor: '#7c3aed' }}
                icon={<UserOutlined />}
              >
                {item.name.charAt(0)}
              </Avatar>
              <div className="rank-info">
                <div className="rank-name">{item.name}</div>
                <div className="rank-department">{item.department}</div>
              </div>
              <Space>
                <div className="rank-score">{item.score}</div>
                <Tag color="purple">
                  {activeTab === 'points' ? '积分' : activeTab === 'exp' ? '成长值' : 'PVP'}
                </Tag>
              </Space>
            </div>
          )}
        />
      </Card>
    );
  };

  return (
    <RankingContainer>
      <div className="ranking-header">
        <h2 style={{ margin: 0 }}>排行榜</h2>
      </div>

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        type="card"
        style={{ marginBottom: '24px' }}
        items={[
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
        ]}
      />

      <div className="ranking-content">
        {renderLeaderboard()}
        {renderRankingList()}
      </div>
    </RankingContainer>
  );
};

export default Ranking;
