/**
 * main.tsx — 开发者端应用入口文件
 *
 * 功能概述：
 *   1. 全局引入设计变量 CSS（design-tokens.css）和入口页样式（index.css）
 *   2. 引入根组件 App.tsx
 *   3. 使用 React 19 的 createRoot API 将 React 组件树挂载到 DOM 节点 #root
 *   4. 用 StrictMode 严格模式包裹，开发期启用额外的安全检查（重复渲染检测、废弃 API 告警等）
 *
 * 执行时机：
 *   Vite 以 index.html 为入口，内部 <script type="module" src="/src/main.tsx"> 触发本文件执行。
 */

import { StrictMode } from 'react'; // 导入 React 严格模式：开发期启用双重检查（副作用函数双执行、废弃 API 警告），不影响生产构建
import { createRoot } from 'react-dom/client'; // 导入 React 19 的根渲染器 API（替代旧版 ReactDOM.render）
import './styles/design-tokens.css'; // 全局设计 tokens（颜色/字号/间距/阴影等 CSS 变量），必须在业务样式之前加载，确保后续样式可直接消费变量
import './index.css'; // 入口级基础样式：html/body 重置、#root 容器高度等
import App from './App.tsx'; // 导入应用根组件，包含完整路由配置 + AntD 主题配置

/**
 * createRoot：创建 React 根容器实例
 *
 * 参数：document.getElementById('root') — 获取 index.html 中 id="root" 的 div 元素，
 *       作为 React 组件树的挂载宿主节点（所有渲染结果会被注入到该容器内部）。
 *
 * 返回值：Root 实例，具备 render/unmount 等方法。
 */
createRoot(document.getElementById('root')!).render(
  // StrictMode：严格模式包裹器，在开发环境中会做以下检查：
  //   1) 对可写状态的意外修改（mutations）做双渲染检测
  //   2) 对 useEffect 等副作用做双调用，排查未清理的副作用
  //   3) 对已废弃的 API 用法给出告警
  // 生产构建会被完全 tree-shake，不增加任何体积与性能开销。
  <StrictMode>
    {/* 挂载应用根组件 App，内部包含完整的 AntD 配置 + HashRouter + 全部业务路由 */}
    <App />
  </StrictMode>,
);
