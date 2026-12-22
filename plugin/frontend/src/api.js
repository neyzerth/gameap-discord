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

export function getStatus() {
  return request(`${BASE}/admin/status`)
}

export function getOnboarding() {
  return request(`${BASE}/admin/onboarding`)
}

export function putOnboarding(patch) {
  return request(`${BASE}/admin/onboarding`, {
    method: 'PUT',
    body: JSON.stringify(patch ?? {}),
  })
}

export function postAction(kind, payload = {}) {
  return request(`${BASE}/admin/actions`, {
    method: 'POST',
    body: JSON.stringify({ kind, payload: payload ?? {} }),
  })
}

// Panel servers for the pickers (name + game). Uses the panel's own API with
// the session token the page already has; no plugin permissions involved.
// Returns [] on failure so the page can fall back to typing an id.
export async function getPanelServers() {
  try {
    const out = []
    let page = 1
    let last = 1
    do {
      const data = await request(`/api/servers?page=${page}&per_page=100`)
      for (const server of data?.data ?? []) {
        out.push({
          id: String(server.id),
          name: String(server.name ?? `#${server.id}`),
          game: String(server.game_id ?? server.game ?? ''),
        })
      }
      last = Number(data?.last_page ?? 1)
      page += 1
    } while (page <= last && page <= 10)
    return out.sort((a, b) => Number(a.id) - Number(b.id))
  } catch (err) {
    console.error('discordconfig: cannot list the panel servers', err)
    return []
  }
}
