/**
 * 开发者端登录态管理
 *
 * 与企业端（ent_*）完全隔离：不同的 localStorage key + 不同的后端 secret，
 * 同一浏览器可同时登录两端互不影响。
 * token 为服务端 HMAC-SHA256 签发（DEV_TOKEN_SECRET），前端无法伪造。
 */

const TOKEN_KEY = 'dev_token';
const EXPIRES_KEY = 'dev_token_expires';
const PROFILE_KEY = 'dev_profile';

export interface DeveloperProfile {
  id: string;
  name: string;
  avatar: string;
  role: string;
  roleName: string;
}

/** 登录成功后写入会话 */
export const saveSession = (token: string, expiresAt: number, profile: DeveloperProfile) => {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(EXPIRES_KEY, String(expiresAt));
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
};

export const getToken = (): string => localStorage.getItem(TOKEN_KEY) || '';

export const getProfile = (): DeveloperProfile | null => {
  const raw = localStorage.getItem(PROFILE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DeveloperProfile;
  } catch {
    return null;
  }
};

export const setProfile = (profile: DeveloperProfile) => {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
};

/** 清除会话（登出 / token 失效） */
export const clearSession = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EXPIRES_KEY);
  localStorage.removeItem(PROFILE_KEY);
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
