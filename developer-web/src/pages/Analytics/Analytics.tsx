import React, { useEffect, useState, useCallback } from 'react';
import { Card, Col, Empty, Progress, Row, Button, App as AntdApp } from 'antd';
import styled from 'styled-components';
import ModuleVisitsChart from '../../components/Chart/ModuleVisitsChart';
import RetentionFunnel from '../../components/Chart/RetentionFunnel';
import { getModuleAnalytics, type ModuleAnalytics } from '../../services/api/developerApi';

const IndustryRow = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 10px 0;

  .dot {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    flex-shrink: 0;
  }

  .name {
    width: 64px;
    font-size: 14px;
    color: var(--color-foreground);
    flex-shrink: 0;
  }

  .bar {
    flex: 1;
  }

  .count {
    width: 48px;
    text-align: right;
    font-weight: 700;
    color: var(--color-foreground);
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }
`;

/** 行业色板（与 OrgCard logo 渐变同色系） */
const INDUSTRY_DOT: Record<string, string> = {
  internet: '#2F54EB',
  mfg: '#4B5563',
  trade: '#E8A23D',
  edu: '#039BE5',
  fin: '#D6336C',
  med: '#12B76A',
  other: '#8592AD',
};

interface Props {
  orgCount: number;
  employeeCount: number;
}

/**
 * Tab3 板块分析（Demo 图 1）：板块日均访问柱状图 + 新用户留存漏斗 + 行业分布。
 * 数据来源：page_visits 集合（小程序埋点上报）。
 */
const Analytics: React.FC<Props> = ({ orgCount, employeeCount }) => {
  const { message } = AntdApp.useApp();
  const [data, setData] = useState<ModuleAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getModuleAnalytics(7);
      setData(res);
    } catch (e: any) {
      setError(e?.message || '加载板块分析失败');
      message.error(e?.message || '加载板块分析失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    load();
  }, [load]);

  const industryTotal = data?.industryDist.reduce((s, x) => s + x.count, 0) || 0;

  return (
    <div>
      <div className="data-banner">
        🔗 数据互通：板块访问数据聚合自 {orgCount} 家企业共 {employeeCount} 名员工个人端。
      </div>

      {error && !loading ? (
        <div className="content-card" style={{ textAlign: 'center', padding: 60 }}>
          <Empty description={error}>
            <Button type="primary" onClick={load}>
              重试
            </Button>
          </Empty>
        </div>
      ) : (
        <>
          <Card title="📊 7 大板块日均访问量（最近 7 天）" style={{ marginBottom: 16 }}>
            <ModuleVisitsChart data={data?.moduleVisits || []} loading={loading} />
          </Card>

          <Row gutter={[16, 16]}>
            <Col xs={24} lg={12}>
              <Card title="🔻 新用户留存漏斗" style={{ height: '100%' }}>
                <RetentionFunnel data={data?.funnel || []} loading={loading} />
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card title={`🏢 ${industryTotal || orgCount} 家企业行业分布`} style={{ height: '100%' }}>
                {loading ? null : !data?.industryDist.length ? (
                  <Empty description="暂无企业数据" style={{ padding: '60px 0' }} />
                ) : (
                  data.industryDist.map((d) => (
                    <IndustryRow key={d.industry}>
                      <span
                        className="dot"
                        style={{ background: INDUSTRY_DOT[d.industry] || INDUSTRY_DOT.other }}
                      />
                      <span className="name">{d.name}</span>
                      <span className="bar">
                        <Progress
                          percent={industryTotal ? Math.round((d.count / industryTotal) * 100) : 0}
                          showInfo={false}
                          strokeColor={INDUSTRY_DOT[d.industry] || INDUSTRY_DOT.other}
                          size="small"
                        />
                      </span>
                      <span className="count">{d.count} 家</span>
                    </IndustryRow>
                  ))
                )}
              </Card>
            </Col>
          </Row>
        </>
      )}
    </div>
  );
};

export default Analytics;
