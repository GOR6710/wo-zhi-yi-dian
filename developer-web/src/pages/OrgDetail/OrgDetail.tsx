import React, { useEffect, useState, useCallback } from 'react';
// 导入 Ant Design 组件：Avatar 头像、Button 按钮、Empty 空状态、Skeleton 骨架屏、Table 表格、Tag 标签、Tooltip 气泡提示、App（全局 message/modal 上下文）
import { Avatar, Button, Empty, Skeleton, Table, Tag, Tooltip, App as AntdApp } from 'antd';
// 导入 Ant Design Icons 图标：ArrowLeftOutlined（返回箭头）、PhoneOutlined（电话图标）、CopyOutlined（复制图标）
import { ArrowLeftOutlined, PhoneOutlined, CopyOutlined } from '@ant-design/icons';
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
    { title: '经验', dataIndex: 'totalExp', width: 90 },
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
    // 【V1.3 新增】联系方式列：显示用户本人手机号（明文）+ 一键拨号 + 一键复制；
    //   若用户本人未绑定手机号：灰色"未绑定"标签 + Tooltip 提示企业联系人电话降级兜底
    {
      title: '联系方式',
      dataIndex: 'phone',
      width: 240,
      render: (_: any, r: Employee) => {
        // 用户本人已绑定手机号：显示手机号 + 拨号按钮 + 复制按钮
        if (r.hasPhone && r.phone) {
          return (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {/* 手机号文字：加粗显示，方便直接看 */}
              <span style={{ fontWeight: 600, color: 'var(--color-foreground)' }}>{r.phone}</span>
              {/* 一键拨号按钮：圆形电话图标，点击调起系统拨号盘 */}
              <Tooltip title={`拨打 ${r.phone}`}>
                <Button
                  type="link"
                  size="small"
                  icon={<PhoneOutlined />}
                  href={`tel:${r.phone}`}
                  style={{ padding: '0 4px' }}
                />
              </Tooltip>
              {/* 一键复制按钮：圆形复制图标，点击将手机号复制到剪贴板 */}
              <Tooltip title="复制手机号">
                <Button
                  type="link"
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={() => {
                    // 调用浏览器 Clipboard API 复制
                    if (navigator.clipboard) {
                      navigator.clipboard.writeText(r.phone!)
                        .then(() => message.success('手机号已复制到剪贴板'))
                        .catch(() => message.error('复制失败，请手动复制'));
                    } else {
                      // 旧浏览器兜底：用 execCommand 复制
                      try {
                        const ta = document.createElement('textarea');
                        ta.value = r.phone!;
                        document.body.appendChild(ta);
                        ta.select();
                        document.execCommand('copy');
                        document.body.removeChild(ta);
                        message.success('手机号已复制到剪贴板');
                      } catch {
                        message.error('复制失败，请手动复制');
                      }
                    }
                  }}
                  style={{ padding: '0 4px' }}
                />
              </Tooltip>
            </span>
          );
        }
        // 用户本人未绑定手机号：显示灰色"未绑定"标签，
        //   但企业联系人（org.contactPhone 不在 Employee 行内，
        //   页面顶部 PageHead 已有企业联系人按钮，此处提示点击顶部按钮
        return (
          <Tooltip title="该用户未绑定个人手机号，请使用页面顶部的企业联系人电话">
            <Tag color="default" style={{ margin: 0 }}>未绑定</Tag>
          </Tooltip>
        );
      },
    },
    // 【V1.3 新增】已使用列：显示 tenureDays 总天数；
    //   Tooltip 显示首次注册日期 + 年月日拆分时长，便于客户经理直观判断新老用户
    {
      title: '已使用',
      dataIndex: 'tenureDays',
      width: 120,
      render: (_: any, r: Employee) => {
        // tenureDays 为 0/NaN 表示新注册用户或老数据无此字段（后端 fallback 也会 ≥0），
        //   正常情况下后端 daysSinceRegisteredOf 返回整数天数
        const days = typeof r.tenureDays === 'number' ? r.tenureDays : 0;
        // 组装 tooltip 详细信息：首次注册日期（格式化）+ 年月日拆分描述
        let regText = '—';
        if (r.firstRegisteredAt) {
          try {
            regText = new Date(r.firstRegisteredAt).toLocaleDateString('zh-CN');
          } catch {
            regText = '—';
          }
        }
        // 人性化展示：总天数（主显示）+ 年月日拆分（副展示
        const breakdown: string[] = [];
        if (r.tenureYears && r.tenureYears > 0) breakdown.push(`${r.tenureYears} 年`);
        if (r.tenureMonths && r.tenureMonths > 0) breakdown.push(`${r.tenureMonths} 个月`);
        if (r.tenureDaysPart && r.tenureDaysPart > 0) breakdown.push(`${r.tenureDaysPart} 天`);
        const breakdownText = breakdown.length ? breakdown.join(' ') : `${days} 天`;
        return (
          <Tooltip
            title={
              <div style={{ lineHeight: 1.8 }}>
              <div>首次注册：{regText}</div>
              <div>使用时长：{breakdownText}</div>
              </div>
            }
          >
          <span style={{ fontWeight: 600, color: 'var(--color-primary)' }}>{days} 天</span>
          </Tooltip>
        );
      },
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
