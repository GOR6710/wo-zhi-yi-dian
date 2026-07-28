// 认证工具类
class AuthService {
  // 获取当前用户信息
  getCurrentUser() {
    const user = localStorage.getItem('admin_user')
    return user ? JSON.parse(user) : null
  }

  // 保存用户信息
  setCurrentUser(user: any) {
    localStorage.setItem('admin_user', JSON.stringify(user))
  }

  // 移除用户信息
  removeCurrentUser() {
    localStorage.removeItem('admin_user')
  }

  // 获取访问令牌
  getAccessToken() {
    return localStorage.getItem('admin_token')
  }

  // 保存访问令牌
  setAccessToken(token: string) {
    localStorage.setItem('admin_token', token)
  }

  // 移除访问令牌
  removeAccessToken() {
    localStorage.removeItem('admin_token')
  }

  // 获取刷新令牌
  getRefreshToken() {
    return localStorage.getItem('admin_refresh_token')
  }

  // 保存刷新令牌
  setRefreshToken(token: string) {
    localStorage.setItem('admin_refresh_token', token)
  }

  // 移除刷新令牌
  removeRefreshToken() {
    localStorage.removeItem('admin_refresh_token')
  }

  // 检查是否已登录
  isAuthenticated() {
    const token = this.getAccessToken()
    return !!token
  }

  // 保存登录状态
  saveAuthData(token: string, refreshToken: string, user: any) {
    this.setAccessToken(token)
    this.setRefreshToken(refreshToken)
    this.setCurrentUser(user)
  }

  // 清除登录状态
  clearAuthData() {
    this.removeAccessToken()
    this.removeRefreshToken()
    this.removeCurrentUser()
  }

  // 检查权限
  hasPermission(permission: string): boolean {
    const user = this.getCurrentUser()
    if (!user || !user.permissions) return false

    // 系统管理员拥有所有权限
    if (user.roles.includes('admin')) return true

    return user.permissions.includes(permission)
  }

  // 检查是否是系统管理员
  isAdmin(): boolean {
    const user = this.getCurrentUser()
    return user && user.roles.includes('admin')
  }
}

export default new AuthService()
