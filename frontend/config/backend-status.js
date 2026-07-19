// config/backend-status.js - 后端云函数上线开关
// 后端云函数部署到云环境后，把对应开关置 true，页面自动从「本地降级数据」切换为真实接口。
// 注意：mock 模式（app.js mockMode=true）下忽略本开关，全部走 mock 数据。
module.exports = {
  report: true,    // report 云函数（成长报告，P1）已上线 2026-07-19
  medals: true,    // medals 云函数（勋章与实体奖牌，P2）已上线 2026-07-19
  shop: true,      // shop 云函数（成就点商城，P2）已上线 2026-07-19
  ai: false        // ai 云函数（AI 建议，P1；企业端 AI 已由 enterprise 云函数提供）
}
