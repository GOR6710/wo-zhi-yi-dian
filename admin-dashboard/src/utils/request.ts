import axios, { InternalAxiosRequestConfig, AxiosResponse } from 'axios'
import auth from './auth'

// 创建 axios 实例
const request = axios.create({
  baseURL: '/api', // 根据实际情况配置
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json'
  }
})

// 请求拦截器
request.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    // 添加认证 token
    const token = auth.getAccessToken()
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`
    }

    // 添加时间戳以防止请求缓存
    config.params = {
      ...config.params,
      _t: Date.now()
    }

    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// 响应拦截器
request.interceptors.response.use(
  (response: AxiosResponse) => {
    // 统一处理响应数据
    const { code, message, data } = response.data

    if (code === 0) {
      return data
    } else {
      // 处理业务错误
      return Promise.reject(new Error(message || '请求失败'))
    }
  },
  async (error) => {
    if (error.response?.status === 401) {
      // 认证失败，尝试刷新 token
      try {
        const refreshToken = auth.getRefreshToken()
        if (refreshToken) {
          // 发送刷新 token 请求
          // 这里需要根据实际接口调整
          const refreshResponse = await axios.post('/api/auth/refresh-token', {
            refresh_token: refreshToken
          })

          if (refreshResponse.data.code === 0) {
            const { token, refresh_token, user } = refreshResponse.data.data
            auth.saveAuthData(token, refresh_token, user)

            // 重新发送原始请求
            const originalRequest = error.config
            if (originalRequest) {
              originalRequest.headers.Authorization = `Bearer ${token}`
              return request(originalRequest)
            }
          }
        }
      } catch (refreshError) {
        console.error('刷新 token 失败:', refreshError)
      }

      // 刷新 token 失败或无 refresh token，清除本地存储并跳转到登录页
      auth.clearAuthData()
      window.location.href = '/login'
    }

    // 处理其他错误
    return Promise.reject(error)
  }
)

// 导出常用方法
export default {
  get: <T = any>(url: string, params?: any, config?: InternalAxiosRequestConfig): Promise<T> => {
    return request.get(url, { params, ...config })
  },

  post: <T = any>(url: string, data?: any, config?: InternalAxiosRequestConfig): Promise<T> => {
    return request.post(url, data, config)
  },

  put: <T = any>(url: string, data?: any, config?: InternalAxiosRequestConfig): Promise<T> => {
    return request.put(url, data, config)
  },

  delete: <T = any>(url: string, config?: InternalAxiosRequestConfig): Promise<T> => {
    return request.delete(url, config)
  },

  patch: <T = any>(url: string, data?: any, config?: InternalAxiosRequestConfig): Promise<T> => {
    return request.patch(url, data, config)
  },

  request: <T = any>(config: InternalAxiosRequestConfig): Promise<T> => {
    return request(config)
  }
}
