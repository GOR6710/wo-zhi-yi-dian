# 编辑任务保存无效 / 表单不回填 — 修复概览

## 问题定位
「编辑任务」有两个独立缺陷，叠加导致「改了没用」：

| 现象 | 根因 |
|------|------|
| 点进编辑很多项要重选（尤其是任务类型、打卡配置） | 前端 `loadTask()` 只回填了部分字段，**漏了 `taskType` 和 `checkinConfig`**，打卡任务编辑时回退成默认「结果认证」+ 默认打卡配置 |
| 改「任务分类」basic→project 保存后不变；其它修改也大多无效 | ① 前端编辑保存分支 `handleSubmit` 的 edit 模式**根本没提交 `category`/`taskType`/`checkinConfig`/`difficulty`**；② 后端 `updateTask` 也**从未处理 `category` 字段**（同文件 `resubmitTask` 会处理，但 updateTask 不会）→ 分类被静默丢弃 |

## 改动清单

### 1. 后端 `backend/cloudfunctions/tasks/index.js`（已部署到 cloud1 ✅）
`updateTask` 扩展可编辑字段，与发布表单对齐（保留 `status === open` 守卫，未认领才可改）：
- 新增处理：`category`、`task_type`、`checkin_config`(深度合并)、`difficulty`、`reward_exp`(经 sanitize)、以及 `reward_amount/reward_points/bounty_bonus_percent/milestones`。

### 2. 前端 `frontend/pkg-task/task-create/task-create.js`
- `loadTask()`：回填 `form.taskType`，并深度合并 `form.checkinConfig`（frequency/method/customFrequency/remindTime/requiredCheckins，均带兜底），编辑时不再回退默认。
- `handleSubmit()` edit 分支：补充提交 `category / taskType / checkinConfig / difficulty / rewardExp`；保存成功后置 `tasksDirty` + 失效 `tasks:*` 缓存 + 写 `globalData._taskEdited` 触发列表/详情刷新。

### 3. 前端 `frontend/pkg-task/task-detail/task-detail.js`
- `onShow()`：若 `globalData._taskEdited` 命中当前任务，自动 `loadTask()`，从编辑页返回即看到新分类/配置。

## 验证方式
1. 微信开发者工具**完全重启**并重新上传小程序（前端改动需重新上传；云函数已云端生效）。
2. 进入一个「开放认领(open)」状态的任务 → 详情页「编辑」→ 确认：任务类型、打卡配置、分类、难度均已正确回填。
3. 把分类从「基础」改为「项目」，保存 → Toast 显示「保存成功」→ 返回详情/任务列表，确认该任务已归入「项目」类。
4. 改难度/任务类型/打卡频率等，逐项验证均生效。

## 限制说明
- 编辑入口仅在任务处于 **open（未认领）** 状态时出现，与既有规则一致（后端、前端双重拦截）。已认领/进行中/待认证的任务仍不可编辑。
- 悬赏金、里程碑在编辑页不暴露（仅发布/重新提交时编辑），故本次未纳入编辑保存范围，保持原值。
