// Semua urusan dengan Baileys (koneksi WhatsApp) ada di file ini.
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys'
import { rm } from 'node:fs/promises'
import pino from 'pino'
import QRCode from 'qrcode'

const AUTH_DIR = 'auth_info' // folder sesi WhatsApp (rahasia!)
const logger = pino({ level: 'warn' })

let sock = null
let reconnectTimer = null

// Keadaan yang dibaca oleh tampilan web
export const state = { status: 'connecting', qr: null, user: null, messages: [] }

export async function startWhatsApp() {
  clearTimeout(reconnectTimer)
  state.status = 'connecting'

  const { state: auth, saveCreds } = await useMultiFileAuthState(AUTH_DIR)
  const { version } = await fetchLatestBaileysVersion()

  const current = makeWASocket({
    version,
    auth,
    logger,
    browser: Browsers.ubuntu('Chrome'),
  })
  sock = current

  current.ev.on('creds.update', saveCreds)

  current.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (current !== sock) return // abaikan event dari socket lama

    if (qr) {
      const image = await QRCode.toDataURL(qr, { width: 280, margin: 1 })
      if (current !== sock || state.status === 'open') return
      state.qr = image
      state.status = 'qr'
    }

    if (connection === 'open') {
      state.status = 'open'
      state.qr = null
      state.user = current.user?.id?.split(':')[0] ?? null
      console.log('WhatsApp terhubung:', state.user)
    }

    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode
      state.status = 'connecting'
      state.qr = null
      state.user = null
      console.log('Koneksi tertutup, kode:', code)

      // Logout dari HP: sesi lama harus dihapus supaya muncul QR baru
      if (code === DisconnectReason.loggedOut) await clearSession()

      // restartRequired (setelah scan QR) adalah hal normal: langsung sambung ulang
      const delay = code === DisconnectReason.restartRequired ? 0 : 3000
      scheduleReconnect(delay)
    }
  })

  current.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return
    for (const m of messages) {
      if (m.key.fromMe) continue
      const text = m.message?.conversation || m.message?.extendedTextMessage?.text
      if (!text) continue
      state.messages.unshift({
        from: m.pushName || m.key.remoteJid.split('@')[0],
        text,
        time: new Date().toISOString(),
      })
      state.messages.splice(20) // simpan 20 pesan terakhir saja
    }
  })
}

function scheduleReconnect(delay) {
  clearTimeout(reconnectTimer)
  reconnectTimer = setTimeout(() => {
    startWhatsApp().catch((err) => {
      console.error('Gagal menyambung:', err.message)
      scheduleReconnect(5000)
    })
  }, delay)
}

async function clearSession() {
  await rm(AUTH_DIR, { recursive: true, force: true })
  state.messages = []
}

// Alternatif QR: login memakai kode 8 karakter
export async function requestPairingCode(phone) {
  if (state.status !== 'qr') throw new Error('Tunggu sampai QR muncul, lalu coba lagi')
  return sock.requestPairingCode(phone)
}

export async function sendText(phone, text) {
  if (state.status !== 'open') throw new Error('WhatsApp belum terhubung')
  const [result] = (await sock.onWhatsApp(`${phone}@s.whatsapp.net`)) ?? []
  if (!result?.exists) throw new Error('Nomor tidak terdaftar di WhatsApp')
  await sock.sendMessage(result.jid, { text })
}

export async function logoutWhatsApp() {
  if (state.status !== 'open') throw new Error('WhatsApp belum terhubung')
  await sock.logout() // memicu connection 'close' dengan kode loggedOut
}
