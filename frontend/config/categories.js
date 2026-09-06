// config/categories.js - 任务分类配置（V0.1.0，对齐后端 categories 集合与 V10 设计）
// 任务类型：分为打卡类任务和结果认证任务
const TASK_TYPES = [
  { code: 'normal', name: '结果认证', emoji: '📋', desc: '完成后一次性提交认证结果，等待审核' },
  { code: 'checkin', name: '时间打卡', emoji: '⏰', desc: '需要每天/定期打卡，管理者每日审核' }
]

const TASK_CATEGORIES = [
  { code: 'all', name: '全部', emoji: '📋' },
  { code: 'flash', name: '限时任务', emoji: '⚡', short: '限时' },
  { code: 'life', name: '生活任务', emoji: '🏠', short: '生活' },
  { code: 'basic', name: '基础任务', emoji: '📌', short: '基础' },
  { code: 'biz', name: '商业任务', emoji: '🎯', short: '商业' },
  { code: 'sale', name: '销售任务', emoji: '💼', short: '销售' },
  { code: 'project', name: '项目任务', emoji: '📁', short: '项目' },
  { code: 'learn', name: '学习任务', emoji: '📚', short: '学习' },
  // V1.3 梦想规划：由「我的梦想规划图」点亮梦想自动生成，不能手动发布
  { code: 'dream', name: '梦想规划', emoji: '🌈', short: '梦想' }
]

// 梦想任务分类码（与后端 category='dream' / source='dream_plan' 对齐）
const DREAM_CATEGORY_CODE = 'dream'

// 判断一个任务是否来自梦想规划图（优先看 source，兼容只有 category 的老数据）
function isDreamTask(task) {
  if (!task) return false
  return task.source === 'dream_plan' || task.category === DREAM_CATEGORY_CODE
}

// 打卡频率选项
const CHECKIN_FREQUENCIES = [
  { code: 'daily', name: '每日打卡', desc: '每天需要打卡一次' },
  { code: 'weekly', name: '每周打卡', desc: '每周需要打卡一次' },
  { code: 'custom', name: '自定义', desc: '自己设置打卡间隔' }
]

// 打卡方式选项
const CHECKIN_METHODS = [
  { code: 'photo', name: '拍照上传', desc: '拍摄照片证明打卡', default: true },
  { code: 'location', name: '定位打卡', desc: '基于地理位置打卡' },
  { code: 'note', name: '文字记录', desc: '通过文字描述打卡' }
]

// 创建任务时可选的分类（不含 all，也不含 dream —— 梦想任务只能从梦想规划图点亮生成）
const CREATABLE_CATEGORIES = TASK_CATEGORIES.filter(c => c.code !== 'all' && c.code !== DREAM_CATEGORY_CODE)

function getCategoryInfo(code) {
  return TASK_CATEGORIES.find(c => c.code === code) || null
}

function getTaskTypeInfo(code) {
  return TASK_TYPES.find(t => t.code === code) || TASK_TYPES[0]
}

function getCheckinFrequencyInfo(code) {
  return CHECKIN_FREQUENCIES.find(f => f.code === code) || CHECKIN_FREQUENCIES[0]
}

function getCheckinMethodInfo(code) {
  return CHECKIN_METHODS.find(m => m.code === code) || CHECKIN_METHODS[0]
}

module.exports = {
  TASK_TYPES,
  TASK_CATEGORIES,
  CREATABLE_CATEGORIES,
  DREAM_CATEGORY_CODE,
  isDreamTask,
  CHECKIN_FREQUENCIES,
  CHECKIN_METHODS,
  getCategoryInfo,
  getTaskTypeInfo,
  getCheckinFrequencyInfo,
  getCheckinMethodInfo
}
