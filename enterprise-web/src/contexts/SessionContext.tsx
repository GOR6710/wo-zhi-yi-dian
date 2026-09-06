import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getProfile as fetchProfile,
  getUnreadMessageCount,
  getOrgRequests,
} from '../services/api/enterpriseApi';
import {
  getProfile as readCachedProfile,
  setProfile as cacheProfile,
  isLoggedIn,
  onSessionChange,
} from '../utils/auth/auth';
import type { AdminProfile } from '../utils/auth/auth';

interface SessionValue {
  profile: AdminProfile | null;
  /** 待审批任务数（审批中心角标）—— 改造前这里写死为 3 */
  pendingApproval: number;
  /** 待审批成员申请数（加入申请 + 管理员申请，成员审批角标） */
  pendingMemberRequests: number;
  /** 未读消息数（消息中心角标） */
  unreadMessages: number;
  loading: boolean;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionValue>({
  profile: null,
  pendingApproval: 0,
  pendingMemberRequests: 0,
  unreadMessages: 0,
  loading: false,
  refresh: async () => {},
});

export const useSession = () => useContext(SessionContext);

export const SessionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 先用本地缓存的资料渲染，避免刷新页面时头像区域闪空
  const [profile, setProfileState] = useState<AdminProfile | null>(readCachedProfile());
  const [pendingApproval, setPendingApproval] = useState(0);
  const [pendingMemberRequests, setPendingMemberRequests] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    // 未登录时不发请求：否则 callEnterprise 会触发 forceLogout，
    // 首次访问登录页反而会弹出「登录状态已失效」的误导提示
    if (!isLoggedIn()) {
      setPendingApproval(0);
      setPendingMemberRequests(0);
      setUnreadMessages(0);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const data = await fetchProfile();
      setProfileState(data.user);
      cacheProfile(data.user);
      setPendingApproval(data.pendingApproval || 0);
    } catch (err) {
      // 401 已由 callEnterprise 统一处理跳转，这里只记录
      console.error('[SessionProvider] 获取用户信息失败:', err);
    }

    // 角标数据单独请求：任何一项失败都不影响页面主体（例如部门主管没有成员审批权限）
    try {
      const msg = await getUnreadMessageCount();
      setUnreadMessages(msg.count || 0);
    } catch (err) {
      console.warn('[SessionProvider] 未读消息数获取失败:', err);
    }

    try {
      const req = await getOrgRequests();
      setPendingMemberRequests(
        (req.joinRequests?.length || 0) + (req.adminRequests?.length || 0)
      );
    } catch (err) {
      // 非创始人/管理员会拿到 403，属于正常情况，静默降级为 0
      console.warn('[SessionProvider] 待审批成员获取失败:', err);
      setPendingMemberRequests(0);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    // 登录 / 登出后同步刷新角标（SessionProvider 常驻在根组件，不会随路由重挂载）
    return onSessionChange(() => {
      refresh();
    });
  }, [refresh]);

  return (
    <SessionContext.Provider
      value={{
        profile,
        pendingApproval,
        pendingMemberRequests,
        unreadMessages,
        loading,
        refresh,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
};
