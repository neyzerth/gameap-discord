// Action inbox: the panel queues actions (send a message, apply the config now,
// re-register the guild commands) and the bot drains them. The bot polls
// GET /bot/inbox?after=<last id>, runs each action and acknowledges it with
// POST /bot/ack so the panel can show the outcome in its page.

import { EmbedBuilder } from 'discord.js';
import { botAck, botInbox } from './gameap.js';
import { getState, save } from './state.js';
import { log } from './logger.js';

const POLL_MS = Number(process.env.INBOX_POLL_MS ?? 5000);
const COLOR_INFO = 0x5865f2;

let deps = {
  inbox: (after, token) => botInbox(after, token),
  ack: (payload, token) => botAck(payload, token),
};

export function __setInboxDeps(next) {
  deps = { ...deps, ...next };
}

// Sends a message from the panel to a Discord channel as an embed.
export async function sendPanelMessage(client, payload) {
  const channelId = String(payload?.channelId ?? '').trim();
  if (!/^\d+$/.test(channelId)) throw new Error('payload.channelId must be a numeric channel id');
  const title = String(payload?.title ?? '').trim();
  const text = String(payload?.text ?? '').trim();
  if (!title && !text) throw new Error('payload.text or payload.title is required');

  const channel = await client.channels.fetch(channelId);
  if (!channel?.isTextBased?.()) throw new Error(`channel ${channelId} is not text based`);

  const embed = new EmbedBuilder().setColor(COLOR_INFO).setTimestamp();
  if (title) embed.setTitle(title.slice(0, 256));
  if (text) embed.setDescription(text.slice(0, 4096));
  await channel.send({ embeds: [embed] });
  return { channelId };
}

export async function handleAction(client, action, handlers = {}) {
  switch (action.kind) {
    case 'send_message':
      return sendPanelMessage(client, action.payload ?? {});
    case 'sync_now':
      return handlers.syncNow ? handlers.syncNow() : { skipped: true };
    case 'reregister_commands':
      return handlers.reregister ? handlers.reregister() : { skipped: true };
    default:
      throw new Error(`unknown action kind ${action.kind}`);
  }
}

function advance(state, id) {
  if (!Number.isFinite(id)) return;
  state.lastInboxId = Math.max(Number(state.lastInboxId ?? 0), id);
  save(state);
}

async function ack(token, payload) {
  try {
    await deps.ack(payload, token);
  } catch (err) {
    log.debug(`inbox ack ${payload.id} not delivered (${err.status ?? 'net'} ${err.message})`);
  }
}

// One drain pass: process every queued action after the last seen id.
export async function drainInbox(client, handlers = {}) {
  const token = process.env.BOT_CONFIG_TOKEN ?? '';
  if (!token) return 0;
  const state = getState();
  let data;
  try {
    data = await deps.inbox(Number(state.lastInboxId ?? 0), token);
  } catch (err) {
    log.debug(`inbox poll failed (${err.status ?? 'net'} ${err.message})`);
    return 0;
  }
  const items = Array.isArray(data?.items) ? data.items : [];
  let processed = 0;
  for (const action of items) {
    const id = Number(action?.id);
    if (!Number.isFinite(id)) continue;
    if (id <= Number(state.lastInboxId ?? 0)) continue;

    const expiresAt = Number(action.expiresAt ?? NaN);
    // Contract timestamps (createdAt, expiresAt, ackedAt in contract/inbox.example.json)
    // are Unix seconds, not milliseconds.
    if (Number.isFinite(expiresAt) && expiresAt < Math.floor(Date.now() / 1000)) {
      await ack(token, { id, ok: false, error: 'expired' });
      advance(state, id);
      processed += 1;
      continue;
    }

    try {
      const result = await handleAction(client, action, handlers);
      await ack(token, { id, ok: true, error: null, result: result ?? null });
    } catch (err) {
      log.warn(`inbox action ${action.kind} failed: ${err.message}`);
      await ack(token, { id, ok: false, error: String(err.message ?? err).slice(0, 300) });
    }
    advance(state, id);
    processed += 1;
  }
  return processed;
}

export function startInbox(client, handlers = {}) {
  if (!Number.isFinite(POLL_MS) || POLL_MS <= 0) {
    log.warn(`INBOX_POLL_MS=${process.env.INBOX_POLL_MS} is not valid; inbox polling disabled`);
    return null;
  }
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await drainInbox(client, handlers);
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => {
    tick().catch((err) => log.warn(`inbox cycle failed: ${err.message}`));
  }, POLL_MS);
  timer.unref?.();
  return { tick, stop: () => clearInterval(timer) };
}
