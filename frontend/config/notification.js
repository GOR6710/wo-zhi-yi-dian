// frontend/config/notification.js
// 订阅消息模板 ID 配置
// 请先在微信小程序后台申请订阅消息模板，然后将模板 ID 填入此处

module.exports = {
  // 任务被认领（接收人：发布者）
  TEMPLATE_CLAIMED: '',
  // 任务被提交（接收人：发布者）
  TEMPLATE_SUBMITTED: '',
  // 任务被驳回（接收人：认领者）
  TEMPLATE_REJECTED: '',
  // 任务认证通过（接收人：认领者）
  TEMPLATE_CERTIFIED: '',
  // 任务即将截止（接收人：发布者 + 认领者）
  TEMPLATE_DEADLINE: ''
}
