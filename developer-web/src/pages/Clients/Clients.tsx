import React, { useEffect, useState, useCallback } from 'react';
import { Row, Col, Empty, Skeleton, Button, App as AntdApp } from 'antd';
import { useNavigate } from 'react-router-dom';
import OrgCard from '../../components/OrgCard/OrgCard';
import { getOrgList, type OrgCardData } from '../../services/api/developerApi';

/**
 * Tab1 客户列表（Demo 图 2）：企业健康度九宫格。
 * 点击卡片进入 /org/:id 查看员工明细（与企业端数据同源）。
 */
const Clients: React.FC = () => {
  const { message } = AntdApp.useApp();
  const navigate = useNavigate();
  const [list, setList] = useState<OrgCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getOrgList();
      setList(res.list);
    } catch (e: any) {
      setError(e?.message || '加载客户列表失败');
      message.error(e?.message || '加载客户列表失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <div className="data-banner">
        🔗 数据互通：点击企业卡片可查看该企业的员工详情，与企业端数据完全同步。
      </div>

      {loading ? (
        <Row gutter={[16, 16]}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Col xs={24} sm={12} xl={8} key={i}>
              <div className="content-card">
                <Skeleton active avatar paragraph={{ rows: 2 }} />
              </div>
            </Col>
          ))}
        </Row>
      ) : error ? (
        <div className="content-card" style={{ textAlign: 'center', padding: 60 }}>
          <Empty description={error}>
            <Button type="primary" onClick={load}>
              重试
            </Button>
          </Empty>
        </div>
      ) : list.length === 0 ? (
        <div className="content-card" style={{ textAlign: 'center', padding: 60 }}>
          <Empty description="暂无企业客户" />
        </div>
      ) : (
        <Row gutter={[16, 16]}>
          {list.map((org) => (
            <Col xs={24} sm={12} xl={8} key={org.id}>
              <OrgCard org={org} onClick={(o) => navigate(`/org/${o.id}`)} />
            </Col>
          ))}
        </Row>
      )}
    </div>
  );
};

export default Clients;
