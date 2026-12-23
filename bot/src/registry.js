// Single source of truth for the command set: index.js, deploy-commands.js and
// /help all read the same modules, so help can never drift from reality.

import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const COMMANDS_DIR = join(here, 'commands');

// Commands that go through the operator guard: guardOperator() directly
// (`/rcon`) or via runControl()
// (`/start`, `/stop`, `/restart`), both in src/control.js. They are registered
// like every other built-in command (visible in Discord, no
// default_member_permissions): the gate runs at runtime and answers with an
// ephemeral "not allowed" message when the member's roles (panel
// `commandRoles` / `operatorRoleIds`) or the Administrator flag do not allow it.
// The bot cannot write per-guild command permissions (Discord answers 403 for
// bot tokens), so hiding commands in Discord would force every guild to grant
// roles by hand in Server Settings -> Integrations; the panel is the only place
// permissions are configured.
//
// src/gating.test.js checks this list against the sources that actually call the
// guard, so a new gated command cannot silently skip the runtime check.
export const GATED_COMMANDS = Object.freeze([
  'start',
  'stop',
  'restart',
  'rcon',
]);

export const isGated = (name) => GATED_COMMANDS.includes(name);

// REST body for the command registration. Built-in commands (gated included)
// are visible to everyone; the operator gate is enforced at runtime by the bot.
export function deployBody(commands) {
  return [...commands.values()].map((mod) => mod.data.toJSON());
}

export async function loadCommands() {
  const commands = new Map();
  for (const file of readdirSync(COMMANDS_DIR).filter((f) => f.endsWith('.js'))) {
    const mod = await import(pathToFileURL(join(COMMANDS_DIR, file)).href);
    if (mod.data && mod.execute) commands.set(mod.data.name, mod);
  }
  return commands;
}

// "/start <server> [note]" built from the builder's own options.
export function usageOf(mod) {
  const json = mod.data.toJSON();
  const args = (json.options ?? [])
    .map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`))
    .join(' ');
  return `/${json.name}${args ? ` ${args}` : ''}`;
}