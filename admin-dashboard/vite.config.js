// ============================================================
// ⚠️ 重要：此文件（vite.config.js）是当前 Vite 实际加载的配置入口，
// 同目录下 vite.config.ts 只是带类型说明的参考文件，真实生效以 .js 为准。
// 如果改部署路径（如独立域名根目录 '/'），务必同时改 base 和 App.tsx 的 Router basename。
// ============================================================
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
    // 静态托管基础路径：部署到 CloudBase 临时域名 /admin-beta/ 子路径
    base: '/admin-beta/',
    plugins: [react()],
    server: {
        port: 3001,
        host: '0.0.0.0'
    }
});
