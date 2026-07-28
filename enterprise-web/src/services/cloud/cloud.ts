import cloudbase from '@cloudbase/js-sdk';

// 与小程序使用同一套云开发环境（见 frontend/app.js 中的 cloudEnv）
const ENV_ID = 'cloud1-d9g1vi6iq988ea801';

const app = cloudbase.init({ env: ENV_ID });
const auth = app.auth();

let signInPromise: Promise<any> | null = null;

/**
 * 确保已登录（匿名登录，需在 CloudBase 控制台开启"匿名登录"）
 *
 * ⚠️ 重要：CloudBase JS-SDK 3.x 已统一鉴权 API，匿名登录必须使用
 * `auth.signInAnonymously()`。旧写法 `auth.anonymousAuthProvider().signIn()`
 * 在 3.x 中已失效（调用即抛错），会导致后续 callFunction 变成未认证请求，
 * 返回 EXCEED_AUTHORITY。本项目 SDK 版本为 @cloudbase/js-sdk@^3.6.4，务必用新 API。
 */
export async function ensureLogin(): Promise<void> {
  const state = await auth.getLoginState().catch(() => null);
  if (state) return;
  if (!signInPromise) {
    signInPromise = (async () => {
      // 新版统一鉴权 API（SDK 3.x 推荐）
      if (typeof (auth as any).signInAnonymously === 'function') {
        try {
          return await (auth as any).signInAnonymously();
        } catch (e) {
          console.warn('[cloud] signInAnonymously 失败，尝试旧版兜底:', e);
        }
      }
      // 旧版兜底（部分旧 SDK 仍可用）
      if (typeof (auth as any).anonymousAuthProvider === 'function') {
        return await (auth as any).anonymousAuthProvider().signIn();
      }
      throw new Error('匿名登录 API 不可用，请检查 @cloudbase/js-sdk 版本');
    })().catch((e) => {
      // 登录失败则清空 promise，允许下次重试
      signInPromise = null;
      throw e;
    });
  }
  await signInPromise;
}

/**
 * 调用 enterprise 云函数
 * - 网页端无 openid 上下文，开发模式下从 localStorage 读取管理员 openid 透传给后端
 *   （后端 enterprise 云函数已支持 event.openid / body.openid 兜底）
 * - 正式环境应替换为真实的登录鉴权流程
 */
export async function callEnterprise<T = any>(data: Record<string, any>): Promise<T> {
  await ensureLogin();
  const openid = localStorage.getItem('admin_openid') || '';
  let res: any;
  try {
    res = await app.callFunction({
      name: 'enterprise',
      data: { ...data, openid },
    });
  } catch (e: any) {
    throw new Error('云函数调用失败：' + (e?.message || e));
  }

  // 顶层错误（如 EXCEED_AUTHORITY：未认证/权限不足）
  if (res && typeof res.code === 'string' && res.code !== '0' && res.code !== 0) {
    throw new Error(res.message || `调用被拒绝（${res.code}）`);
  }

  const result = res?.result;
  if (!result) {
    throw new Error(res?.message || '云函数无返回结果');
  }
  if (result.code !== 0) {
    throw new Error(result.message || '云函数返回错误');
  }
  return result.data as T;
}

export { app, auth };
