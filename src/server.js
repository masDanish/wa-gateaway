// Titik awal aplikasi: web server dan daftar API.
import express from 'express'
import { fileURLToPath } from 'node:url'
import { login, logout, requireLogin } from './auth.js'
import { logoutWhatsApp, requestPairingCode, sendText, startWhatsApp, state } from './whatsapp.js'

if (!process.env.ADMIN_USER || !process.env.ADMIN_PASSWORD) {
  try {
    process.loadEnvFile() // membaca file .env
  } catch {}
}
if (!process.env.ADMIN_USER || !process.env.ADMIN_PASSWORD) {
  console.error('Isi ADMIN_USER dan ADMIN_PASSWORD di file .env')
  process.exit(1)
}

const app = express()
app.set('trust proxy', 1)
app.use(express.json())
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))))

// 08xxx -> 628xxx, buang spasi, tanda + dan strip
function normalizePhone(input) {
  const phone = String(input ?? '').replace(/\D/g, '').replace(/^0/, '62')
  if (phone.length < 9 || phone.length > 15) throw new Error('Nomor HP tidak valid')
  return phone
}

// Pembungkus supaya error dikirim sebagai pesan JSON
const handle = (fn) => async (req, res) => {
  try {
    res.json(await fn(req.body ?? {}))
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
}

app.post('/api/login', login)
app.post('/api/logout', logout)

app.get('/api/status', requireLogin, (req, res) => res.json(state))

app.post('/api/pairing-code', requireLogin, handle(async ({ phone }) => ({
  code: await requestPairingCode(normalizePhone(phone)),
})))

app.post('/api/send', requireLogin, handle(async ({ phone, message }) => {
  if (!String(message ?? '').trim()) throw new Error('Pesan tidak boleh kosong')
  await sendText(normalizePhone(phone), String(message))
  return { ok: true }
}))

app.post('/api/wa-logout', requireLogin, handle(async () => {
  await logoutWhatsApp()
  return { ok: true }
}))

const port = process.env.PORT || 3000
app.listen(port, () => console.log(`Server jalan di http://localhost:${port}`))

startWhatsApp().catch((err) => console.error('Gagal memulai WhatsApp:', err.message))
