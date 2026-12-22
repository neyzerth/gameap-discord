// HTTP client for the plugin's own routes (see http.go). The panel session
// cookie and the auth token from localStorage are both sent, same as before.
const BASE = '/api/plugins/discordconfig'

function headers() {
  const token = localStorage.getItem('auth_token')
  const out = { 'Content-Type': 'application/json' }
  if (token) out.Authorization = `Bearer ${token}`
  return out
}

async function request(url, options = {}) {
  const res = await fetch(url, { credentials: 'include', headers: headers(), ...options })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const err = new Error(body.error || `status ${res.status}`)
    err.status = res.status
    throw err
  }
  return res.json().catch(() => ({}))
}

export function getConfig() {
  return request(`${BASE}/config`)
}

export function putSection(section, value) {
  return request(`${BASE}/admin/config`, {
    method: 'PUT',
    body: JSON.stringify({ section, value }),
  })
}

export function putOverride(kind, key, value) {
  return request(`${BASE}/admin/overrides`, {
    method: 'PUT',
    body: JSON.stringify({ kind, key, value }),
  })
}

export function getBridge() {
  return request(`${BASE}/admin/bridge`)
}

export function rotateBridge() {
  return request(`${BASE}/admin/bridge`, { method: 'POST', body: '{}' })
}
