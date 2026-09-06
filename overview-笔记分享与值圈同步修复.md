# 笔记分享按钮 + 值圈同步修复

> 改动日期：2026-09-06
> 范围：前端小程序代码（无需改云函数）

## 一、成长页 / 值圈页 笔记「分享」按钮

**组件 `components/note-card`**
- `note-card.wxml`：互动栏在「评论」后新增「分享」操作（🔗 图标，蓝色）。关键点——它用的是 **`<button open-type="share">`**，而不是普通 view。
  > 微信小程序的硬性限制：**没有 `wx.shareAppMessage` 这种命令式 API**（那是小游戏专属）。能真正唤起「转发给朋友」面板的唯一方式就是 `<button open-type="share">` 或右上角菜单。最初用 `wx.showActionSheet + wx.shareAppMessage` 的方案在小程序里是坏的（只会弹 toast，打不开转发面板），已修正。
- `note-card.js`：`onShare` 回传完整 `note`（`{ id, note }`），供父页暂存。
- `note-card.wxss`：`.nc-action--share` 蓝色样式 + 重置 button 默认外观（去边框/背景/`::after`），使其与赞/评/编/删视觉一致。

**成长页 `pages/growth` & 值圈页 `pkg-achv/circle`**
- 两页 `note-card` 绑定 `bind:share="onNoteShare"`。
- `onNoteShare`：仅把当前笔记暂存到 `this._shareNote`（点击按钮时已触发，随后页面 `onShareAppMessage` 会读取它拉起转发面板）。
- `onShareAppMessage`（转发给好友）：卡片标题取笔记首 30 字 + 昵称，缩略图取首图，落地页 `/pkg-achv/circle/circle`。
- `onShareTimeline`（朋友圈）：返回同笔记标题 + 首图 + `noteId` 参数。
- 两页 `onLoad` 均调用 `wx.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] })`，开启右上角「···」里的「发送给朋友」与「分享到朋友圈」。

**两种分享路径（均已可用）**
- 🟦 **转发给微信好友**：直接点笔记卡片上的「分享」按钮 → 弹出转发面板。
- 🟪 **分享到朋友圈**：点小程序右上角「···」→「分享到朋友圈」（内容自动带当前笔记）。微信规定朋友圈只能从「···」触发，无法用按钮直接拉起。

## 二、修复「发布到值圈」的笔记未在值圈显示

**根因**：发布成功后只写了共享标记 `notesDirty`。发布页 `goBack()` 回到成长页，成长页 `onShow` 把 `notesDirty` 消费删除；之后再进值圈页，`onShow` 读 `notesDirty` 已空，且列表已有旧数据（`list.length !== 0`），于是不刷新 → 新发布的公开笔记看不到。

**修复**（三处）
1. `note-publish.js` 发布成功后：当 `visibility === 'org'` 时额外写独立标记 `circleDirty`（不再依赖被成长页消费的 `notesDirty`）。
2. `circle.js` `onShow`：改读独立 `circleDirty`，消费后删除；有标记或列表为空即强制 `loadCircle(true)`。
3. `circle.js` 内联发布框 `onComposerPublish` 发布成功后同样写 `circleDirty`。

> 验证要点：值圈动态流每次都走真实请求（`listCircle` 不经前端缓存），因此拿到 `circleDirty` 后刷新必能拉到最新公开笔记。私密笔记（`private`）不写 `circleDirty`，不会误刷值圈。

## 三、验证方式（需你操作）
前端改动需在**微信开发者工具重新编译**后预览/真机调试：
1. 成长页 → 写笔记 → 把「可见范围」拨到「发布到值圈」→ 发布。
2. 点底部中间「值圈」进入，确认新笔记出现在圈内流（修复后必现）。
3. 任意一条笔记点「分享」按钮 → 应直接弹出「转发给朋友」面板（标题/图已带该笔记）。
4. 点右上角「···」→「分享到朋友圈」，内容应带该笔记。
5. 历史已发布的公开笔记若仍不在值圈，进值圈后**下拉刷新**一次即可（修复保证的是此后发布自动同步）。

## 改动文件清单
- `components/note-card/note-card.wxml`（分享按钮 → button open-type=share）
- `components/note-card/note-card.js`（onShare 回传 note）
- `components/note-card/note-card.wxss`（button 样式重置）
- `pages/growth/growth.wxml`（绑定 share）
- `pages/growth/growth.js`（onNoteShare + onShareAppMessage + onShareTimeline + onLoad 开启分享菜单）
- `pkg-achv/circle/circle.wxml`（绑定 share）
- `pkg-achv/circle/circle.js`（同上 + 同步刷新 circleDirty）
- `pkg-achv/note-publish/note-publish.js`（写 circleDirty）
