import cloudbase from '@cloudbase/js-sdk';
import { getToken, forceLogout } from '../../utils/auth/auth';

// 云开发环境 ID：优先读构建期环境变量，未配置时回退到与小程序一致的默认环境
const ENV_ID = (import.meta.env.VITE_CLOUDBASE_ENV as string) || 'cloud1-d9g1vi6iq988ea801';

const app = cloudbase.init({ env: ENV_ID });
const auth = app.auth();

let signInPromise: Promise<any> | null = null;

/**
 * 确保已登录 CloudBase（匿名登录，需在控制台开启"匿名登录"）
 *
 * ⚠️ 这一层只是拿到调用云函数的通行证，**不代表业务身份**。
 * 业务身份由后端签发的 token 决定（见 callDeveloper）。
 *
 * ⚠️ CloudBase JS-SDK 3.x 已统一鉴权 API，匿名登录必须使用 `auth.signInAnonymously()`。
 * 旧写法 `auth.anonymousAuthProvider().signIn()` 在 3.x 中已失效（调用即抛错），
 * 会导致后续 callFunction 变成未认证请求，返回 EXCEED_AUTHORITY。
 */
export async function ensureLogin(): Promise<void> {
  const state = await auth.getLoginState().catch(() => null);
  if (state) return;
  if (!signInPromise) {
    signInPromise = (async () => {
      if (typeof (auth as any).signInAnonymously === 'function') {
        try {
          return await (auth as any).signInAnonymously();
        } catch (e) {
          console.warn('[cloud] signInAnonymously 失败，尝试旧版兜底:', e);
        }
      }
      if (typeof (auth as any).anonymousAuthProvider === 'function') {
        return await (auth as any).anonymousAuthProvider().signIn();
      }
      throw new Error('匿名登录 API 不可用，请检查 @cloudbase/js-sdk 版本');
    })().catch((e) => {
      signInPromise = null;
      throw e;
    });
  }
  await signInPromise;
}

/** 业务错误：带上后端返回的 code，便于上层区分「未登录」与「普通失败」 */
export class ApiError extends Error {
  code: number;
  constructor(message: string, code: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

const CODE_UNAUTHORIZED = 401;
const CODE_FORBIDDEN = 403;

interface CallOptions {
  /** 免登录调用（仅 login 使用） */
  skipAuth?: boolean;
}

/**
 * 调用 developer 云函数
 *
 * - 携带服务端签发的 token（DEV_TOKEN_SECRET 签发，与企业端 token 不互通）
 * - 收到 401 自动清理本地会话并跳回登录页
 */
export async function callDeveloper<T = any>(
  data: Record<string, any>,
  options: CallOptions = {}
): Promise<T> {
  await ensureLogin();

  const payload: Record<string, any> = { ...data };
  if (!options.skipAuth) {
    const token = getToken();
    if (!token) {
      forceLogout('expired');
      throw new ApiError('未登录，请先登录', CODE_UNAUTHORIZED);
    }
    payload.token = token;
  }

  let res: any;
  try {
    res = await app.callFunction({ name: 'developer', data: payload });
  } catch (e: any) {
    throw new ApiError('网络异常或云函数调用失败：' + (e?.message || e), -1);
  }

  // 顶层错误（如 EXCEED_AUTHORITY：CloudBase 侧未认证/权限不足）
  if (res && typeof res.code === 'string' && res.code !== '0') {
    throw new ApiError(res.message || `调用被拒绝（${res.code}）`, -1);
  }

  const result = res?.result;
  if (!result) {
    throw new ApiError(res?.message || '云函数无返回结果', -1);
  }

  if (result.code !== 0) {
    if (result.code === CODE_UNAUTHORIZED) {
      forceLogout('expired');
    }
    throw new ApiError(
      result.message || (result.code === CODE_FORBIDDEN ? '无访问权限' : '请求失败'),
      result.code
    );
  }

  // 部分 action（改密）只返回 message，没有 data
  return (result.data !== undefined ? result.data : { message: result.message }) as T;
}

export { app, auth };
