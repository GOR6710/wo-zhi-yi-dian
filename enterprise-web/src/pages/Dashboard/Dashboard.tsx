import React, { useEffect, useState } from 'react';
import { Card, Statistic, Button, message, Drawer, List, Tag, Empty } from 'antd';
import {
  CheckCircleOutlined,
  UserOutlined,
  TrophyOutlined,
  DashboardOutlined,
  BulbOutlined,
  DownloadOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import styled from 'styled-components';
import { getDashboardStats, getAIAdvice, exportReport } from '../../services/api/enterpriseApi';
import type { Advice } from '../../services/api/enterpriseApi';
import TaskTrendChart from '../../components/Chart/TaskTrendChart';
import GrowthTrendChart from '../../components/Chart/GrowthTrendChart';

const DashboardContainer = styled.div`
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--space-4);
    margin-bottom: var(--space-6);

    @media (max-width: 1200px) {
      grid-template-columns: repeat(2, 1fr);
    }

    @media (max-width: 768px) {
      grid-template-columns: 1fr;
    }
  }

  .kpi-card--secondary {
    background: var(--gradient-secondary);
  }

  .kpi-card--primary {
    background: linear-gradient(135deg, var(--color-primary) 0%, var(--primary-400) 100%);
  }

  .kpi-card--success {
    background: var(--gradient-success);
  }

  .kpi-card--info {
    background: linear-gradient(135deg, var(--info-500) 0%, var(--info-600) 100%);
  }

  .chart-section {
    margin-bottom: var(--space-6);
  }

  .section-title {
    font-size: var(--font-size-h3);
    font-weight: var(--font-weight-h3);
    color: var(--color-foreground);
    line-height: var(--line-height-h3);
    margin: 0 0 var(--space-4) 0;
  }

  .chart-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: var(--space-4);

    @media (max-width: 1200px) {
      grid-template-columns: 1fr;
    }
  }

  .chart-container {
    background: var(--color-card);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-1);
    padding: var(--space-4);
    height: auto;
  }

  .header-actions {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    flex-wrap: wrap;
  }

  .drawer-loading {
    text-align: center;
    padding: var(--space-10);
  }

  .advice-item-title {
    font-weight: 600;
    margin-bottom: var(--space-2);
  }

  .advice-content {
    color: var(--neutral-700);
    line-height: 1.6;
  }
`;

const Dashboard: React.FC = () => {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [adviceOpen, setAdviceOpen] = useState(false);
  const [adviceList, setAdviceList] = useState<Advice[]>([]);
  const [adviceLoading, setAdviceLoading] = useState(false);

  const [exporting, setExporting] = useState(false);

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
    setAdviceOpen(true);
    setAdviceLoading(true);
    try {
      const response = await getAIAdvice();
      setAdviceList(response.adviceList || []);
    } catch (error: any) {
      message.error('获取 AI 建议失败：' + (error?.message || String(error)));
      console.error('获取 AI 建议失败:', error);
    } finally {
      setAdviceLoading(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const response = await exportReport('overview');
      // 加 BOM 头，避免 Excel 打开中文 CSV 乱码
      const blob = new Blob(['﻿' + response.csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = response.fileName || `enterprise-overview-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      message.success('报表已导出');
    } catch (error: any) {
      message.error('导出失败：' + (error?.message || String(error)));
    } finally {
      setExporting(false);
    }
  };

  return (
    <DashboardContainer>
      <div className="page-header">
        <h2 className="page-title">数据总览</h2>
        <div className="header-actions">
          <Button type="primary" icon={<BulbOutlined />} onClick={handleShowAIAdvice}>
            AI 建议
          </Button>
          <Button icon={<ReloadOutlined />} onClick={fetchStats}>
            刷新数据
          </Button>
          <Button icon={<DownloadOutlined />} loading={exporting} onClick={handleExport}>
            导出报表
          </Button>
        </div>
      </div>

      <div className="kpi-grid">
        <Card bordered={false} className="kpi-card kpi-card--secondary">
          <Statistic
            title="任务完成数"
            value={stats?.completedTasks || 0}
            prefix={<CheckCircleOutlined />}
          />
        </Card>

        <Card bordered={false} className="kpi-card kpi-card--primary">
          <Statistic
            title="打卡伙伴"
            value={stats?.activeUsers || 0}
            suffix={`/ ${stats?.totalUsers || 0}`}
            prefix={<UserOutlined />}
          />
        </Card>

        <Card bordered={false} className="kpi-card kpi-card--success">
          <Statistic
            title="奖金池"
            value={stats?.bonusPool || 0}
            prefix={<TrophyOutlined />}
            precision={0}
          />
        </Card>

        <Card bordered={false} className="kpi-card kpi-card--info">
          <Statistic
            title="日活率"
            value={stats?.dailyActiveRatePct ?? 0}
            suffix="%"
            prefix={<DashboardOutlined />}
          />
        </Card>
      </div>

      <div className="chart-section">
        <h3 className="section-title">任务完成趋势</h3>
        <div className="chart-grid">
          <div className="chart-container">
            <TaskTrendChart data={stats?.taskTrend || []} loading={loading} />
          </div>
          <div className="chart-container">
            <GrowthTrendChart data={stats?.growthTrend || []} loading={loading} />
          </div>
        </div>
      </div>

      <Drawer
        title="AI 运营建议"
        width={520}
        open={adviceOpen}
        onClose={() => setAdviceOpen(false)}
      >
        {adviceLoading ? (
          <div className="drawer-loading">分析中...</div>
        ) : adviceList.length === 0 ? (
          <Empty description="暂无建议" />
        ) : (
          <List
            dataSource={adviceList}
            renderItem={(item) => (
              <List.Item>
                <Card style={{ width: '100%' }} size="small">
                  <div className="advice-item-title">
                    <Tag color={item.type === 'suggestion' ? 'green' : 'blue'}>
                      {item.type === 'suggestion' ? '建议' : '分析'}
                    </Tag>
                    {item.title}
                  </div>
                  <div className="advice-content">{item.content}</div>
                </Card>
              </List.Item>
            )}
          />
        )}
      </Drawer>
    </DashboardContainer>
  );
};

export default Dashboard;
