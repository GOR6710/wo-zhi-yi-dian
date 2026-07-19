// config/categories.js - 任务分类配置（V0.1.0，对齐后端 categories 集合与 V10 设计）
const TASK_CATEGORIES = [
  { code: 'all', name: '全部', emoji: '📋' },
  { code: 'flash', name: '限时任务', emoji: '⚡', short: '限时' },
  { code: 'life', name: '生活任务', emoji: '🏠', short: '生活' },
  { code: 'basic', name: '基础任务', emoji: '📌', short: '基础' },
  { code: 'biz', name: '商业任务', emoji: '🎯', short: '商业' },
  { code: 'sale', name: '销售任务', emoji: '💼', short: '销售' },
  { code: 'project', name: '项目任务', emoji: '📁', short: '项目' },
  { code: 'learn', name: '学习任务', emoji: '📚', short: '学习' }
]

// 创建任务时可选的分类（不含 all）
const CREATABLE_CATEGORIES = TASK_CATEGORIES.filter(c => c.code !== 'all')

function getCategoryInfo(code) {
  return TASK_CATEGORIES.find(c => c.code === code) || null
}

module.exports = { TASK_CATEGORIES, CREATABLE_CATEGORIES, getCategoryInfo }
