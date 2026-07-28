# 页面切换性能优化总结

## 问题
微信 Tab 页切换时明显卡顿，每次切页都要等待 300-500ms 以上的白屏/转圈。

## 根因
1. **Mock 数据层固定延迟**：`utils/mock-data.js` 每个 API 调用都 `setTimeout(300-500ms)`，切页触发多个请求时延迟累加。
2. **onShow 全量刷新**：三个 Tab 页（task-square / achievements / profile）每次 `onShow` 都重新请求全部数据，缓存策略缺失。
3. **串行请求**：`profile.js` 中 leader 的 `pendingCount` 等待前两个请求完成后再发起，延长了总体时间。

## 改动

### 1. Mock 延迟可配置（utils/mock-data.js + app.js）
- 默认延迟从 300-500ms 降到 50-80ms。
- 通过 `app.globalData.mockDelay` 可动态覆盖；需要模拟弱网时直接改 `app.js` 里的数值即可。

### 2. 页面数据缓存（task-square.js / achievements.js / profile.js）
- 新增 `loadedAt` / `statsLoadedAt` 字段。
- `onShow` 30 秒内重复进入时，直接复用已有数据，不再发起请求。
- `onLoad` 首次进入或下拉刷新时强制刷新。

### 3. 并行请求优化（profile.js）
- `loadStats` 把 `achievementApi.listMine`、`pointApi.getBalance`、`taskApi.listPending` 一次性 `Promise.all` 并发。
- 去掉前两个请求完成后再等 pendingCount 的串行等待。

### 4. Skeleton 骨架屏组件（components/skeleton/）
- 新增通用骨架屏组件，支持 `text / card / avatar / stat / menu` 五种占位类型。
- 三个 Tab 页的 `loading-tip` 替换为骨架屏布局，切换时先显示页面结构占位，感官上比纯文字“加载中...”快很多。

## 预期效果
- 首次进入页面：~80ms 内完成数据请求（原本 ~500ms），加上骨架屏过渡，白屏时间大幅减少。
- 30 秒内重复切换 Tab：直接复用缓存，接近瞬时切换。
- 管理者角色个人中心：三个请求并发，等待时间从 ~1s 降到 ~80ms。

## 待跟进
- `achievements.wxml` 中的 `completionRate` 目前只有占位（`{{completionRate || 0}}%`），业务上需补充真实计算逻辑。
- 若后续切到正式云函数，建议保留 `mockDelay` 配置为 0，让真实网络决定延迟。
