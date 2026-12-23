import { SlashCommandBuilder, InteractionContextType } from 'discord.js';
import { serverStatus, rconFeatures, playerNames, pluginReadyState } from '../gameap.js';
import { statusEmbed, readyStateOf } from '../embeds.js';
import { autocompleteServers, resolveServerOption } from '../control.js';
import { localeFor } from '../config.js';
import { localizeCommand, localizeOption } from '../i18n/commands.js';

export const data = localizeCommand(
  new SlashCommandBuilder()
    .setName('status')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((option) =>
      localizeOption(
        option.setName('server').setRequired(true).setAutocomplete(true),
        'status',
        'server',
      ),
    ),
  'status',
);

export const autocomplete = autocompleteServers;

export const help = {
  examples: ['/status mc-survival', '/status 8'],
};

export async function execute(interaction) {
  const serverId = await resolveServerOption(interaction);
  if (!serverId) return;

  await interaction.deferReply();

  const status = await serverStatus(serverId).catch(() => null);
  const features = await rconFeatures(serverId).catch(() => null);
  let players = null;
  if (status?.processActive && features?.playersList) {
    players = await playerNames(serverId).catch(() => null);
  }

  await interaction.editReply({
    embeds: [
      statusEmbed(
        localeFor(interaction.guildId),
        serverId,
        status,
        players,
        features,
        readyStateOf(await pluginReadyState(), serverId),
      ),
    ],
  });
}
