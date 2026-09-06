/**
 * 登录态管理
 *
 * 改造说明：原实现只存一个写死的 'mock-token'，且把管理员 openid 存在 localStorage
 * 里透传给后端当身份用 —— 等于把权限交给客户端自己声明。现在改为存储服务端
 * 签发的 HMAC token（前端无法伪造），并带过期时间做本地预检。
 */

const TOKEN_KEY = 'ent_token';
const EXPIRES_KEY = 'ent_token_expires';
const PROFILE_KEY = 'ent_profile';

/** 会话变更事件：登录成功 / 登出时派发，供全局会话上下文刷新 */
const SESSION_EVENT = 'ent:session-changed';

function emitSessionChange() {
  try {
    window.dispatchEvent(new Event(SESSION_EVENT));
  } catch {
    // 非浏览器环境（如 SSR / 单测）忽略
  }
}

/** 订阅会话变更，返回取消订阅函数 */
export const onSessionChange = (cb: () => void): (() => void) => {
  window.addEventListener(SESSION_EVENT, cb);
  return () => window.removeEventListener(SESSION_EVENT, cb);
};

export interface AdminProfile {
  id: string;
  name: string;
  avatar: string;
  department: string;
  role: string;
  roleName: string;
  orgId?: string;
  orgName?: string;
}

/** 登录成功后写入会话 */
export const saveSession = (token: string, expiresAt: number, profile: AdminProfile) => {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(EXPIRES_KEY, String(expiresAt));
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  emitSessionChange();
};

export const getToken = (): string => localStorage.getItem(TOKEN_KEY) || '';

export const getProfile = (): AdminProfile | null => {
  const raw = localStorage.getItem(PROFILE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AdminProfile;
  } catch {
    return null;
  }
};

export const setProfile = (profile: AdminProfile) => {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
};

/** 清除会话（登出 / token 失效） */
export const clearSession = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EXPIRES_KEY);
  localStorage.removeItem(PROFILE_KEY);
  // 清理旧版本遗留的键，避免升级后仍带着废弃的假身份
  localStorage.removeItem('token');
  localStorage.removeItem('userInfo');
  localStorage.removeItem('admin_openid');
  emitSessionChange();
};

/**
 * 是否处于有效登录态。
 * 本地过期预检只是为了少发一次注定失败的请求，真正的判定始终在服务端。
 */
export const isLoggedIn = (): boolean => {
  const token = getToken();
  if (!token) return false;
  const expires = Number(localStorage.getItem(EXPIRES_KEY) || 0);
  if (expires && Date.now() >= expires) {
    clearSession();
    return false;
  }
  return true;
};

/** 距离登录过期还剩多少毫秒（未登录返回 0） */
export const getRemainingMs = (): number => {
  const expires = Number(localStorage.getItem(EXPIRES_KEY) || 0);
  if (!expires) return 0;
  return Math.max(expires - Date.now(), 0);
};

/**
 * 登录态失效时统一走这里：清会话 + 跳登录页。
 * 用 hash 路由跳转，避免依赖 react-router 的实例。
 */
export const forceLogout = (reason?: string) => {
  clearSession();
  const target = reason ? `#/login?reason=${encodeURIComponent(reason)}` : '#/login';
  if (window.location.hash !== target) {
    window.location.hash = target;
  }
};
