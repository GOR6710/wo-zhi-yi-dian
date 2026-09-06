// 功能开关（开发者可随时关闭，无需改动其他文件）
// 改这一个布尔即可控制线上是否展示对应功能，集中管理便于快速隐藏/显示。
module.exports = {
  // 悬浮小值形象：默认隐藏（false）。上线版请保持 false。
  // 预览/验收时临时改成 true；正式发布前务必改回 false。
  // 组件与资源常驻，仅由本开关控制是否渲染。
  SHOW_FLOAT_XIAOZHI: false,

  // 登录页「重置为首次登录」调试按钮：默认关闭（false），内测发布版请保持 false。
  // true = 登录页显示此按钮（同时需要 app.globalData.debug.showLog 也为 true 才显示）。
  // 方便内测/调试阶段临时改成 true 以提供给开发者快速走新用户流程，正式发布前必须改回 false。
  // ⚠️ 当前状态：已开启（true）。发布正式版前务必改回 false。
  SHOW_RESET_LOGIN_BTN: true,
}
