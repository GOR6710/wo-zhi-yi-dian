import { callEnterprise } from '../cloud/cloud';

// 数据总览接口
export const getDashboardStats = async () => {
  return await callEnterprise({ action: 'dashboardStats' });
};

// 获取任务列表接口
export const getTaskList = async (params: {
  status?: string;
  category?: string;
  page?: number;
  pageSize?: number;
}) => {
  return await callEnterprise({
    action: 'getTaskList',
    ...params,
  });
};

// 获取待审批任务列表接口
export const getApprovalList = async (params: {
  page?: number;
  pageSize?: number;
}) => {
  return await callEnterprise({
    action: 'getApprovalList',
    ...params,
  });
};

// 审批通过任务接口
export const approveTask = async (taskId: string) => {
  return await callEnterprise({
    action: 'approveTask',
    taskId,
  });
};

// 驳回任务接口
export const rejectTask = async (taskId: string, reason: string) => {
  return await callEnterprise({
    action: 'rejectTask',
    taskId,
    reason,
  });
};

// 获取排行榜接口
export const getRanking = async (params: {
  type?: string;
  page?: number;
  pageSize?: number;
}) => {
  return await callEnterprise({
    action: 'getRanking',
    ...params,
  });
};

// 获取 AI 建议接口
export const getAIAdvice = async () => {
  return await callEnterprise({ action: 'getAIAdvice' });
};

// 导出报表接口
export const exportReport = async (type: string) => {
  return await callEnterprise({
    action: 'exportReport',
    type,
  });
};
