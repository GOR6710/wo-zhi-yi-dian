import React, { useEffect, useState } from 'react';
import { Card, Statistic, Button, message } from 'antd';
import {
  CheckCircleOutlined,
  UserOutlined,
  TrophyOutlined,
  DashboardOutlined,
} from '@ant-design/icons';
import styled from 'styled-components';
import { getDashboardStats, getAIAdvice } from '../../services/api/enterpriseApi';
import TaskTrendChart from '../../components/Chart/TaskTrendChart';
import GrowthTrendChart from '../../components/Chart/GrowthTrendChart';

const DashboardContainer = styled.div`
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 16px;
    margin-bottom: 24px;

    @media (max-width: 1200px) {
      grid-template-columns: repeat(2, 1fr);
    }

    @media (max-width: 768px) {
      grid-template-columns: 1fr;
    }
  }

  .chart-section {
    margin-bottom: 24px;
  }

  .chart-container {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 16px;

    @media (max-width: 1200px) {
      grid-template-columns: 1fr;
    }
  }
`;

const Dashboard: React.FC = () => {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    try {
      setLoading(true);
      const data = await getDashboardStats();
      setStats(data);
    } catch (error: any) {
      const msg = error?.message || String(error);
      message.error('获取数据失败：' + msg);
      console.error('获取数据失败:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleShowAIAdvice = async () => {
    try {
      const response = await getAIAdvice();
      const data = response as any;
      if (data.adviceList && data.adviceList.length > 0) {
        message.info('AI 建议：' + data.adviceList[0].content);
      }
    } catch (error) {
      message.error('获取 AI 建议失败');
      console.error('获取 AI 建议失败:', error);
    }
  };

  return (
    <DashboardContainer>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <h2 style={{ margin: 0 }}>数据总览</h2>
        <Button type="primary" onClick={handleShowAIAdvice}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style={{marginRight:'6px',verticalAlign:'-2px'}}><rect x="4" y="8" width="16" height="12" rx="2"/><path d="M12 8V4"/><circle cx="12" cy="4" r="1"/><circle cx="9" cy="14" r="1"/><circle cx="15" cy="14" r="1"/></svg>AI 建议
        </Button>
      </div>

      <div className="kpi-grid">
        <Card
          bordered={false}
          style={{
            background: 'linear-gradient(135deg, #7A57FF, #6D4AFF)',
            color: '#fff',
          }}
        >
          <Statistic
            title="任务完成数"
            value={stats?.completedTasks || 0}
            prefix={<CheckCircleOutlined />}
            valueStyle={{ color: '#fff' }}
          />
        </Card>

        <Card
          bordered={false}
          style={{
            background: 'linear-gradient(135deg, #6D4AFF, #8E6BFF)',
            color: '#fff',
          }}
        >
          <Statistic
            title="打卡伙伴"
            value={stats?.activeUsers || 0}
            suffix={`/ ${stats?.totalUsers || 0}`}
            prefix={<UserOutlined />}
            valueStyle={{ color: '#fff' }}
          />
        </Card>

        <Card
          bordered={false}
          style={{
            background: 'linear-gradient(135deg, #12B76A, #039855)',
            color: '#fff',
          }}
        >
          <Statistic
            title="奖金池"
            value={stats?.bonusPool || 0}
            prefix={<TrophyOutlined />}
            precision={0}
            valueStyle={{ color: '#fff' }}
          />
        </Card>

        <Card
          bordered={false}
          style={{
            background: 'linear-gradient(135deg, #2E90FA, #1570EF)',
            color: '#fff',
          }}
        >
          <Statistic
            title="日活率"
            value={stats?.dailyActiveRate || 0}
            suffix="%"
            prefix={<DashboardOutlined />}
            valueStyle={{ color: '#fff' }}
          />
        </Card>
      </div>

      <div className="chart-section">
        <h3>任务完成趋势</h3>
        <div className="chart-container">
          <TaskTrendChart data={stats?.taskTrend || []} loading={loading} />
          <GrowthTrendChart data={stats?.growthTrend || []} loading={loading} />
        </div>
      </div>

      <div style={{ marginTop: '24px' }}>
        <Button type="default" onClick={fetchStats}>
          刷新数据
        </Button>
      </div>
    </DashboardContainer>
  );
};

export default Dashboard;
