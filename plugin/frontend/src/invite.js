// OAuth2 invite link for the bot. The application id comes from the bot's
// presence (presence.app.id), so the link can be built from the panel without
// asking the user for anything.
export const INVITE_PERMISSIONS = '104960'; // View Channels, Send Messages, Embed Links, Read Message History
export const INVITE_SCOPES = 'bot applications.commands';

export function buildInviteUrl(appId) {
  const id = String(appId ?? '').trim();
  if (!/^[0-9]{5,}$/.test(id)) return '';
  return `https://discord.com/api/oauth2/authorize?client_id=${encodeURIComponent(id)}&permissions=${INVITE_PERMISSIONS}&scope=${encodeURIComponent(INVITE_SCOPES)}`;
}
