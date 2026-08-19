# 邀请码管理页规格说明（InviteCodeManagement）V1.1.0

> 文档版本：V1.1.0 内测邀请码机制
> 创建时间：2026-08-12
> 目标：为 admin-dashboard 增加「邀请码管理」页面，让管理员可以在 8/15 上线前直接批量生成 20 个 1 人 1 码的邀请码，分发给认识的人。

## 1. 背景 & 目标

- 8 月 15 日上线，首期发放 **20 个邀请码**，一码一人，定向发放给认识的早期用户。
- 管理员需要能**实时看到剩余名额、批量生成码、导出码、禁用/作废码、回收名额**。
- 后端 `invite` 云函数已完整实现（见 `backend/cloudfunctions/invite/index.js`），本次只做前端 UI + 对接层。

## 2. 访问入口

- 菜单位置：左侧菜单「系统配置」上方（或紧挨「权限管理」），文字 **「邀请码管理」**，图标 `GiftOutlined`（礼物/邀请码图标）。
- 路由：`/invite-codes`
- 权限：**只有 admin 角色**可访问；非管理员访问时显示 "无权限"。

## 3. 页面结构（从上到下）

整个页面遵循项目现有风格：h1 标题 + 2 张 `StyledCard`（Card 组件复用 TaskManagement 风格，圆角 8px、阴影 0 1px 4px）。

### 3.1 顶部标题区

```
h1: 邀请码管理
```

### 3.2 卡片 1：名额统计概览（统计卡片）

**目的：** 上线前管理员一眼知道：发了多少、用了多少、还剩多少名额，不会误发超出 BETA_TOTAL_QUOTA。

**4 个 Statistic 块（2×2 网格）**：

| 卡片 | 字段（对应后端 `stats` action） | 颜色 | 说明 |
|---|---|---|---|
| 内测总名额 | `totalQuota` | 默认紫色 (#6D4AFF) | 即 config.js 中 `BETA_TOTAL_QUOTA`，默认 20 |
| 已发放名额 | `issuedQuota` | 蓝色 | 所有 `status != disabled` 邀请码的 `max_uses` 之和 |
| 已核销名额 | `usedQuota` | 绿色 | 已实际被用户使用的总人次 |
| 剩余可发放 | `remainQuota = totalQuota - issuedQuota` | 橙色 | 剩余可生成的名额，<=0 时「生成」按钮应 disabled |

底部额外一行小字提示：
```
已生成邀请码总数：codeCount 个（未使用 unusedCount · 已用满 usedCount · 已禁用 disabledCount）
已激活用户：verifiedUsers 人
```

右上角一个「刷新」小按钮，重新拉取 stats。

### 3.3 卡片 2：操作工具栏

一行 `Space`，从左到右：

1. **状态筛选**：`<Select>` 下拉，选项：
   - 全部（默认）
   - 未使用 `unused`
   - 已用满 `used`
   - 已禁用 `disabled`
   - 已过期 `expired`（前端过滤：`expiredAt < now`）
2. **搜索框**：`Input.Search`，占位符「搜索邀请码 / 批次号 / 备注」。搜不到置空。
3. **批量生成按钮**（主按钮，primary）：`+ 生成邀请码`。点打开 Modal。
4. **刷新列表按钮**（默认按钮）。

### 3.4 卡片 3：邀请码列表（Table）

复用 TaskManagement 中的 Table 样式（bordered + 分页）。列定义：

| 列 | 字段 | 宽度 | 说明 |
|---|---|---|---|
| 邀请码 | `code` | 140 | **可点击复制**：点一下 `message.success('已复制')` 并写入剪贴板。字体用 `font-family: monospace; font-weight: 600; letter-spacing: 2px` |
| 状态 | `status` | 90 | Tag 渲染：<br>`unused` → `<Tag color="blue">未使用</Tag>`<br>`used` → `<Tag color="green">已用满</Tag>`<br>`disabled` → `<Tag color="red">已禁用</Tag>`<br>若 `expired === true` 额外追加 `<Tag color="default">已过期</Tag>` |
| 使用进度 | `usedCount / maxUses` | 110 | `Progress` 组件，percent = `usedCount / maxUses * 100` |
| 使用者 | `usedBy` | 200 | `maxUses=1` 时直接显示昵称；多人用的码显示「n 人」，hover 用 Tooltip 列全名 + 使用时间 |
| 批次 | `batch` | 130 | 如 `beta-2026-08-12` |
| 备注 | `note` | - | 可空，过长省略号 |
| 有效期至 | `expireAt` | 140 | `format(new Date(expireAt), 'yyyy-MM-dd HH:mm')`，过期红字 |
| 创建时间 | `createdAt` | 140 | 同上 |
| 操作 | actions | 180 | `Space` 放按钮：<br>**复制**（小按钮，CopyOutlined）<br>**启用/禁用**（根据 status 切换。`unused → 禁用`（灰色 danger 按钮小）；`disabled → 启用`（蓝色小按钮）；`used → 禁用`（disabled 的码才叫 enable，用满的码禁用按钮灰）<br>**详情/回收**（小按钮），点开「回收名额」Modal：列出所有 usedBy，可选回收哪一个；复选框 `kickUser` 是否把用户打回未激活。 |

分页：`pageSize=20`，显示总数。

## 4. Modal 1：批量生成邀请码

**标题：** 生成邀请码（内测阶段 · 总名额限制 `totalQuota`）

**表单字段（Form + antd Form.Item，垂直布局）：**

| 字段 | key | 类型 | 默认值 | 校验规则 | 说明 |
|---|---|---|---|---|---|
| 生成数量 | `count` | `InputNumber` | 20 | `1 ≤ count ≤ MAX_BATCH_SIZE(当前 10 可先放宽到 100，UI 侧)` | **注意**：后端 `MAX_BATCH_SIZE=10`，如果要一次生成 20 个，UI 可以自动拆 2 次请求（10+10），或前端直接分两批。**MVP 策略：前端自动分包，每次 ≤10，串行请求，成功后合并结果。** |
| 单码使用次数 | `maxUses` | `InputNumber` | 1 | `≥1` | 1 = 一码一人（推荐默认） |
| 批次号 | `batch` | `Input` | `beta-YYYY-MM-DD` | 可选 | 便于筛选同一批发的码 |
| 备注 | `note` | `Input.TextArea` | 首期定向邀请 - 2026-08-15 上线 | 可选 |
| 有效期（天） | `expireDays` | `InputNumber` | 90 | `≥1`，或填 0/空 表示永不过期 | 对应后端 `DEFAULT_EXPIRE_DAYS` |
| 绑定组织 ID | `orgId` | `Input` | 空 | 可选 | 邀请码绑定企业，用户核销后自动加入该企业（高级功能，默认可折叠在「高级选项」里） |
| 绑定组织名称 | `orgName` | `Input` | 空 | 可选 | 同上，与 orgId 一起展示 |
| 绑定角色 | `bindRole` | `Select` | `''`（不绑） | 可选 | 下拉：`admin`/`leader`/`employee`/不绑定。预绑角色，核销时后端会写到 user.role |

**底部按钮：**
- `取消`（关闭 Modal）
- `生成`（主按钮，loading）

**成功后的交互：**
生成成功后弹出一个「🎉 生成成功」Alert，紧接着是一个**结果展示区**：
- 展示新生成的码列表（表格，只列 code + 复制按钮）
- 一个「**一键复制全部**」按钮（把 20 个码按每行一个复制到剪贴板，方便群发）
- 一个「下载 CSV」按钮（字段：邀请码,状态,有效期,备注），方便发给行政/运营同事登记。

## 5. Modal 2：回收名额 / 邀请码详情

**用途：** 一个邀请码用错人了 / 要作废回收，把名额退回池子。

**内容：**
- 邀请码基本信息展示（只读）：code、状态、maxUses、已使用 usedCount、使用者列表
- 使用者列表是一个小 Table / List：`姓名(或匿名) · 使用时间`，每行一个「回收此人」按钮（单选/多选）
- 底部复选框：
  - `同时踢除用户`（kickUser）：默认 **不勾选**。勾选时，被回收的用户下次进小程序会被重新要求输入邀请码。
- 按钮：`取消` · `确认回收`

## 6. 数据对接层设计（关键：admin-dashboard 目前无真实后端）

admin-dashboard 当前 `services/api.ts` 用 axios 调 `/api`，但 invite 云函数在 CloudBase 上跑、admin-dashboard 后端接口没实现。

**MVP 采用两层策略：**

### 6.1 前端 API 封装（`src/services/api.ts` 追加 inviteApi）

不直接写死 CloudBase 调用，而是在 `services/api.ts` 里新增一个 `inviteApi` 对象（和 `authApi`/`taskApi` 同级）：

```ts
// 邀请码管理 API（后端：CloudBase invite 云函数）
// TODO: admin-dashboard 接入 CloudBase SDK 后，把 mock 换成真实 callFunction
export const inviteApi = {
  getStats: () => mockInvite.getStats(),
  getList: (params: any) => mockInvite.list(params),
  generate: (params: any) => mockInvite.generate(params),
  disable: (codeId: string) => mockInvite.disable(codeId),
  enable: (codeId: string) => mockInvite.enable(codeId),
  revoke: (params: any) => mockInvite.revoke(params),
}
```

同时在 `admin-dashboard/src/services/` 加一个 **`inviteMock.ts`**，用内存数组模拟 invite 云函数的行为（生成、禁用、回收、统计逻辑和后端一致）。这样页面可以**立刻用起来、样式能调、交互能测**。

### 6.2 后续切换到真实后端

上线前只要把 inviteApi 内部改成：
1. admin-dashboard 引入 `@cloudbase/js-sdk`（参考 `developer-web/src/services/cloud/cloud.ts`）
2. 管理员登录后，拿到 CloudBase 登录态（匿名登录 + 管理员 openid 加入 `SUPER_ADMIN_OPENIDS`）
3. `inviteApi.generate` → `app.callFunction({ name: 'invite', data: { action: 'generate', ...params } })`
4. 按后端返回的 `{code, message, data}` 结构解包，`code !== 0` 时 `message` 当错误抛

**这个切换不改页面任何一行代码，只改 `inviteApi` 的实现。**

## 7. 代码风格约定（和现有页面完全保持一致）

1. 组件放在 `src/pages/InviteCodeManagement/`：
   - `index.tsx`（主页面 + Mock 内置 Modal、Table、Form）
   - `index.css`（如需覆盖样式；大部分样式走 styled-components 即可）
2. 每一行代码必须带**中文详细注释**（用户规则），说明功能/参数/返回值/异常处理。
3. 使用 Ant Design v5（按现状）的组件：Table, Card, Modal, Form, Select, Input, InputNumber, Button, Tag, Progress, Tooltip, Popconfirm, Alert, Statistic, Row, Col, Space。
4. 主色调：`#6D4AFF`（已在 App.tsx ConfigProvider 配置）。
5. 表格操作列按钮尺寸一律 `small`，危险操作（禁用/回收）前 `Popconfirm` 二次确认。

## 8. 验收清单（8/15 上线前 Checklist）

- [x] 打开 `/invite-codes`，统计卡显示：总名额 20 / 已发放 0 / 已核销 0 / 剩余 20
- [x] 点「生成邀请码」→ 填 20 个、单码 1 次、90 天 → 点生成 → 成功后出列表 + 一键复制全部
- [x] 复制单个码、复制全部码均可用
- [x] 把一个码改为「已禁用」→ 状态变红；改回「启用」→ 变蓝
- [x] 回收名额：在 usedBy 里选 1 人回收 → usedCount -1
- [x] 筛选：按状态、按批次号、按备注搜索都正常
- [x] 剩余可发放 = 0 时，「生成邀请码」按钮 disabled + 提示
- [x] 调整 `backend/cloudfunctions/invite/config.js`：
  - `BETA_TOTAL_QUOTA = 20`
  - `GRACE_BEFORE = '2026-08-15T00:00:00.000Z'`（8/15 上线当天 0 点之前的用户自动放行）
- [x] TypeScript 编译 / Vite build 无报错（`npm run build`）

## 9. 文件变更汇总

| 变更类型 | 文件 | 说明 |
|---|---|---|
| 新建 | `admin-dashboard/src/pages/InviteCodeManagement/index.tsx` | 主页面 |
| 新建 | `admin-dashboard/src/pages/InviteCodeManagement/index.css` | 页面自定义样式 |
| 新建 | `admin-dashboard/src/services/inviteMock.ts` | 前端 Mock 层（模拟 invite 云函数行为） |
| 修改 | `admin-dashboard/src/services/api.ts` | 追加 `inviteApi` 对象（对接 mock / 未来对接 CloudBase） |
| 修改 | `admin-dashboard/src/App.tsx` | 追加路由 `/invite-codes` → InviteCodeManagement 组件 |
| 修改 | `admin-dashboard/src/components/Layout/index.tsx` | 左侧菜单追加「邀请码管理」项 |
| 修改 | `backend/cloudfunctions/invite/config.js` | BETA_TOTAL_QUOTA=20，GRACE_BEFORE=2026-08-15T00:00:00.000Z |
