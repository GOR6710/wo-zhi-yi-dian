import React, { useEffect, useState, useCallback } from 'react';
import { Avatar, Button, Empty, Skeleton, Table, Tag, App as AntdApp } from 'antd';
import { ArrowLeftOutlined, PhoneOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import styled from 'styled-components';
import OrgCard from '../../components/OrgCard/OrgCard';
import { getOrgDetail, type Employee, type OrgCardData } from '../../services/api/developerApi';

const PageHead = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-4);
  margin-bottom: var(--space-4);

  h2 {
    margin: 0;
    font-size: var(--font-size-h4);
    font-weight: var(--font-weight-h4);
  }
`;

const CardGrid = styled.div`
  max-width: 420px;
  margin-bottom: var(--space-5);
`;

const BADGE_COLORS: Record<string, string> = {
  C: 'default',
  B: 'blue',
  A: 'gold',
  S: 'red',
};

/**
 * 企业详情页（Demo 图 2「点击企业查看员工详情」的下钻页）：
 * 企业信息卡 + 员工明细表（按休眠天数降序），数据与企业端同源。
 */
const OrgDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { message } = AntdApp.useApp();
  const [org, setOrg] = useState<OrgCardData | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const res = await getOrgDetail(id);
      setOrg(res.org);
      setEmployees(res.employees);
    } catch (e: any) {
      setError(e?.message || '加载企业详情失败');
      message.error(e?.message || '加载企业详情失败');
    } finally {
      setLoading(false);
    }
  }, [id, message]);

  useEffect(() => {
    load();
  }, [load]);

  const columns = [
    {
      title: '姓名',
      dataIndex: 'name',
      render: (_: any, r: Employee) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Avatar size={28} style={{ background: 'var(--gradient-primary)' }}>{r.avatar}</Avatar>
          {r.name}
          <Tag color={BADGE_COLORS[r.levelBadge]}>{r.levelBadge}</Tag>
        </span>
      ),
    },
    { title: '等级', dataIndex: 'level', width: 70, render: (v: number) => `Lv.${v}` },
    { title: '部门', dataIndex: 'dept', render: (v: string) => v || '—' },
    { title: '积分', dataIndex: 'points', width: 90 },
    { title: '成长值', dataIndex: 'totalExp', width: 90 },
    {
      title: '本月成长',
      dataIndex: 'monthExp',
      width: 100,
      render: (v: number) => <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>+{v}</span>,
    },
    {
      title: '休眠天数',
      dataIndex: 'dormantDays',
      width: 100,
      render: (v: number) =>
        v >= 3 ? <span style={{ color: 'var(--color-warning)', fontWeight: 600 }}>{v} 天</span> : `${v} 天`,
    },
    {
      title: '最后活跃',
      dataIndex: 'lastActiveAt',
      width: 120,
      render: (v: string | null) => (v ? new Date(v).toLocaleDateString('zh-CN') : '—'),
    },
  ];

  return (
    <div>
      <PageHead>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/dashboard?tab=clients')}>
          返回客户列表
        </Button>
        <h2>{org ? `${org.name} · 员工明细` : '企业详情'}</h2>
        {org?.contactPhone && (
          <Button type="primary" icon={<PhoneOutlined />} href={`tel:${org.contactPhone}`}>
            {org.contactName || '联系人'} {org.contactPhone}
          </Button>
        )}
      </PageHead>

      {loading ? (
        <div className="content-card">
          <Skeleton active avatar paragraph={{ rows: 4 }} />
        </div>
      ) : error || !org ? (
        <div className="content-card" style={{ textAlign: 'center', padding: 60 }}>
          <Empty description={error || '企业不存在'}>
            <Button type="primary" onClick={load}>
              重试
            </Button>
          </Empty>
        </div>
      ) : (
        <>
          <CardGrid>
            <OrgCard org={org} />
          </CardGrid>
          <div className="content-card table-responsive">
            <Table
              rowKey="id"
              columns={columns}
              dataSource={employees}
              pagination={false}
              locale={{ emptyText: <Empty description="该企业暂无员工" /> }}
            />
          </div>
        </>
      )}
    </div>
  );
};

export default OrgDetail;
