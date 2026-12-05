// Logika tampilan: memanggil API lalu memperbarui halaman.
const $ = (selector) => document.querySelector(selector)

async function api(path, body) {
  const res = await fetch(path, body && {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status })
  return data
}

function show(view) {
  for (const name of ['login', 'connect', 'dashboard']) $(`#view-${name}`).hidden = name !== view
  $('#btn-logout').hidden = view === 'login'
}

function render({ status, qr, user, messages }) {
  if (status === 'open') {
    show('dashboard')
    $('#pairing-code').textContent = ''
    $('#wa-user').textContent = user
    $('#messages').replaceChildren(...messages.map((m) => {
      const li = document.createElement('li')
      // textContent (bukan innerHTML) agar aman dari XSS
      li.textContent = `${m.from}: ${m.text}`
      return li
    }))
    return
  }
  show('connect')
  $('#qr').hidden = !qr
  if (qr) $('#qr').src = qr
  $('#connect-info').textContent = qr
    ? 'Di HP: WhatsApp > Perangkat tertaut > Tautkan perangkat, lalu scan.'
    : 'Menyiapkan koneksi...'
}

// Cek status server setiap 2 detik
let timer
async function refresh() {
  clearTimeout(timer)
  try {
    render(await api('/api/status'))
  } catch (err) {
    if (err.status === 401) return show('login')
    $('#notice').textContent = 'Server tidak dapat dihubungi'
  }
  timer = setTimeout(refresh, 2000)
}

function onSubmit(id, action) {
  $(id).addEventListener('submit', async (event) => {
    event.preventDefault()
    const form = event.target
    const button = form.querySelector('button')
    button.disabled = true
    $('#notice').textContent = ''
    try {
      await action(Object.fromEntries(new FormData(form)), form)
    } catch (err) {
      $('#notice').textContent = err.message
    }
    button.disabled = false
  })
}

onSubmit('#form-login', async (data, form) => {
  await api('/api/login', data)
  form.reset()
  refresh()
})

onSubmit('#form-pairing', async (data) => {
  const { code } = await api('/api/pairing-code', data)
  $('#pairing-code').textContent = code
})

onSubmit('#form-send', async (data, form) => {
  await api('/api/send', data)
  form.elements.message.value = ''
  $('#notice').textContent = 'Pesan terkirim'
})

$('#btn-wa-logout').addEventListener('click', async () => {
  if (!confirm('Putuskan perangkat WhatsApp ini?')) return
  try {
    await api('/api/wa-logout', {})
  } catch (err) {
    $('#notice').textContent = err.message
  }
})

$('#btn-logout').addEventListener('click', async () => {
  await api('/api/logout', {})
  clearTimeout(timer)
  show('login')
})

refresh()
