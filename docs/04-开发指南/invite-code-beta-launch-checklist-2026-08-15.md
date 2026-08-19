# 邀请码内测首发上线 Checklist（2026-08-15）

> 适用项目版本：**V1.1.0**（邀请码制内测首发）
> 目标日期：**2026-08-15**
> 目标：首期定向发放 **20 个邀请码**，给朋友 / 种子用户 / 早期合作者体验「我值一点」小程序

---

## 一、上线前 **前 1 天**（2026-08-14 今天完成）

### 1.1 小程序后端（CloudBase invite 云函数）
- [ ] **部署 invite 云函数**：`backend/cloudfunctions/invite/` 目录上传到 CloudBase 对应环境，函数名 `invite`
- [ ] **确认云函数配置**：`config.js` 字段逐项检查
  - [ ] `GATE_ENABLED = true`（开启门禁）
  - [ ] `BETA_TOTAL_QUOTA = 20`（首发总名额，8/15 上线保持 20）
  - [ ] `MAX_BATCH_SIZE = 10`（前端自动拆包 20 → 10+10）
  - [ ] `GRACE_BEFORE = '2026-08-15T00:00:00.000Z'`（8/15 零点前注册的存量用户自动 LEGACY 放行）
  - [ ] `WHITELIST_OPENIDS = [...]`（把你自己和测试人员的 openid 放白名单，不走邀请码门禁）
  - [ ] `SUPER_ADMIN_OPENIDS = [...]`（管理员 openid，**必须至少放 1 个**，否则 admin-dashboard 生成码会报 403 无权限）
  - [ ] `ADMIN_ROLES = ['admin', 'leader']`（通过 users.role 也能当管理员）
  - [ ] `CODE_LENGTH = 6`，`CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'`（去易混字符）
  - [ ] `DEFAULT_EXPIRE_DAYS = 90`（90 天过期，20 个邀请码过期 ≈ 2026/11/13）
  - [ ] `MAX_FAIL_ATTEMPTS = 5`，`LOCK_MINUTES = 30`（防爆破）
- [ ] **数据库集合**：`users`、`invite_codes` 已创建（`invite_codes` 至少加索引 `code` 唯一、`status`、`batch`）
- [ ] **匿名登录开关**：CloudBase 控制台 → 登录授权 → 匿名登录 → **开启**（admin-dashboard 用匿名登录拿 openid）
- [ ] **云函数权限**：匿名登录用户**允许调用** `invite` 云函数（权限由 requireAdmin 自身保障，外层不用配"仅创建者可访问"）

### 1.2 小程序前端（frontend/）
- [ ] **门禁流程已接入**：
  - [ ] `app.js` → `ensureInviteGate()` 冷启动时调用 invite 云函数 `action=checkStatus`，未通过 reLaunch 到 `invite-gate` 页
  - [ ] `pages/invite-gate/` 页面正常渲染：6 位分格输入框、长按粘贴、输满自动提交、分享链接 `?code=XXXXXX` 透传
  - [ ] `pages/login/login.js` → 登录成功后未验证 `redirectTo` invite-gate（用 redirectTo **销毁**登录页，防用户点返回绕过）
- [ ] **回滚开关**：`invite/config.js` 里 `GATE_ENABLED = false` 可以一键关闭门禁，所有用户直接放行（发生事故 1 分钟内回滚）
- [ ] **微信公众平台 → 小程序**：
  - [ ] 开发管理 → 功能配置：`request合法域名`、`uploadFile合法域名` 已配置 CloudBase 相关
  - [ ] 体验版已提交审核？（8/15 前要能让外部用户直接打开）若走正式版，确保版本已审核通过

### 1.3 admin-dashboard（管理员后台）
- [ ] **@cloudbase/js-sdk 已安装**：`admin-dashboard/package.json` dependencies 含 `"@cloudbase/js-sdk": "^3.6.4"`
- [ ] **配置 .env.local**（复制 `.env.example` 后改）
  - [ ] `VITE_CLOUDBASE_ENV` = 你的云环境 ID
  - [ ] `VITE_USE_INVITE_MOCK=false`（上线发布必须设 `false` 走真实云函数，`true` 是纯前端 mock，没有权限校验）
- [ ] **本地验证管理员权限**：
  1. 管理员打开 `npm run dev`（http://localhost:3001），首次登录后在控制台执行 `await getCurrentOpenId()`（或页面未来版本"我的"里显示）获取 openid
  2. 把这个 openid 加入 `invite/config.js` 的 `SUPER_ADMIN_OPENIDS`，重新部署 invite 云函数
  3. 回到 admin-dashboard → 邀请码管理页，刷新确认 **统计卡加载成功不报 403**
- [ ] **构建产物**：`npm run build` 能成功（无 TS 错误 / 无 lint 阻断）
- [ ] **部署 admin-dashboard**：
  - 如部署到 Vercel / CloudBase 静态托管 / 自己服务器：确保 `index.html` 所有资源路径正确
  - 部署后真实访问 URL，管理员用浏览器打开，确认能正常访问

---

## 二、上线日（2026-08-15 当天）

### 2.1 生成首批 20 个邀请码
- [ ] 进入 admin-dashboard → 邀请码管理
- [ ] 点击 **+生成邀请码**
- [ ] 确认默认参数（无需调整）：
  - 数量：**20**
  - 每码可用：**1**
  - 批次：`beta-2026-08-15`（今天日期，便于后续筛选）
  - 有效期：**90 天**
  - 备注：`首期定向邀请 - 2026-08-15 上线`
  - 高级选项：留空（定向邀请一般不绑组织，除非你要让某个邀请码核销后直接进某企业内部）
- [ ] 点击「生成」，成功后弹窗显示 20 个邀请码
- [ ] **导出 2 份存档**（都要保存到你的密码本 / 团队共享表格里）：
  1. 「一键复制全部」粘贴到 txt：每行一个邀请码，分享时直接复制
  2. 「下载 CSV」：Excel 打开完整字段（邀请码 / 有效期 / 批次 / 备注 / 状态 / 使用者 等），便于后续跟踪谁用了哪个
- [ ] 关闭 Modal → 确认：
  - [ ] 统计卡：已发放 `20 / 20`，剩余可发放 `0`，生成按钮 `disabled`
  - [ ] 列表：共 20 条记录，status 均为「未使用」

### 2.2 发放邀请码给 20 位种子用户
- [ ] **按人对应记录**：把 20 个邀请码一对一编号 1~20，**每个邀请码对应记录谁收到了**（Excel 或 Notion：姓名 / 联系方式 / 邀请码编号 / 发放日期）
- [ ] **文案建议**（发给每个人）：
  ```
  朋友你好！我是「我值一点」的开发者 XXX～
  小程序今天开始定向内测啦，专属邀请码：
  👉 ABCDEF
  打开微信 → 搜索「我值一点」小程序 → 登录后粘贴邀请码即可进入。
  有任何问题/吐槽/建议，直接微信找我就行 🙏
  ```
  或带分享链接（复制小程序 invite-gate 页 + `?code=ABCDEF`）：点一下自动带入邀请码，用户不用手敲。
- [ ] 发出去后，每个 2~3 小时回访 2~3 个人确认核销成功，统计使用情况

### 2.3 线上巡检（8/15 当天每 4 小时一次，共 3 轮）
- [ ] **admin-dashboard → 邀请码管理统计卡**：
  - 已核销名额：今天预计 10~15，第二天趋近 20
  - 剩余可发放：≥ 0（一旦出现 -1、-2…表示并发 Bug，立即关闭 GATE_ENABLED 并排查）
  - 已激活用户数：和已核销名额接近（差几个是正常的，有些用户没登录）
- [ ] **邀请码列表**：偶尔看看有没有异常「已禁用」（可能是误操作，点「启用」恢复）
- [ ] **CloudBase 云函数日志**：看 `invite` 云函数报错率（0 报错最好，偶发 400x 正常）
- [ ] **真实自己走一遍用户流程**（用一个未放白名单的微信小号）：
  1. 打开小程序 → 登录 → 自动跳邀请码页
  2. 输入/粘贴 1 个邀请码 → 提交成功 → 进入主流程
  3. 退出小程序重进 → checkStatus 返回 verified=true，不再跳邀请码页
  4. 回到 admin-dashboard 刷新：这个邀请码状态变「已用满」、使用进度 1/1、使用者含小号昵称

---

## 三、异常 & 回滚方案（事故 1 分钟响应）

### 3.1 紧急 A：邀请码门禁让大量合法用户进不去（用户投诉电话 / 微信炸了）
1. **最快 30 秒**：`backend/cloudfunctions/invite/config.js` 改 `GATE_ENABLED = false`
2. **部署 invite 云函数**（保存 → 上传 → 部署）
3. 部署完成（通常 5~20 秒）后，所有用户 checkStatus → `verified=true` 直接放行，相当于临时关闭邀请码制
4. 事后分析：是存量用户 GRACE_BEFORE 没设对？还是匿名登录失败？还是 invite 云函数挂了？

### 3.2 紧急 B：超发了（已发放名额 > BETA_TOTAL_QUOTA）
- 说明并发校验逻辑有漏洞，概率极低（云函数里是 inc + 读后校验 + 极端回滚），但真遇到：
  1. 先查 `invite_codes` 集合，status != disabled 的码按 `max_uses` 求和看实际已发放多少
  2. 若超出不多（如 21/20）：把其中 **多余的 1 个未使用邀请码** 直接「禁用」即可，统计卡立即回到 20/20
  3. 若已全部使用：和最后 1 位用户沟通（致歉 + 补偿，或临时调大 BETA_TOTAL_QUOTA）

### 3.3 紧急 C：某个邀请码被泄露，陌生人扫码进入
- **定位泄露码**：admin-dashboard → 邀请码管理 → 搜索该使用者 → 找到对应的邀请码
- **处理 3 选 1**：
  1. 若使用者还未提交任何重要数据：禁用邀请码 + 回收（勾选"把用户踢回未激活"）→ 用户下次进入要重新输码（没有新码就进不去）
  2. 若用户是正常路人甲：暂时不处理，反正总名额就 20，多 1 个不影响，后续考虑加名额
  3. 若已发朋友圈扩散：**直接禁用邀请码 + 回收 + 把该 openid 从 invite_codes 清掉**，防止被更多人截屏扫到

### 3.4 紧急 D：admin-dashboard 访问报错（403 / 白屏 / 云函数超时）
- 403：**99% 是 SUPER_ADMIN_OPENIDS 没加** → 查 config.js → 重部署 → 刷新
- 白屏：打开 F12 控制台看报错（通常是 VITE_USE_INVITE_MOCK 还是 true，但 localStorage 空导致空数据）→ 先临时改成 true 绕过，或修复云函数调用报错
- 云函数超时：CloudBase 免费版偶尔抖动，刷新重试；频繁发生 → 升级套餐或检查 invite 云函数逻辑（生成 20 个是 2 次批 10+10，不会单批超时）

---

## 四、8/15 上线后（1~3 天）

### 4.1 核销跟踪
- [ ] 每晚导出 CSV：看 20 个里已用几个、分别是谁
- [ ] 未使用的邀请码（3 天内没动静）→ 主动联系用户问是否收到、要不要帮忙
- [ ] 超过 7 天还没用的 → 要不要「禁用」，把名额回收给新的种子用户？（按你自己节奏）

### 4.2 扩展名额（如果用户反馈超出预期）
1. `invite/config.js` 改 `BETA_TOTAL_QUOTA = 50`（或更多，按需求调整）
2. 重部署 invite 云函数
3. admin-dashboard 邀请码管理页刷新 → 剩余可发放 ≈ 30，生成按钮恢复可点
4. 继续生成新批次（`batch=beta-round2-2026-08-18`），同样流程导出 CSV + 发放

### 4.3 邀请码生命周期管理
- **快到期的邀请码（提前 15 天）**：要不要提前通知使用者 + 生成新码续期？
- **用于内部员工的码**：可以考虑设 expireDays = null（永不过期），在高级选项里设

---

## 五、开发 & 提交记录（工程归档）

### 本次改动涉及的文件（可直接用 `git status` 对照）

| 目录 | 关键文件 | 作用 |
|------|---------|------|
| backend/cloudfunctions/invite/ | `index.js`（已有，未改）+ `config.js` | 邀请码后端核心逻辑 + 配置参数（上线前要部署） |
| docs/02-架构设计/ | `invite-code-admin-dashboard-spec.md` | 邀请码管理页规格文档（按规格先行流程编写） |
| docs/04-开发指南/ | `invite-code-beta-launch-checklist-2026-08-15.md` | 你正在看的这份上线 Checklist |
| admin-dashboard/ | `.env.example` | 环境变量示例（复制成 .env.local） |
| admin-dashboard/src/services/ | `inviteMock.ts`（新）+ `api.ts`（改 inviteApi 块）+ `cloud/cloudbase.ts`（新） | invite API 实现：mock 版 + 环境开关 + CloudBase 真实版 |
| admin-dashboard/src/pages/InviteCodeManagement/ | `index.tsx`（新）+ `index.css`（新） | 邀请码管理主页面（统计卡 + 工具栏 + 列表 + 生成 / 回收 Modal） |
| admin-dashboard/src/components/Layout/ | `index.tsx`（改） | 左侧菜单加「邀请码管理」入口 + 修复点击不跳转 bug |
| admin-dashboard/src/ | `App.tsx`（改） | 加入 invite-codes 路由 + 预览模式默认 isLoggedIn=true（接真实鉴权时改回 false） |
| admin-dashboard/src/pages/Login/ | `index.tsx`（改） | 空用户名/密码校验，避免直接空值进系统 |

### Git 提交建议（按用户工程习惯：功能分支 + 提交隔离）

```
# 0. 切独立功能分支
git checkout -b feature/invite-code-admin-dashboard

# 1. 规格文档 + 上线 Checklist（文档类独立提交）
git add docs/02-架构设计/invite-code-admin-dashboard-spec.md docs/04-开发指南/invite-code-beta-launch-checklist-2026-08-15.md
git commit -m "docs(spec): 邀请码管理页规格 + 2026-08-15 上线 Checklist"

# 2. 后端参数配置（8/15 首发 20 名额、门禁宽限、防爆破参数）
git add backend/cloudfunctions/invite/config.js
git commit -m "config(backend): invite云函数首发参数 20名额 GRACE_BEFORE=2026-08-15 防爆破5/30min"

# 3. 模拟层 + API 接入层（inviteMock + 环境开关 + CloudBase SDK，零页面改动）
git add admin-dashboard/package.json admin-dashboard/package-lock.json
git add admin-dashboard/.env.example
git add admin-dashboard/src/services/inviteMock.ts admin-dashboard/src/services/api.ts admin-dashboard/src/services/cloud/cloudbase.ts
git commit -m "feat(admin-api): invite模拟层+真实CloudBase实现 VITE_USE_INVITE_MOCK 开关 自动拆20→10+10"

# 4. 页面 + 路由 + 菜单 + 样式（UI 类独立提交，Review 只看渲染交互）
git add admin-dashboard/src/pages/InviteCodeManagement/ admin-dashboard/src/components/Layout/index.tsx admin-dashboard/src/App.tsx admin-dashboard/src/pages/Login/index.tsx
git commit -m "feat(admin-ui): 邀请码管理页(统计/列表/生成/回收)+菜单路由+登录预览修复"
```
