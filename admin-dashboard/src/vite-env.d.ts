/// <reference types="vite/client" />

// ==================== admin-dashboard 业务自定义环境变量类型声明 ====================
// 说明：所有 VITE_ 前缀的变量在 import.meta.env 中都可访问，
// 这里显式声明为 interface ImportMetaEnv 成员，让 TypeScript 能做类型检查、IDE 有智能提示。
// 用法：复制 .env.example → .env.local，按自己的 CloudBase 环境填。
interface ImportMetaEnv {
  /**
   * CloudBase 云环境 ID（必填，当 VITE_USE_INVITE_MOCK=false 时生效）。
   * 默认值：cloud1-d9g1vi6iq988ea801（与小程序/developer-web 共用的云环境）
   */
  readonly VITE_CLOUDBASE_ENV: string
  /**
   * 邀请码管理 API 是否走 mock（localStorage 持久化）。
   * - true / 未设置：走 inviteMock.ts，无需 CloudBase，适合本地预览/演示
   * - false：        走真实 CloudBase SDK 调用 invite 云函数，生产发布必须用 'false'
   * ⚠️ 注意：Vite 环境变量是字符串，这里必须显式写成字符串 'false' 才会关闭 mock。
   */
  readonly VITE_USE_INVITE_MOCK: string
}

// 让 import.meta.env 的类型使用我们扩展后的 ImportMetaEnv
interface ImportMeta {
  readonly env: ImportMetaEnv
}

// CSS 模块类型声明
declare module '*.css' {
  const content: { [className: string]: string }
  export default content
}

declare module '*.less' {
  const content: { [className: string]: string }
  export default content
}

declare module '*.scss' {
  const content: { [className: string]: string }
  export default content
}

// 图片文件类型声明
declare module '*.png' {
  const src: string
  export default src
}

declare module '*.jpg' {
  const src: string
  export default src
}

declare module '*.jpeg' {
  const src: string
  export default src
}

declare module '*.gif' {
  const src: string
  export default src
}

declare module '*.svg' {
  const src: string
  export default src
}
