# 我值一点 · V1 Demo v12 · 源代码交付

> 企业任务成长平台 · 三端融合 HTML/CSS/JS 原型
>
> 本版本将单体 HTML（~16500 行）按视图拆分为多个独立 HTML 文件，每个 HTML 均可独立打开预览，便于架构师继续编辑。

---

## 一、文件结构

```
我值一点-v12-交付架构师/
├── index.html              ← 入口导航页（首页，列出 4 个预览入口）
├── employee.html           ← 个人端（员工 App）
├── enterprise.html         ← 企业端（企业管理后台）
├── developer.html          ← 开发者端（客户看板）
├── onboarding.html         ← 新用户引导流程
├── README.md               ← 本说明文档
└── shared/                 ← 共享资源（4 个页面引用同一份）
    ├── styles.css          ← 全部样式（~4700 行，170 KB）
    ├── app.js              ← 三端共享 JS：数据 + 业务逻辑 + 渲染（~5600 行，175 KB）
    └── onboarding.js       ← onboarding 流程专用 JS（~960 行，35 KB）
```

---

## 二、4 个页面 HTML 各自包含什么

| HTML | 来源行号（原单体） | DOM 内容 | 引用 JS |
|---|---|---|---|
| `employee.html` | 行 4763–8542 | 个人端 phone-frame（顶部搜索栏 / 5 个 tab / 底部 tab-bar / V18 分类任务页 / 全部 modal） | `shared/app.js` |
| `enterprise.html` | 行 8543–9182 | 企业端视图：数据总览 / 任务管理 / 审批中心 / 排行榜 | `shared/app.js` |
| `developer.html` | 行 9183–9242 | 开发者端视图：客户看板 | `shared/app.js` |
| `onboarding.html` | 行 14883–15438 | onboardingModal（L1 欢迎 / L2 三屏 / L3 任务引导 / S1–S5 实名审核）+ L4 勋章页 + 重看引导按钮 | `shared/app.js` + `shared/onboarding.js` |

---

## 三、shared/ 共享层详解

### `shared/styles.css`
- 来源：原单体 HTML 第 13–4760 行 `<style>` 块
- 内容：全部 CSS 样式（含 phone-frame、tab、modal、动画、L1–L4 各屏样式）
- 4 个 HTML 通过 `<link rel="stylesheet" href="shared/styles.css">` 引用

### `shared/app.js`
- 来源：原单体 HTML 第 9251–14862 行 `<script>` 块
- 内容：
  - 全局数据：`SHARED_DATA`（12 家公司 + 44 员工）、`REAL_DATA`（个人用户）、`ID_STATE`（onboarding 状态机）、`COMPANY_LIST`、`DEPARTMENT_LIST`、`OnboardingState`（localStorage 持久化）
  - 渲染函数：`renderEnterprise`、`renderEntEmployees`、`renderEntDepartments`、`renderEntRisks`、`renderEntGrowth`、`renderProfileTeamCard`、`renderTaskHeaderUser` 等
  - 事件函数：tab 切换、视图切换、modal 控制、各种交互
- `employee.html` / `enterprise.html` / `developer.html` / `onboarding.html` 都需要引用

### `shared/onboarding.js`
- 来源：原单体 HTML 第 15441–16407 行 `<script>` 块
- 内容：onboarding 状态机、L1–L4 切换、S1–S5 实名审核、加入团队/时间选择
- 仅 `onboarding.html` 需要引用

---

## 四、如何预览

### 方式一：本地静态打开
直接双击 `index.html` 即可在浏览器打开导航页。点击卡片进入对应页面。

> ⚠️ 注意：因 `shared/` 是相对路径，**强烈建议用 HTTP 服务方式打开**，避免某些浏览器对 `file://` 协议下 `localStorage` 共享行为的差异。

### 方式二（推荐）：启动本地 HTTP 服务
在 `我值一点-v12-交付架构师/` 目录下执行：

```bash
# Python 3
python -m http.server 8000

# 或 Node.js
npx serve .
```

然后浏览器访问：

```
http://localhost:8000/
```

---

## 五、核心数据模型（架构师重点）

### 1. `SHARED_DATA`（企业端 + 开发者端共享）
```javascript
SHARED_DATA = {
  COMPANIES: [12 家公司，每家含 id/name/industry/headcount/logo],
  ALL_USERS: [44 名员工，每名含 id/name/companyId/department/role/growth...],
  HUA_SHENG_USERS: 华胜科技员工列表（兼容老引用）,
  HUASHENG: 华胜科技详情,
  // ...
};
```

### 2. `REAL_DATA.user`（当前登录用户）
```javascript
{
  name: '王大锤',
  avatar: '🧑‍💼',
  role: 'member',
  departmentId: 'd_sales',        // v18: 当前团队/部门 ID
  departmentName: '销售部',        // v18: 当前团队名
  companyId: 'c001',              // v17: 当前公司 ID（与 onboarding 打通）
  companyName: '华胜科技',
  joinCompanyDate: '2024-03-15',  // v18: 入司时间
  joinTeamDate: '2024-03-20',     // v18: 入团时间
  teamAuditStatus: 'approved',    // v18: 团队审核状态
  growth: { current: 1280, history: [...] },
  // 值分、勋章、任务完成记录等
}
```

### 3. `ID_STATE`（onboarding 流程状态机）
```javascript
{
  role: 'member' | 'manager',
  avatar, gender, position,
  company: { id, name, ... } | null,         // S3 选择结果
  department: { id, name, ... } | null,      // v18 S3.5 选择结果
  joinCompanyDate, joinTeamDate,             // v18 S4.5 时间填写
  certs: { 1: file, 2: file },               // S4 上传证件
  nick: ''
}
```

### 4. localStorage 持久化键
| 键名 | 用途 |
|---|---|
| `wozhiyidian_user_company_v1` | 用户所选公司（v17） |
| `wozhiyidian_user_team_v1` | 用户所选团队/入司入团时间（v18） |
| `wzy_l1_done` / `wzy_l2_done` / `wzy_l3_done` | onboarding 各阶段完成状态 |

---

## 六、关键函数清单（架构师编辑参考）

### 数据持久化（`shared/app.js`）
- `loadUserCompanyFromStorage()` / `saveUserCompanyToStorage(c)`
- `loadUserTeamFromStorage()` / `saveUserTeamToStorage(t)`

### 个人端渲染（`shared/app.js`）
- `syncRealDataToUI()` — 统一刷新个人端所有展示
- `renderProfileTeamCard()` — 我的栏团队贡献占比（饼图 + TOP3）
- `renderTaskHeaderUser()` — 任务页页头名字 + 团队动态显示
- `openProfile()` — 我的 tab 打开时调用

### 企业端渲染（`shared/app.js`）
- `getCurrentCompany()` / `getCurrentCompanyUsers()` — 根据 `REAL_DATA.user.companyId` 取当前公司
- `renderEnterprise()` / `renderEntEmployees()` / `renderEntDepartments()` / `renderEntRisks()` / `renderEntGrowth()`
- `switchEntTab(tab)` — 企业端 tab 切换
- `switchView(view)` — 三端视图切换（'employee' | 'enterprise' | 'developer'）

### onboarding 流程（`shared/onboarding.js`）
- `OnboardingState.markAllDone()` / `OnboardingState.isAllDone()`
- `onboardingNext()` / `onboardingPrev()` / `onboardingSkipAll()`
- `selectRole()` / `selectGender()` / `selectCompany()` / `selectDepartment()`
- `startS5AutoProgress()` — S5 自动审核通过
- `startL4Ritual()` — L4 勋章仪式

### 系统设置（`shared/app.js`）
- `openSettingsModal()` / `closeSettingsModal()`
- Modal 内容已拆为独立的滚动容器（`.settings-body`）

---

## 七、本版本（v18）主要更新

1. **团队加入/切换**
   - onboarding 新增 S3.5 选团队 + S4.5 入司/入团时间填写
   - 我的栏新增"我的团队"卡片，支持加入/切换团队
   - 页头（任务页、我的栏）动态显示「名字·团队」

2. **前后台数据打通**
   - onboarding 选择的公司 → `REAL_DATA.user.companyId/companyName`
   - 个人端"团队贡献占比"按公司动态渲染
   - 企业端管理面板（员工/部门/风险/成长）按公司动态渲染
   - 企业端入口按钮文字动态显示公司名

3. **系统设置 Modal 滚动修复**
   - 改为 flex 布局 + 独立滚动容器

---

## 八、版本演变历史

- v7 → v10：基础单端 demo
- v11：系统设置 Modal
- v12：V11 数据驾驶舱
- v13：签到历史、值分构成
- v15：发布任务 / 发布岗位 Tab 切换
- v16：岗位/角色区
- v17：公司选择打通前后端
- v18：**当前版本** — 团队加入/切换 + 入司/入团时间 + 按视图拆分多 HTML

---

## 九、联系方式

- 原型作者：龚老师
- 交付对象：架构师（继续编辑 / 二次开发）
- 如有疑问可对照行号在源单体 HTML 找到对应位置
