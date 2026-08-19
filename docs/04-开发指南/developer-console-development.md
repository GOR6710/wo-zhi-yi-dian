# 开发者端网页开发文档（Spec）

> 本文档是「我值一点·开发者端」的唯一开发依据（single source of truth）。
> 指标口径、API 契约、字段定义以本文档为准，代码中的常量须与本文档一一对应。

## 1. 项目概述

开发者端是面向产品运营/服务商（即"我值一点"团队自己）的**客户成功看板**，提供跨企业的只读数据视图：

- **客户列表**：所服务企业的健康度九宫格（健康分/活跃率/月成长/续约倒计时）
- **跟进管理**：休眠员工清单，按休眠时长排序，驱动客户成功回访
- **板块分析**：7 大板块访问量、新用户留存漏斗、企业行业分布

三端关系：

| 端 | 形态 | 数据范围 | 部署路径 |
|---|---|---|---|
| 个人端 | 微信小程序 | 单用户 | — |
| 企业端 | Web（enterprise-web） | 单企业（org_id 过滤） | `/enterprise/` |
| 开发者端 | Web（developer-web） | **跨企业全量只读** | `/developer/` |

与 enterprise-web 的关系：同技术栈、同部署模式、同鉴权机制，**独立账号体系**（token 不互通）。与企业端并行开发、互不阻塞。

## 2. 技术栈

### 2.1 前端（developer-web/）

- React 19 + TypeScript + Vite
- Ant Design 6 + @ant-design/icons
- ECharts 6（柱状图/漏斗图）
- styled-components
- @cloudbase/js-sdk（匿名登录 + callFunction，与小程序同一套后端）
- React Router 7（**HashRouter**，静态托管子路径无需服务端回退）

### 2.2 后端（backend/cloudfunctions/）

| 云函数 | 调用方 | 职责 |
|---|---|---|
| `developer` | developer-web（callFunction） | 开发者端全部 API（登录 + 只读数据） |
| `track` | 小程序（callFunction，fire-and-forget） | page_visits 批量写入 + users.last_active_at 维护 |

新增集合：`page_visits`、`developer_accounts`。

## 3. 项目结构

```
developer-web/
├── src/
│   ├── components/
│   │   ├── Layout/Layout.tsx             # 顶部品牌栏 + 三端切换 + 用户菜单（无侧边栏）
│   │   ├── HeaderBanner/HeaderBanner.tsx # 深蓝渐变横幅：标题 + 三个大数字
│   │   ├── OrgCard/OrgCard.tsx           # 客户九宫格卡片
│   │   ├── Chart/ModuleVisitsChart.tsx   # 板块日均访问柱状图
│   │   └── Chart/RetentionFunnel.tsx     # 留存漏斗图
│   ├── pages/
│   │   ├── Login/Login.tsx               # 账号密码登录
│   │   ├── Dashboard/Dashboard.tsx       # HeaderBanner + Tabs 容器（tab 同步 URL query）
│   │   ├── Clients/Clients.tsx           # Tab1 客户列表
│   │   ├── FollowUp/FollowUp.tsx         # Tab2 跟进管理
│   │   ├── Analytics/Analytics.tsx       # Tab3 板块分析
│   │   └── OrgDetail/OrgDetail.tsx       # 企业详情页 /org/:id（指标 + 员工表格）
│   ├── services/
│   │   ├── cloud/cloud.ts                # ensureLogin + callDeveloper（复刻 enterprise 版）
│   │   └── api/developerApi.ts           # 全部接口的 TS 封装
│   ├── styles/                           # antd-theme.ts（深蓝主色）+ global.css
│   ├── utils/auth/auth.ts                # dev_token / dev_token_expires / dev_profile
│   ├── App.tsx / main.tsx
├── vite.config.ts                        # base 生产 '/developer/'，dev 端口 3100
├── package.json                          # deploy: build && tcb hosting deploy dist developer
└── tsconfig.json
```

后端新增/改动：

```
backend/cloudfunctions/developer/index.js     # 新增：开发者端 API
backend/cloudfunctions/developer/lib/auth.js  # 新增：HMAC token + PBKDF2（复刻 enterprise/lib/auth.js，密钥换 DEV_TOKEN_SECRET）
backend/cloudfunctions/developer/package.json # 新增
backend/cloudfunctions/track/index.js         # 新增：埋点上报
backend/cloudfunctions/track/package.json     # 新增
cloudbaserc.json                              # 注册 developer / track
frontend/utils/track.js                       # 新增：小程序端埋点采集
frontend/app.js                               # 首行 require('./utils/track')
backend/tools/seed-developer-demo.js          # 新增：演示数据脚本
docs/developer-console/design.md              # 归档（被本文档取代）
```

## 4. 数据模型扩展

### 4.1 organizations 集合扩展字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `industry` | string | 行业枚举 key，缺省 `'other'`。字典见 7.5 |
| `tier` | string | `key`(重点) / `core`(核心) / `normal`(普通)，缺省 `'normal'` |
| `developer_openid` | string | 负责服务的开发者 openid；等于当前登录者时卡片打「我的」标 |
| `contact_name` | string | 企业联系人姓名 |
| `contact_phone` | string | 企业联系人电话（跟进列表「打电话」的拨打目标） |
| `renewal_date` | string | `YYYY-MM-DD`（**字符串**，与 last_sign_in 风格一致，避开 Date 时区/序列化坑） |
| `is_demo` | boolean | 演示数据标记，便于一键清除 |

### 4.2 users 集合扩展

- `role` 增加枚举值 `'developer'`（用 `backend/tools/db.js` 手动分配：
  `node db.js update users <id> '{"role":"developer"}'`）
- 新增 `last_active_at`（Date）：由 track 云函数维护，每用户每天最多写一次。

### 4.3 page_visits 集合（新增）

```js
{
  user_id: string,      // users._id，未匹配到用户时为 ''
  openid: string,       // 云函数从 WX context 取，客户端不可伪造
  org_id: string,
  module: string,       // task/growth/signin/achievements/profile/taskCreate/share/other
  page: string,         // 页面路由，如 pages/task-square/task-square
  event: string,        // 'view' | 'dwell' | 'share' | 'launch'
  dwell_ms: number,     // 仅 dwell 事件
  date: string,         // 'YYYY-MM-DD'，聚合查询的主过滤字段（字符串比较）
  created_at: serverDate
}
```

需在 CloudBase 控制台手工建索引：`date`、`org_id+date`、`module+date`、`user_id+date`。

### 4.4 developer_accounts 集合（新增）

schema 与 `admin_accounts` 完全一致：

```js
{ username, password_hash, password_salt, password_iterations,
  openid,            // 关联 users 集合中 role='developer' 的记录
  status,            // 'active' | 其他即禁用
  failed_attempts, locked_until, last_login_at, must_change_password }
```

## 5. 小程序埋点方案

### 5.1 采集端 frontend/utils/track.js

**不改任何页面文件**，在 track.js 顶部 patch 全局 `Page` 构造器，`frontend/app.js` **首行** `require('./utils/track')`（必须先于 App() 执行；页面文件在 app.js 之后求值，自定义 tabBar 切换也走 onShow，无遗漏）。

- 包装 `onShow`：记录 showTime，push `{event:'view', page, module}`；同一路由 1500ms 内重复 onShow 去重
- 包装 `onHide`/`onUnload`：push `{event:'dwell', dwell_ms}`
- 包装 `onShareAppMessage`/`onShareTimeline`：先执行原函数，再 push `{event:'share', module:'share'}`
  - **口径限制：只能记录「发起分享」，无法获知是否分享成功**
- `wx.onAppShow`：push `{event:'launch', page:'app', module:'other'}`（「打开 App」口径）

**module 映射表**（路由前缀 → module，与 developer 云函数共用此约定）：

| module | 路由前缀 |
|---|---|
| task | task-square, task-detail, task-submit, task-certify, task-mine |
| growth | growth, growth-report, heatmap |
| signin | signin |
| achievements | achievements, achievement-detail, achievement-catalog |
| profile | profile, profile-edit, points-history, ranking, notification |
| taskCreate | task-create |
| other | 其余（login/onboarding/pvp/shop/notes/privacy 等） |

**节流/批量**：内存 buffer 满 10 条立即发送，否则 5s 防抖合并；`wx.onAppHide` flush；失败暂存 `wx.setStorageSync('track_pending')` 下次启动补发；单次 flush ≤20 条，超出切片。

**跳过条件**：`getApp().globalData.mockMode === true` 不上报；直接调 `wx.cloud.callFunction({name:'track'})`，**不走 utils/cloud.js 的 call()**（埋点必须静默失败，不触发错误弹窗/重试）。

### 5.2 接收端 track 云函数

单 action `report`：入参 `{ events: [...] }`（≤50 条/次，字段白名单 + 字符串截断 100 字符防垃圾数据）。
从 `cloud.getWXContext()` 取 OPENID → 查 users 得 `_id/org_id`（查不到也落库，user_id 记 ''）→ 循环 add 到 page_visits → 若该用户 `last_active_at` 缺失或早于今日零点则更新（每用户每天最多一次写 users）。
不做调用方鉴权（任何小程序用户只能以 context 决定的身份写自己的记录）。

### 5.3 合规

隐私协议页（frontend/pages/privacy/）需补充「页面访问行为统计」声明。

## 6. API 契约（developer 云函数）

所有业务 action 只读；错误码：`0` 成功 / `401` 未登录或 token 失效 / `403` 无权限 / `-1` 业务错误。
**所有出参中的日期一律经 toISO() 序列化**（浏览器 callFunction 走 WebSocket，Date 对象会导致整条响应反序列化失败）。

### 6.1 login（public，免鉴权）

入参 `{ username, password }`；出参 `{ token, expiresAt, mustChangePassword, user }`。
失败 5 次锁 15 分钟；统一错误文案「账号或密码错误」防账号枚举；校验关联 users.role==='developer'。

### 6.2 getProfile

出参 `{ user: { id, name, avatar, role, roleName }, followUpCount }` —— 顶栏/Tab 角标。

### 6.3 getOverview

出参 `{ orgCount, employeeCount, avgHealthScore, followUpCount }` —— 头部三个大数字。
employeeCount 排除 `role:'developer'`。

### 6.4 getOrgList

出参 `{ list: OrgCard[], total }`：

```ts
interface OrgCard {
  id: string; name: string; logoText: string;   // logoText = name 首字
  industry: string; industryName: string;
  tier: 'key' | 'core' | 'normal'; isMine: boolean;
  memberCount: number;
  healthScore: number | null;      // 见 7.1
  activeRatePct: number | null;    // 0-100 整数，见 7.2
  monthGrowth: number;             // 见 7.3
  renewalDate: string | null;      // 'YYYY-MM-DD'
  renewalDaysLeft: number | null;  // 见 7.4
  renewalWarning: boolean;         // daysLeft <= 30
  contactName: string; contactPhone: string;
}
```

### 6.5 getOrgDetail

入参 `{ orgId }`；出参 `{ org: OrgCard, employees: Employee[] }`：

```ts
interface Employee {
  id: string; name: string; avatar: string;
  level: number; levelBadge: 'C'|'B'|'A'|'S';  // 见 7.6
  dept: string; points: number; totalExp: number; monthExp: number;
  dormantDays: number;             // 见 7.7
  lastActiveAt: string | null;     // ISO
}
```

### 6.6 getFollowUpList

入参 `{ thresholdDays=3, page=1, pageSize=50 }`；
出参 `{ list: Array<Employee & { orgId, orgName, contactPhone }>, total }`，按 dormantDays 降序。

### 6.7 getModuleAnalytics

入参 `{ days=7 }`；出参：

```ts
{
  moduleVisits: Array<{ module, name, total, dailyAvg, daily: Array<{ date, count }> }>,
  funnel: Array<{ key, name, count, rate }>,   // rate = count / 第一阶段 count，保留 2 位小数
  industryDist: Array<{ industry, name, count }>
}
```

moduleVisits 用 `db.aggregate()`（match date 窗口 → group module×date），缺口补 0；只返回有数据的 module，前端按固定顺序（7.8）渲染。

## 7. 指标口径（常量与代码一一对应）

```js
const ACTIVE_WINDOW_DAYS = 7
const HEALTH_WEIGHTS = { active: 50, completion: 30, growth: 20 }
const GROWTH_FULL_MARK_PER_CAPITA = 200   // 人均月成长值满分基准
const COMPLETION_WINDOW_DAYS = 30
const FOLLOW_UP_THRESHOLD_DAYS = 3
const RENEWAL_WARNING_DAYS = 30
const FUNNEL_WINDOW_DAYS = 7
```

### 7.1 健康分 healthScore

`round(50 × 活跃率 + 30 × 任务完成率30d + 20 × min(1, 人均月成长 / 200))`。
memberCount = 0 时返回 null（前端显示 `—`）。

### 7.2 活跃率 activeRatePct

`activeUsers7d / memberCount × 100` 取整。
活跃判定：`max(last_active_at, last_sign_in, last_login_at) ≥ 今日-7天`。
实现：拉该 org 用户的三个字段（field 投影，limit 1000），函数内归一化统计（一次查询替代三次 count）。
⚠️ `last_sign_in` 是 **字符串** `YYYY-MM-DD`，与 Date 比较在 BSON 类型序下恒不匹配——必须先把字符串转 Date 再归一化（已知：enterprise 云函数 `_.gte(Date)` 直接比较 last_sign_in 是现存 bug，活跃统计恒为 0，不在本轮修复范围，记录在案）。

### 7.3 月成长 monthGrowth

自然月内该 org 全部用户 exp_logs.amount 之和（`user_id in (org成员ids)`，in 超 100 分批），取整。

### 7.4 续约 renewalDaysLeft

`ceil((renewal_date - 今日零点) / 86400000)`；renewal_date 为空 → null（前端「未设置」）。
`renewalWarning = renewalDaysLeft !== null && renewalDaysLeft <= 30`。

### 7.5 行业字典

`internet 互联网 / mfg 制造业 / trade 商贸 / edu 教育 / fin 金融 / med 医疗 / other 其他`

### 7.6 等级徽章 levelBadge

`level 1-3 → C，4-6 → B，7-9 → A，10+ → S`

### 7.7 休眠天数 dormantDays

`今日 - max(last_active_at, last_login_at, last_sign_in)`（字符串日期先转 Date，按日历日取整）。
三个字段全空 → 按注册至今计；仍无 → 999。

### 7.8 漏斗六阶段（FUNNEL_WINDOW_DAYS=7 窗口内 distinct user 数）

| key | 名称 | 口径 |
|---|---|---|
| app_open | 打开 App | page_visits 任意记录 |
| home_view | 浏览首页 | page='pages/task-square/task-square' |
| task_enter | 进入任务 | page='pages/task-detail/task-detail' |
| detail_view | 查看详情 | task-detail 的 dwell 事件且 dwell_ms ≥ 10000 |
| task_claim | 认领任务 | tasks.claimed_at ∈ 窗口 的 distinct claimer_id |
| revisit_7d | 7日回访 | 窗口内访问日期数 ≥ 2 的用户 |

⚠️ v1 各阶段独立计算，真实数据不保证严格单调递减，前端按实际 rate 渲染。
模块展示固定顺序：`task 任务市场 / growth 成长中心 / signin 签到 / achievements 成就 / profile 我的 / taskCreate 发布任务 / share 分享`。

## 8. 页面 UI 规范（对照 Demo 三张图）

### 8.1 整体布局

- 顶部品牌栏（白底）：logo「我值一点·成长值」+ 右侧三端切换 `Segmented`（个人端置灰 Tooltip「请使用小程序访问」/ 企业端 `window.open('/enterprise/')` / 开发者端当前）+ 用户菜单
- 主题色：深蓝系 `#2F54EB`（区别于企业端紫色 #6D4AFF）；页面背景 `#F5F7FD`
- 无侧边栏，内容区最大宽度 1400px 居中

### 8.2 HeaderBanner（三个 Tab 共用）

深蓝渐变 `linear-gradient(135deg,#1D39C4,#2F54EB)` 圆角横幅：
左侧「🛡 开发者端·客户看板 / 我所服务的企业 · X 家公司 · Y 名员工」；
右侧三个大数字：X 家企业 / Y 名员工 / Z 平均健康分（36px+ 加粗白字）。

### 8.3 Tab1 客户列表

- AntD Tabs：`客户列表 | 跟进管理 <Badge count=followUpCount> | 板块分析`，受控于 `?tab=` query
- 数据互通提示条（浅紫底）：「点击企业卡片可查看员工详情，与企业端数据完全同步」
- 九宫格 `Row gutter [16,16]`，卡片 `xs=24 sm=12 xl=8`：
  - 左上：logo 块（企业名首字，背景色按 industry 哈希取色）+ 企业名 + Tag（我的=blue / 重点=key=red / 核心=core=gold / 普通=normal=default）+ 副标题「行业 · N 人」
  - 中部三指标横排：健康分 / 活跃率% / 月成长（+号前缀）
  - 底部：`📅 N天后续约`（renewalWarning 橙色 #FA8C16 高亮；null 显示「未设置」）+ 右侧联系人 `👤 X总`
  - 整卡可点击 → `/org/:id`

### 8.4 Tab2 跟进管理

- 提示条：「待跟进员工来源于各企业活跃度上报」
- 标题：「📞 待跟进员工（按休眠时长排序）· N 人」
- 列表行：Avatar（首字）| 姓名 + 等级徽章 Tag（C=default/B=blue/A=gold/S=red）+ 企业名 | 部门 · 休眠 · 最后活跃 X 天前 | 操作：「打电话」（contactPhone 存在则 `<a href="tel:...">`，否则置灰 Tooltip「该企业未登记联系人电话」）「发消息」（v1 置灰 Tooltip「请通过企业微信联系」）

### 8.5 Tab3 板块分析

- 提示条：「板块访问数据聚合自 X 家企业共 Y 名员工个人端」
- ① Card「7 大板块日均访问量（最近 7 天）」：ECharts 柱状图，柱顶标数值，主色 #2F54EB
- ② Card「新用户留存漏斗」：ECharts funnel，标签显示 `名称 rate%（N人）`
- ③ Card「X 家企业行业分布」：列表 + Progress 占比条 + 右侧「N 家」

### 8.6 企业详情页 /org/:id

顶部企业信息卡（复用 OrgCard 数据）+ 员工 Table：姓名/等级徽章/部门/积分/成长值/本月成长/休眠天数/最后活跃。

### 8.7 三态

所有数据区块需有：加载中（Skeleton/Spin）、空态（Empty，除零保护显示 `—`）、异常态（Result + 重试按钮）。

## 9. 部署与配置

### 9.1 云函数

`cloudbaserc.json` functions 追加 `developer`（timeout 30）与 `track`（timeout 20）。

环境变量（CloudBase 控制台 → 云函数 → 环境变量）：
- `developer`：`DEV_TOKEN_SECRET`（≥16 字符随机串，**与企业端 ADMIN_TOKEN_SECRET 独立**）
- `developer`（可选）：`ALLOW_DEV_OPENID=true` 联调后门，生产勿开

部署：`tcb fn deploy developer -e cloud1-d9g1vi6iq988ea801`（track 同理）。

### 9.2 前端

- 线上地址：`https://cloud1-d9g1vi6iq988ea801-1448295420.tcloudbaseapp.com/developer/`
- `npm run deploy` = `npm run build && tcb hosting deploy dist developer -e cloud1-d9g1vi6iq988ea801`
- 与 `/enterprise/` 同域同环境，匿名登录与安全域名均已开通，**无需新增控制台配置**
- 免费版无法加 localhost 安全域名：本地 `npm run dev`（端口 3100）仅供 UI 调试，连真后端用托管地址

### 9.3 初始账号

seed 脚本创建 developer_accounts 账号 + 关联 users（role='developer'）；首次登录强制改密（must_change_password）。

## 10. 开发任务拆解

```
T1 spec（本文档）                                        [无依赖]
── Track A 后端 ──
A1 developer 骨架（lib/auth.js + login/getProfile/resolveUser）  [无依赖]
A2 track 云函数 + page_visits 集合 + 索引                          [并行]
A3 getOverview / getOrgList（指标核心）                            [依赖 A1]
A4 getOrgDetail / getFollowUpList / getModuleAnalytics            [依赖 A3]
A5 cloudbaserc 注册 + 部署 + DEV_TOKEN_SECRET                     [依赖 A1/A2]
A6 seed 脚本（11 家 is_demo 企业 + 员工/任务/exp_logs/page_visits）[依赖 A3 口径]
── Track B 小程序埋点 ──
B1 track.js + app.js require + 隐私页声明                          [可开发；联调依赖 A5]
── Track C 前端 ──
C1 scaffold（package.json/vite.config/tsconfig/styles）           [无依赖]
C2 cloud.ts/auth.ts/Login/Layout                                  [依赖 C1]
C3 Dashboard 容器（HeaderBanner + Tabs query 同步）                [依赖 C2]
C4 Tab1 Clients + OrgCard + OrgDetail                             [依赖 C3，接口可先 mock]
C5 Tab2 FollowUp                                                  [依赖 C3]
C6 Tab3 Analytics                                                 [依赖 C3]
C7 构建 + 部署 + 托管地址回归                                       [依赖 C4-C6, A5]
```

验收标准：
- A 类：云函数测试页/`node` 直调验证返回结构符合第 6 章契约
- B1：数据库可见 page_visits 记录；mockMode 下无记录
- C 类：空/加载/异常三态齐全
- C7：无痕窗口访问托管地址全链路通（CDN 未刷新时等数分钟）

## 11. 风险与已知限制

| # | 风险 | 对策 |
|---|---|---|
| R1 | last_sign_in 字符串 vs Date 类型混用（enterprise 现存 bug，活跃统计恒不匹配） | developer 函数内统一转 Date 归一化；enterprise 修复另立项 |
| R2 | 浏览器 callFunction 走 WebSocket，Date 出参导致反序列化失败 | 所有出参日期过 toISO()；track 入参用 number 时间戳 |
| R3 | 云函数单次 get() 上限 1000 条；page_visits 增长快（≈8万条/周/50人） | 分析查询强制 date 窗口 + 索引 + aggregate；后续优化：page_visits_daily 日聚合表 + 定时 compaction |
| R4 | demo 与真实数据差距（当前真实仅 1 组织 11 用户） | seed 脚本生成 is_demo 数据，可一键清除；截图验收以 seed 后数据为准，生产口径以真实数据为准 |
| R5 | Page patch 副作用 | 先调原函数、异常静默吞掉；require 顺序写注释 |
| R6 | 双端 token 混淆 | 不同 secret + 不同 localStorage key（dev_* / ent_*），可同浏览器并存；拿 enterprise token 调 developer 验签失败属预期 |

## 12. FAQ

**Q：本地 dev 连不上后端？**
A：免费版无法添加 localhost 安全域名，本地仅 UI 调试；连真后端请部署后用托管地址。

**Q：提示 401/登录已过期？**
A：token 有效期 8 小时；重新登录即可。确认 localStorage 里是 `dev_token` 而非 `ent_token`。

**Q：板块分析没数据？**
A：page_visits 由小程序埋点产生，需含 track.js 的小程序版本被真实访问过；开发期可跑 seed 脚本生成演示数据。

**Q：如何新增一个开发者账号？**
A：`node backend/tools/seed-developer-demo.js --account <username> <password> <openid>`（或参照脚本内 hashPassword 手动插入 developer_accounts），并确保对应 users.role='developer'。

---

**文档版本**：v1.0
**创建日期**：2026-08-06
**取代**：docs/developer-console/design.md（v1.0 通用版，已归档）
