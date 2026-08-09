import React from 'react';
import { Card, Spin, Empty } from 'antd';
import { LoadingOutlined } from '@ant-design/icons';
import * as echarts from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { useRef, useEffect } from 'react';
import styled from 'styled-components';

// 按需引入：只打包用到的图表/组件，避免全量 echarts（~1MB）
echarts.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

const ChartContainer = styled.div`
  width: 100%;
  /* 高度与响应式由 .chart-container 统一控制 */
`;

interface GrowthTrendChartProps {
  data: Array<{ label: string; value: number }>;
  loading?: boolean;
}

const GrowthTrendChart: React.FC<GrowthTrendChartProps> = ({ data, loading = false }) => {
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
    if (!chartInstanceRef.current || !data) return;

    const option = {
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#FFFFFF',
        borderColor: '#D9D2EA',
        borderWidth: 1,
        textStyle: { color: '#1E1A2E' },
      },
      grid: {
        left: '3%',
        right: '4%',
        bottom: '3%',
        containLabel: true,
      },
      xAxis: {
        type: 'category',
        data: data.map((item) => item.label),
        axisLine: { lineStyle: { color: '#9E8FBA' } },
        axisLabel: { color: '#9E8FBA' },
      },
      yAxis: {
        type: 'value',
        axisLine: { lineStyle: { color: '#9E8FBA' } },
        axisLabel: { color: '#9E8FBA' },
        splitLine: { lineStyle: { color: '#ECE8F6' } },
      },
      series: [
        {
          name: '成长值',
          type: 'line',
          smooth: true,
          data: data.map((item) => item.value),
          lineStyle: {
            width: 3,
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 1,
              y2: 0,
              colorStops: [
                { offset: 0, color: '#6D4AFF' },
                { offset: 1, color: '#8E6BFF' },
              ],
            },
          },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(109, 74, 255, 0.3)' },
                { offset: 1, color: 'rgba(142, 107, 255, 0.05)' },
              ],
            },
          },
          itemStyle: { color: '#6D4AFF' },
        },
      ],
    };

    chartInstanceRef.current.setOption(option);
  }, [data]);

  if (loading) {
    return (
      <Card bordered={false}>
        <Spin
          indicator={<LoadingOutlined style={{ fontSize: 24 }} spin />}
          tip="加载中..."
          style={{ height: '300px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        />
      </Card>
    );
  }

  if (!data || data.length === 0) {
    return (
      <Card bordered={false}>
        <Empty description="暂无成长值发放趋势数据" />
      </Card>
    );
  }

  return (
    <Card bordered={false}>
      <ChartContainer ref={chartRef} className="chart-container" />
    </Card>
  );
};

export default GrowthTrendChart;
