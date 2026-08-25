import React, { useEffect, useState, useCallback } from 'react';
// 导入 Ant Design 组件：Avatar 头像、Button 按钮、Empty 空状态、List 列表、Skeleton 骨架屏、Tag 标签、Tooltip 气泡提示、App（全局 message 上下文）
import { Avatar, Button, Empty, List, Skeleton, Tag, Tooltip, App as AntdApp } from 'antd';
// 导入 Ant Design Icons 图标：PhoneOutlined（电话）、MessageOutlined（消息）、CopyOutlined（复制）
import { PhoneOutlined, MessageOutlined, CopyOutlined } from '@ant-design/icons';
import styled from 'styled-components';
import { getFollowUpList, type FollowUpItem } from '../../services/api/developerApi';

const HeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--space-4);

  h3 {
    margin: 0;
    font-size: var(--font-size-h4);
    font-weight: var(--font-weight-h4);
    color: var(--color-foreground);
  }
`;

const FollowUpRow = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: 14px var(--space-5);
  background: #fff;
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-1);
  margin-bottom: var(--space-3);

  .info {
    flex: 1;
    min-width: 0;
  }

  .line1 {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 15px;
    font-weight: 600;
    color: var(--color-foreground);
  }

  .org {
    font-weight: 400;
    color: var(--color-muted-foreground);
    font-size: 13px;
  }

  .line2 {
    margin-top: 4px;
    font-size: 12px;
    color: var(--color-muted-foreground);
  }

  .actions {
    display: flex;
    gap: 8px;
    flex-shrink: 0;
  }
`;

/** 等级徽章配色（spec 8.4） */
const BADGE_COLORS: Record<string, string> = {
  C: 'default',
  B: 'blue',
  A: 'gold',
  S: 'red',
};

/** 最后活跃的人性化文案 */
function lastActiveText (iso: string | null, dormantDays: number): string {
  if (!iso) return '从未活跃';
  if (dormantDays <= 0) return '今天活跃';
  return `最后活跃：${dormantDays} 天前`;
}

/** 【V1.3 新增】已使用时长的短标签人性化文案（用于跟进排序优先级判断）
 * 例：12 天 -> "12 天"、92 天 -> "3 个月 2 天"、415 天 -> "1 年 1 个月"
 * 用于 line2 显示，直观让客户经理一眼分辨新老用户
 */
function tenureShortLabel (item: FollowUpItem): string {
  // 防御：没有 tenureDays 或小于等于 0 就显示 0 天
  const days = typeof item.tenureDays === 'number' ? item.tenureDays : 0;
  // 拼接人类友好的短标签
  const parts: string[] = [];
  if (item.tenureYears && item.tenureYears > 0) parts.push(`${item.tenureYears} 年`);
  if (item.tenureMonths && item.tenureMonths > 0) parts.push(`${item.tenureMonths} 个月`);
  if (parts.length === 0) return `${days} 天`;
  if (item.tenureDaysPart && item.tenureDaysPart > 0) parts.push(`${item.tenureDaysPart} 天`);
  return parts.join(' ');
}

/**
 * Tab2 跟进管理（Demo 图 3）：休眠员工清单，按休眠时长降序。
 * 「打电话」拨打的是该员工所属企业的联系人电话（users 无手机号字段，spec 6.6 注明）。
 */
const FollowUp: React.FC = () => {
  const { message } = AntdApp.useApp();
  const [list, setList] = useState<FollowUpItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getFollowUpList({ page: 1, pageSize: 50 });
      setList(res.list);
      setTotal(res.total);
    } catch (e: any) {
      setError(e?.message || '加载跟进列表失败');
      message.error(e?.message || '加载跟进列表失败');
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
        🔗 数据互通：待跟进员工来源于各企业活跃度上报（休眠 ≥ 3 天自动进入列表）。
      </div>

      <HeaderRow>
        <h3>📞 待跟进员工（按休眠时长排序）· {total} 人</h3>
      </HeaderRow>

      {loading ? (
        <div className="content-card">
          <Skeleton active avatar paragraph={{ rows: 2 }} />
          <Skeleton active avatar paragraph={{ rows: 2 }} />
          <Skeleton active avatar paragraph={{ rows: 2 }} />
        </div>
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
          <Empty description="暂无待跟进员工，所有用户保持活跃 🎉" />
        </div>
      ) : (
        <List
          dataSource={list}
          renderItem={(item) => {
            // 【V1.3 新增】决定当前跟进行优先拨打哪个号码：
            //   1. 用户本人已绑个人手机号 → 优先用 userPhone（直接联系本人最有效）
            //   2. 否则降级使用企业 contactPhone（企业紧急联系人代为转达）
            const preferredPhone = item.hasUserPhone && item.userPhone ? item.userPhone : item.contactPhone || null;
            // 是否已用用户本人号：true = 打的是用户号；false = 降级打企业联系人
            const usingUserPhone = !!(item.hasUserPhone && item.userPhone);
            return (
            <FollowUpRow key={item.userId}>
              <Avatar size={44} style={{ background: 'var(--gradient-primary)', flexShrink: 0 }}>
                {item.avatar}
              </Avatar>
              <div className="info">
                <div className="line1">
                  {item.name}
                  <Tag color={BADGE_COLORS[item.levelBadge]}>{item.levelBadge}</Tag>
                  <span className="org">· {item.orgName}</span>
                  {/* 【V1.3 新增】已使用时长徽标：放在名字末尾，一眼区分新老用户
                       tenure >= 180 天 = 绿色标签（忠诚用户）、30-179 天 = 蓝色（稳定用户）、
                       <30 天 = 橙色（新用户/还没养成使用习惯，应优先跟进帮助） */}
                  <Tooltip
                    title={
                      <div style={{ lineHeight: 1.8 }}>
                        <div>首次注册：{item.firstRegisteredAt ? new Date(item.firstRegisteredAt).toLocaleDateString('zh-CN') : '—'}</div>
                        <div>累计使用：{tenureShortLabel(item)}（{item.tenureDays} 天）</div>
                        <div style={{ marginTop: 4, color: 'var(--color-muted-foreground)' }}>
                          已使用天数越少，越应优先跟进（用户养成使用习惯的黄金窗口）
                        </div>
                      </div>
                    }
                  >
                    <Tag
                      color={
                        typeof item.tenureDays === 'number' && item.tenureDays < 30
                          ? 'orange'
                          : typeof item.tenureDays === 'number' && item.tenureDays >= 180
                          ? 'green'
                          : 'blue'
                      }
                      style={{ marginLeft: 8 }}
                    >
                      ⏳ {typeof item.tenureDays === 'number' ? item.tenureDays : 0} 天
                    </Tag>
                  </Tooltip>
                  {/* 【V1.3 新增】用户本人未绑个人手机号时，显示橙色「用户未绑定」提醒徽标，
                       提示客户经理当前拨打的是企业联系人电话，需要让用户本人尽快在小程序端绑定手机号，
                       之后跟进效率更高 */}
                  {!item.hasUserPhone && (
                    <Tooltip
                      title={`该用户未绑定个人手机号，当前仅能通过企业联系人（${item.contactPhone || '未登记'}）代为转达。建议：下次联系时请引导用户在小程序「我的」→「绑定手机号」一键授权。`}
                    >
                      <Tag color="warning" style={{ marginLeft: 0 }}>
                        用户未绑定手机号
                      </Tag>
                    </Tooltip>
                  )}
                </div>
                <div className="line2">
                  {/* 部门：未分配则显示占位 — */}
                  {item.dept || '未分配部门'}
                  {' · '}
                  {/* 休眠时长：灰色弱显示，休眠 > 3 天时用橙色醒目提示（由外层 style 控制颜色在此通过 className 替换不直接改，此处保留原逻辑） */}
                  休眠 {item.dormantDays} 天
                  {' · '}
                  {/* 最后活跃：1 天内 = 今天活跃，2+ 天 = X 天前，从未 = 从未活跃 */}
                  {lastActiveText(item.lastActiveAt, item.dormantDays)}
                  {/* 【V1.3 新增】电话号码显示 + 一键复制
                       优先显示用户本人手机号（加粗 + 绿色"本人"标签）；
                       若未绑定，则降级显示企业联系人（灰色"企业联系人"标签） */}
                  {preferredPhone && (
                    <>
                      {' · '}
                      {/* 本人号：加粗 + 绿色 "本人" 小标签 */}
                      {usingUserPhone && <Tag color="success" style={{ marginRight: 4 }}>本人</Tag>}
                      {/* 企业联系人号：灰色 "企业联系人" 小标签 */}
                      {!usingUserPhone && <Tag color="default" style={{ marginRight: 4 }}>企业联系人</Tag>}
                      {/* 电话号码文字：点击可全选复制（浏览器默认行为） */}
                      <span style={{ fontWeight: 600 }}>{preferredPhone}</span>
                      {/* 一键复制按钮：跟在号码后面，点击复制到剪贴板并 Toast 成功提示 */}
                      <Tooltip title={`复制 ${usingUserPhone ? '用户手机号' : '企业联系人电话'}`}>
                        <Button
                          type="link"
                          size="small"
                          icon={<CopyOutlined />}
                          onClick={() => {
                            const toCopy = preferredPhone!;
                            if (navigator.clipboard) {
                              // 现代浏览器：用标准 Clipboard API
                              navigator.clipboard.writeText(toCopy)
                                .then(() => message.success('号码已复制到剪贴板'))
                                .catch(() => message.error('复制失败，请手动复制'));
                            } else {
                              // 旧浏览器兜底：execCommand 方案
                              try {
                                const ta = document.createElement('textarea');
                                ta.value = toCopy;
                                document.body.appendChild(ta);
                                ta.select();
                                document.execCommand('copy');
                                document.body.removeChild(ta);
                                message.success('号码已复制到剪贴板');
                              } catch {
                                message.error('复制失败，请手动复制');
                              }
                            }
                          }}
                          style={{ padding: '0 2px', height: 'auto', fontSize: 12 }}
                        />
                      </Tooltip>
                    </>
                  )}
                </div>
              </div>
              <div className="actions">
                {/* 【V1.3 优化】拨号按钮：
                     - 有可拨打号码（用户本人号或企业联系人号）：显示正常按钮，href 指向 tel: 协议
                     - 都没有：显示禁用 + 工具提示"均未登记"
                     - title 明确告诉客户经理当前打给的是用户本人还是企业联系人，避免拨错 */}
                {preferredPhone ? (
                  <Tooltip title={usingUserPhone ? `拨打用户本人 ${preferredPhone}` : `拨打企业联系人 ${preferredPhone}`}>
                    <Button
                      type="primary"
                      shape="circle"
                      icon={<PhoneOutlined />}
                      href={`tel:${preferredPhone}`}
                    />
                  </Tooltip>
                ) : (
                  <Tooltip title="用户个人号与企业联系人均未登记，请先通过其他渠道联系">
                    <Button type="primary" shape="circle" icon={<PhoneOutlined />} disabled />
                  </Tooltip>
                )}
                {/* 企业微信站内消息按钮（二期接入，保持原样，disabled） */}
                <Tooltip title="请通过企业微信联系（站内消息二期接入）">
                  <Button shape="circle" icon={<MessageOutlined />} disabled />
                </Tooltip>
              </div>
            </FollowUpRow>
            );
          }}
        />
      )}
    </div>
  );
};

export default FollowUp;
