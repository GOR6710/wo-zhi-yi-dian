// 用户认证工具函数

// 存储用户信息
export const setUserInfo = (userInfo: any) => {
  localStorage.setItem('userInfo', JSON.stringify(userInfo));
};

// 获取用户信息
export const getUserInfo = () => {
  const userInfo = localStorage.getItem('userInfo');
  return userInfo ? JSON.parse(userInfo) : null;
};

// 存储 token
export const setToken = (token: string) => {
  localStorage.setItem('token', token);
};

// 获取 token
export const getToken = () => {
  return localStorage.getItem('token');
};

// 清除用户信息
export const clearUserInfo = () => {
  localStorage.removeItem('userInfo');
  localStorage.removeItem('token');
};

// 检查用户是否已登录
export const isLoggedIn = () => {
  return !!getToken();
};
