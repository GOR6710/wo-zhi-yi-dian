# 悬浮小值 · 微信小程序组件

设计原型中的悬浮 AI 助手「小值」，对应的微信小程序可复用组件。

## 目录结构

```
miniprogram/
├── components/
│   └── float-xiaozhi/
│       ├── float-xiaozhi.js      # 组件逻辑（拖动、点击、打招呼）
│       ├── float-xiaozhi.json    # 组件声明
│       ├── float-xiaozhi.wxml    # 组件结构
│       └── float-xiaozhi.wxss    # 组件样式
└── images/
    ├── xiaozhi-float-side.jpg      # 待机状态（背面/侧面）
    └── xiaozhi-tripo-v2-render.webp # 打招呼状态（正面）
```

## 快速接入

1. 把整个 `miniprogram/` 目录复制到你的小程序项目根目录下（或合并到已有目录）。
2. 在你想显示小值的页面 JSON 中注册组件：

```json
{
  "usingComponents": {
    "float-xiaozhi": "/miniprogram/components/float-xiaozhi/float-xiaozhi"
  }
}
```

3. 在页面 WXML 的底部加入组件：

```xml
<float-xiaozhi />
```

4. 默认图片路径为 `/images/xiaozhi-float-side.jpg` 和 `/images/xiaozhi-tripo-v2-render.webp`，请确保图片存在。

## 使用示例（任务页）

```json
// pages/tasks/tasks.json
{
  "usingComponents": {
    "float-xiaozhi": "/miniprogram/components/float-xiaozhi/float-xiaozhi"
  }
}
```

```xml
<!-- pages/tasks/tasks.wxml -->
<view class="page">
  <!-- 页面原有内容 -->
  <view class="content">任务列表...</view>

  <!-- 悬浮小值 -->
  <float-xiaozhi
    defaultImage="/miniprogram/images/xiaozhi-float-side.jpg"
    greetingImage="/miniprogram/images/xiaozhi-tripo-v2-render.webp"
    greetingText="嗨，我是小值！"
    teaserText="AI小值功能即将上线"
    right="16"
    bottom="160"
  />
</view>
```

## 组件属性

| 属性 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `defaultImage` | String | `/images/xiaozhi-float-side.jpg` | 待机状态图片 |
| `greetingImage` | String | `/images/xiaozhi-tripo-v2-render.webp` | 打招呼状态图片 |
| `greetingText` | String | `嗨，我是小值！` | 云朵主文案 |
| `teaserText` | String | `AI小值功能即将上线` | 云朵副文案 |
| `right` | Number | `16` | 初始距右边缘距离（rpx） |
| `bottom` | Number | `160` | 初始距底部距离（rpx），留出 TabBar 高度 |

## 交互说明

- **待机**：小值位于右下角，持续上下浮动，右上角有呼吸红点。
- **拖动**：长按并拖动可改变位置，拖到边缘会自动限制在屏幕内。
- **点击/轻触**：点击未拖动时，小值移动到屏幕中央，切换为正面图片并挥手，同时弹出对话云朵。
- **关闭**：点击云朵上的 × 或点击背景遮罩，恢复待机状态并回到右下角。

## 适配建议

- `bottom` 默认值 `160rpx` 是为底部 TabBar 留出的空间。如果你的 TabBar 更高或更矮，可调整该值。
- 如果小程序使用了自定义导航栏，小值会显示在导航栏下方，无需额外处理。
