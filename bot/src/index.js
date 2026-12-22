import { Client, GatewayIntentBits, Events, MessageFlags } from 'discord.js';
import { startWatcher } from './watcher.js';
import { startEventWatch } from './event-watch.js';
import { loadCommands } from './registry.js';
import { guildCommand, registerGuildCommands } from './custom-commands.js';
import { resolveAppId } from './discord-app.js';
import { save, getState } from './state.js';
import { localeFor } from './config.js';
import { appliedRevisionOf, startConfigPolling, syncConfig } from './config-source.js';
import { startPresence } from './presence.js';
import { startInbox } from './inbox.js';
import { t } from './i18n/index.js';
import { log } from './logger.js';

function requireEnv() {
  const missing = ['DISCORD_TOKEN', 'GAMEAP_TOKEN'].filter((key) => !process.env[key]);
  if (missing.length) {
    log.error(`missing required environment variables: ${missing.join(', ')}`);
    process.exit(1);
  }
  if (!process.env.BOT_CONFIG_TOKEN) {
    log.warn('BOT_CONFIG_TOKEN is not set: presence, panel actions and override writes are disabled');
  }
}

async function main() {
  requireEnv();

  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  client.commands = await loadCommands();
  // Config commands (the commands section served by the panel plugin) are per
  // guild, so they are looked up by guild at dispatch time instead of living in
  // the global map.
  const builtinNames = [...client.commands.keys()];
  const resolveCommand = (guildId, name) =>
    client.commands.get(name) ?? guildCommand(guildId, name, builtinNames);
  log.info(`loaded ${client.commands.size} commands`);

  client.on(Events.InteractionCreate, async (interaction) => {
    if (interaction.isAutocomplete()) {
      const command = resolveCommand(interaction.guildId, interaction.commandName);
      try {
        if (command?.autocomplete) await command.autocomplete(interaction);
        else await interaction.respond([]);
      } catch (err) {
        log.warn(`autocomplete failed: ${err.message}`);
      }
      return;
    }

    if (!interaction.isChatInputCommand()) return;
    const command = resolveCommand(interaction.guildId, interaction.commandName);
    if (!command) return;

    try {
      await command.execute(interaction);
    } catch (err) {
      log.error(`/${interaction.commandName} failed: ${err.message}`);
      const payload = {
        content: t(localeFor(interaction.guildId), 'errors.commandFailed', { message: err.message }).slice(
          0,
          1900,
        ),
        flags: MessageFlags.Ephemeral,
      };
      if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
      else await interaction.reply(payload).catch(() => {});
    }
  });

  // Events.ClientReady exists on current discord.js; fall back for older builds.
  const readyEvent = Events.ClientReady ?? 'ready';
  client.once(readyEvent, async () => {
    log.info(`logged in as ${client.user.tag} — ${client.guilds.cache.size} guild(s)`);

    // Configuration: the panel plugin `discordconfig` is the only source of
    // truth. If it is unreachable or empty the bot keeps running and retries on
    // the next poll (empty config = no servers/guilds until onboarding).
    const initial = await syncConfig({ initial: true });
    if (initial.applied) {
      log.info(`config from the panel plugin applied (revision ${initial.revision})`);
    }

    startWatcher(client);
    // No-op unless the event section is enabled.
    let eventHandle = startEventWatch(client);

    // Config commands are registered per guild, which is instant (no global
    // propagation) and keeps them scoped. Failure here must not stop the bot.
    const appId = await resolveAppId(client.rest).catch((err) => {
      log.warn(`config commands not registered: ${err.message}`);
      return null;
    });
    const registerCommands = async () => {
      if (!appId) return { ok: false, error: 'application id unavailable' };
      try {
        await registerGuildCommands({ rest: client.rest, appId, builtinNames });
        return { ok: true };
      } catch (err) {
        log.warn(`config commands not registered: ${err.message}`);
        return { ok: false, error: err.message };
      }
    };
    await registerCommands();

    // Presence + panel action inbox (best effort; need BOT_CONFIG_TOKEN).
    const presence = startPresence(client);

    // Hot reload: a configuration saved in the panel is applied on the next
    // poll (or immediately via the inbox `sync_now` action), without restarting.
    const applyFromPanel = async (result) => {
      const changed = Object.entries(result.changes ?? {})
        .filter(([, moved]) => moved)
        .map(([name]) => name);
      log.info(`config applied from the panel (revision ${result.revision}): ${changed.join(', ') || 'no changes'}`);
      if (result.changes?.commands) await registerCommands();
      if (result.changes?.event) {
        eventHandle?.stop?.();
        eventHandle = startEventWatch(client);
      }
      await presence.publish();
      return { applied: true, revision: result.revision };
    };
    startConfigPolling(applyFromPanel);

    startInbox(client, {
      syncNow: async () => {
        const result = await syncConfig();
        if (result.applied) return applyFromPanel(result);
        return { applied: false, revision: result.revision ?? appliedRevisionOf(), unchanged: Boolean(result.unchanged) };
      },
      reregister: registerCommands,
    });

    // Log what we can see the moment we are invited, so the panel onboarding
    // (and its name pickers) can be filled with real ids instead of guessing.
    client.on(Events.GuildCreate, async (guild) => {
      try {
        let channels = guild.channels.cache;
        if (!channels.size) channels = await guild.channels.fetch();
        const text = [...channels.values()]
          .filter((c) => c.isTextBased?.() && !c.isThread?.())
          .slice(0, 25)
          .map((c) => `#${c.name}(${c.id})`)
          .join(' ');
        log.info(`joined guild ${guild.name} (${guild.id}) — text channels: ${text}`);
        log.info('add it in the Discord Bot page of the panel (or finish the onboarding there)');
        await presence.publish();
      } catch (err) {
        log.warn(`joined guild ${guild?.id} but could not list its channels: ${err.message}`);
      }
    });
    client.on(Events.GuildDelete, () => {
      presence.publish().catch(() => {});
    });
  });

  const shutdown = async (signal) => {
    log.info(`${signal} received, shutting down`);
    save(getState()); // flush lo que el watcher ya persistió
    await client.destroy();
    process.exit(0);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  await client.login(process.env.DISCORD_TOKEN);
}

main().catch((err) => {
  log.error('fatal:', err.stack ?? err.message);
  process.exit(1);
});
