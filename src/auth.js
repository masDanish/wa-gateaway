// Login admin: supaya orang lain tidak bisa memakai gateway Anda.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const sessions = new Set()
const hash = (value) => createHash('sha256').update(String(value)).digest()
const same = (a, b) => timingSafeEqual(hash(a), hash(b))

function getToken(req) {
  return req.headers.cookie?.match(/(?:^|;\s*)session=([a-f0-9]+)/)?.[1]
}

let failed = 0
let lockedUntil = 0

export function login(req, res) {
  if (Date.now() < lockedUntil) {
    return res.status(429).json({ error: 'Terlalu banyak percobaan, tunggu 1 menit' })
  }
  const { username = '', password = '' } = req.body ?? {}
  const okUser = same(username, process.env.ADMIN_USER)
  const okPass = same(password, process.env.ADMIN_PASSWORD)

  if (!okUser || !okPass) {
    if (++failed >= 5) {
      failed = 0
      lockedUntil = Date.now() + 60_000
    }
    return res.status(401).json({ error: 'Username atau password salah' })
  }

  failed = 0
  const token = randomBytes(32).toString('hex')
  sessions.add(token)
  const secure = req.secure ? '; Secure' : ''
  res.setHeader('Set-Cookie', `session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${secure}`)
  res.json({ ok: true })
}

export function logout(req, res) {
  sessions.delete(getToken(req))
  res.setHeader('Set-Cookie', 'session=; HttpOnly; Path=/; Max-Age=0')
  res.json({ ok: true })
}

export function requireLogin(req, res, next) {
  if (sessions.has(getToken(req))) return next()
  res.status(401).json({ error: 'Silakan login dulu' })
}
