# Custom commands (RCON shortcuts)

The panel plugin's **Commands** section (`sections.commands` of the config bundle, edited at
**Admin → Discord Bot → Commands**) adds slash commands **per guild** that send one RCON command
each: instead of typing the whole `/rcon` line, an operator runs `/modcommand add player: Steve`
and the bot sends `modcommand add Steve` to the panel. It is meant for mod or console commands a
guild uses often.

## Shape

```json
{
  "guilds": {
    "<guild id>": {
      "modcommand": {
        "description": "Mod command, as a single slash command",
        "server": "8",
        "ephemeral": true,
        "subcommands": {
          "add": {
            "description": "Add a player",
            "template": "modcommand add {player}",
            "options": [
              {
                "name": "player",
                "type": "string",
                "required": true,
                "description": "Player name",
                "source": "players",
                "pattern": "^[A-Za-z0-9_]{3,16}$"
              }
            ]
          },
          "reload": { "description": "Reload from file", "template": "modcommand reload" }
        }
      }
    }
  }
}
```

| Field | Meaning |
|---|---|
| `description` | Command description `Discord` shows, up to 100 characters |
| `server` | Id from the panel's `servers` section. Without it the command gets a `server` option with autocomplete |
| `ephemeral` | `true` → only the person who ran it sees the reply |
| `hidden` | `true` → registered hidden from non-admins (`default_member_permissions` `"0"`) |
| `subcommands` | Map of subcommand → `{ "description", "template", "options" }`. Leave it out and put `template` + `options` at the top level for a command without subcommands |
| `template` | The RCON line, with `{option}` holes. No line breaks and no `;` |
| `templates` | A pipeline: several RCON lines sent in order with the same arguments (add and then reload). Use it **or** `template`, never both |
| `options[]` | `name`, `type` (`string`, `integer`, `boolean`), `description`, `required`, `source` (`"players"` autocompletes the players online), `pattern`, `min`, `max` |

The plugin validates names (lowercase pattern, no collision with a built-in command), the `server`
id, template placeholders vs options and the RCON safety rules (no `;` or line breaks) before saving.
Details of the editor and validation are in [plugin/README.md](../../plugin/README.md).

## Registration

Custom commands are registered **per guild**: the bot sends that guild its own command set, so they
appear in seconds (no wait for a global command to propagate) and only in the guild that defines
them. The built-in commands keep their global registration from `npm run deploy`.

- The bot registers them at startup and again whenever the `commands` section changes (a saved
  section bumps the revision and the page queues `sync_now`, or the next config poll applies it) —
  no container restart. The panel also exposes a `reregister_commands` action.
- A custom command may not reuse a built-in name.
- Do **not** run `npm run deploy --guild <id>` in a guild with custom commands: it replaces that
  guild's set and removes them until the next reload/restart.

## Who may run it

The same gate as `/rcon`: `commandRoles.<command>` → `operatorRoleIds` → everyone, plus the
Administrator bypass. Because that gate is what enforces it, custom commands are registered
**visible** and need no grant in Server Settings → Integrations. `"hidden": true` is the only
exception (it registers the command with `default_member_permissions: "0"`); if you use it and want
non-admins to see the command, grant the roles by hand in the client.

## Safety

- The template is the only thing that reaches RCON, and it takes typed arguments — never free text.
- Empty arguments, line breaks and `;` are refused, values are trimmed, and the rendered command is
  capped at 512 characters: the same rules `/rcon` applies.
- A pipeline (`templates`) runs in order and stops at the first failure; the reply names the line
  that failed, so a half-done action is never silent.
- `pattern` validates a value before it is rendered.
- Every run is logged with the command, the target server and who ran it.

## Verification

At startup and after a reload the bot logs what it registered:

```text
registered 1 config command(s) in guild 123456789012345678: /modcommand
```

A definition the bot cannot use is skipped with its reason (`docker compose logs gameap-bot`)
instead of stopping the bot. Custom commands do not show up in `/help`, which lists the built-ins.

## Common problems

| Symptom | Cause |
|---|---|
| The command is not in the picker | The definition was skipped: the log says why (bad name, `server` not in the panel's `servers` section, a `{hole}` with no matching option…) |
| `Invalid value for \`player\`` | The value is empty or does not match `pattern` |
| `That server is not available in this Discord server` | That guild's `servers` list in the panel does not include the server |
| It vanished after a deploy | `npm run deploy --guild` replaced the guild's command set: restart the bot or trigger a re-register |
| Changes don't appear | The panel save didn't reach the bot: check `sync_now`/`BOT_CONFIG_TOKEN` and the logs for a reload |