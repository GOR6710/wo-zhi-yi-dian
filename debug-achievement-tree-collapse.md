# [OPEN] achievement-tree-collapse

## 现象
- 点击“收起成就树”后，原本成就树区域没有完全消失，页面中下部会残留一块深色矩形区域。
- 重新编译/刷新时，成就树会先出现一帧“白背景”再消失。
- 之前针对 tabBar 重叠做的修复未彻底解决问题。

## 期望
- 点击收起后，整个“成就树”卡片区域应完整折叠，不残留 canvas、遮罩、cover-view 或原生层内容。
- 重新编译、切页、收起时，不出现白屏闪烁，不出现最后消失的原生残影。

## 当前假设
1. `tree-section` 收起时，普通视图折叠了，但 `canvas` 或 `cover-view` 仍保留在原生层，未同步销毁。
2. `tree-canvas-mask` / `tab-bar-cover` 使用 `cover-view` 后，在收起态仍然存在，形成残留矩形。
3. `treeExpanded` 只控制卡片高度和透明度，没有控制 `canvas`/`cover-view` 是否真正挂载。
4. `TreeScene` 动画循环停止了，但原生画布节点没有被解除挂载，因此刷新时会先露出底层白色纹理。
5. 收起后仍有一次异步 `drawTree()` 或 attach 行为发生，把原生层重新绘制到了已折叠区域。

## 计划
1. 检查成就树 WXML 中 `canvas`、`cover-view`、统计卡的挂载条件。
2. 对 `toggleTree`、`drawTree`、`onHide`、`onUnload`、预览切换链路加最小化调试上报。
3. 启动调试日志服务，按“展开 → 收起 → 刷新/重编译”路径收集证据。
4. 根据证据决定是“挂载条件问题”“cover-view 残留问题”还是“异步绘制回流问题”。

## 证据
- 关键日志链路（pre-fix）：
  - `achievements.js:toggleTree:before`：点击收起前 `currentExpanded=true`、`hasScene=true`、`sceneReady=true`
  - `tree-scene.js:forceStop`：收起时确实调用了 `forceStop()`，且当时 `running=true`、`hasCanvas=true`、`hasCtx=true`
  - `achievements.js:toggleTree:after`：收起后数据层已切到 `treeExpanded=false`
- 结论：
  - “按钮没生效”假设被排除；
  - `forceStop()` 未缺席，说明不是单纯动画没停；
  - 真正问题更可能是：`tree-section` 仅通过 class 折叠，内部 `canvas/cover-view` 原生节点未真正卸载，所以视觉残留仍存在；
  - “重新编译时先白一下再消失”与原生节点延后销毁完全一致。

## 结论
- 根因初步确认：成就树当前是“样式折叠”，不是“节点卸载”。对于小程序原生组件（`canvas`、`cover-view`）来说，仅靠 `max-height/opacity/overflow` 不能保证跟随父容器立即消失，必须在收起态通过 `wx:if` 真正卸载节点。
