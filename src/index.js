import { Client, GatewayIntentBits, Events, MessageFlags } from 'discord.js';
import { startWatcher } from './watcher.js';
import { startPowerWatch } from './power-watch.js';
import { startEventWatch } from './event-watch.js';
import { loadCommands } from './registry.js';
import { guildCommand, registerGuildCommands } from './custom-commands.js';
import { resolveAppId } from './discord-app.js';
import { save, loadFeeds, loadAutoStop, loadLocales, getState } from './state.js';
import {
  setOverrides, setAutoStopOverrides, setLocaleOverrides, localeFor, configSource,
} from './config.js';
import { syncConfig, startConfigPolling, publishDiscordMeta } from './config-source.js';
import { t } from './i18n/index.js';
import { log } from './logger.js';

function requireEnv() {
  const missing = ['DISCORD_TOKEN', 'GAMEAP_TOKEN'].filter((key) => !process.env[key]);
  if (missing.length) {
    log.error(`missing required environment variables: ${missing.join(', ')}`);
    process.exit(1);
  }
}

async function main() {
  requireEnv();
  setOverrides(loadFeeds());
  setAutoStopOverrides(loadAutoStop());
  setLocaleOverrides(loadLocales());

  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  client.commands = await loadCommands();
  // Config commands (config/commands.json, or the commands section served by
  // the panel plugin) are per guild, so they are looked up by guild at dispatch
  // time instead of living in the global map.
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

    // Configuration: the panel plugin `discordconfig` is the source of truth; the
    // local config/*.json files are the bootstrap and the fallback while the
    // plugin is not installed, not seeded or unreachable.
    const initial = await syncConfig({ initial: true });
    if (configSource() === 'plugin') {
      log.info(`config source: panel plugin (revision ${initial.revision})`);
    } else {
      // Files mode: the runtime overrides come from the local data/ files too.
      setOverrides(loadFeeds());
      setAutoStopOverrides(loadAutoStop());
      setLocaleOverrides(loadLocales());
      log.info(
        `config source: local files${initial.error === 'unavailable' ? ' (panel plugin unreachable)' : ''}`,
      );
    }

    startWatcher(client);
    // No-op unless config enables it (panel plugin power section or config/power.json).
    let powerHandle = startPowerWatch(client);
    // No-op unless config enables it (panel plugin event section or config/event.json).
    let eventHandle = startEventWatch(client);

    // Config commands are registered per guild, which is instant (no global
    // propagation) and keeps them scoped. Failure here must not stop the bot.
    const appId = await resolveAppId(client.rest).catch((err) => {
      log.warn(`config commands not registered: ${err.message}`);
      return null;
    });
    const registerCommands = async () => {
      if (!appId) return;
      try {
        await registerGuildCommands({ rest: client.rest, appId, builtinNames });
      } catch (err) {
        log.warn(`config commands not registered: ${err.message}`);
      }
    };
    await registerCommands();

    // Guild, channel and role names for the panel page (best effort).
    await publishDiscordMeta(client);

    // Hot reload: a configuration saved in the panel is applied on the next
    // poll, without restarting the container.
    startConfigPolling(async (result) => {
      const changed = Object.entries(result.changes ?? {})
        .filter(([, moved]) => moved)
        .map(([name]) => name);
      log.info(`config applied from the panel (revision ${result.revision}): ${changed.join(', ') || 'no changes'}`);
      if (result.changes?.commands) await registerCommands();
      if (result.changes?.power) {
        powerHandle?.stop?.();
        powerHandle = startPowerWatch(client);
      }
      if (result.changes?.event) {
        eventHandle?.stop?.();
        eventHandle = startEventWatch(client);
      }
    });
  });

  // Log what we can see the moment we are invited, so the bot configuration can
  // be filled with real ids instead of guessing.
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
      log.info(`add guild "${guild.id}" in the Discord Bot Config page (or guilds.json), or run /feed <server> on in the target channel`);
      await publishDiscordMeta(client);
    } catch (err) {
      log.warn(`joined guild ${guild?.id} but could not list its channels: ${err.message}`);
    }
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
