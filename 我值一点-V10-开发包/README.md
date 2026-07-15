# 我值一点 V10 · 开发包

> **项目**：我值一点·成长值 V1 Demo
> **版本**：V10（含企业端大后台）
> **打包日期**：2026-07-14
> **主文件**：`src/index.html` (145,588B)
> **打开方式**：双击 `我值一点-V10.html` 即可在浏览器中查看

---

## 🚀 30 秒上手

### Windows / macOS / Linux
```bash
# 直接双击打开
我值一点-V10.html

# 或拖入浏览器
# Chrome / Edge / Firefox / Safari 任意浏览器均可
```

### 在 IDE 中开发
```bash
# VS Code
code src/index.html

# WebStorm / IntelliJ
# 直接 File → Open → src/index.html
```

### 本地起服务（推荐用于联调）
```bash
# 方式 1：Python
python -m http.server 8080
# 访问 http://localhost:8080/src/

# 方式 2：Node.js (需先 npm i -g http-server)
http-server -p 8080
# 访问 http://localhost:8080/src/

# 方式 3：VS Code Live Server 插件
# 右键 src/index.html → Open with Live Server
```

---

## 📂 目录结构

```
我值一点-V10-开发包/
├── 我值一点-V10.html              ← ⭐ 一键入口（双击即可）
├── README.md                      ← 本文件
├── package.json                   ← 项目元信息
├── tech-stack.md                  ← 技术栈说明
│
├── src/                           ← 源代码
│   └── index.html                 ← 主文件（145KB）
│
├── docs/                          ← 项目文档
│   ├── 产品方案-v6.md             ← 完整产品方案 v6
│   ├── 需求分析-v3m.md            ← v3m 需求分析
│   └── 功能清单-V10.md            ← V10 功能清单（本版）
│
├── screenshots/                   ← 7 张关键截图
│   ├── 01_员工端默认.png
│   ├── 02_企业端-数据总览.png
│   ├── 03_企业端-任务管理.png
│   ├── 04_企业端-审批中心.png
│   ├── 05_企业端-排行榜.png
│   ├── 06_审批通过后.png
│   └── 07_切回员工端.png
│
├── scripts/                       ← 自动化测试脚本（可选）
│   └── verify_v10.js              ← Puppeteer 验证脚本
│
└── config/                        ← 平台配置
    ├── vercel.json                ← Vercel 部署
    ├── netlify.toml               ← Netlify 部署
    └── github-pages.md            ← GitHub Pages 部署说明
```

---

## ✨ V10 核心功能

### 员工端（手机模拟器）
- 📋 **任务市场** — 8 个分类 pill 横滑 carousel + 6 张任务卡 + 发布任务 Modal（11 段完整重做）
- 📈 **成长中心** — 紫色渐变 header + 5 维雷达图 + 今日学习任务 + 笔记 + 勋章
- 📅 **签到** — 橙色 hero + 7 天圆环打卡 + 累计签到
- 🏆 **成就** — 6 颗果实成长树 + 6 勋章网格 + 实体奖牌兑换 + 详情 Modal

### 企业端（Web Dashboard）
- 📊 **数据总览** — 4 个 KPI 卡（任务完成数/打卡伙伴/奖金池/日活率）+ 双图表
- 📋 **任务管理** — 4 张任务进度卡
- ✅ **审批中心** — 3 个待审批任务 + 通过/驳回交互
- 🏆 **排行榜** — 3 名领奖台（金/银/铜）+ 5 行排行

---

## 🛠️ 技术栈

- **HTML5** + **CSS3**（Flexbox/Grid）+ **原生 JavaScript**（ES6+）
- **零依赖**（无 React/Vue/jQuery）
- **单文件部署**（所有资源内嵌）
- **响应式**（mobile 优先 + 桌面 Dashboard）
- **SVG**（成就树、图表、装饰）

详细技术栈见 [`tech-stack.md`](./tech-stack.md)

---

## 🌐 跨平台开发指南

### 1. 部署到 Vercel
```bash
npm i -g vercel
vercel --prod
```
或拖入 [vercel.com](https://vercel.com) 直接部署。

### 2. 部署到 Netlify
拖入 [netlify.com/drop](https://app.netlify.com/drop) 即可。

### 3. 部署到 GitHub Pages
```bash
git init
git add .
git commit -m "V10 release"
git remote add origin https://github.com/你的用户名/我值一点.git
git push -u origin main
# Settings → Pages → Source: main branch
```

### 4. 在线 IDE 开发
- **CodeSandbox**：[codesandbox.io](https://codesandbox.io) → Import → Upload `src/index.html`
- **StackBlitz**：[stackblitz.com](https://stackblitz.com) → New → Static Site
- **CodePen**：[codepen.io](https://codepen.io) → Pen Editor → 粘贴 `src/index.html` 内容
- **VS Code Web**：[vscode.dev](https://vscode.dev) → Open Folder → 上传整个开发包

### 5. 移动端预览
- 部署后将 URL 在手机浏览器打开
- 或用本地 IP：手机和电脑同 WiFi 下访问 `http://192.168.x.x:8080`

---

## 🧪 自动化测试

```bash
cd scripts
npm i puppeteer-core
node verify_v10.js
```

输出 7 张验证截图 + DOM 验证 + 零 pageErr 报告。

---

## 🔧 常见问题

**Q: 双击 HTML 后样式错乱？**
A: 用本地服务器打开（见上方"本地起服务"），不要用 file:// 协议。

**Q: 移动端字体模糊？**
A: 部署到线上后用手机浏览器访问即可获得高清显示。

**Q: 如何修改 KPI 数据？**
A: 在 `src/index.html` 搜索 `kpi-value` 即可定位 4 个 KPI 卡。

**Q: 如何添加新任务？**
A: 搜索 `task-mgr-card` 复制整个 `<div class="task-mgr-card">...</div>` 块即可。

**Q: SHA256 校验码？**
```
A: 我值一点-V10.html 的 SHA256 校验码见 package.json
```

---

## 📞 联系 / 反馈

- 项目：杰夫 / 知识付费产品策划
- V1 Demo 设计基线：2026-07-14
- 后续迭代 V11+ 计划：见 docs/功能清单-V10.md

---

**最后更新**：2026-07-14 22:29 GMT+8
