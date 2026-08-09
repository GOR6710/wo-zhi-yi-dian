import React, { useRef, useEffect } from 'react';
import { Empty, Spin } from 'antd';
import * as echarts from 'echarts/core';
import { FunnelChart } from 'echarts/charts';
import { TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { FunnelStage } from '../../services/api/developerApi';

// 按需引入
echarts.use([FunnelChart, TooltipComponent, CanvasRenderer]);

interface Props {
  data: FunnelStage[];
  loading?: boolean;
}

/** 新用户留存漏斗（Demo 图 1 左下）：名称 + 转化率 + 人数 */
const RetentionFunnel: React.FC<Props> = ({ data, loading = false }) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<ReturnType<typeof echarts.init> | null>(null);

  useEffect(() => {
    if (!chartRef.current) return;
    const chart = echarts.init(chartRef.current);
    chartInstanceRef.current = chart;
    const handleResize = () => chart.resize();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      chart.dispose();
    };
  }, []);

  useEffect(() => {
    if (!chartInstanceRef.current || !data?.length) return;

    chartInstanceRef.current.setOption({
      tooltip: {
        backgroundColor: '#FFFFFF',
        borderColor: '#D8E0F0',
        borderWidth: 1,
        textStyle: { color: '#16213E' },
        formatter: (p: any) => {
          const stage = data[p.dataIndex];
          return `${stage.name}<br/>人数：<b>${stage.count}</b><br/>相对首阶段：${Math.round(stage.rate * 100)}%`;
        },
      },
      series: [
        {
          type: 'funnel',
          left: '8%',
          right: '8%',
          top: 8,
          bottom: 8,
          sort: 'none', // v1 各阶段独立计算，不保证单调递减（spec 7.8），按定义顺序渲染
          gap: 4,
          minSize: '18%',
          maxSize: '100%',
          label: {
            show: true,
            position: 'inside',
            formatter: (p: any) => {
              const stage = data[p.dataIndex];
              return `${stage.name}  ${Math.round(stage.rate * 100)}%（${stage.count}人）`;
            },
            color: '#fff',
            fontSize: 13,
            fontWeight: 600,
          },
          itemStyle: {
            borderRadius: 6,
          },
          data: data.map((s, i) => ({
            name: s.name,
            value: Math.max(s.count, 0),
            itemStyle: {
              // 深蓝 → 浅蓝 渐变阶梯
              color: ['#10239E', '#1D39C4', '#2F54EB', '#4460F0', '#5C7CF5', '#7C9CFF'][i % 6],
            },
          })),
        },
      ],
    });
  }, [data]);

  if (loading) {
    return (
      <div style={{ height: 320, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Spin tip="加载中..." />
      </div>
    );
  }

  if (!data?.length || data.every((s) => s.count === 0)) {
    return <Empty description="暂无漏斗数据（需小程序埋点上报后产生）" style={{ padding: '60px 0' }} />;
  }

  return <div ref={chartRef} className="chart-container" />;
};

export default RetentionFunnel;
