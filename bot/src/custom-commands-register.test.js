// Per-guild registration of config commands: a guild's set is replaced on every
// apply and cleared in Discord when its last command goes away (the panel can
// edit the commands section while the bot is running).
import './test-config.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const {
  __resetRegisteredGuildsForTests, __setCustomCommands, registerGuildCommands,
} = await import('./custom-commands.js');

function fakeRest() {
  const calls = [];
  return {
    calls,
    rest: {
      put: async (route, { body }) => {
        calls.push({ route, body });
        return (body ?? []).map((c) => ({ name: c.name, id: `id-${c.name}` }));
      },
    },
  };
}

test('registerGuildCommands registers per guild and clears a guild whose commands went away', async () => {
  __resetRegisteredGuildsForTests();
  try {
    __setCustomCommands({
      guilds: { g1: { whitelist: { description: 'Whitelist', template: 'whitelist reload' } } },
    });
    const { rest, calls } = fakeRest();

    await registerGuildCommands({ rest, appId: 'app', builtinNames: ['help'] });
    assert.equal(calls.length, 1);
    assert.match(calls[0].route, /g1\/commands$/);
    assert.equal(calls[0].body.length, 1);
    assert.equal(calls[0].body[0].name, 'whitelist');

    // The config commands are removed: the next apply clears the guild's set.
    __setCustomCommands({ guilds: {} });
    await registerGuildCommands({ rest, appId: 'app', builtinNames: ['help'] });
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1].body, []);

    // Still nothing to clear: no extra Discord call.
    await registerGuildCommands({ rest, appId: 'app', builtinNames: ['help'] });
    assert.equal(calls.length, 2);
  } finally {
    __setCustomCommands(null);
    __resetRegisteredGuildsForTests();
  }
});

test('a failed Discord call does not mark the guild as registered', async () => {
  __resetRegisteredGuildsForTests();
  try {
    __setCustomCommands({
      guilds: { g2: { reload: { description: 'Reload', template: 'whitelist reload' } } },
    });
    const routes = [];
    const rest = {
      put: async (route) => {
        routes.push(route);
        throw new Error('Missing Access');
      },
    };
    await registerGuildCommands({ rest, appId: 'app', builtinNames: ['help'] });
    assert.equal(routes.length, 1);

    // Next apply retries the PUT instead of trying to clear the guild.
    await registerGuildCommands({ rest, appId: 'app', builtinNames: ['help'] });
    assert.equal(routes.length, 2);
    assert.ok(routes.every((route) => /g2\/commands$/.test(route)));
  } finally {
    __setCustomCommands(null);
    __resetRegisteredGuildsForTests();
  }
});
