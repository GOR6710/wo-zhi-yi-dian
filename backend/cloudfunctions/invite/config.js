/**
 * invite 云函数配置 - V1.1.0 内测邀请码机制
 *
 * 所有可调参数集中在此，改规则不用动业务代码。
 */
module.exports = {
  // ============ 总闸门 ============
  // false = 关闭邀请码门禁（所有人可直接进入，等同 1.0 行为）
  // 内测期设 true，公测/正式上线时改 false 并重新部署即可全量放行
  GATE_ENABLED: true,

  // ============ 名额控制 ============
  // 内测总名额（有效邀请码可容纳的总人数上限，超出则拒绝再生成）
  BETA_TOTAL_QUOTA: 10,
  // 单次批量生成上限（防误操作生成上千个）
  MAX_BATCH_SIZE: 10,
  // 单个邀请码默认可使用次数（1 = 一码一人）
  DEFAULT_MAX_USES: 1,

  // ============ 兼容老用户 ============
  // 该时间戳之前创建的用户视为「1.0 存量用户」，自动放行不需要邀请码。
  // 设为 null 表示不做宽限（所有人都要邀请码）。
  // 部署前请改成实际上线时间，避免把已有内测用户挡在门外。
  GRACE_BEFORE: '2026-08-09T00:00:00.000Z',

  // 白名单 openid（团队成员 / 演示账号，永远放行）
  WHITELIST_OPENIDS: [],

  // ============ 邀请码规则 ============
  CODE_LENGTH: 6,
  // 去掉易混淆字符 0/O/1/I/L，避免用户手输出错
  CODE_ALPHABET: '23456789ABCDEFGHJKMNPQRSTUVWXYZ',
  // 邀请码默认有效期（天）；null = 永不过期
  DEFAULT_EXPIRE_DAYS: 90,

  // ============ 防爆破 ============
  // 单用户校验失败次数上限（超出后锁定 LOCK_MINUTES 分钟）
  MAX_FAIL_ATTEMPTS: 5,
  LOCK_MINUTES: 30,

  // ============ 管理端权限 ============
  // 可执行 generate / list / disable / revoke 的角色
  ADMIN_ROLES: ['admin', 'leader'],
  // 超级管理员 openid（不受组织限制，可管理全部邀请码）
  SUPER_ADMIN_OPENIDS: []
}
