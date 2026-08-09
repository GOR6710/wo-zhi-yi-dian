import React, { useRef, useEffect } from 'react';
import { Empty, Spin } from 'antd';
import * as echarts from 'echarts/core';
import { BarChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { ModuleVisits } from '../../services/api/developerApi';

// 按需引入：只打包用到的图表/组件，避免全量 echarts（~1MB）
echarts.use([BarChart, GridComponent, TooltipComponent, CanvasRenderer]);

interface Props {
  data: ModuleVisits[];
  loading?: boolean;
}

/** 7 大板块日均访问量柱状图（Demo 图 1 左上） */
const ModuleVisitsChart: React.FC<Props> = ({ data, loading = false }) => {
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
        trigger: 'axis',
        backgroundColor: '#FFFFFF',
        borderColor: '#D8E0F0',
        borderWidth: 1,
        textStyle: { color: '#16213E' },
        formatter: (params: any) => {
          const p = Array.isArray(params) ? params[0] : params;
          const item = data[p.dataIndex];
          return `${item.name}<br/>日均访问：<b>${item.dailyAvg}</b> 次<br/>7 日累计：${item.total} 次`;
        },
      },
      grid: { left: '3%', right: '4%', bottom: '3%', top: 32, containLabel: true },
      xAxis: {
        type: 'category',
        data: data.map((d) => d.name),
        axisLine: { lineStyle: { color: '#8592AD' } },
        axisLabel: { color: '#5C6B8A' },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#8592AD' },
        splitLine: { lineStyle: { color: '#E8EDF8' } },
      },
      series: [
        {
          name: '日均访问量',
          type: 'bar',
          barWidth: '46%',
          data: data.map((d) => d.dailyAvg),
          label: {
            show: true,
            position: 'top',
            color: '#16213E',
            fontWeight: 600,
          },
          itemStyle: {
            borderRadius: [8, 8, 0, 0],
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: '#4460F0' },
                { offset: 1, color: '#2F54EB' },
              ],
            },
          },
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

  if (!data?.length) {
    return <Empty description="暂无板块访问数据（需小程序埋点上报后产生）" style={{ padding: '60px 0' }} />;
  }

  return <div ref={chartRef} className="chart-container" />;
};

export default ModuleVisitsChart;
