/**
 * vite.config.ts — Vite 构建与开发服务器配置（开发者端专用）
 *
 * 功能概述：
 *   1. base：部署到静态托管子路径 /developer/（生产环境），本地 dev 保持根路径 /
 *   2. server：本地开发服务器（端口 3100、允许外部网卡访问、不自动打开浏览器）
 *   3. build：输出目录、压缩器、target 版本、chunk 拆分策略（按第三方库分包）
 *   4. resolve.alias：设置 @ 为 /src 绝对路径别名，避免深层 ../../../ 相对路径
 *
 * 部署说明：
 *   生产构建后通过 `tcb hosting deploy dist developer -e <envId>` 部署到
 *   CloudBase 静态托管的 /developer/ 子路径，与 /enterprise/ 同域不同子路径，
 *   互不覆盖根路径项目（小程序个人端 landing page 等）。
 */

import { defineConfig } from 'vite'; // 导入 Vite 官方配置类型封装函数，启用 IDE 补全与类型推导
import react from '@vitejs/plugin-react'; // 导入 Vite 的 React 插件：支持 JSX/TSX 编译、Fast Refresh 热更新

// defineConfig：Vite 推荐的配置定义包装器，提供类型提示与文档补全
export default defineConfig({
  // ============================================================
  // base：静态资源基础路径（部署子路径）
  // 生产环境部署到 /developer/ 子路径，避免覆盖根路径其他项目；
  // 本地 dev 时使用 /，保证本地 localhost:3100 无需加前缀即可访问。
  // ============================================================
  base: process.env.NODE_ENV === 'production' ? '/developer/' : '/',

  // ============================================================
  // plugins：Vite 插件列表
  // @vitejs/plugin-react 负责：
  //   - 编译 JSX / TSX → 浏览器可执行 JS
  //   - 启用 React Fast Refresh（开发期保留组件局部状态的热更新）
  //   - 自动注入 React Runtime（React 19 新 JSX transform，无需手动 import React）
  // ============================================================
  plugins: [react()],

  // ============================================================
  // server：本地开发服务器配置（vite dev 命令生效）
  // ============================================================
  server: {
    port: 3100,       // 本地开发端口号 3100（个人端无、企业端用 3000、开发者端 3100 互不冲突）
    host: '0.0.0.0',  // 监听所有网卡，允许同局域网的其他设备（手机/平板）通过 IP 访问调试
    open: false,      // 启动服务器后不自动打开浏览器（开发者手动控制打开时机）
  },

  // ============================================================
  // build：生产构建配置（vite build 命令生效）
  // ============================================================
  build: {
    outDir: 'dist',                    // 构建产物输出目录 dist/（部署时以此目录为准）
    sourcemap: false,                  // 不生成 source map（减小产物体积、避免源码外泄；生产调试可临时开启）
    minify: 'esbuild',                 // 使用 esbuild 压缩（替代默认 terser，速度快 10~100 倍，体积略大但可接受）
    target: 'es2018',                  // 兼容目标：ES2018（主流现代浏览器全覆盖，兼顾体积与语法支持）
    // emptyOutDir:false —— 关掉「构建前清空 dist」。
    // 原因：WorkBuddy 的 genie-safe-delete 垫片会拦截 Node 的 rmSync 并把 dist/assets 移入回收站，
    // 在部分环境下抛 "Some operations were aborted"，导致 Vite 的 emptyOutDir 步骤中断、整次 build 失败、
    // 改动永远无法部署。关掉后靠带 hash 的文件名保证无脏文件（旧 hash 沦为无害孤儿，可手动清理）。
    emptyOutDir: false,
    cssCodeSplit: true,                // 启用 CSS 代码分割：每个 chunk 对应独立 CSS 文件，便于按需加载与缓存
    chunkSizeWarningLimit: 1200,       // 单 chunk 大小警告阈值 1200KB（antd + echarts 较大，适当放宽避免误报）

    // rollupOptions：直接传递给底层 Rollup 打包器的配置，这里手动配置分包策略
    rollupOptions: {
      output: {
        // manualChunks：按第三方库来源分包，提升缓存命中率、降低单个文件体积
        // 思路：把大型第三方库分别打包到独立 chunk，互不干扰，
        //      业务代码更新时只重新下载业务 chunk，第三方库 chunk 保持 304 缓存。
        manualChunks(id) {
          // 仅对 node_modules 下的模块做分包（业务代码不拆分，保持简单）
          if (id.includes('node_modules')) {
            // ECharts + zrender：图表库体积最大（≈800KB），单独分包
            if (id.includes('echarts') || id.includes('zrender')) return 'echarts';
            // CloudBase JS SDK：与企业端共用，独立分包便于跨项目缓存
            if (id.includes('@cloudbase')) return 'cloudbase';
            // AntD 全家桶（antd + @ant-design/icons）：UI 组件库，独立分包
            if (id.includes('antd') || id.includes('@ant-design')) return 'antd';
            // React 核心全家桶（react / react-dom / react-router / scheduler）：框架层，升级频率低
            if (
              id.includes('react') ||
              id.includes('react-dom') ||
              id.includes('react-router') ||
              id.includes('scheduler')
            ) {
              return 'react-vendor';
            }
            // styled-components 及其情感（emotion）底层依赖：样式运行时
            if (id.includes('styled-components') || id.includes('@emotion')) return 'styles';
          }
          // 其他业务代码或未匹配依赖：走默认打包逻辑（合入 index chunk）
          return undefined;
        },
      },
    },
  },

  // ============================================================
  // resolve：模块解析配置
  // ============================================================
  resolve: {
    // alias：路径别名，将 @ 映射到 /src，业务代码中可使用 `import x from '@/components/xxx'`
    // 避免深层嵌套目录时出现 '../../../utils/xxx' 这样难以维护的相对路径。
    alias: {
      '@': '/src', // @ 指向 src 根目录
    },
  },
});
