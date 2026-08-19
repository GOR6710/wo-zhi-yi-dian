// 导入 CloudBase JS SDK 主模块（版本 3.x，API 用法和 developer-web 项目保持一致）
import cloudbase from '@cloudbase/js-sdk';

// ============================================================
// 一、环境配置：CloudBase 环境 ID（和小程序共用同一个云环境）
// ============================================================
// 读取 VITE_CLOUDBASE_ENV：优先用 .env.local 中配置的真实环境，
// 没配置则回退到默认环境 cloud1-d9g1vi6iq988ea801（和 developer-web、小程序一致）
const ENV_ID = (import.meta.env.VITE_CLOUDBASE_ENV as string) || 'cloud1-d9g1vi6iq988ea801';

// ============================================================
// 二、CloudBase 初始化 + 鉴权对象
// ============================================================
// 调用 cloudbase.init 传入 env 创建 CloudBase 应用实例，后续所有 callFunction / auth 都基于这个实例
const app = cloudbase.init({ env: ENV_ID });
// 从应用实例获取 auth 对象，用于匿名登录、获取登录态、获取 openid
const auth = app.auth();

// ============================================================
// 三、匿名登录单例（避免并发时重复登录）
// ============================================================
// 模块级变量：缓存进行中的登录 Promise，
// 如果上一次 ensureLogin 还没完成，下一次调用直接 await 同一个 Promise，
// 防止 2 个云函数请求同时到达时各自登录一次导致 CloudBase 登录冲突
let signInPromise: Promise<any> | null = null;

/**
 * 确保当前已经登录 CloudBase（采用"匿名登录"方式）
 *
 * ⚠️ 注意：匿名登录 ≠ 免鉴权。
 *   CloudBase 匿名登录会分配一个"长期有效的匿名 openid"，
 *   后端 invite 云函数里的 requireAdmin 是通过 openid 判断权限：
 *     1. SUPER_ADMIN_OPENIDS 白名单直接放行 → 管理员可直接使用
 *     2. 查 users 表：user.role ∈ ADMIN_ROLES（admin/leader）也放行
 *
 * ⚠️ CloudBase JS-SDK 3.x 的匿名登录 API 是 auth.signInAnonymously()，
 *   旧版写法 auth.anonymousAuthProvider().signIn() 在 3.x 中已废弃，
 *   这里保留双重兜底，兼容极端 SDK 版本差异。
 *
 * @returns Promise<void>：resolve 代表登录完成，后续可以直接 callFunction
 */
export async function ensureLogin(): Promise<void> {
  // 先调用 getLoginState 查询是否已有有效登录态（匿名登录会持久化到 localStorage），
  // 有登录态直接 return，不做重复登录
  const state = await auth.getLoginState().catch(() => null);
  if (state) return;
  // 还在登录中 → 直接复用正在进行的 Promise，防止并发重复登录
  if (!signInPromise) {
    signInPromise = (async () => {
      // --- 登录路径 1：SDK 3.x 新 API signInAnonymously ---
      if (typeof (auth as any).signInAnonymously === 'function') {
        try {
          // 执行匿名登录：CloudBase 控制台需开启「匿名登录」开关（登录-匿名登录-启用）
          return await (auth as any).signInAnonymously();
        } catch (e) {
          // 失败打 warn，不直接抛，继续尝试旧版兜底
          console.warn('[cloudbase] signInAnonymously 失败，尝试旧版兜底:', e);
        }
      }
      // --- 登录路径 2：SDK 2.x 旧 API anonymousAuthProvider（兜底） ---
      if (typeof (auth as any).anonymousAuthProvider === 'function') {
        // 调用旧版匿名登录 provider 的 signIn 方法
        return await (auth as any).anonymousAuthProvider().signIn();
      }
      // 两个 API 都不可用 → 说明 @cloudbase/js-sdk 版本不对
      throw new Error('匿名登录 API 不可用，请检查 @cloudbase/js-sdk 版本（建议 ^3.6.4）');
    })().catch((e) => {
      // 登录失败：把缓存的 Promise 置空，下次调用可以重试
      signInPromise = null;
      // 继续把异常向上抛，让调用方感知失败并显示错误提示
      throw e;
    });
  }
  // 等待登录完成（要么是刚创建的，要么是之前遗留的）
  await signInPromise;
}

// ============================================================
// 四、业务错误类：携带 code，便于页面区分 401/403/普通错误
// ============================================================
/**
 * 统一 API 错误：
 *   - code = 401 → 未登录（匿名登录失败，或 invite 返回 401）
 *   - code = 403 → 无管理员权限（SUPER_ADMIN_OPENIDS / ADMIN_ROLES 不匹配）
 *   - code = 4xxx → invite 云函数业务错误（如 4007 超出名额、4003 已禁用等）
 *   - code = -1  → 网络层 / CloudBase 层异常
 */
export class ApiError extends Error {
  // 业务错误码：和 invite 云函数返回的 code 对齐
  code: number;
  /**
   * 构造 ApiError 实例
   * @param message 人类可读的错误消息，展示给管理员看
   * @param code    错误码，便于上层分支处理
   */
  constructor(message: string, code: number) {
    // 调用父类 Error 构造函数，设置 message
    super(message);
    // 设置 name，便于 console.error 时一眼看出是 ApiError
    this.name = 'ApiError';
    // 保存错误码
    this.code = code;
  }
}

// 常用错误码常量（和 invite 云函数保持一致）
const CODE_UNAUTHORIZED = 401; // 未登录
const CODE_FORBIDDEN    = 403; // 无管理员权限

// ============================================================
// 五、统一调用 invite 云函数的包装器
// ============================================================
/**
 * 调用 invite 云函数（backend/cloudfunctions/invite/index.js）
 *
 * 执行流程：
 *   1. ensureLogin：确保 CloudBase 匿名登录成功，拿到 openid
 *   2. 构造 payload：把 { action, ...params } 合并，作为云函数 event
 *   3. app.callFunction({ name: 'invite', data: payload })
 *   4. 解析返回值：
 *        - CloudBase 层异常 → 抛 ApiError(-1)
 *        - 顶层 res.code (string 如 EXCEED_AUTHORITY) → 抛
 *        - result.code !== 0 → 根据业务错误码抛
 *        - 成功 → return result.data
 *
 * @template T 预期返回类型（和 inviteMock 的返回类型对齐）
 * @param data    云函数入参，必须包含 action 字段（stats/list/generate/disable/enable/revoke）
 * @returns Promise<T> 云函数 result.data 字段
 * @throws ApiError 任何异常都包装成 ApiError 抛出
 */
export async function callInvite<T = any>(
  data: Record<string, any>,
): Promise<T> {
  // 步骤 1：匿名登录（如果已登录则直接跳过）
  await ensureLogin();

  // 步骤 2：浅拷贝 data 作为 payload，避免污染调用方传入的对象引用
  const payload: Record<string, any> = { ...data };

  // 步骤 3：调用 CloudBase 云函数（函数名=invite，和后端目录 backend/cloudfunctions/invite 一致）
  let res: any;
  try {
    res = await app.callFunction({ name: 'invite', data: payload });
  } catch (e: any) {
    // 网络异常 / 域名未备案 / 权限拒绝（EXCEED_AUTHORITY 有些也会在这里抛）
    throw new ApiError('网络异常或云函数调用失败：' + (e?.message || e), -1);
  }

  // 步骤 4-1：处理 CloudBase 顶层错误（res.code 是字符串，如 EXCEED_AUTHORITY）
  if (res && typeof res.code === 'string' && res.code !== '0') {
    throw new ApiError(res.message || `调用被拒绝（${res.code}）`, -1);
  }

  // 步骤 4-2：必须有 result 字段（invite 云函数的标准返回）
  const result = res?.result;
  if (!result) {
    throw new ApiError(res?.message || '云函数无返回结果，请检查 invite 云函数是否已部署', -1);
  }

  // 步骤 4-3：处理业务错误码（result.code 是数字，0=成功）
  if (result.code !== 0) {
    if (result.code === CODE_UNAUTHORIZED) {
      // 未登录理论上匿名登录不会触发，保险起见加个日志
      console.warn('[cloudbase] invite 返回 401，请检查匿名登录是否生效');
    }
    // 构造可读错误消息：403 显示"无管理员权限"，其他用后端返回的 message，
    // 再没有兜底则显示"请求失败"
    throw new ApiError(
      result.message || (result.code === CODE_FORBIDDEN ? '无管理员权限：请联系超级管理员把你的 openid 加入 SUPER_ADMIN_OPENIDS' : '请求失败'),
      result.code,
    );
  }

  // 步骤 5：成功返回 result.data
  //   generate 返回 { list: [...] }
  //   list     返回 { total, page, pageSize, list: [...] }
  //   stats    返回 { totalQuota, issuedQuota, ...stats }
  //   disable/enable/revoke 返回小对象 { id, code, status, ... }
  return result.data as T;
}

// ============================================================
// 六、辅助方法：获取当前匿名登录的 openid（用于展示 / 加入 SUPER_ADMIN_OPENIDS）
// ============================================================
/**
 * 获取当前 CloudBase 匿名登录的 openid（首次调用会先 ensureLogin）
 *
 * 用途：
 *   1. 管理员首次打开 admin-dashboard 时，可以在页面显示自己的 openid，
 *      方便复制后加入 invite/config.js 的 SUPER_ADMIN_OPENIDS 白名单。
 *   2. 调试：在控制台看当前登录拿到的 openid 是否和预期一致。
 *
 * @returns Promise<string> 当前登录用户的 openid（匿名登录 openid 前缀通常是 anonymous_xxx）
 */
export async function getCurrentOpenId(): Promise<string> {
  // 先确保已登录（没登录 getLoginStateWithUser 返回空）
  await ensureLogin();
  // 尝试从 CloudBase SDK 拿当前用户信息
  try {
    const user: any = (auth as any).currentUser;
    // currentUser.uid / currentUser.openid / customUserId，不同 SDK 版本字段名略有差异
    return (user?.openid || user?.uid || user?.customUserId || '') as string;
  } catch (e) {
    // 拿不到返回空字符串，页面端可以做降级展示
    return '';
  }
}

// 把 app / auth 也导出，方便未来其他页面直接用（如文件上传、获取当前用户信息等）
export { app, auth };
