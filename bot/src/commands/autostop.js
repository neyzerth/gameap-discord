import { SlashCommandBuilder, InteractionContextType } from 'discord.js';
import { autocompleteServers, guardOperator, resolveServerOption } from '../control.js';
import { autoStopConfig, localeFor } from '../config.js';
import { writeOverride } from '../overrides.js';
import { getState } from '../state.js';
import { evaluateIdle } from '../autostop.js';
import { autostopStatusEmbed } from '../embeds.js';
import { localizeCommand, localizeOption } from '../i18n/commands.js';

export const data = localizeCommand(
  new SlashCommandBuilder()
    .setName('autostop')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((option) =>
      localizeOption(
        option.setName('server').setRequired(true).setAutocomplete(true),
        'autostop',
        'server',
      ),
    )
    .addIntegerOption((option) =>
      localizeOption(option.setName('hours').setMinValue(0).setMaxValue(168), 'autostop', 'hours'),
    )
    .addIntegerOption((option) =>
      localizeOption(option.setName('warn').setMinValue(0).setMaxValue(120), 'autostop', 'warn'),
    ),
  'autostop',
);

export const autocomplete = autocompleteServers;

export const help = {
  examples: [
    '/autostop mc-survival',
    '/autostop mc-survival hours:2 warn:15',
    '/autostop mc-survival hours:2 warn:0',
    '/autostop mc-survival hours:0',
  ],
};

function statusView(serverId, guildId, locale) {
  const cfg = autoStopConfig(serverId);
  const idle = getState().servers[String(serverId)]?.idle;
  const verdict = evaluateIdle(idle, cfg, { nowMs: Date.now() });
  return autostopStatusEmbed(locale, serverId, cfg, {
    idleMs: verdict.idleMs,
    minutesLeft: Number.isFinite(verdict.remainingMs) ? verdict.remainingMs : null,
    guildId,
  });
}

export async function execute(interaction) {
  if (!(await guardOperator(interaction))) return;
  const serverId = await resolveServerOption(interaction);
  if (!serverId) return;

  const locale = localeFor(interaction.guildId);
  const hours = interaction.options.getInteger('hours');
  const warn = interaction.options.getInteger('warn');

  if (hours === null && warn === null) {
    await interaction.reply({ embeds: [statusView(serverId, interaction.guildId, locale)] });
    return;
  }

  // Mismo patrón que /feed: override de ejecución (panel plugin o archivo local).
  const key = String(serverId);
  if (hours === 0) {
    await writeOverride('autostop', key, null);
  } else {
    const base = autoStopConfig(serverId) ?? { hours: 2, warnMinutes: 15 };
    await writeOverride('autostop', key, {
      hours: hours ?? base.hours,
      warnMinutes: warn ?? base.warnMinutes,
    });
  }

  await interaction.reply({ embeds: [statusView(serverId, interaction.guildId, locale)] });
}
