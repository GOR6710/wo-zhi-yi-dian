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

// ============ V1.8 消息中心 ============

/** 消息分类：review=待处理审批 / cert=企业认证 / system=普通业务通知 */
export type MessageCategory = 'review' | 'cert' | 'system';

export interface MessageItem {
  id: string;
  type: string;
  icon: string;
  title: string;
  content: string;
  taskId: string;
  read: boolean;
  /** extra.action，决定这条消息在网页端能做什么（如 org_join_review → 跳成员审批） */
  action: string;
  category: MessageCategory;
  extra: Record<string, any>;
  createdAt: string | null;
  /** 后端按 CST 格式化好的时间文本，前端不再自己算时区 */
  createdAtText: string;
}

export interface MessageListResult {
  list: MessageItem[];
  total: number;
  page: number;
  pageSize: number;
  unreadCount: number;
  hasMore: boolean;
}

// ============ V1.8 成员审批 ============

export interface OrgRequestItem {
  openid: string;
  userId: string;
  nickname: string;
  avatar: string;
  dept: string;
  position: string;
  joinedAt: string | null;
  requestedAt: string | null;
}

export interface OrgRequestsResult {
  orgId: string;
  orgName: string;
  joinRequests: OrgRequestItem[];
  adminRequests: OrgRequestItem[];
}

export interface ReviewResult {
  status: string;
  /** 后端返回的中文提示，可直接回显给用户 */
  message?: string;
  /** 批准管理员申请时下发的后台账号 */
  adminAccount?: {
    username: string;
    initialPassword: string;
    mustChangePassword: boolean;
  } | null;
  /** 拒绝加入申请时的清退明细 */
  purge?: {
    deleted?: Record<string, number>;
    releasedTasks?: number;
    pointsDeducted?: number;
    expDeducted?: number;
  } | null;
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

// ============ V1.8 消息中心 ============

/** 消息列表（支持分类与未读筛选，顺带返回未读总数） */
export const getMessages = async (params: {
  page?: number;
  pageSize?: number;
  category?: 'all' | MessageCategory;
  unreadOnly?: boolean;
}) => {
  return await callEnterprise<MessageListResult>({ action: 'listMessages', ...params });
};

/** 未读消息数（侧边栏角标） */
export const getUnreadMessageCount = async () => {
  return await callEnterprise<{ count: number }>({ action: 'unreadMessageCount' });
};

export const markMessageRead = async (messageId: string) => {
  return await callEnterprise<{ message: string; unreadCount: number }>({
    action: 'markMessageRead',
    messageId,
  });
};

export const markAllMessagesRead = async () => {
  return await callEnterprise<{ message: string; unreadCount: number }>({
    action: 'markAllMessagesRead',
  });
};

// ============ V1.8 成员审批 ============

/**
 * 待审批列表（加入申请 + 管理员申请）
 * 后端代理到 auth 云函数，只有创始人 / 管理员能拿到数据，其他人会收到 403
 */
export const getOrgRequests = async () => {
  return await callEnterprise<OrgRequestsResult>({ action: 'listOrgRequests' });
};

/** 审批加入申请：reject 会触发清退（清空该企业期间的数据与积分净收益），不可撤销 */
export const reviewOrgJoin = async (
  targetOpenid: string,
  decision: 'approve' | 'reject',
  reason?: string
) => {
  return await callEnterprise<ReviewResult>({
    action: 'reviewOrgJoin',
    targetOpenid,
    decision,
    reason: reason || '',
  });
};

/** 审批管理员身份申请 */
export const reviewAdminRequest = async (
  targetOpenid: string,
  decision: 'approve' | 'reject',
  reason?: string
) => {
  return await callEnterprise<ReviewResult>({
    action: 'reviewAdminRequest',
    targetOpenid,
    decision,
    reason: reason || '',
  });
};
