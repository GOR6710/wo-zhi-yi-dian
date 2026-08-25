import { callDeveloper } from '../cloud/cloud';
import type { DeveloperProfile } from '../../utils/auth/auth';

// ============ 类型定义（与 spec 第 6 章契约一致） ============

export interface LoginResult {
  token: string;
  expiresAt: number;
  mustChangePassword: boolean;
  user: DeveloperProfile;
}

export interface Overview {
  orgCount: number;
  employeeCount: number;
  avgHealthScore: number | null;
  followUpCount: number;
}

export interface OrgCardData {
  id: string;
  name: string;
  logoText: string;
  industry: string;
  industryName: string;
  tier: 'key' | 'core' | 'normal';
  isMine: boolean;
  memberCount: number;
  healthScore: number | null;
  activeRatePct: number | null;
  monthGrowth: number;
  renewalDate: string | null;
  renewalDaysLeft: number | null;
  renewalWarning: boolean;
  contactName: string;
  contactPhone: string;
}

export interface Employee {
  id: string;
  name: string;
  avatar: string;
  level: number;
  levelBadge: 'C' | 'B' | 'A' | 'S';
  title: string;
  dept: string;
  role: string;
  points: number;
  totalExp: number;
  monthExp: number;
  dormantDays: number;
  lastActiveAt: string | null;
  // 【V1.3 新增】用户个人微信手机号（明文，仅开发者端可见；用户端仅可见掩码）
  phone: string | null;
  // 【V1.3 新增】是否已绑定个人手机号（true = phone 字段有有效值）
  hasPhone: boolean;
  // 【V1.3 新增】手机号绑定时间（ISO 格式），未绑定则为 null
  phoneBoundAt: string | null;
  // 【V1.3 新增】自首次注册日起的总使用天数（整数），用于排序判断优先级
  tenureDays: number;
  // 【V1.3 新增】年数部分（例如 2 年 3 个月 15 天 = 2）
  tenureYears: number;
  // 【V1.3 新增】月数部分（例如 2 年 3 个月 15 天 = 3）
  tenureMonths: number;
  // 【V1.3 新增】剩余天数部分（例如 2 年 3 个月 15 天 = 15）
  tenureDaysPart: number;
  // 【V1.3 新增】首次注册时间（ISO 格式），跳槽切换企业时保持不变；老数据 fallback 到 created_at
  firstRegisteredAt: string | null;
}

export interface FollowUpItem {
  userId: string;
  name: string;
  avatar: string;
  level: number;
  levelBadge: 'C' | 'B' | 'A' | 'S';
  title: string;
  dept: string;
  orgId: string;
  orgName: string;
  // 企业联系人电话（该员工所属企业管理员填写的紧急联系电话）
  // V1.3 后作为降级兜底：当用户本人未绑定个人手机号（userPhone = null）时才拨打此号码
  contactPhone: string;
  dormantDays: number;
  lastActiveAt: string | null;
  // 【V1.3 新增】用户本人的微信手机号（明文），优先级高于 contactPhone；未绑定则为 null
  userPhone: string | null;
  // 【V1.3 新增】用户本人是否已绑定微信手机号（true = userPhone 有有效值）
  hasUserPhone: boolean;
  // 【V1.3 新增】用户本人手机号绑定时间（ISO 格式），未绑定则为 null
  userPhoneBoundAt: string | null;
  // 【V1.3 新增】自首次注册日起的总使用天数（整数），用于直观判断"新员工/老员工"
  // 注：此数字越大通常代表该用户对产品越熟悉，跟进时的话术和重点可以不同
  tenureDays: number;
  // 【V1.3 新增】年数部分（例如 2 年 3 个月 15 天 = 2）
  tenureYears: number;
  // 【V1.3 新增】月数部分（例如 2 年 3 个月 15 天 = 3）
  tenureMonths: number;
  // 【V1.3 新增】剩余天数部分（例如 2 年 3 个月 15 天 = 15）
  tenureDaysPart: number;
  // 【V1.3 新增】用户首次注册时间（ISO 格式），跳槽切换企业时保持不变；老数据 fallback 到 created_at
  firstRegisteredAt: string | null;
}

export interface ModuleVisits {
  module: string;
  name: string;
  total: number;
  dailyAvg: number;
  daily: Array<{ date: string; count: number }>;
}

export interface FunnelStage {
  key: string;
  name: string;
  count: number;
  rate: number;
}

export interface IndustryDist {
  industry: string;
  name: string;
  count: number;
}

export interface ModuleAnalytics {
  moduleVisits: ModuleVisits[];
  funnel: FunnelStage[];
  industryDist: IndustryDist[];
  days: number;
}

// ============ 账号 ============

/** 账号密码登录（唯一免鉴权接口） */
export const login = async (username: string, password: string) => {
  return await callDeveloper<LoginResult>(
    { action: 'login', username, password },
    { skipAuth: true }
  );
};

/** 当前登录者信息 + 跟进角标 */
export const getProfile = async () => {
  return await callDeveloper<{ user: DeveloperProfile; followUpCount: number }>({
    action: 'getProfile',
  });
};

export const changePassword = async (oldPassword: string, newPassword: string) => {
  return await callDeveloper<{ message: string }>({
    action: 'changePassword',
    oldPassword,
    newPassword,
  });
};

// ============ 业务 ============

/** 头部三个大数字 */
export const getOverview = async () => {
  return await callDeveloper<Overview>({ action: 'getOverview' });
};

/** Tab1 客户列表 */
export const getOrgList = async () => {
  return await callDeveloper<{ list: OrgCardData[]; total: number }>({ action: 'getOrgList' });
};

/** 企业详情 */
export const getOrgDetail = async (orgId: string) => {
  return await callDeveloper<{ org: OrgCardData; employees: Employee[] }>({
    action: 'getOrgDetail',
    orgId,
  });
};

/** Tab2 跟进管理 */
export const getFollowUpList = async (params: {
  thresholdDays?: number;
  page?: number;
  pageSize?: number;
}) => {
  return await callDeveloper<{
    list: FollowUpItem[];
    total: number;
    page: number;
    pageSize: number;
  }>({ action: 'getFollowUpList', ...params });
};

/** Tab3 板块分析 */
export const getModuleAnalytics = async (days = 7) => {
  return await callDeveloper<ModuleAnalytics>({ action: 'getModuleAnalytics', days });
};
