# V0.0.3 开发进度 — Phase 0 + Phase 1 + Phase 2 完成

## 完成内容

### Phase 0: 基础代码变更
- `app.js` mockMode 切换为 false
- `init-database` 云函数新增 5 个集合定义
- `auth` 云函数 login/getStats 返回 level/exp/title/consecutiveDays

### Phase 1: 养成类游戏风格界面
**后端（新建 2 个云函数）：**
- `exp` — 等级/经验值/签到/热力图（7个action）
- `catalog` — 成就图鉴（list/getProgress/initSeed，含24个种子成就）

**后端（修改现有云函数）：**
- `achievements.certify` — 认证通过后加经验（星级×20）
- `tasks.claim` — 认领后发布者+5EXP
- `tasks.submit` — 提交后认领者+5EXP

**前端：**
- `services/api.js` — 新增 expApi + catalogApi
- `utils/mock-data.js` — 新增 handleExp/handleCatalog mock 支持
- `pages/profile/` — 完全重构为养成游戏风格（角色卡片+签到日历+战绩概览+功能入口）
- `pages/achievement-catalog/` — 新建成就图鉴页面（分类筛选+稀有度+收集进度）

### Phase 2: 活动热力图
- `pages/heatmap/` — 新建活动热力图页面（GitHub风格热力图+月度趋势柱状图+活动类型分布）

### 路由更新
- `app.json` 新增 2 个页面路由

## 文件变更清单（新建/修改）

| 文件 | 操作 |
|------|------|
| `frontend/app.js` | 修改（mockMode→false） |
| `frontend/app.json` | 修改（新增2路由） |
| `frontend/services/api.js` | 修改（新增expApi/catalogApi） |
| `frontend/utils/mock-data.js` | 修改（新增exp/catalog mock） |
| `frontend/pages/profile/profile.js` | 重写 |
| `frontend/pages/profile/profile.wxml` | 重写 |
| `frontend/pages/profile/profile.wxss` | 重写 |
| `frontend/pages/achievement-catalog/*` | 新建（4文件） |
| `frontend/pages/heatmap/*` | 新建（4文件） |
| `backend/cloudfunctions/init-database/index.js` | 修改 |
| `backend/cloudfunctions/auth/index.js` | 修改 |
| `backend/cloudfunctions/exp/*` | 新建（2文件） |
| `backend/cloudfunctions/catalog/*` | 新建（2文件） |
| `backend/cloudfunctions/achievements/index.js` | 修改 |
| `backend/cloudfunctions/tasks/index.js` | 修改 |

## 待后续处理
1. 部署 exp/catalog 云函数到微信云开发（CLI zip 模式）
2. 运行 catalog.initSeed 初始化成就种子数据
3. 真机测试全部新页面
4. Phase 3: PVP 对战模式开发
5. V0.0.2 收尾：订阅消息模板 ID 配置
