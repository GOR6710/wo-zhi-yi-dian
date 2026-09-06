# V1.8 企业端网页 · 消息中心 + 待审批列表 — 完成概览

## 做了什么

**后端（enterprise 云函数，已部署 2 次）**
- 新增 7 个 action：
  - 消息：`listMessages`（分类/未读筛选，返回 unreadCount）、`unreadMessageCount`、`markMessageRead`、`markAllMessagesRead`
  - 审批：`listOrgRequests`、`reviewOrgJoin`、`reviewAdminRequest`（后三个通过 `cloud.callFunction` 代理到 auth 云函数，复用 V1.7 的清退逻辑，不复制高危代码）
- 消息时间后端统一按 CST 格式化；代理返回把提示语合并进 data。

**前端（enterprise-web，已部署上线）**
- 新页面：
  - `src/pages/Messages/Messages.tsx` — 消息中心：全部/待处理审批/认证通知/系统通知分类 + 仅看未读 + 单条/全部已读 + 分页；审批类消息带「去审批」跳转，认证类提示回小程序处理
  - `src/pages/MemberApproval/MemberApproval.tsx` — 成员审批：加入申请/管理员申请两个 Tab；通过需确认；拒绝必填理由并明示「不可逆清退」范围；批准管理员后展示自动开通的后台账号与初始密码
- 路由 `/messages`、`/members`；侧边栏新增「成员审批」「消息中心」
- 顺带修复三处旧问题：侧边栏 `badge: 3` 硬编码 → 真实角标；Header「王经理」硬编码 → 会话真实资料；未登录时全局会话请求导致登录页误报「登录已失效」

## 验证

- `tsc + vite build` 通过；CloudBase MCP 直打后端接口正常
- Playwright（生产构建 + Edge）端到端冒烟：登录 → 加入申请「通过」列表 1→0、角标递减 → 管理员 Tab → 拒绝弹窗 → 消息三类筛选，零 console 错误
- 测试数据已全部清理还原（含 admin_477c20 密码哈希）

## 上线地址

https://cloud1-d9g1vi6iq988ea801-1448295420.tcloudbaseapp.com/enterprise/

## 后续建议

- 用真实管理员账号在浏览器里过一遍两个新页面（用另一台设备在小程序端提交一条加入申请即可联调）
- 部门主管（非创始人/管理员）进入成员审批页会看到权限提示，属预期行为
- 设计文档：`docs/V1.8-企业端消息与成员审批-设计方案.md`
