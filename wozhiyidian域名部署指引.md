# wozhiyidian.com 域名部署指引（企业端 / 开发者端）

> 状态：部署包已上线（临时域名可用），自定义域名因 **ICP 备案** 待办而暂缓。

## ✅ 已完成（AI 已执行）
- `enterprise-web`、`developer-web` 已重新构建（vite `base` 分别为 `/enterprise/`、`/developer/`，均用 HashRouter，子路径刷新不 404）。
- 已上传到 CloudBase 静态托管（MCP `manageHosting` action=upload，各 12 文件，0 失败）：
  - 企业端：https://cloud1-d9g1vi6iq988ea801-1448295420.tcloudbaseapp.com/enterprise/
  - 开发者端：https://cloud1-d9g1vi6iq988ea801-1448295420.tcloudbaseapp.com/developer/
- curl 验证：两者均返回 **HTTP 200**，资源前缀正确（`/enterprise/assets/`、`/developer/assets/`），确认不是旧包。

## ⚠️ 关键阻塞：自定义域名必须先 ICP 备案
CloudBase 大陆节点（ap-shanghai）绑定自定义域名**强制要求域名已完成 ICP 备案**（监管要求，非技术可选）。
- 你刚买的 `wozhiyidian.com` 尚未备案 → 现在无法在控制台绑定自定义域名。
- 个人版套餐支持 **1 个**自定义域名（够用，不要浪费在子域名上）。
- 备案前置链路：域名**实名认证** → **ICP 备案**（腾讯云控制台「备案」 https://console.cloud.tencent.com/beian ，管局审核通常 1–20 个工作日）。
- 备案完成前，上面两个 `*.tcloudbaseapp.com` 临时地址可正常使用，不影响内测。

## 📝 ICP 备案填写坑（已实测，2026-08-11）
腾讯云备案系统的「云资源」下拉 **只显示 CVM / 轻量应用服务器 / 备案授权码**，**不显示 CloudBase 云开发环境**。解决办法：

1. **云资源必须借一台轻量应用服务器（备案通行证）**
   - 备案系统无法用 CloudBase 环境作为接入资源，需先买一台最便宜的「轻量应用服务器」挂名。
   - 配置：地域选**上海**（与 CloudBase 同区）、最低配（1核1G/2G）、最小带宽、按月付，约 30–60 元/月。
   - 备案通过后该服务器可停续费，实际业务仍跑在 CloudBase 上，合规。
2. **备案区域（归属管局）由服务器地域决定，不是自选的**
   - 服务器买在上海 → 走**上海管局**审核（自动，改不了）。
   - 主体通信地址填**公司真实注册地**（如实填，可与上海不同省）。公司（单位）备案主体跨省合法，管局看营业执照真实性 + 服务器接入地。
   - 个人备案则有省份限制（部分管局要求身份证归属地与服务器同省），但本项目的公司主体不受此限。
3. **应用服务类型选「网站/域名」，域名填 `www.wozhiyidian.com`**（主域名 `wozhiyidian.com` 备案通过后自动覆盖，不用重复备）。

## 📋 备案完成后的绑定步骤
1. 云开发控制台 → 环境 `cloud1` → 左侧「静态网站托管」→「自定义域名」→ 添加域名 `wozhiyidian.com`
2. 证书：选「**申请免费证书**」（TrustAsia DV，自动签发，**无需购买**）
3. 提交后等 3–5 分钟关联，复制控制台给出的 **CNAME 目标值**（形如 `xxxx.tcloudbaseapp.com`）
4. DNSPod 添加解析（域名在腾讯云购买，DNS 由 DNSPod 管理）：
   - 主机记录 `@` → 类型 `CNAME` → 记录值 `<上面的 CNAME 目标值>`
   - 主机记录 `www` → 类型 `CNAME` → 记录值 `<同一个 CNAME 目标值>`（可选，建议加）
5. 回 CloudBase 控制台查看域名状态变「已激活」
6. **安全域名白名单**（Web SDK 调用云函数必需）：在控制台把 `wozhiyidian.com`、`www.wozhiyidian.com` 加入环境「安全域名」。
   - ⚠️ MCP 的 `envDomainManagement` 在个人版被限制（报错「当前套餐无法执行此操作」），**必须走控制台加**，不能用 API。
7. 等 DNS 生效（几分钟到几小时），浏览器**强制刷新**（Ctrl+F5）访问：
   - https://wozhiyidian.com/enterprise/
   - https://wozhiyidian.com/developer/

## 🔎 验证清单
- [ ] 企业端 / 开发者端页面正常加载
- [ ] 登录、调用云函数无 CORS / `EXCEED_AUTHORITY` 报错（否则查第 6 步安全域名 + 匿名登录开关）
- [ ] 深层路由刷新不 404（HashRouter 已保证）

## 备注
- 根路径 `wozhiyidian.com/` 当前无 `index.html`（只有 `/enterprise`、`/developer` 两个子路径应用），访问根会 404，属预期。后续可补一个 landing 页。
- 托管默认 `Cache-Control: max-age=120`，任何升级后用户需强制刷新。
- 若 apex（@）CNAME 在 DNSPod 报「根域名不支持 CNAME」，改用其「CNAME 加速」或仅绑定 `www` 并做 apex→www 重定向。
