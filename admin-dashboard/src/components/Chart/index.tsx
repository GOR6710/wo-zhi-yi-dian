import React, { useEffect, useRef } from 'react'
import * as echarts from 'echarts'

interface ChartProps {
  type: 'line' | 'bar' | 'pie' | 'doughnut'
  data: Array<{ name: string; value: number }>
  height?: number
}

const ChartComponent: React.FC<ChartProps> = ({ type, data, height = 300 }) => {
  const chartRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!chartRef.current || data.length === 0) {
      return
    }

    const chart = echarts.init(chartRef.current)

    let option

    switch (type) {
      case 'line':
        option = {
          tooltip: {
            trigger: 'axis',
            formatter: '{b0}<br />{a0}: {c0}'
          },
          xAxis: {
            type: 'category',
            data: data.map(item => item.name),
            axisLabel: {
              interval: 0,
              rotate: 30
            }
          },
          yAxis: {
            type: 'value',
            name: '数量'
          },
          series: [
            {
              name: '数量',
              type: 'line',
              data: data.map(item => item.value),
              smooth: true,
              itemStyle: {
                color: '#1890ff'
              },
              areaStyle: {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: 'rgba(24, 144, 255, 0.5)' },
                  { offset: 1, color: 'rgba(24, 144, 255, 0.1)' }
                ])
              }
            }
          ]
        }
        break

      case 'bar':
        option = {
          tooltip: {
            trigger: 'axis',
            formatter: '{b0}<br />{a0}: {c0}'
          },
          xAxis: {
            type: 'category',
            data: data.map(item => item.name),
            axisLabel: {
              interval: 0,
              rotate: 30
            }
          },
          yAxis: {
            type: 'value',
            name: '数量'
          },
          series: [
            {
              name: '数量',
              type: 'bar',
              data: data.map(item => item.value),
              itemStyle: {
                color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                  { offset: 0, color: '#1890ff' },
                  { offset: 1, color: '#52c41a' }
                ]),
                borderRadius: [4, 4, 0, 0]
              }
            }
          ]
        }
        break

      case 'pie':
        option = {
          tooltip: {
            trigger: 'item',
            formatter: '{a} <br/>{b}: {c} ({d}%)'
          },
          legend: {
            orient: 'vertical',
            left: 'left',
            top: 'center',
            itemWidth: 10,
            itemHeight: 10
          },
          series: [
            {
              name: '分布',
              type: 'pie',
              radius: ['40%', '70%'],
              avoidLabelOverlap: false,
              itemStyle: {
                borderRadius: 4,
                borderColor: '#fff',
                borderWidth: 2
              },
              label: {
                show: true,
                formatter: '{b}: {c}'
              },
              emphasis: {
                label: {
                  show: true,
                  fontSize: 14,
                  fontWeight: 'bold'
                }
              },
              data: data.map(item => ({ name: item.name, value: item.value }))
            }
          ]
        }
        break

      case 'doughnut':
        option = {
          tooltip: {
            trigger: 'item',
            formatter: '{a} <br/>{b}: {c} ({d}%)'
          },
          legend: {
            bottom: 0,
            left: 'center',
            itemWidth: 10,
            itemHeight: 10
          },
          series: [
            {
              name: '分布',
              type: 'pie',
              radius: ['50%', '70%'],
              center: ['50%', '40%'],
              avoidLabelOverlap: false,
              itemStyle: {
                borderRadius: 4,
                borderColor: '#fff',
                borderWidth: 2
              },
              label: {
                show: true,
                formatter: '{b}: {c}',
                position: 'outside'
              },
              emphasis: {
                label: {
                  show: true,
                  fontSize: 14,
                  fontWeight: 'bold'
                }
              },
              data: data.map(item => ({ name: item.name, value: item.value }))
            }
          ]
        }
        break

      default:
        return
    }

    chart.setOption(option)

    const handleResize = () => {
      chart.resize()
    }

    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      chart.dispose()
    }
  }, [type, data])

  return (
    <div
      ref={chartRef}
      style={{
        width: '100%',
        height: `${height}px`
      }}
    />
  )
}

export default ChartComponent
