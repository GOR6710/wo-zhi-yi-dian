import React, { useState, useEffect } from 'react'
import { Card, Row, Col, Statistic } from 'antd'
import {
  UserOutlined,
  TeamOutlined,
  ProjectOutlined,
  MoneyCollectOutlined,
  BarChartOutlined,
  RiseOutlined
} from '@ant-design/icons'
import { styled } from 'styled-components'
import ChartComponent from '../../components/Chart'
import './index.css'

interface DashboardProps {
}

const StyledCard = styled(Card)`
  margin-bottom: 24px;
  border-radius: 8px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1);

  .ant-card-head {
    border-bottom: 1px solid #f0f0f0;
  }

  .ant-card-head-title {
    font-size: 16px;
    font-weight: 600;
  }
`

const Dashboard: React.FC<DashboardProps> = () => {
  const [stats, setStats] = useState({
    totalUsers: 0,
    totalEnterprises: 0,
    totalTasks: 0,
    totalPoints: 0,
    activeUsers: 0,
    newUsers: 0
  })

  useEffect(() => {
    // 模拟数据加载
    const loadData = async () => {
      try {
        // 模拟API请求
        await new Promise(resolve => setTimeout(resolve, 1000))

        setStats({
          totalUsers: 12500,
          totalEnterprises: 850,
          totalTasks: 45000,
          totalPoints: 1500000,
          activeUsers: 2500,
          newUsers: 120
        })
      } catch (error) {
        console.error('加载数据失败:', error)
      }
    }

    loadData()
  }, [])

  return (
    <div>
      <h1 style={{ marginBottom: '24px' }}>数据看板</h1>

      {/* 统计卡片 */}
      <Row gutter={[16, 16]} style={{ marginBottom: '24px' }}>
        <Col xs={24} sm={12} md={8} lg={6}>
          <StyledCard>
            <Statistic
              title="总用户数"
              value={stats.totalUsers}
              prefix={<UserOutlined />}
              valueStyle={{ color: '#1890ff' }}
            />
          </StyledCard>
        </Col>
        <Col xs={24} sm={12} md={8} lg={6}>
          <StyledCard>
            <Statistic
              title="总企业数"
              value={stats.totalEnterprises}
              prefix={<TeamOutlined />}
              valueStyle={{ color: '#52c41a' }}
            />
          </StyledCard>
        </Col>
        <Col xs={24} sm={12} md={8} lg={6}>
          <StyledCard>
            <Statistic
              title="总任务数"
              value={stats.totalTasks}
              prefix={<ProjectOutlined />}
              valueStyle={{ color: '#faad14' }}
            />
          </StyledCard>
        </Col>
        <Col xs={24} sm={12} md={8} lg={6}>
          <StyledCard>
            <Statistic
              title="总积分"
              value={stats.totalPoints}
              prefix={<MoneyCollectOutlined />}
              valueStyle={{ color: '#f5222d' }}
            />
          </StyledCard>
        </Col>
        <Col xs={24} sm={12} md={8} lg={6}>
          <StyledCard>
            <Statistic
              title="今日活跃"
              value={stats.activeUsers}
              prefix={<BarChartOutlined />}
              valueStyle={{ color: '#722ed1' }}
            />
          </StyledCard>
        </Col>
        <Col xs={24} sm={12} md={8} lg={6}>
          <StyledCard>
            <Statistic
              title="今日新增用户"
              value={stats.newUsers}
              prefix={<RiseOutlined />}
              valueStyle={{ color: '#13c2c2' }}
            />
          </StyledCard>
        </Col>
      </Row>

      {/* 图表区域 */}
      <Row gutter={[16, 16]}>
        {/* 用户增长趋势 */}
        <Col xs={24} lg={12}>
          <StyledCard title="用户增长趋势">
            <ChartComponent
              type="line"
              data={[
                { name: '1月', value: 800 },
                { name: '2月', value: 1200 },
                { name: '3月', value: 1500 },
                { name: '4月', value: 2100 },
                { name: '5月', value: 2800 },
                { name: '6月', value: 3500 }
              ]}
            />
          </StyledCard>
        </Col>

        {/* 任务状态分布 */}
        <Col xs={24} lg={12}>
          <StyledCard title="任务状态分布">
            <ChartComponent
              type="pie"
              data={[
                { name: '待接单', value: 1200 },
                { name: '进行中', value: 800 },
                { name: '待审核', value: 600 },
                { name: '已完成', value: 3500 },
                { name: '已取消', value: 400 }
              ]}
            />
          </StyledCard>
        </Col>

        {/* 用户地域分布 */}
        <Col xs={24} lg={12}>
          <StyledCard title="用户地域分布">
            <ChartComponent
              type="bar"
              data={[
                { name: '北京', value: 2500 },
                { name: '上海', value: 2200 },
                { name: '广州', value: 1800 },
                { name: '深圳', value: 1600 },
                { name: '杭州', value: 1200 },
                { name: '成都', value: 1000 }
              ]}
            />
          </StyledCard>
        </Col>

        {/* 积分消耗分析 */}
        <Col xs={24} lg={12}>
          <StyledCard title="积分消耗分析">
            <ChartComponent
              type="doughnut"
              data={[
                { name: '任务奖励', value: 450000 },
                { name: '商城兑换', value: 320000 },
                { name: '签到奖励', value: 280000 },
                { name: '其他', value: 250000 }
              ]}
            />
          </StyledCard>
        </Col>
      </Row>
    </div>
  )
}

export default Dashboard
