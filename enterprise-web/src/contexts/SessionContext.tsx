import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getProfile as fetchProfile } from '../services/api/enterpriseApi';
import { getProfile as readCachedProfile, setProfile as cacheProfile } from '../utils/auth/auth';
import type { AdminProfile } from '../utils/auth/auth';

interface SessionValue {
  profile: AdminProfile | null;
  /** 待审批数量，用于侧边栏角标 —— 改造前这里是写死的 3 */
  pendingApproval: number;
  loading: boolean;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionValue>({
  profile: null,
  pendingApproval: 0,
  loading: false,
  refresh: async () => {},
});

export const useSession = () => useContext(SessionContext);

export const SessionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 先用本地缓存的资料渲染，避免刷新页面时头像区域闪空
  const [profile, setProfileState] = useState<AdminProfile | null>(readCachedProfile());
  const [pendingApproval, setPendingApproval] = useState(0);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchProfile();
      setProfileState(data.user);
      cacheProfile(data.user);
      setPendingApproval(data.pendingApproval || 0);
    } catch (err) {
      // 401 已由 callEnterprise 统一处理跳转，这里只记录
      console.error('[SessionProvider] 获取用户信息失败:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <SessionContext.Provider value={{ profile, pendingApproval, loading, refresh }}>
      {children}
    </SessionContext.Provider>
  );
};
