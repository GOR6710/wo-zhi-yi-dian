import cloudbase from '@cloudbase/js-sdk';
import { getToken, forceLogout } from '../../utils/auth/auth';

// 云开发环境 ID：优先读构建期环境变量，未配置时回退到与小程序一致的默认环境
const ENV_ID = (import.meta.env.VITE_CLOUDBASE_ENV as string) || 'cloud1-d9g1vi6iq988ea801';

const app = cloudbase.init({ env: ENV_ID });
const auth = app.auth();

let signInPromise: Promise<any> | null = null;

function isExceedAuthority(e: any): boolean {
  const msg = String(e?.message || e?.code || e || '');
  return msg.includes('EXCEED_AUTHORITY') || msg.includes('exceeds granted authority');
}

/**
 * 确保已登录 CloudBase（匿名登录，需在控制台开启"匿名登录"）
 *
 * ⚠️ 这一层只是拿到调用云函数的通行证，**不代表业务身份**。
 * 业务身份由后端签发的 token 决定（见 callEnterprise）。
 *
 * ⚠️ CloudBase JS-SDK 3.x 已统一鉴权 API，匿名登录必须使用 `auth.signInAnonymously()`。
 * 旧写法 `auth.anonymousAuthProvider().signIn()` 在 3.x 中已失效（调用即抛错），
 * 会导致后续 callFunction 变成未认证请求，返回 EXCEED_AUTHORITY。
 */
export async function ensureLogin(): Promise<void> {
  // 如果有有效登录态直接返回；调用失败外层会 signOut 后重试
  const state = await auth.getLoginState().catch(() => null);
  if (state) return;

  if (!signInPromise) {
    signInPromise = (async () => {
      const signIn = async () => {
        if (typeof (auth as any).signInAnonymously === 'function') {
          return await (auth as any).signInAnonymously();
        }
        if (typeof (auth as any).anonymousAuthProvider === 'function') {
          return await (auth as any).anonymousAuthProvider().signIn();
        }
        throw new Error('匿名登录 API 不可用，请检查 @cloudbase/js-sdk 版本');
      };

      try {
        return await signIn();
      } catch (e: any) {
        // 本地匿名登录态可能损坏（如服务端重置了匿名登录配置），尝试清掉重登
        console.warn('[cloud] 首次匿名登录失败，尝试 signOut 后重登:', e);
        try {
          await auth.signOut();
        } catch {
          // ignore
        }
        try {
          return await signIn();
        } catch (e2: any) {
          const errMsg2 = String(e2?.message || e2 || '');
          if (isExceedAuthority(e2) || errMsg2.includes('EXCEED_AUTHORITY')) {
            throw new Error(
              '匿名登录未开启或权限受限（EXCEED_AUTHORITY）。请在云开发控制台「环境-登录授权-匿名登录」中开启，并刷新页面重试。'
            );
          }
          throw e2;
        }
      }
    })().catch((e) => {
      signInPromise = null;
      throw e;
    });
  }
  await signInPromise;
}

/**
 * 重置匿名登录态并重新登录。
 * 用于 callFunction 返回 EXCEED_AUTHORITY 时自我恢复。
 */
async function resetAndEnsureLogin(): Promise<void> {
  signInPromise = null;
  try {
    await auth.signOut();
  } catch {
    // ignore
  }
  await ensureLogin();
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
 * 调用 enterprise 云函数
 *
 * 与改造前的差异：
 * - 不再透传 localStorage 里的 openid（那是可被任意伪造的身份声明）
 * - 改为携带服务端签发的 token，后端 HMAC 验签后才认身份
 * - 收到 401 自动清理本地会话并跳回登录页
 */
export async function callEnterprise<T = any>(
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
  let retried = false;
  try {
    res = await app.callFunction({ name: 'enterprise', data: payload });
  } catch (e: any) {
    // 匿名登录态损坏/过期时，清掉重登一次再试
    if (isExceedAuthority(e) && !retried) {
      retried = true;
      console.warn('[cloud] enterprise.callFunction EXCEED_AUTHORITY，重置匿名态后重试');
      await resetAndEnsureLogin();
      try {
        res = await app.callFunction({ name: 'enterprise', data: payload });
      } catch (e2: any) {
        throw new ApiError('网络异常或云函数调用失败：' + (e2?.message || e2), -1);
      }
    } else {
      throw new ApiError('网络异常或云函数调用失败：' + (e?.message || e), -1);
    }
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

  // 部分 action（审批/驳回/改密）只返回 message，没有 data
  return (result.data !== undefined ? result.data : { message: result.message }) as T;
}

/**
 * 调用 auth 云函数（同样依赖匿名登录通行证）
 * 用于网页端独立完成「创建企业 / 开通管理员账号」的注册流程。
 */
export async function callAuth<T = any>(data: Record<string, any>): Promise<T> {
  await ensureLogin();

  let res: any;
  let retried = false;
  try {
    res = await app.callFunction({ name: 'auth', data });
  } catch (e: any) {
    if (isExceedAuthority(e) && !retried) {
      retried = true;
      console.warn('[cloud] auth.callFunction EXCEED_AUTHORITY，重置匿名态后重试');
      await resetAndEnsureLogin();
      try {
        res = await app.callFunction({ name: 'auth', data });
      } catch (e2: any) {
        throw new ApiError('网络异常或云函数调用失败：' + (e2?.message || e2), -1);
      }
    } else {
      throw new ApiError('网络异常或云函数调用失败：' + (e?.message || e), -1);
    }
  }

  if (res && typeof res.code === 'string' && res.code !== '0') {
    throw new ApiError(res.message || `调用被拒绝（${res.code}）`, -1);
  }

  const result = res?.result;
  if (!result) {
    throw new ApiError(res?.message || '云函数无返回结果', -1);
  }

  if (result.code !== 0) {
    throw new ApiError(result.message || '请求失败', result.code);
  }

  return (result.data !== undefined ? result.data : { message: result.message }) as T;
}

export { app, auth };
