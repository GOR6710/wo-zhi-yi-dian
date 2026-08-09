/**
 * developer 云函数 · 开发者端网页鉴权模块
 *
 * 复刻自 enterprise/lib/auth.js，唯一差异：签名密钥读 DEV_TOKEN_SECRET
 * （与企业端 ADMIN_TOKEN_SECRET 独立，两端 token 不互通）。
 *
 * token = base64url(payload) + '.' + base64url(HMAC_SHA256(secret, base64url(payload)))
 * secret 存放在云函数环境变量中，前端拿不到，因此无法伪造。
 * 密码使用 PBKDF2-SHA256（10 万次迭代）加盐存储，比较时用 timingSafeEqual 防时序攻击。
 */

const crypto = require('crypto')

// token 有效期：8 小时（一个工作日班次）
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000
const PBKDF2_ITERATIONS = 100000
const PBKDF2_KEYLEN = 32
const PBKDF2_DIGEST = 'sha256'

/** 读取签名密钥；未配置时直接抛错，避免用弱默认值上线 */
function getSecret () {
  const s = process.env.DEV_TOKEN_SECRET
  if (!s || s.length < 16) {
    throw new Error('服务端未配置 DEV_TOKEN_SECRET（长度需 >= 16 字符），请在云函数环境变量中设置后重试')
  }
  return s
}

function b64url (input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function b64urlDecode (str) {
  let s = String(str).replace(/-/g, '+').replace(/_/g, '/')
  while (s.length % 4 !== 0) s += '='
  return Buffer.from(s, 'base64')
}

function signPayload (payloadB64, secret) {
  return b64url(crypto.createHmac('sha256', secret).update(payloadB64).digest())
}

/** 恒定时间比较两个字符串，避免通过响应耗时逐字节爆破 */
function safeEqual (a, b) {
  const bufA = Buffer.from(String(a))
  const bufB = Buffer.from(String(b))
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

/**
 * 签发 token
 * @param {{ openid: string, uid: string, role: string }} claims
 * @returns {{ token: string, expiresAt: number }}
 */
function issueToken (claims, ttlMs = TOKEN_TTL_MS) {
  const secret = getSecret()
  const now = Date.now()
  const body = {
    sub: claims.openid,
    uid: claims.uid,
    role: claims.role,
    iat: now,
    exp: now + ttlMs
  }
  const payloadB64 = b64url(JSON.stringify(body))
  return {
    token: `${payloadB64}.${signPayload(payloadB64, secret)}`,
    expiresAt: body.exp
  }
}

/**
 * 校验 token
 * @returns {{ ok: true, payload: object } | { ok: false, reason: string }}
 */
function verifyToken (token) {
  if (!token || typeof token !== 'string') return { ok: false, reason: 'NO_TOKEN' }
  const parts = token.split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { ok: false, reason: 'MALFORMED' }

  const secret = getSecret()
  if (!safeEqual(parts[1], signPayload(parts[0], secret))) {
    return { ok: false, reason: 'BAD_SIGNATURE' }
  }

  let payload
  try {
    payload = JSON.parse(b64urlDecode(parts[0]).toString('utf8'))
  } catch (e) {
    return { ok: false, reason: 'MALFORMED' }
  }
  if (!payload || !payload.sub) return { ok: false, reason: 'MALFORMED' }
  if (!payload.exp || Date.now() > payload.exp) return { ok: false, reason: 'EXPIRED' }

  return { ok: true, payload }
}

/**
 * 生成密码哈希
 * @returns {{ salt: string, hash: string, iterations: number }}
 */
function hashPassword (password, existingSalt) {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex')
  const hash = crypto
    .pbkdf2Sync(String(password), salt, PBKDF2_ITERATIONS, PBKDF2_KEYLEN, PBKDF2_DIGEST)
    .toString('hex')
  return { salt, hash, iterations: PBKDF2_ITERATIONS }
}

/** 校验密码 */
function verifyPassword (password, salt, expectedHash, iterations) {
  if (!password || !salt || !expectedHash) return false
  const iter = Number(iterations) || PBKDF2_ITERATIONS
  const actual = crypto
    .pbkdf2Sync(String(password), salt, iter, PBKDF2_KEYLEN, PBKDF2_DIGEST)
    .toString('hex')
  return safeEqual(actual, expectedHash)
}

/** 密码强度校验：>= 8 位，且至少包含字母与数字 */
function validatePasswordStrength (password) {
  const p = String(password || '')
  if (p.length < 8) return { ok: false, message: '密码长度至少 8 位' }
  if (!/[a-zA-Z]/.test(p) || !/[0-9]/.test(p)) return { ok: false, message: '密码需同时包含字母和数字' }
  return { ok: true }
}

module.exports = {
  TOKEN_TTL_MS,
  issueToken,
  verifyToken,
  hashPassword,
  verifyPassword,
  validatePasswordStrength
}
