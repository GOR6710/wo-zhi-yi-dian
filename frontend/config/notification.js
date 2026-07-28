// frontend/config/notification.js
// 订阅消息模板 ID 配置
// V0.1.0 已填入微信后台申请的模板 ID（2026-07-27）
//
// ⚠️ 两处都需要保持同步：
//   ① 此文件（前端 wx.requestSubscribeMessage 用）
//   ② notification 云函数环境变量（后端发送用，由 MCP 写入）
//
// 共用说明：
//   CLAIMED / SUBMITTED 共用「日程任务提醒」模板（字段结构相同）
//   CHECKIN_SUBMITTED / CHECKIN_REMINDER 共用「打卡提醒」模板
//   REJECTED / CHECKIN_REJECTED 待申请「审核不通过」模板（暂缺）

module.exports = {
  // ── 日程任务提醒（共用模板）──
  // 任务被认领 + 任务被提交 共用此 ID
  // 字段：thing1=任务名称, name2=完成人, time3=完成时间, thing4=完成日期
  TEMPLATE_CLAIMED: 'z-APWEayNC4q-j3KL1l3Kv4q_r910IBuV8XT1glMfE8',
  TEMPLATE_SUBMITTED: 'z-APWEayNC4q-j3KL1l3Kv4q_r910IBuV8XT1glMfE8', // 同上

  // ── 驳回类（共用「审核结果通知」模板）──
  // 字段：thing2=店名(任务名), thing3=申请人(被驳回人), phrase4=审批结果, time5=审核时间, thing9=审核意见(驳回原因)
  TEMPLATE_REJECTED: 'FwYB3MYm0u1g0t-P-4ynf4KRNK6QALSLMTsm47Ks2DU',
  TEMPLATE_CHECKIN_REJECTED: 'FwYB3MYm0u1g0t-P-4ynf4KRNK6QALSLMTsm47Ks2DU', // 同上

  // ── 截止/进度提醒 ──
  // 字段：thing4=处理任务, time1=时间, phrase5=当前状态, time6=完成时间
  TEMPLATE_DEADLINE: 'epTPL7KR6JAdPZcZf1bo59sAcwCJr88-MwDAB8NTFCI',

  // ── 打卡提醒（共用模板）──
  // 打卡提交 + 打卡提醒 共用此 ID
  // 字段：thing9=打卡名称, thing11=打卡人, time7=打卡时间, thing14=打卡地点, thing5=完成进度
  TEMPLATE_CHECKIN_SUBMITTED: 'SU8WBISdDtJlNGkexbw2ysdewU3R9uAgMy5K-Wkf0Pc',
  TEMPLATE_CHECKIN_REMINDER: 'SU8WBISdDtJlNGkexbw2ysdewU3R9uAgMy5K-Wkf0Pc', // 同上

  // ── 成就认证 ──
  // 字段：thing1=活动名称(成就名), time3=时间, thing2=活动奖励
  TEMPLATE_ACHIEVEMENT: 'Qc0-9gL9y4nSRcFo017jx7oNOm4NoiLt45x5V8YHvv8',

  // ── 以下为历史兼容（当前未使用）──
  TEMPLATE_CERTIFIED: '',
  TEMPLATE_CHECKIN_APPROVED: ''
}
