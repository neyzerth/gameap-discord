// GameAP panel API client. Every call goes through the panel; RCON is executed
// by the panel/daemon side, so no game port is ever touched from here.

const BASE = process.env.GAMEAP_API_URL ?? 'http://127.0.0.1:8025';
const TOKEN = process.env.GAMEAP_TOKEN;

async function api(path, { method = 'GET', body, headers } = {}) {
  if (!TOKEN) throw new Error('GAMEAP_TOKEN is not configured');

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(headers ?? {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const err = new Error(data?.error || data?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const listServers = (page = 1, perPage = 50) =>
  api(`/api/servers?page=${page}&per_page=${perPage}`);

// Server details: game_id and dir (relative to the panel's servers root); the
// watcher uses them to derive the game's default log path when logPath is empty.
export const serverInfo = (id) => api(`/api/servers/${id}`);

// { processActive: boolean }
export const serverStatus = (id) => api(`/api/servers/${id}/status`);

export const startServer = (id) => api(`/api/servers/${id}/start`, { method: 'POST', body: {} });
export const stopServer = (id) => api(`/api/servers/${id}/stop`, { method: 'POST', body: {} });
export const restartServer = (id) => api(`/api/servers/${id}/restart`, { method: 'POST', body: {} });

// { rcon, playersManage, playersList, playersKick, playersBan }
export const rconFeatures = (id) => api(`/api/servers/${id}/rcon/features`);

// [{ id, name, score, ping, ip }]
export const rconPlayers = (id) => api(`/api/servers/${id}/rcon/players`);

// { output }
export const rconCommand = (id, command) =>
  api(`/api/servers/${id}/rcon`, { method: 'POST', body: { command } });

export const isActive = (status) => status?.processActive === true;

// Avisos de otros plugins del panel (p. ej. Idle Auto-Stop):
// GET /api/plugins/<pluginId>/notices — ruta de solo lectura alcanzable con el
// PAT del bot sin ser admin. Devuelve [] si el plugin no está instalado, el id
// no es válido o el panel responde otra cosa.
export async function pluginNotices(pluginId) {
  const id = String(pluginId ?? '');
  if (!/^[a-z0-9_-]{1,64}$/.test(id)) return [];
  try {
    const data = await api(`/api/plugins/${id}/notices`);
    return Array.isArray(data?.items) ? data.items : [];
  } catch {
    return [];
  }
}

// Loading state from the Ready State plugin: GET /api/plugins/readystate/state
// (same posture as /notices: RequiresAuth without AdminOnly, so the bot PAT
// reads it). Returns { [serverId]: { state, since, ready_at, updated_at } }
// or null when the plugin is not installed or the panel answers anything else
// — the commands then fall back to the plain process state, unchanged.
export async function pluginReadyState() {
  try {
    const data = await api('/api/plugins/readystate/state');
    const servers = data?.servers;
    if (!servers || typeof servers !== 'object' || Array.isArray(servers)) return null;
    return servers;
  } catch {
    return null;
  }
}

export async function playerNames(id) {
  const players = await rconPlayers(id);
  return (players ?? []).map((p) => String(p.name ?? '').trim()).filter(Boolean);
}

// --- Discord Bot Config plugin (control plane of the bot) ---
// Read route: RequiresAuth without AdminOnly, so the PAT is enough. Presence and
// inbox routes additionally require the bridge token the panel plugin shows.
export const pluginConfig = () => api('/api/plugins/discordconfig/config');

// Presence heartbeat (contract/presence.example.json).
export const botPing = (payload, token) =>
  api('/api/plugins/discordconfig/bot/ping', {
    method: 'POST',
    body: payload,
    headers: { 'X-Bot-Token': token },
  });

// Panel -> bot action queue.
export const botInbox = (after, token) =>
  api(`/api/plugins/discordconfig/bot/inbox?after=${encodeURIComponent(after)}`, {
    headers: { 'X-Bot-Token': token },
  });

export const botAck = (payload, token) =>
  api('/api/plugins/discordconfig/bot/ack', {
    method: 'POST',
    body: payload,
    headers: { 'X-Bot-Token': token },
  });