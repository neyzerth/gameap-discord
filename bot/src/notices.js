// Notices published by other panel plugins (Idle Auto-Stop today; a future
// power/UPS plugin later) and relayed to Discord.
//
// Each enabled source in `sections.notices.sources` is polled with
// GET /api/plugins/<pluginId>/notices using the bot's PAT. A cursor per
// (source, server or explicit channel) lives in state.json so a notice is
// delivered once; the first time a source is seen its current backlog is
// skipped. Kinds rendered: `idle`, `stopped` (Idle Auto-Stop) and `message`
// (generic embed with title/text/color/url/fields/footer). Unknown kinds are
// logged and skipped.

import { EmbedBuilder } from 'discord.js';
import { pluginNotices } from './gameap.js';
import { autostopWarningEmbed, autoStopEmbed, serverActionEmbed } from './embeds.js';
import { feedTarget, localeFor, noticeSources, pluginNoticesEnabled } from './config.js';
import { getState, save } from './state.js';
import { log } from './logger.js';

const MAX = {
  title: 256,
  description: 4096,
  url: 2048,
  fields: 25,
  fieldName: 256,
  fieldValue: 1024,
  footer: 2048,
};

function normalizeColor(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffffff) return value;
  if (typeof value === 'string' && /^#?[0-9a-fA-F]{6}$/.test(value.trim())) {
    return parseInt(value.trim().replace('#', ''), 16);
  }
  return null;
}

// Generic `message` notice -> embed (contract/notices.schema.json).
export function messageEmbed(notice) {
  const msg = notice?.message ?? {};
  const title = String(msg.title ?? '').trim();
  const text = String(msg.text ?? '').trim();
  const fields = Array.isArray(msg.fields) ? msg.fields : [];
  if (!title && !text && !fields.length) return null;

  const embed = new EmbedBuilder();
  if (title) embed.setTitle(title.slice(0, MAX.title));
  if (text) embed.setDescription(text.slice(0, MAX.description));
  const color = normalizeColor(msg.color);
  if (color !== null) embed.setColor(color);
  if (typeof msg.url === 'string' && /^https?:\/\//.test(msg.url)) embed.setURL(msg.url.slice(0, MAX.url));
  let added = 0;
  for (const field of fields.slice(0, MAX.fields)) {
    const name = String(field?.name ?? '').trim();
    const value = String(field?.value ?? '').trim();
    if (!name || !value) continue;
    embed.addFields({
      name: name.slice(0, MAX.fieldName),
      value: value.slice(0, MAX.fieldValue),
      inline: Boolean(field?.inline),
    });
    added += 1;
  }
  const footer = String(msg.footer ?? '').trim();
  if (footer) embed.setFooter({ text: footer.slice(0, MAX.footer) });
  if (!title && !text && !added) return null;
  embed.setTimestamp();
  return embed;
}

// Renders one notice for one guild (locale-aware). Returns null for kinds this
// bot does not know or an empty message notice.
export function buildNoticeEmbed(locale, notice) {
  const kind = String(notice?.kind ?? '');
  const sid = String(notice?.server_id ?? '');
  if (kind === 'idle') {
    const idleMs = Math.max(0, Number(notice.idle_sec ?? 0)) * 1000;
    const minutesLeft = Math.max(1, Number(notice.minutes ?? 0) || 1);
    const hours = (Number(notice.idle_limit ?? 120) || 120) / 60;
    return autostopWarningEmbed(locale, sid, idleMs, minutesLeft, { hours });
  }
  if (kind === 'stopped') {
    const idleMs = Math.max(0, Number(notice.idle_sec ?? 0)) * 1000;
    return autoStopEmbed(locale, sid, idleMs, { dryRun: Boolean(notice.dry_run) });
  }
  if (kind === 'server_action') {
    if (!sid) return null;
    return serverActionEmbed(locale, sid, String(notice?.action ?? ''));
  }
  if (kind === 'message') return messageEmbed(notice);
  return null;
}

// Delivers one notice. Returns false only when the delivery itself failed
// (Discord/network), so the caller keeps the cursor and retries next cycle.
export async function deliverNotice(client, notice) {
  const channelId = notice?.channel_id != null ? String(notice.channel_id).trim() : '';
  const sid = String(notice?.server_id ?? '');

  if (channelId) {
    const channel = await client.channels.fetch(channelId);
    if (!channel?.isTextBased?.()) {
      log.warn(`notice channel ${channelId} is not text based; skipped`);
      return true;
    }
    const guildId = channel.guildId ?? channel.guild?.id ?? null;
    const embed = buildNoticeEmbed(localeFor(guildId), notice);
    if (!embed) {
      log.debug(`notice kind "${notice.kind}" from ${sid || channelId} skipped (not renderable)`);
      return true;
    }
    await channel.send({ embeds: [embed] });
    return true;
  }

  if (!sid) return true;
  if (!pluginNoticesEnabled(sid)) return true;
  if (!buildNoticeEmbed('en', notice)) {
    log.debug(`notice kind "${notice.kind}" for server ${sid} skipped (not renderable)`);
    return true;
  }
  for (const guild of client.guilds?.cache?.values?.() ?? []) {
    const channelId = feedTarget(guild.id, sid);
    if (!channelId) continue;
    const embed = buildNoticeEmbed(localeFor(guild.id), notice);
    if (!embed) continue;
    try {
      const channel = await client.channels.fetch(channelId);
      if (!channel?.isTextBased?.()) {
        log.warn(`notice channel ${channelId} is not text based; skipped`);
        continue;
      }
      await channel.send({ embeds: [embed] });
    } catch (err) {
      log.warn(`notice delivery for server ${sid} to ${channelId} failed: ${err.message}`);
      return false;
    }
  }
  return true;
}

// One poll pass over every enabled notice source.
export async function tickNotices(client) {
  const state = getState();
  state.noticeCursors ??= {};
  let changed = false;

  for (const source of noticeSources()) {
    const items = await pluginNotices(source);
    const groups = new Map();
    for (const notice of items) {
      const id = Number(notice?.id);
      if (!Number.isFinite(id)) continue;
      const sid = String(notice?.server_id ?? '');
      const channelId = notice?.channel_id != null ? String(notice.channel_id).trim() : '';
      if (!sid && !channelId) continue;
      const target = sid || `channel:${channelId}`;
      const key = `${source}|${target}`;
      const group = groups.get(key) ?? [];
      group.push({ ...notice, id });
      groups.set(key, group);
    }

    for (const [key, group] of groups) {
      group.sort((a, b) => a.id - b.id);
      const maxId = group[group.length - 1].id;
      // First sight of this (source, target): skip whatever was already queued
      // before the bot started watching it.
      if (state.noticeCursors[key] == null) {
        state.noticeCursors[key] = maxId;
        changed = true;
        continue;
      }
      let cursor = state.noticeCursors[key];
      for (const notice of group) {
        if (notice.id <= cursor) continue;
        const ok = await deliverNotice(client, notice);
        if (!ok) break; // retry this notice (and the newer ones) next cycle
        cursor = notice.id;
        state.noticeCursors[key] = cursor;
        changed = true;
      }
    }
  }

  if (changed) save(state);
}