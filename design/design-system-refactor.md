# 前端设计系统改造总览

## 改造日期
2026-06-26

## 改造范围
P1-P4 共 4 个优先级，涉及 8 个文件

---

## P1: 设计 Token 系统补全 — `app.wxss`

### 新增 Token

| 类别 | Token | 说明 |
|------|-------|------|
| 间距 | `--space-1` ~ `--space-20` | 8rpx 基准，10 档可选 |
| 阴影 | `--shadow-card`, `--shadow-tap` | 替代所有硬编码 rgba 阴影 |
| 过渡 | `--transition-fast/normal/slow` | 0.15s / 0.2s / 0.3s |
| 圆角 | `--radius-sm/md/lg/xl` | 12/24/32/40rpx |
| 颜色 | `--color-white`, `--color-input-bg` | 替代硬编码 #FFFFFF / #F9FAFB |
| 颜色 | `--color-login-gradient-*` | 登录页渐变色 3 档 |

### 新增工具类
- `.gap-8` ~ `.gap-32` (5 档)
- `.mt-8` ~ `.mt-48` (5 档)
- `.mb-8` ~ `.mb-48` (5 档)

### 新增按钮变体
- `.btn-ghost` — 白底 + 边框，用于退出登录等次要操作
- 统一 `[disabled]` 状态覆盖所有 4 种按钮

---

## P2: 硬编码颜色收敛

### `login.wxss`
- `#4A6CF7` → `var(--color-login-gradient-start)`
- `#7C5CFC` → `var(--color-login-gradient-mid)`
- `#3451D1` → `var(--color-login-gradient-end)`
- `#FFFFFF` → `var(--color-white)`
- 移除 `backdrop-filter: blur(40rpx)` → 改用 `border: 2rpx solid rgba(255,255,255,0.3)`
- `transition: all 0.2s` → `transition: transform var(--transition-fast), border-color var(--transition-fast)`

### `task-create.wxss`
- `#F9FAFB` → `var(--color-input-bg)`
- `#FFFFFF` → `var(--color-white)`
- `transition: all 0.15s` → 具体属性

### `profile.wxml`
- `btn-danger` + `style="background:var(--color-bg-card)"` → `btn-ghost`（修复对比度 bug）

---

## P3: 重复样式统一到全局

### 提取到 `app.wxss` 的样式

| 样式 | 原位置 | 统一后 |
|------|--------|--------|
| `.stats-row` | profile.wxss + achievements.wxss | 全局，padding 统一 |
| `.stat-card` | profile.wxss + achievements.wxss | 全局，使用 shadow token |
| `.stat-value` | profile(48rpx) + achievements(56rpx) | 统一为 48rpx |
| `.stat-value--warning` | 仅 achievements 有 | 全局补齐 |
| `.stat-value--info` | 仅 profile 有 | 全局补齐 |
| `.loading-tip` | 3 个页面各自定义 | 全局统一 |

### 删除的重复代码
- `profile.wxss`: 删除 stats-row/stat-card/stat-value/stat-label/loading-tip 定义
- `achievements.wxss`: 删除全部 stats 和 loading-tip 定义（文件仅剩注释）
- `task-square.wxss`: 删除 loading-tip，action-card 改用 shadow token
- `task-detail.wxss`: 删除 loading-tip

---

## P4: 性能与体验优化

### 登录页小屏适配
- `justify-content: center` → `justify-content: flex-start` + `padding-top: 15vh`
- 解决键盘弹出时内容被遮挡的问题

### 性能敏感属性
- `backdrop-filter: blur(40rpx)` → 移除（真机性能开销大）
- 所有 `transition: all` → 指定具体属性（transform/background/border-color）
- 卡片阴影统一为 `var(--shadow-card)` token

---

## 涉及文件清单

| 文件 | 改动类型 |
|------|---------|
| `frontend/app.wxss` | 新增 token + 工具类 + 全局组件样式 |
| `frontend/pages/login/login.wxss` | 颜色 token 化 + 性能优化 + 适配修复 |
| `frontend/pages/profile/profile.wxss` | 删除重复样式 + token 化 |
| `frontend/pages/profile/profile.wxml` | btn-danger → btn-ghost |
| `frontend/pages/achievements/achievements.wxss` | 删除重复样式 |
| `frontend/pages/task-square/task-square.wxss` | 删除重复样式 + token 化 |
| `frontend/pages/task-detail/task-detail.wxss` | 删除重复样式 |
| `frontend/pages/task-create/task-create.wxss` | 颜色 token 化 + transition 优化 |
| `frontend/pages/task-submit/task-submit.wxss` | transition + radius token 化 |
