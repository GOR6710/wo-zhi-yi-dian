import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // ============================================================
  // 静态托管基础路径：部署到 CloudBase 临时域名 /admin-beta/ 子路径下
  // ============================================================
  // 说明：
  //   - 你的临时域名现有 /developer 放 developer-web，不能覆盖
  //   - /admin-beta 放本次新做的邀请码管理后台（Mock 假数据，用完可直接删文件夹）
  //   - base 必须前后都带斜杠，否则 Vite 生成的 assets 相对路径会找不到
  //   - 以后如果改部署路径（如放独立域名根目录），把 base 改成 '/' 即可
  base: '/admin-beta/',
  plugins: [react()],
  server: {
    port: 3001,
    host: '0.0.0.0'
  }
})
