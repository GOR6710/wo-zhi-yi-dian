import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // 部署到静态托管的子路径 /developer/ 下（与 /enterprise/ 平级，不覆盖根路径项目）
  base: process.env.NODE_ENV === 'production' ? '/developer/' : '/',
  plugins: [react()],
  server: {
    port: 3100,
    host: '0.0.0.0',
    open: false,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'esbuild',
    target: 'es2018',
    cssCodeSplit: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // 按第三方库拆分 chunk，提升浏览器缓存命中率、降低单文件体积
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('echarts') || id.includes('zrender')) return 'echarts';
            if (id.includes('@cloudbase')) return 'cloudbase';
            if (id.includes('antd') || id.includes('@ant-design')) return 'antd';
            if (
              id.includes('react') ||
              id.includes('react-dom') ||
              id.includes('react-router') ||
              id.includes('scheduler')
            ) {
              return 'react-vendor';
            }
            if (id.includes('styled-components') || id.includes('@emotion')) return 'styles';
          }
          return undefined;
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
});
