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
  contactPhone: string;
  dormantDays: number;
  lastActiveAt: string | null;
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
