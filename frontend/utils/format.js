// utils/format.js - 日期和状态格式化工具

/**
 * 格式化日期为 YYYY-MM-DD
 */
const formatDate = (date) => {
  if (!date) return ''
  const d = new Date(date)
  if (isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * 格式化日期时间为 MM-DD HH:mm
 */
const formatDateTime = (date) => {
  if (!date) return ''
  const d = new Date(date)
  if (isNaN(d.getTime())) return ''
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const h = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${m}-${day} ${h}:${min}`
}

/**
 * 相对时间（几小时前、几天前）
 */
const timeAgo = (date) => {
  if (!date) return ''
  const d = new Date(date)
  if (isNaN(d.getTime())) return ''
  const diff = Date.now() - d.getTime()
  const minutes = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)

  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes}分钟前`
  if (hours < 24) return `${hours}小时前`
  if (days < 30) return `${days}天前`
  return formatDate(date)
}

/**
 * 任务状态映射
 */
const STATUS_MAP = {
  open: { label: '开放认领', tagClass: 'tag-open' },
  in_progress: { label: '进行中', tagClass: 'tag-progress' },
  pending: { label: '待认证', tagClass: 'tag-pending' },
  completed: { label: '已完成', tagClass: 'tag-completed' },
  cancelled: { label: '已取消', tagClass: '' }
}

const getStatusInfo = (status) => {
  return STATUS_MAP[status] || { label: status, tagClass: '' }
}

/**
 * 星级转文字
 */
const starText = (level) => {
  return '★'.repeat(level) + '☆'.repeat(5 - level)
}

/**
 * 角色中文
 */
const roleText = (role) => {
  return role === 'leader' ? '管理者' : '员工'
}

module.exports = {
  formatDate,
  formatDateTime,
  timeAgo,
  getStatusInfo,
  starText,
  roleText
}
