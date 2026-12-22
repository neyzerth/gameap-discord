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

// Avisos del plugin Idle Auto-Stop (GET /api/plugins/autostop/notices).
// Ruta de solo lectura del plugin: el PAT del bot la alcanza sin ser admin.
// Devuelve [] si el plugin no está instalado o el panel responde otra cosa.
export async function pluginNotices() {
  try {
    const data = await api('/api/plugins/autostop/notices');
    return Array.isArray(data?.items) ? data.items : [];
  } catch {
    return [];
  }
}

export async function playerNames(id) {
  const players = await rconPlayers(id);
  return (players ?? []).map((p) => String(p.name ?? '').trim()).filter(Boolean);
}

// --- Discord Bot Config plugin (source of truth for the bot configuration) ---
// Read route: RequiresAuth without AdminOnly, so the PAT is enough. Write
// routes additionally require the bridge token the panel plugin shows.
export const pluginConfig = () => api('/api/plugins/discordconfig/config');

export const pluginBotOverride = ({ kind, key, value }, token) =>
  api('/api/plugins/discordconfig/bot/overrides', {
    method: 'POST',
    body: { kind, key, value },
    headers: { 'X-Bot-Token': token },
  });

export const pluginBotImport = (payload, token) =>
  api('/api/plugins/discordconfig/bot/import', {
    method: 'POST',
    body: payload,
    headers: { 'X-Bot-Token': token },
  });

export const pluginBotMeta = (payload, token) =>
  api('/api/plugins/discordconfig/bot/meta', {
    method: 'POST',
    body: payload,
    headers: { 'X-Bot-Token': token },
  });
