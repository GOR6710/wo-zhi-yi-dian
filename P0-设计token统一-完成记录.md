# P0 · 设计 token 统一 —— 完成记录

> 目标：把小程序前端（`frontend/`）的全局视觉对齐 HTML 原型（`我值一点-V1-latest-v32.html`）个人端。
> 执行日期：2026-08-29
> 状态：✅ 已完成（全局换肤 + 页面级硬编码色批量对齐）

## 一、改了什么

### 1. 全局变量（`app.wxss` 的 `page { --xxx }`）
以 HTML 原型 `:root` 为唯一基准，统一了颜色 / 渐变 / 阴影三套 token：

| Token | 改前 | 改后（原型值） | 说明 |
|---|---|---|---|
| `--color-bg` | `#F6F4FC` 浅紫 | `#f5f5f7` 中性灰 | **最显眼**：整体底色去紫 |
| `--color-primary`（紫） | `#6D4AFF` | `#7c3aed` | 更纯的紫 |
| `--color-primary-light` | `#F1ECFF` | `#EDE9FE` | 紫浅 |
| `--color-primary-dark` | `#5A36E0` | `#5b21b6` | 紫深 |
| `--color-accent`（橙） | `#F97316` | `#ff6b35` | 更暖更红的橙 |
| `--color-accent-light` | `#FB923C` | `#ff8c5a` | 橙亮 |
| `--color-accent-red` | `#FF4757` | `#EF4444` | 红 |
| `--color-accent-bg` | `#FFF7ED` | `#FFF4E6` | 橙底 |
| `--gradient-primary` | `#F97316→#FB923C` | `#ff6b35→#ff8c5a` | 橙渐变 |
| `--gradient-secondary` | `#7A57FF→#6D4AFF` | `#7c3aed→#a78bfa` | 紫渐变 |
| `--gradient-avatar` | 橙三停 | `#ff6b35→#ff8c5a` | 头像=橙（对齐原型） |
| `--gradient-fab` | 橙→红三停 | `#ff6b35→#ef4444` | FAB |
| `--color-text` | `#1E1A2E` 紫调 | `#1a1a1a` | 文字去紫 |
| `--color-text-secondary` | `#7E6FA0` | `#666666` | |
| `--color-text-placeholder` | `#9E8FBA` | `#999999` | |
| `--color-border` | `#D9D2EA` 紫边 | `#E5E5EA` 灰边 | |
| `--color-input-bg` | `#ECE8F6` 浅紫 | `#F2F2F5` 中性灰 | |
| `--color-login-gradient` | `#8E73FF→#6D4AFF→#4327C9` | `#a855f7→#7c3aed→#4c1d95` | 登录渐变换原型紫 |
| `--shadow-card` | `rgba(109,74,255,.06)` | `rgba(124,58,237,.12)` | **阴影加重** |
| `--shadow-tap` | `.18` | `.25` | |
| `--shadow-accent` | 红 `.45` | 橙 `rgba(255,107,53,.40)` | 强调阴影改橙 |

另同步修正了游客骨架 `--light` 的底色 / 遮罩渐变（`#F6F4FC`→`#f5f5f7`、`rgba(246,244,252)`→`rgba(245,245,247)`），确保游客态也跟中性灰底一致。

### 2. 页面级硬编码色批量对齐（49 个文件）
原型 `:root` 之外的页面 `.wxss` / `.json` 里仍散落大量旧品牌色（不继承 token 变量）。用受控映射脚本一次性对齐到上表同一组原型值，覆盖：
- 全部页面（`task-square` / `growth` / `achievements` / `profile` / `login` / `onboarding*` / `invite-gate`）
- 全部组件（`task-card` / `note-card` / `checkin-*` / `search` / `proof-submit` / `milestone-*` / `privacy-popup` / `float-xiaozhi` 等）
- 企业/开发者/值圈/成就/签到/PVP/商城各分包
- `app.json`（导航栏背景、tabBar 选中色、窗口背景已同步为 `#7c3aed` / `#f5f5f7`）

### 3. 单点对齐
`onboarding-welcome.js` 弹窗 `confirmColor: '#6D4AFF' → '#7c3aed'`。

## 二、刻意保留未改的（重要）
- **成就树 canvas 配色**（`pages/achievements/tree-skins.js`、`tree-scene.js` 的 `#7A57FF / #6D4AFF / #5A3DDB`）：这是「小值守护灵」IP 角色的定制美术设定，属于 **MP 已超越原型** 的板块，按方案保留 MP 版、不回退为原型紫。
- **成就树注释 / wxml 文案**里的颜色说明：纯注释，无影响。

## 三、未做（属后续阶段，非 P0）
- 圆角量纲（px↔rpx 观感差异）：原型卡 14px≈28rpx，MP 用 40rpx 更圆。本次未动，避免大范围回归；如要更"硬朗"的 14px 观感可单独立项。
- 功能缺口（P1–P5）：任务卡橙奖励框视觉、签到大圆绿按钮、🌟梦想规划图、值圈内联发布框、足迹时间线、引导逐屏文案——均不在 P0 范围内。

## 四、验证建议
- 微信开发者工具**完全重启**后预览（仅点"重新编译"会复用旧缓存）。
- 重点看：①整体底色是否变为中性灰 ②紫是否更纯、橙是否更暖 ③卡片阴影是否更明显 ④登录页渐变。
- 成就树 / 星愿树视觉应**保持不变**（IP 配色刻意保留）。

## 五、可逆性
全部为 CSS 变量 / 颜色字面量替换，无逻辑改动。如需回退：从 git 恢复 `frontend/app.wxss` 及被改的 49 个文件即可。
