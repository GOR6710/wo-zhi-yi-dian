/**
 * inviteMock - 模拟后端 invite 云函数的前端 Mock 层
 *
 * 为什么需要这个层：
 *   admin-dashboard 目前只有前端骨架（无后端接口），而 invite 云函数跑在 CloudBase 上，
 *   小程序/企业端/开发者端都能直接调，但 admin-dashboard 还没接入 CloudBase JS SDK。
 *   用内存 Mock 让邀请码管理页「立刻能用、可预览交互、能验证 8/15 上线前生成 20 个码的流程」。
 *
 * 未来切换真实后端：
 *   1. 在 admin-dashboard 引入 @cloudbase/js-sdk（参考 developer-web/src/services/cloud/cloud.ts）
 *   2. 把管理员 openid 加入 invite/config.js 的 SUPER_ADMIN_OPENIDS
 *   3. services/api.ts 中 inviteApi 的每个方法把 mock 替换成 app.callFunction({ name: 'invite', data: { action, ... } })
 *   4. 按后端返回 { code, message, data } 结构解包，code !== 0 时 throw Error(message)
 *   —— 以上 4 步页面代码零改动。
 *
 * 设计要点：
 *   - 规则与 invite 云函数 index.js/config.js 完全一致，避免切换真实后端后行为不一致
 *   - 数据持久化到 localStorage（模拟数据库），管理员刷新页面不丢数据
 *   - 并发安全（单次 JS 执行是单线程，这里用 inc + 校验即可）
 */

/** 邀请码状态类型定义：unused 未使用 / used 已用满 / disabled 已禁用 */
export type InviteCodeStatus = 'unused' | 'used' | 'disabled';

/** 邀请码使用记录：谁、什么时候用了这个码 */
export interface InviteCodeUsedBy {
  /** 用户 ID（Mock 里用 openid 或自增字符串都行） */
  userId: string;
  /** 用户微信 openid（与后端字段对齐） */
  openid: string;
  /** 用户昵称，展示用 */
  nickname: string;
  /** 核销时间：ISO 字符串 */
  usedAt: string;
}

/** 邀请码文档：和 invite_codes 表字段一一对应，方便切换真实后端时少改类型 */
export interface InviteCodeItem {
  /** 文档主键（_id），前端 Mock 里用时间戳 + 随机 */
  id: string;
  /** 6~8 位大写邀请码字符串（去掉 0/O/1/I/L 易混字符） */
  code: string;
  /** 状态：unused/used/disabled */
  status: InviteCodeStatus;
  /** 单码最大可使用次数（1 = 一码一人） */
  maxUses: number;
  /** 已使用次数（已核销人数） */
  usedCount: number;
  /** 使用者列表，maxUses>1 时会有多人 */
  usedBy: InviteCodeUsedBy[];
  /** 批次号，同一批发的码相同，便于筛选，如 "beta-2026-08-12" */
  batch: string;
  /** 备注，管理员自由填写，如 "首期定向邀请 - XX 公司" */
  note: string;
  /** 绑定的企业 ID（可选），核销后小程序端能跳过选企业 */
  orgId: string;
  /** 绑定的企业名称（可选），纯展示用 */
  orgName: string;
  /** 绑定的角色（可选）：admin/leader/employee，核销时写入 user.role */
  bindRole: '' | 'admin' | 'leader' | 'employee';
  /** 过期时间：ISO 字符串，null 表示永不过期 */
  expireAt: string | null;
  /** 前端判断是否已过期的便捷字段（后端 list action 也会返回 expired=true） */
  expired: boolean;
  /** 创建人 openid */
  createdBy: string;
  /** 创建人名称（展示用） */
  createdByName: string;
  /** 创建时间：ISO 字符串 */
  createdAt: string;
  /** 最近更新时间：ISO 字符串 */
  updatedAt: string;
}

/** 生成邀请码接口的参数：和后端 generate action event 对齐 */
export interface GenerateParams {
  /** 生成数量 */
  count: number;
  /** 单个邀请码可使用次数 */
  maxUses?: number;
  /** 批次号 */
  batch?: string;
  /** 备注 */
  note?: string;
  /** 绑定企业 ID */
  orgId?: string;
  /** 绑定企业名称 */
  orgName?: string;
  /** 绑定角色 */
  bindRole?: '' | 'admin' | 'leader' | 'employee';
  /** 有效期天数，null 或 0 表示永不过期 */
  expireDays?: number | null;
}

/** 统计接口返回：和后端 stats action data 对齐 */
export interface InviteStats {
  /** 门禁开关是否开启：Mock 端永远 true */
  gateEnabled: boolean;
  /** 内测总名额（和 config.js BETA_TOTAL_QUOTA 对齐，8/15 首发 = 20） */
  totalQuota: number;
  /** 已发放名额 = 所有 status != disabled 码的 maxUses 之和 */
  issuedQuota: number;
  /** 已核销名额 = 所有 status != disabled 码的 usedCount 之和 */
  usedQuota: number;
  /** 剩余可发放名额 = totalQuota - issuedQuota（<=0 时生成按钮要 disabled） */
  remainQuota: number;
  /** 所有邀请码总数（含 disabled） */
  codeCount: number;
  /** 未使用码数量（status === unused） */
  unusedCount: number;
  /** 已用满码数量（status === used） */
  usedCount: number;
  /** 已禁用码数量（status === disabled） */
  disabledCount: number;
  /** 已核销用户数：和 invite_verified=true 的用户数对齐（Mock 端用 usedBy 去重） */
  verifiedUsers: number;
}

/** 列表查询参数：和后端 list action event 对齐 */
export interface ListParams {
  /** 按状态过滤：unused/used/disabled，空字符串表示全部 */
  status?: InviteCodeStatus | '';
  /** 按批次号精确过滤（可选） */
  batch?: string;
  /** 搜索关键字：命中 code/batch/note 任一（前端模糊匹配） */
  keyword?: string;
  /** 页码，从 1 开始 */
  page?: number;
  /** 每页条数，默认 20 */
  pageSize?: number;
}

/** 列表接口返回：和后端 list action data 对齐（带分页） */
export interface ListResult {
  total: number;
  page: number;
  pageSize: number;
  list: InviteCodeItem[];
}

/** 回收名额参数：和后端 revoke action event 对齐 */
export interface RevokeParams {
  /** 邀请码 ID 或邀请码字符串二选一 */
  codeId?: string;
  code?: string;
  /** 要回收的目标用户 userId；不传则回收最近一个使用者 */
  targetUserId?: string;
  /** 是否同时把用户踢回未激活（下次登录要重新输码），默认 false */
  kickUser?: boolean;
}

// ================== 配置（和 invite/config.js 保持一致）==================

/** 内测总名额上限：8/15 首发 20 个，和 config.js BETA_TOTAL_QUOTA 对齐 */
const BETA_TOTAL_QUOTA = 20;
/** 单次批量生成上限：后端 MAX_BATCH_SIZE=10，前端 Mock 保持一致（一次 generate 超过会被拆包） */
const MAX_BATCH_SIZE = 10;
/** 邀请码长度：和后端 CODE_LENGTH 对齐 */
const CODE_LENGTH = 6;
/** 邀请码字符集：去掉 0/O/1/I/L 等易混字符，和后端 CODE_ALPHABET 完全一致 */
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
/** 邀请码默认有效期（天），和后端 DEFAULT_EXPIRE_DAYS 对齐 */
const DEFAULT_EXPIRE_DAYS = 90;

// ================== 持久化：localStorage ==================

/** localStorage key：存邀请码数组 */
const STORAGE_KEY = 'admin_mock_invite_codes';

/**
 * 从 localStorage 读取邀请码列表
 * 返回：InviteCodeItem[]；首次加载为空数组
 * 异常处理：localStorage 读取失败/JSON 解析失败时返回空数组，避免白屏
 */
function loadCodes(): InviteCodeItem[] {
  try {
    // 尝试从 localStorage 读取 JSON 字符串
    const raw = localStorage.getItem(STORAGE_KEY);
    // 空字符串/null 视为无数据
    if (!raw) return [];
    // JSON 解析失败会抛错，被外层 try/catch 捕获
    const arr = JSON.parse(raw) as InviteCodeItem[];
    // 兼容字段缺失：确保每一项都有 expired 标志（老数据可能没这个字段）
    return arr.map(c => ({
      ...c,
      expired: c.expireAt ? new Date(c.expireAt).getTime() < Date.now() : false
    }));
  } catch (e) {
    // 任何解析异常打印日志并返回空数组，保证后续流程能走
    console.warn('[inviteMock] loadCodes 失败，返回空数组：', e);
    return [];
  }
}

/**
 * 把邀请码列表写回 localStorage
 * 参数 codes：要持久化的完整数组
 * 异常处理：写入失败（如隐私模式下 quota exceeded）只打日志不抛错，不阻塞 UI
 */
function saveCodes(codes: InviteCodeItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(codes));
  } catch (e) {
    console.warn('[inviteMock] saveCodes 失败（可能隐私模式/存储超限）：', e);
  }
}

// ================== 工具函数 ==================

/**
 * 生成 1 个随机邀请码
 * 返回：长度 CODE_LENGTH(6) 的字符串，字符来自 CODE_ALPHABET（无易混字符）
 */
function genOneCode(): string {
  let s = '';
  // 循环拼接，每次从字符集随机挑一个
  for (let i = 0; i < CODE_LENGTH; i++) {
    s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return s;
}

/**
 * 生成一个不与现有邀请码重复的唯一码
 * 参数 existed：已有 code 集合，用于查重
 * 返回：唯一的 6 位邀请码字符串
 * 说明：用 guard 上限 50 次的 while 循环防止极端情况下死循环（20 个码几乎不可能碰撞）
 */
function genUniqueCode(existed: Set<string>): string {
  let code = genOneCode();
  let guard = 0;
  // 已存在就再生成，最多尝试 50 次
  while (existed.has(code) && guard < 50) {
    code = genOneCode();
    guard++;
  }
  return code;
}

/**
 * 计算一个邀请码数组的统计数据（usedCount/issuedQuota 等）
 * 参数 codes：邀请码列表（完整或子集都行）
 * 返回：InviteStats 统计对象
 * 说明：每次 stats/list/generate 后调用此函数，保证统计数字和实际数据一致
 */
export function computeStats(codes: InviteCodeItem[]): InviteStats {
  // 有效码：status !== disabled
  const active = codes.filter(c => c.status !== 'disabled');
  // 已发放名额 = 所有有效码的 maxUses 相加（即"池子"大小）
  const issuedQuota = active.reduce((s, c) => s + c.maxUses, 0);
  // 已核销名额 = 所有有效码的 usedCount 相加（即实际有多少人在用）
  const usedQuota = active.reduce((s, c) => s + c.usedCount, 0);
  // 已激活用户数：把所有 usedBy 按 openid 去重，模拟真实用户表的 invite_verified=true 计数
  const verifiedUserSet = new Set<string>();
  codes.forEach(c => c.usedBy.forEach(u => verifiedUserSet.add(u.openid)));

  return {
    gateEnabled: true,
    totalQuota: BETA_TOTAL_QUOTA,
    issuedQuota,
    usedQuota,
    remainQuota: Math.max(0, BETA_TOTAL_QUOTA - issuedQuota),
    codeCount: codes.length,
    unusedCount: codes.filter(c => c.status === 'unused').length,
    usedCount: codes.filter(c => c.status === 'used').length,
    disabledCount: codes.filter(c => c.status === 'disabled').length,
    verifiedUsers: verifiedUserSet.size
  };
}

// ================== 对外 API：和 services/api.ts inviteApi 方法一一对应 ==================

/**
 * 获取名额统计概览（对应后端 action=stats）
 * 返回：Promise<InviteStats> 统计对象
 */
export async function getStats(): Promise<InviteStats> {
  // 模拟网络延迟 150ms，和真实云函数体感一致，便于测试 loading 状态
  await new Promise(r => setTimeout(r, 150));
  const codes = loadCodes();
  return computeStats(codes);
}

/**
 * 查询邀请码列表（对应后端 action=list）
 * 参数 params：筛选条件 + 分页
 * 返回：Promise<ListResult> 带分页的列表
 * 筛选规则：
 *   - status：精确匹配 c.status
 *   - batch：  精确匹配 c.batch
 *   - keyword：模糊匹配（不区分大小写）code / batch / note 任一字段
 */
export async function list(params: ListParams = {}): Promise<ListResult> {
  await new Promise(r => setTimeout(r, 150));
  const {
    status = '',        // 空 = 不过滤状态
    batch = '',         // 空 = 不过滤批次
    keyword = '',       // 空 = 不过滤关键字
    page = 1,           // 默认第一页
    pageSize = 20       // 默认 20 条/页
  } = params;

  let list = loadCodes();

  // 状态过滤
  if (status) {
    list = list.filter(c => c.status === status);
  }
  // 批次过滤（精确匹配）
  if (batch) {
    list = list.filter(c => c.batch === batch);
  }
  // 关键字模糊匹配（忽略大小写）
  if (keyword) {
    const kw = keyword.toLowerCase();
    list = list.filter(c =>
      c.code.toLowerCase().includes(kw) ||
      c.batch.toLowerCase().includes(kw) ||
      c.note.toLowerCase().includes(kw)
    );
  }
  // 按创建时间倒序（新生成的排在最前面）
  list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const total = list.length;
  // 分页切片：(page-1)*pageSize ~ page*pageSize
  const start = (page - 1) * pageSize;
  const paged = list.slice(start, start + pageSize);

  return { total, page, pageSize, list: paged };
}

/**
 * 批量生成邀请码（对应后端 action=generate）
 * 参数 params：生成参数（数量/次数/批次/备注/有效期等）
 * 返回：Promise<{ list: InviteCodeItem[] }> 新生成的邀请码子集
 * 异常：超出 BETA_TOTAL_QUOTA 时 throw Error，便于页面 message.error 提示
 * 说明：
 *   - 和后端一致，会先检查 "已发放名额 + 本次新增名额 <= BETA_TOTAL_QUOTA"
 *   - 不直接依赖 MAX_BATCH_SIZE（前端拆包在 services/api.ts 或页面里做），本函数一次可生成 ≤ BATCH_SIZE 的包
 */
export async function generate(params: GenerateParams): Promise<{ list: InviteCodeItem[] }> {
  await new Promise(r => setTimeout(r, 300));
  const count = Math.max(1, Math.min(parseInt(String(params.count), 10) || 1, MAX_BATCH_SIZE));
  const maxUses = Math.max(1, parseInt(String(params.maxUses ?? 1), 10) || 1);
  const batch = params.batch || `beta-${new Date().toISOString().slice(0, 10)}`;
  const note = params.note || '';
  const orgId = params.orgId || '';
  const orgName = params.orgName || '';
  const bindRole = (params.bindRole || '') as '' | 'admin' | 'leader' | 'employee';

  // 有效期：expireDays 为 0/null/undefined 时视为永不过期（expireAt=null），否则加 expireDays 天
  const expireDaysRaw = params.expireDays === null ? null : (params.expireDays ?? DEFAULT_EXPIRE_DAYS);
  const expireDaysNum = expireDaysRaw === null ? null : (parseInt(String(expireDaysRaw), 10) || DEFAULT_EXPIRE_DAYS);
  const expireAt = expireDaysNum && expireDaysNum > 0
    ? new Date(Date.now() + expireDaysNum * 86400000).toISOString()
    : null;

  // 读取现有列表 + 计算已发放名额，判断是否超总配额
  const codes = loadCodes();
  const issuedQuota = codes
    .filter(c => c.status !== 'disabled')
    .reduce((s, c) => s + c.maxUses, 0);
  const thisQuota = count * maxUses;
  if (issuedQuota + thisQuota > BETA_TOTAL_QUOTA) {
    const remain = Math.max(0, BETA_TOTAL_QUOTA - issuedQuota);
    throw new Error(`超出内测名额上限（${BETA_TOTAL_QUOTA}），当前已发放 ${issuedQuota} 个名额，剩余可发放 ${remain} 个`);
  }

  // 已存在的 code 集合（含 disabled），查重用
  const existed = new Set(codes.map(c => c.code));
  const created: InviteCodeItem[] = [];

  // 循环生成 count 个邀请码
  for (let i = 0; i < count; i++) {
    const codeStr = genUniqueCode(existed);
    existed.add(codeStr);

    const now = new Date().toISOString();
    const item: InviteCodeItem = {
      id: `code_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 8)}`,
      code: codeStr,
      status: 'unused',
      maxUses,
      usedCount: 0,
      usedBy: [],
      batch,
      note,
      orgId,
      orgName,
      bindRole,
      expireAt,
      expired: expireAt ? new Date(expireAt).getTime() < Date.now() : false,
      createdBy: 'mock_admin_openid',
      createdByName: '管理员',
      createdAt: now,
      updatedAt: now
    };
    created.push(item);
  }

  // 追加到原数组并持久化
  const merged = [...codes, ...created];
  saveCodes(merged);

  return { list: created };
}

/**
 * 禁用邀请码（对应后端 action=disable，把 status 置为 disabled）
 * 参数 codeId：邀请码 ID
 * 返回：Promise<{ id: string; code: string; status: InviteCodeStatus }>
 * 异常：ID 不存在时 throw Error
 */
export async function disable(codeId: string): Promise<{ id: string; code: string; status: InviteCodeStatus }> {
  await new Promise(r => setTimeout(r, 150));
  const codes = loadCodes();
  const idx = codes.findIndex(c => c.id === codeId);
  if (idx === -1) throw new Error('邀请码不存在');
  codes[idx].status = 'disabled';
  codes[idx].updatedAt = new Date().toISOString();
  saveCodes(codes);
  return { id: codes[idx].id, code: codes[idx].code, status: codes[idx].status };
}

/**
 * 启用邀请码（对应后端 action=enable，把 status 从 disabled 改回 unused 或 used）
 * 参数 codeId：邀请码 ID
 * 返回：Promise<{ id: string; code: string; status: InviteCodeStatus }>
 * 规则：usedCount >= maxUses 时置为 used，否则置为 unused（和后端 setCodeStatus 规则一致）
 */
export async function enable(codeId: string): Promise<{ id: string; code: string; status: InviteCodeStatus }> {
  await new Promise(r => setTimeout(r, 150));
  const codes = loadCodes();
  const idx = codes.findIndex(c => c.id === codeId);
  if (idx === -1) throw new Error('邀请码不存在');
  // 满额 → used，否则 → unused（和后端保持一致）
  codes[idx].status = codes[idx].usedCount >= codes[idx].maxUses ? 'used' : 'unused';
  codes[idx].updatedAt = new Date().toISOString();
  saveCodes(codes);
  return { id: codes[idx].id, code: codes[idx].code, status: codes[idx].status };
}

/**
 * 回收名额（对应后端 action=revoke）
 * 参数 params：含 codeId/code 二选一 + targetUserId + kickUser
 * 返回：Promise<{ code: string; releasedUser: string }>
 * 说明：
 *   - 把码的 usedCount -1、usedBy 去掉目标用户、status 强制改回 unused（有剩余名额）
 *   - kickUser 仅为展示字段（Mock 端没用户表，真实后端会 update users 集合）
 */
export async function revoke(params: RevokeParams): Promise<{ code: string; releasedUser: string }> {
  await new Promise(r => setTimeout(r, 200));
  const { codeId, code, targetUserId, kickUser = false } = params;
  const codes = loadCodes();
  // 用 codeId 或 code 找到目标邀请码（优先 codeId）
  const idx = codeId
    ? codes.findIndex(c => c.id === codeId)
    : codes.findIndex(c => c.code === String(code || '').toUpperCase());
  if (idx === -1) throw new Error('邀请码不存在');

  const doc = codes[idx];
  const usedBy = doc.usedBy;
  if (usedBy.length === 0) throw new Error('该邀请码没有可回收的使用记录');

  // 选择目标：传了 targetUserId 就按 ID 找，否则默认回收最后一个使用者（和后端一致）
  const target = targetUserId
    ? usedBy.find(u => u.userId === targetUserId)
    : usedBy[usedBy.length - 1];
  if (!target) throw new Error('指定的使用者不存在');

  // 数据修改：usedCount -1；usedBy 过滤掉目标；status 改为 unused（因为有空位了）
  doc.usedCount = Math.max(0, doc.usedCount - 1);
  doc.usedBy = usedBy.filter(u => u.userId !== target.userId);
  doc.status = 'unused';
  doc.updatedAt = new Date().toISOString();
  codes[idx] = doc;
  saveCodes(codes);

  // kickUser 标记：Mock 端没有 users 集合，仅打印日志以便调试
  if (kickUser) {
    console.log('[inviteMock] 已踢出用户（下次登录需重新输码）：', target.openid);
  }

  return {
    code: doc.code,
    releasedUser: target.nickname || target.userId
  };
}

/**
 * 工具：导出 CSV 字符串（把生成好的一批码导出成 Excel/WPS 可直接打开的 CSV）
 * 参数 codes：要导出的邀请码列表
 * 返回：字符串（UTF-8 BOM，Excel 打开中文不乱码）
 * 列顺序：邀请码,状态,使用进度,批次,备注,有效期,创建时间
 */
export function toCSV(codes: InviteCodeItem[]): string {
  // UTF-8 BOM：Excel 打开中文不乱码
  const bom = '\uFEFF';
  const header = ['邀请码', '状态', '使用进度', '批次', '备注', '有效期至', '创建时间'];
  const rows = codes.map(c => [
    c.code,
    ({ unused: '未使用', used: '已用满', disabled: '已禁用' } as Record<InviteCodeStatus, string>)[c.status],
    `${c.usedCount}/${c.maxUses}`,
    c.batch,
    // 备注里有逗号/换行 → 用双引号包起来，CSV 标准做法
    `"${(c.note || '').replace(/"/g, '""')}"`,
    c.expireAt || '永不过期',
    c.createdAt
  ]);
  // 每行用 \r\n 分隔（Windows 下 Excel 友好）
  return bom + [header, ...rows].map(r => r.join(',')).join('\r\n');
}

/** 导出常量，供 UI 层展示（比如"内测总名额 20"放在统计卡右上角说明） */
export const INVITE_CONSTANTS = {
  BETA_TOTAL_QUOTA,
  MAX_BATCH_SIZE,
  CODE_LENGTH,
  DEFAULT_EXPIRE_DAYS
};
