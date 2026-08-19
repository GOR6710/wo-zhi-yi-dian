import React, { useState, useEffect } from 'react'
import { Card, Form, Input, Button, Checkbox, Alert, Spin, Tag, Space } from 'antd'
import { UserOutlined, LockOutlined, ReloadOutlined, CopyOutlined, CloudServerOutlined } from '@ant-design/icons'
import { styled } from 'styled-components'
// 导入 inviteApi：读取 USE_MOCK 开关 + 真实模式下调用 getStats 校验管理员权限
import { inviteApi } from '../../services/api'
// 导入 CloudBase 工具：真实模式获取当前匿名 openid，方便加入白名单
import { getCurrentOpenId, ApiError } from '../../services/cloud/cloudbase'
import './index.css'

interface LoginProps {
  // 登录成功后回调：通知 App.tsx 把 isLoggedIn 置为 true，进入主 Layout
  onLogin: () => void
}

const LoginContainer = styled.div`
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: #f0f2f5;
`

const StyledCard = styled(Card)`
  width: 440px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  border-radius: 8px;

  .ant-card-head {
    text-align: center;
    border-bottom: 1px solid #f0f0f0;
  }

  .ant-card-head-title {
    font-size: 24px;
    font-weight: 600;
    color: #1a1a1a;
  }
`

const Login: React.FC<LoginProps> = ({ onLogin }) => {
  // ================== 通用 UI 状态 ==================
  const [loading, setLoading] = useState(false)       // 正在登录/校验中
  const [error, setError] = useState<string | null>(null)  // 错误消息

  // ================== 真实 CloudBase 模式专用 ==================
  const [currentOpenId, setCurrentOpenId] = useState<string>('')  // 当前匿名登录拿到的 openid
  const [copiedOid, setCopiedOid] = useState(false)               // openid 复制成功的小提示

  // ============================================================
  // 真实模式（USE_MOCK=false）：挂载时自动登录 + 管理员自检
  // ============================================================
  // 为什么挂载时就执行？
  //   CloudBase 匿名登录 + requireAdmin 校验是全自动的，不需要管理员手动点按钮，
  //   打开页面 → 自动 connect → 通过 → 直接进后台；不通过 → 显示"请把 openid 加入白名单"。
  useEffect(() => {
    // 仅在 USE_MOCK=false（真实模式）时执行
    if (!inviteApi.USE_MOCK) {
      // 首次挂载自动跑一次"连接 CloudBase + 校验管理员身份"
      // eslint-disable-next-line @typescript-eslint/no-floating-promises
      verifyAdminIdentity()
    }
    // 只在挂载时执行一次，后续由「重试」按钮手动触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * 真实模式：连接 CloudBase 并校验当前用户是否具有管理员权限
   *
   * 执行流程：
   *   1. 调用 getCurrentOpenId（内部会先 ensureLogin 做匿名登录），拿到当前匿名 openid
   *   2. 调用 inviteApi.getStats → 后端 requireAdmin 会校验：
   *        - openid ∈ SUPER_ADMIN_OPENIDS → 放行
   *        - 查 users 表 role ∈ ADMIN_ROLES → 放行
   *        - 否则返回 ApiError(403)
   *   3. 通过：调用 onLogin() 进入主后台
   *   4. 失败：显示具体错误 + 当前 openid（方便复制后加白名单）
   */
  async function verifyAdminIdentity() {
    setLoading(true)
    setError(null)
    try {
      // --- 步骤 1：匿名登录 + 获取 openid ---
      // getCurrentOpenId 内部会调用 ensureLogin 完成 CloudBase 匿名登录，
      // 如果失败（如匿名登录开关未打开），会抛异常，我们在 catch 中统一处理
      const oid = await getCurrentOpenId()
      setCurrentOpenId(oid) // 存下来，错误提示时可直接复制

      // --- 步骤 2：调用 getStats 触发 requireAdmin 校验 ---
      // getStats 是所有 admin 接口里最轻量的只读接口，用来做"权限预检"最合适
      await inviteApi.getStats()

      // --- 步骤 3：校验通过 → 进入主后台 ---
      onLogin()
    } catch (err: any) {
      // --- 步骤 4：失败 → 组装可读错误 ---
      let msg: string
      // ApiError 携带具体业务错误码
      if (err instanceof ApiError) {
        if (err.code === 403) {
          // 403 = 非管理员：提示把 openid 加入 SUPER_ADMIN_OPENIDS
          msg = currentOpenId
            ? `无管理员权限。请把以下 openid 加入 invite/config.js 的 SUPER_ADMIN_OPENIDS：${currentOpenId}`
            : '无管理员权限。请联系超级管理员在 SUPER_ADMIN_OPENIDS 中添加你的 openid。'
        } else if (err.code === -1) {
          // -1 = CloudBase 层 / 网络层异常
          msg = '连接 CloudBase 失败，请检查：① 匿名登录开关是否开启 ② invite 云函数是否已部署 ③ 域名是否已备案。'
        } else {
          msg = err.message || '登录失败'
        }
      } else {
        // 通用异常兜底
        msg = err?.message || '登录失败，请检查网络后重试'
      }
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  /**
   * 真实模式：复制当前 openid 到剪贴板（便于加入 SUPER_ADMIN_OPENIDS）
   */
  async function copyOpenId() {
    if (!currentOpenId) return
    try {
      // 优先使用 navigator.clipboard（HTTPS / localhost 可用）
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(currentOpenId)
      } else {
        // 降级：创建临时 textarea + execCommand('copy')，兼容 http 环境
        const ta = document.createElement('textarea')
        ta.value = currentOpenId
        ta.style.position = 'fixed'
        ta.style.left = '-9999px'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      // 显示 1.5s "已复制" 小提示
      setCopiedOid(true)
      window.setTimeout(() => setCopiedOid(false), 1500)
    } catch (e) {
      // 复制失败一般是浏览器权限问题，忽略即可
    }
  }

  // ================== Mock 模式专用：用户名/密码宽松校验 ==================
  const onFinishMock = async (values: any) => {
    setLoading(true)
    setError(null)
    try {
      // 模拟 500ms 网络延迟（模拟真实登录请求的等待感）
      await new Promise(resolve => setTimeout(resolve, 500))

      // 宽松校验：用户名 / 密码都不为空就算通过（只在 Mock 预览模式下使用）
      if (!values.username || !values.password) {
        throw new Error('请输入用户名和密码')
      }

      // Mock 校验通过 → 进入主后台
      onLogin()
    } catch (err: any) {
      setError(err?.message || '登录失败，请检查用户名或密码')
    } finally {
      setLoading(false)
    }
  }

  return (
    <LoginContainer>
      <StyledCard title="我值一点 - 开发者后台">
        {/* ============== 通用错误提示 ============== */}
        {error && (
          <Alert
            message={error}
            type="error"
            showIcon
            style={{ marginBottom: '16px' }}
            closable
            onClose={() => setError(null)}
          />
        )}

        {/* ============================================================
           分支 1：Mock 模式（VITE_USE_INVITE_MOCK=true / 未设置）
           → 显示传统用户名 / 密码表单（任意值都可以登录，只做非空校验）
           ============================================================ */}
        {inviteApi.USE_MOCK ? (
          <>
            {/* Mock 模式小提示：避免管理员误把它当生产用 */}
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message={
                <Space size={4}>
                  <Tag color="gold">Mock 预览模式</Tag>
                  <span>数据保存在浏览器 localStorage。生产发布请在 .env.local 中设置 VITE_USE_INVITE_MOCK=false</span>
                </Space>
              }
            />
            {/* 用户名 / 密码表单（Mock 专用）*/}
            <Form
              name="login"
              initialValues={{ remember: true }}
              onFinish={onFinishMock}
              size="large"
            >
              <Form.Item
                name="username"
                rules={[{ required: true, message: '请输入用户名' }]}
              >
                <Input
                  prefix={<UserOutlined className="site-form-item-icon" />}
                  placeholder="用户名（任意非空值）"
                  maxLength={20}
                />
              </Form.Item>

              <Form.Item
                name="password"
                rules={[{ required: true, message: '请输入密码' }]}
              >
                <Input.Password
                  prefix={<LockOutlined className="site-form-item-icon" />}
                  placeholder="密码（任意非空值）"
                  maxLength={20}
                />
              </Form.Item>

              <Form.Item>
                <Form.Item name="remember" valuePropName="checked" noStyle>
                  <Checkbox>记住我</Checkbox>
                </Form.Item>
                <a href="/forgot-password" style={{ float: 'right' }}>
                  忘记密码？
                </a>
              </Form.Item>

              <Form.Item>
                <Button
                  type="primary"
                  htmlType="submit"
                  loading={loading}
                  block
                  size="large"
                >
                  登录（Mock 模式）
                </Button>
              </Form.Item>
            </Form>
          </>
        ) : (
          /* ============================================================
             分支 2：真实 CloudBase 模式（VITE_USE_INVITE_MOCK=false）
             → 自动 CloudBase 匿名登录 + 管理员白名单校验
             ============================================================ */
          <div style={{ textAlign: 'center' }}>
            {/* 真实模式标识 Tag */}
            <Tag icon={<CloudServerOutlined />} color="geekblue" style={{ fontSize: 14, padding: '4px 12px', marginBottom: 20 }}>
              CloudBase 真实后端模式
            </Tag>

            {/* Loading / 状态提示 */}
            {loading ? (
              <div style={{ padding: '24px 0 32px' }}>
                <Spin size="large" />
                <div style={{ marginTop: 16, color: 'rgba(0,0,0,0.65)' }}>
                  正在连接 CloudBase 并校验管理员身份...
                </div>
              </div>
            ) : (
              <div style={{ padding: '8px 0 24px' }}>
                {/* 如果已经拿到 openid，显示出来方便加入白名单 */}
                {currentOpenId && (
                  <div style={{ marginBottom: 16, textAlign: 'left' }}>
                    <div style={{ fontSize: 13, color: 'rgba(0,0,0,0.55)', marginBottom: 4 }}>
                      当前 CloudBase 匿名 openid：
                    </div>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#f6f8fa',
                      padding: '8px 12px',
                      borderRadius: 6,
                      fontFamily: 'SFMono-Regular, Consolas, Menlo, monospace',
                      fontSize: 13,
                      wordBreak: 'break-all',
                    }}>
                      <span style={{ flex: 1, marginRight: 8 }}>{currentOpenId}</span>
                      <Button
                        size="small"
                        icon={<CopyOutlined />}
                        onClick={copyOpenId}
                      >
                        {copiedOid ? '已复制' : '复制'}
                      </Button>
                    </div>
                    <div style={{ marginTop: 6, fontSize: 12, color: 'rgba(0,0,0,0.45)' }}>
                      复制后，把它添加到 backend/cloudfunctions/invite/config.js 的 SUPER_ADMIN_OPENIDS 数组里，重部署云函数后重试。
                    </div>
                  </div>
                )}

                {/* 重试按钮：任何情况下都可点击，手动重新触发一次校验流程 */}
                <Button
                  type="primary"
                  icon={<ReloadOutlined />}
                  loading={loading}
                  block
                  size="large"
                  onClick={verifyAdminIdentity}
                >
                  {currentOpenId ? '重新校验管理员身份' : '连接 CloudBase'}
                </Button>
              </div>
            )}
          </div>
        )}
      </StyledCard>
    </LoginContainer>
  )
}

export default Login
