import React from 'react';
import { Card, Spin, Empty } from 'antd';
import { LoadingOutlined } from '@ant-design/icons';
import * as echarts from 'echarts';
import { useRef, useEffect } from 'react';
import styled from 'styled-components';

const ChartContainer = styled.div`
  height: 300px;
  width: 100%;

  @media (max-width: 768px) {
    height: 250px;
  }

  @media (max-width: 480px) {
    height: 200px;
  }
`;

interface GrowthTrendChartProps {
  data: Array<{ label: string; value: number }>;
  loading?: boolean;
}

const GrowthTrendChart: React.FC<GrowthTrendChartProps> = ({
  data,
  loading = false,
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!chartRef.current) return;

    // 初始化图表
    const chart = echarts.init(chartRef.current);
    chartInstanceRef.current = chart;

    // 监听窗口大小变化，自动调整图表大小
    const handleResize = () => {
      chart.resize();
    };
    window.addEventListener('resize', handleResize);

    // 清理函数
    return () => {
      window.removeEventListener('resize', handleResize);
      chart.dispose();
    };
  }, []);

  useEffect(() => {
    if (!chartInstanceRef.current || !data) return;

    // 图表配置
    const option = {
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(255, 255, 255, 0.95)',
        borderColor: '#e0e0e0',
        borderWidth: 1,
        textStyle: {
          color: '#333',
        },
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
        axisLine: {
          lineStyle: {
            color: '#888',
          },
        },
        axisLabel: {
          color: '#666',
        },
      },
      yAxis: {
        type: 'value',
        axisLine: {
          lineStyle: {
            color: '#888',
          },
        },
        axisLabel: {
          color: '#666',
        },
        splitLine: {
          lineStyle: {
            color: '#f0f0f0',
          },
        },
      },
      series: [
        {
          name: '成长值',
          type: 'line',
          smooth: true,
          data: data.map((item) => item.value),
          lineStyle: {
            width: 3,
            color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: '#7c3aed' },
              { offset: 1, color: '#a78bfa' },
            ]),
          },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(124, 58, 237, 0.3)' },
              { offset: 1, color: 'rgba(124, 58, 237, 0.05)' },
            ]),
          },
          itemStyle: {
            color: '#7c3aed',
          },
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
      <ChartContainer ref={chartRef} />
    </Card>
  );
};

export default GrowthTrendChart;
