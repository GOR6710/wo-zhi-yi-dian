import { callEnterprise, callAuth } from '../cloud/cloud';
import type { AdminProfile } from '../../utils/auth/auth';

// ============ 类型定义 ============

export interface LoginResult {
  token: string;
  expiresAt: number;
  mustChangePassword: boolean;
  user: AdminProfile;
}

export interface RegisterResult {
  userId: string;
  openid: string;
  nickname: string;
  role: string;
  orgId: string;
  orgName: string;
  isFounder: boolean;
  adminAccount: {
    username: string;
    initialPassword: string;
    mustChangePassword: boolean;
  } | null;
}

export interface DashboardStats {
  completedTasks: number;
  activeUsers: number;
  totalUsers: number;
  bonusPool: number;
  /** 0~1 的比率，保留是为了兼容小程序端 */
  dailyActiveRate: number;
  /** 已换算好的百分比整数，网页端直接展示这个 */
  dailyActiveRatePct: number;
  pendingApproval: number;
  taskTrend: Array<{ label: string; value: number }>;
  growthTrend: Array<{ label: string; value: number }>;
}

export interface ClaimerInfo {
  /** 认领者用户ID */
  userId: string;
  /** 认领者昵称 */
  name: string;
  /** 认领者头像URL */
  avatar: string;
  /** 认领时间 ISO 字符串，未认领则为null */
  claimedAt: string | null;
}

export interface EnterpriseTask {
  id: string;
  title: string;
  description: string;
  category: string;
  starLevel: number;
  difficulty: number;
  status: string;
  approvalStatus: string;
  publisherName: string;
  publisherDept: string;
  rewardAmount: number;
  rewardPoints: number;
  rewardExp: number;
  claimerId: string;
  claimerName: string;
  createdAt: string | null;
  completedAt: string | null;
  /** V1.1 任务5：认领人数上限，1=单人任务 */
  maxClaimants: number;
  /** V1.1 任务5：是否为多人协作任务（maxClaimants > 1） */
  isMultiClaim: boolean;
  /** V1.1 任务5：已认领人数 */
  claimedCount: number;
  /** V1.1 任务5：剩余可认领名额，满员时为0 */
  remainingSlots: number;
  /** V1.1 任务5：是否已满员（满员后广场不可见、不可再认领） */
  isFull: boolean;
  /** V1.1 任务5：认领者列表，用于头像组渲染与协作名单展示 */
  claimers: ClaimerInfo[];
}

export interface TaskDetail extends EnterpriseTask {
  deadline: string | null;
  milestones: any[];
  approvalReason: string;
  approvals: Array<{ status: string; reason: string; createdAt: string | null; updatedAt: string | null }>;
}

export interface PagedList<T> {
  list: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RankingItem {
  id: string;
  rank: number;
  name: string;
  avatar: string;
  score: number;
  department: string;
  rankType: 'gold' | 'silver' | 'bronze' | 'normal';
}

export interface Advice {
  id: number;
  type: 'analysis' | 'suggestion';
  title: string;
  content: string;
}

export interface Category {
  code: string;
  name: string;
  icon: string;
}

// ============ 账号 ============

/** 账号密码登录（唯一免鉴权接口） */
export const login = async (username: string, password: string) => {
  return await callEnterprise<LoginResult>(
    { action: 'login', username, password },
    { skipAuth: true }
  );
};

/** 网页端自助注册：创建企业并开通管理员账号 */
export const register = async (orgName: string, nickname: string) => {
  return await callAuth<RegisterResult>({
    action: 'register',
    orgMode: 'create',
    orgName: orgName.trim(),
    role: 'admin',
    nickname: nickname.trim(),
  });
};

/** 当前登录者信息 + 待审批数量（用于侧边栏角标） */
export const getProfile = async () => {
  return await callEnterprise<{ user: AdminProfile; pendingApproval: number }>({
    action: 'getProfile',
  });
};

export const changePassword = async (oldPassword: string, newPassword: string) => {
  return await callEnterprise<{ message: string }>({
    action: 'changePassword',
    oldPassword,
    newPassword,
  });
};

// ============ 业务 ============

export const getCategories = async () => {
  return await callEnterprise<{ list: Category[] }>({ action: 'getCategories' });
};

export const getDashboardStats = async () => {
  return await callEnterprise<DashboardStats>({ action: 'dashboardStats' });
};

export const getTaskList = async (params: {
  status?: string;
  category?: string;
  keyword?: string;
  page?: number;
  pageSize?: number;
}) => {
  return await callEnterprise<PagedList<EnterpriseTask>>({
    action: 'getTaskList',
    ...params,
  });
};

export const getTaskDetail = async (taskId: string) => {
  return await callEnterprise<TaskDetail>({ action: 'getTaskDetail', taskId });
};

export const getApprovalList = async (params: { page?: number; pageSize?: number }) => {
  return await callEnterprise<PagedList<EnterpriseTask>>({
    action: 'getApprovalList',
    ...params,
  });
};

export const approveTask = async (taskId: string) => {
  return await callEnterprise<{ message: string }>({ action: 'approveTask', taskId });
};

export const rejectTask = async (taskId: string, reason: string) => {
  return await callEnterprise<{ message: string }>({ action: 'rejectTask', taskId, reason });
};

export const getRanking = async (params: { type?: string; page?: number; pageSize?: number }) => {
  return await callEnterprise<{
    rankingData: RankingItem[];
    myRank: number;
    total: number;
    page: number;
    pageSize: number;
  }>({ action: 'getRanking', ...params });
};

export const getAIAdvice = async (refresh = false) => {
  return await callEnterprise<{ adviceList: Advice[]; generatedAt: string }>({
    action: 'getAIAdvice',
    refresh,
  });
};

export const exportReport = async (type = 'overview') => {
  return await callEnterprise<{ type: string; stats: DashboardStats; csv: string; fileName: string }>({
    action: 'exportReport',
    type,
  });
};
