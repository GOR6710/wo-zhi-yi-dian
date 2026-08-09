import React, { useEffect, useState, useCallback } from 'react';
import { Tabs, Badge, App as AntdApp } from 'antd';
import { useSearchParams } from 'react-router-dom';
import HeaderBanner from '../../components/HeaderBanner/HeaderBanner';
import Clients from '../Clients/Clients';
import FollowUp from '../FollowUp/FollowUp';
import Analytics from '../Analytics/Analytics';
import { getOverview, type Overview } from '../../services/api/developerApi';

const VALID_TABS = ['clients', 'followup', 'analytics'];

/**
 * 客户看板容器：HeaderBanner（三个大数字）+ Tabs（tab 状态同步 URL query，
 * 刷新/分享链接保持当前 Tab）。
 */
const Dashboard: React.FC = () => {
  const { message } = AntdApp.useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);

  const tabParam = searchParams.get('tab') || 'clients';
  const activeTab = VALID_TABS.includes(tabParam) ? tabParam : 'clients';

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getOverview();
      setOverview(data);
    } catch (e: any) {
      message.error(e?.message || '加载总览数据失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleTabChange = (key: string) => {
    setSearchParams({ tab: key }, { replace: true });
  };

  const followUpCount = overview?.followUpCount ?? 0;

  return (
    <div>
      <HeaderBanner overview={overview} loading={loading} />

      <Tabs
        activeKey={activeTab}
        onChange={handleTabChange}
        size="large"
        items={[
          {
            key: 'clients',
            label: '🗂 客户列表',
            children: <Clients />,
          },
          {
            key: 'followup',
            label: (
              <Badge count={followUpCount} size="small" offset={[8, -2]}>
                <span style={{ paddingRight: 4 }}>📞 跟进管理</span>
              </Badge>
            ),
            children: <FollowUp />,
          },
          {
            key: 'analytics',
            label: '📊 板块分析',
            children: <Analytics orgCount={overview?.orgCount ?? 0} employeeCount={overview?.employeeCount ?? 0} />,
          },
        ]}
      />
    </div>
  );
};

export default Dashboard;
