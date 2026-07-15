# 在线 IDE 部署指南

> 所有方案都支持直接上传 `src/index.html` 单文件即可。

## 🌐 CodeSandbox（推荐 · 最简单）

1. 访问 [codesandbox.io](https://codesandbox.io)
2. 点击 **Import** → **Upload** → 上传整个 `我值一点-V10-开发包` 文件夹
3. 自动识别为 Static Site，URL 形如 `https://xxxxx.csb.app`

## ⚡ StackBlitz（最快 · 1 秒启动）

1. 访问 [stackblitz.com](https://stackblitz.com)
2. **New Project** → **Static Site**
3. 把 `src/index.html` 内容粘贴到编辑器
4. URL 形如 `https://stackblitz.com/edit/xxx`

## 🖊️ CodePen（适合 Demo 演示）

1. 访问 [codepen.io](https://codepen.io) → **Pen Editor**
2. HTML 框粘贴 `src/index.html` 完整内容
3. 保存为 Public Pen
4. URL 形如 `https://codepen.io/你的用户名/pen/xxx`

## 💻 VS Code Web（云端 IDE）

1. 访问 [vscode.dev](https://vscode.dev)
2. **Open Folder** → 上传整个开发包
3. 编辑 `src/index.html` → 实时预览
4. 可直接连接 GitHub 仓库

## 🔥 Codeium / Cursor（AI 辅助开发）

- **Cursor**：[cursor.com](https://cursor.com) - 基于 VS Code 的 AI IDE
  - 直接打开 `src/index.html`，用 AI 对话修改
- **Codeium**：[codeium.com](https://codeium.com) - 免费 AI 补全

## 🇨🇳 国产在线 IDE

- **腾讯云 Cloud Studio**：[cloudstudio.net](https://cloudstudio.net) - 国内访问快
- **阿里云 DevStudio**：[ide.aliyun.com](https://ide.aliyun.com) - 阿里云生态
- **华为云 CloudIDE**：[devcloud.huaweicloud.com](https://devcloud.huaweicloud.com) - 华为云

---

## 📱 移动端预览

部署后将 URL 在手机浏览器打开即可。如需本地预览：

1. **同 WiFi 局域网**：电脑起 server（`python -m http.server 8080`），手机访问 `http://电脑IP:8080`
2. **二维码扫码**：用在线工具生成 URL 二维码
3. **ngrok 内网穿透**：`ngrok http 8080` 获取公网 URL
