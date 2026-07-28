// 本地存储工具类
class StorageService {
  // 获取存储项
  getItem(key: string): any {
    try {
      const item = localStorage.getItem(key)
      return item ? JSON.parse(item) : null
    } catch (error) {
      console.error('获取存储项失败:', key, error)
      return null
    }
  }

  // 设置存储项
  setItem(key: string, value: any): void {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch (error) {
      console.error('设置存储项失败:', key, error)
    }
  }

  // 移除存储项
  removeItem(key: string): void {
    try {
      localStorage.removeItem(key)
    } catch (error) {
      console.error('移除存储项失败:', key, error)
    }
  }

  // 清除所有存储项
  clear(): void {
    try {
      localStorage.clear()
    } catch (error) {
      console.error('清除存储项失败:', error)
    }
  }

  // 检查存储项是否存在
  hasItem(key: string): boolean {
    return localStorage.getItem(key) !== null
  }

  // 获取所有存储项的键名
  getKeys(): string[] {
    return Object.keys(localStorage)
  }

  // 获取存储大小
  getSize(): number {
    let size = 0
    for (const key in localStorage) {
      size += localStorage[key].length
    }
    return size
  }

  // 存储设置
  setSettings(settings: any): void {
    this.setItem('admin_settings', settings)
  }

  // 获取设置
  getSettings(): any {
    return this.getItem('admin_settings') || {}
  }

  // 存储用户偏好
  setUserPreferences(preferences: any): void {
    this.setItem('admin_preferences', preferences)
  }

  // 获取用户偏好
  getUserPreferences(): any {
    return this.getItem('admin_preferences') || {}
  }

  // 存储搜索历史
  setSearchHistory(history: string[]): void {
    this.setItem('admin_search_history', history)
  }

  // 获取搜索历史
  getSearchHistory(): string[] {
    return this.getItem('admin_search_history') || []
  }

  // 添加搜索记录
  addSearchHistory(record: string): void {
    const history = this.getSearchHistory()
    const filteredHistory = history.filter(item => item !== record)
    filteredHistory.unshift(record)
    // 保留最近 10 条搜索记录
    const limitedHistory = filteredHistory.slice(0, 10)
    this.setSearchHistory(limitedHistory)
  }

  // 清除搜索历史
  clearSearchHistory(): void {
    this.removeItem('admin_search_history')
  }
}

export default new StorageService()
