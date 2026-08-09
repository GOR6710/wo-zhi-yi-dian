import React from 'react';
import styled from 'styled-components';
import type { Overview } from '../../services/api/developerApi';

const Banner = styled.div`
  background: var(--gradient-banner);
  border-radius: var(--radius-xl);
  padding: 28px 32px;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  flex-wrap: wrap;
  margin-bottom: 20px;
  box-shadow: 0 12px 32px -12px rgba(29, 57, 196, 0.45);

  .title {
    font-size: 22px;
    font-weight: 700;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .subtitle {
    margin-top: 6px;
    font-size: 13px;
    color: rgba(255, 255, 255, 0.78);
  }
`;

const Stats = styled.div`
  display: flex;
  gap: 40px;

  .stat {
    text-align: center;
  }

  .num {
    font-size: 36px;
    font-weight: 700;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
  }

  .label {
    margin-top: 4px;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.78);
  }

  @media (max-width: 768px) {
    gap: 24px;
    .num {
      font-size: 28px;
    }
  }
`;

interface Props {
  overview: Overview | null;
  loading?: boolean;
}

/** 客户看板头部深蓝渐变横幅：标题 + 三个大数字（Demo 图 1/2/3 共用头部） */
const HeaderBanner: React.FC<Props> = ({ overview, loading }) => {
  const orgCount = overview?.orgCount ?? 0;
  const employeeCount = overview?.employeeCount ?? 0;
  const avgHealth = overview?.avgHealthScore;

  return (
    <Banner>
      <div>
        <div className="title">🛡 开发者端·客户看板</div>
        <div className="subtitle">
          我所服务的企业 · {loading ? '…' : `${orgCount} 家公司 · ${employeeCount} 名员工`}
        </div>
      </div>
      <Stats>
        <div className="stat">
          <div className="num">{loading ? '—' : orgCount}</div>
          <div className="label">家企业</div>
        </div>
        <div className="stat">
          <div className="num">{loading ? '—' : employeeCount}</div>
          <div className="label">名员工</div>
        </div>
        <div className="stat">
          <div className="num">{loading ? '—' : avgHealth === null ? '—' : avgHealth}</div>
          <div className="label">平均健康分</div>
        </div>
      </Stats>
    </Banner>
  );
};

export default HeaderBanner;
