import React from 'react';
import { Tag, Tooltip } from 'antd';
import styled from 'styled-components';
import type { OrgCardData } from '../../services/api/developerApi';

/** logo 块背景色按行业取色（稳定哈希，同一行业颜色固定） */
const INDUSTRY_COLORS: Record<string, string> = {
  internet: 'linear-gradient(135deg,#5B8DEF,#2F54EB)',
  mfg: 'linear-gradient(135deg,#8A8F98,#4B5563)',
  trade: 'linear-gradient(135deg,#F6C65B,#E8A23D)',
  edu: 'linear-gradient(135deg,#4FC3F7,#039BE5)',
  fin: 'linear-gradient(135deg,#F2789F,#D6336C)',
  med: 'linear-gradient(135deg,#5AD8A6,#12B76A)',
  other: 'linear-gradient(135deg,#9AA7C7,#667085)',
};

const Card = styled.div`
  background: #fff;
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-1);
  padding: 20px;
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 14px;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 12px 28px -10px rgba(47, 84, 235, 0.25);
  }
`;

const Top = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;

  .logo {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    color: #fff;
    font-size: 18px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .meta {
    flex: 1;
    min-width: 0;
  }

  .name {
    font-size: 16px;
    font-weight: 700;
    color: var(--color-foreground);
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .sub {
    margin-top: 2px;
    font-size: 12px;
    color: var(--color-muted-foreground);
  }
`;

const Metrics = styled.div`
  display: flex;
  text-align: center;

  .m {
    flex: 1;
  }

  .v {
    font-size: 20px;
    font-weight: 700;
    color: var(--color-foreground);
    font-variant-numeric: tabular-nums;
  }

  .v.growth {
    color: var(--color-success);
  }

  .k {
    margin-top: 2px;
    font-size: 12px;
    color: var(--color-muted-foreground);
  }
`;

const Bottom = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--color-border, #e8edf8);
  padding-top: 12px;
  font-size: 12px;
  color: var(--color-muted-foreground);

  .renewal.warning {
    color: var(--color-warning);
    font-weight: 600;
  }

  .contact {
    display: flex;
    align-items: center;
    gap: 4px;
  }
`;

/** 健康分着色：>=80 绿 / >=60 主色 / <60 橙 */
function healthColor(score: number | null): string {
  if (score === null) return 'var(--color-muted-foreground)';
  if (score >= 80) return 'var(--color-success)';
  if (score >= 60) return 'var(--color-primary)';
  return 'var(--color-warning)';
}

interface Props {
  org: OrgCardData;
  onClick?: (org: OrgCardData) => void;
}

/** 客户九宫格卡片（Demo 图 2）：企业名+标签 / 三指标 / 续约倒计时+联系人 */
const OrgCard: React.FC<Props> = ({ org, onClick }) => {
  const renewalText =
    org.renewalDaysLeft === null
      ? org.renewalDate
        ? '续约日期待确认'
        : '未设置续约'
      : org.renewalDaysLeft < 0
        ? `已逾期 ${-org.renewalDaysLeft} 天`
        : `${org.renewalDaysLeft} 天后续约`;

  return (
    <Card onClick={() => onClick?.(org)}>
      <Top>
        <div
          className="logo"
          style={{ background: INDUSTRY_COLORS[org.industry] || INDUSTRY_COLORS.other }}
        >
          {org.logoText}
        </div>
        <div className="meta">
          <div className="name">
            {org.name}
            {org.isMine && <Tag color="blue">我的</Tag>}
            {org.tier === 'key' && <Tag color="red">重点</Tag>}
            {org.tier === 'core' && <Tag color="gold">核心</Tag>}
          </div>
          <div className="sub">
            {org.industryName} · {org.memberCount} 人
          </div>
        </div>
      </Top>

      <Metrics>
        <div className="m">
          <div className="v" style={{ color: healthColor(org.healthScore) }}>
            {org.healthScore ?? '—'}
          </div>
          <div className="k">健康分</div>
        </div>
        <div className="m">
          <div className="v">{org.activeRatePct === null ? '—' : `${org.activeRatePct}%`}</div>
          <div className="k">活跃率</div>
        </div>
        <div className="m">
          <div className="v growth">+{org.monthGrowth}</div>
          <div className="k">月成长</div>
        </div>
      </Metrics>

      <Bottom>
        <span className={`renewal ${org.renewalWarning ? 'warning' : ''}`}>📅 {renewalText}</span>
        <Tooltip title={org.contactPhone || '未登记电话'}>
          <span className="contact">👤 {org.contactName || '未登记'}</span>
        </Tooltip>
      </Bottom>
    </Card>
  );
};

export default OrgCard;
