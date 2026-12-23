import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readyStateOf, serversEmbed, stateEmoji, statusEmbed } from './embeds.js';

const en = JSON.parse(readFileSync(new URL('./i18n/locales/en.json', import.meta.url), 'utf8'));
const es = JSON.parse(readFileSync(new URL('./i18n/locales/es-MX.json', import.meta.url), 'utf8'));

const field = (embed, name) => embed.data.fields?.find((f) => f.name === name);
const stateField = (embed) => field(embed, en.embeds.status.state);

test('readyStateOf accepts only entries with a string state', () => {
  assert.deepEqual(readyStateOf({ 9: { state: 'starting' } }, 9), { state: 'starting' });
  assert.equal(readyStateOf({ 9: { state: 3 } }, 9), undefined);
  assert.equal(readyStateOf({ 9: 'starting' }, 9), undefined);
  assert.equal(readyStateOf(null, 9), undefined);
  assert.equal(readyStateOf(undefined, 9), undefined);
  assert.equal(readyStateOf({}, 9), undefined);
});

test('stateEmoji refines the process state', () => {
  const live = { process_active: true };
  const dead = { process_active: false };
  assert.equal(stateEmoji(live, { state: 'starting' }), '🟠');
  assert.equal(stateEmoji(live, { state: 'ready' }), '🟢');
  assert.equal(stateEmoji(live, undefined), '🟢');
  assert.equal(stateEmoji(dead, { state: 'failed' }), '🔴');
  assert.equal(stateEmoji(dead, { state: 'starting' }), '⚪');
  assert.equal(stateEmoji(dead, undefined), '⚪');
  // A dead process whose stale snapshot still says ready stays plain stopped.
  assert.equal(stateEmoji(dead, { state: 'ready' }), '⚪');
});

test('statusEmbed shows loading while the process boots', () => {
  const embed = statusEmbed('en', 9, { processActive: true }, [], { rcon: true }, { state: 'starting' });
  assert.equal(stateField(embed).value, en.embeds.status.loading);
  assert.equal(embed.data.color, 0xfee75c);
});

test('statusEmbed shows load failure when the process died mid-load', () => {
  const embed = statusEmbed('en', 9, { processActive: false }, null, null, { state: 'failed' });
  assert.equal(stateField(embed).value, en.embeds.status.loadFailed);
  assert.equal(embed.data.color, 0xed4245);
});

test('statusEmbed keeps the plain states without the plugin', () => {
  const running = statusEmbed('en', 9, { processActive: true }, [], { rcon: true });
  assert.equal(stateField(running).value, en.embeds.status.running);
  const stopped = statusEmbed('en', 9, { processActive: false }, null, null);
  assert.equal(stateField(stopped).value, en.embeds.status.stopped);
  // unknown/ready refine nothing.
  const ready = statusEmbed('en', 9, { processActive: true }, [], { rcon: true }, { state: 'ready' });
  assert.equal(stateField(ready).value, en.embeds.status.running);
  const unknown = statusEmbed('en', 9, { processActive: true }, [], { rcon: true }, { state: 'unknown' });
  assert.equal(stateField(unknown).value, en.embeds.status.running);
});

test('statusEmbed localizes the loading state', () => {
  const embed = statusEmbed('es-MX', 9, { processActive: true }, [], { rcon: true }, { state: 'starting' });
  assert.equal(field(embed, es.embeds.status.state).value, es.embeds.status.loading);
});

test('serversEmbed marks loading and failed servers', () => {
  const servers = [
    { id: 9, name: 'Cuervitos MC', game_id: 'minecraft', server_ip: '10.0.0.1', server_port: 25565, process_active: true },
    { id: 11, name: 'te fores', game_id: 'sotf', server_ip: '10.0.0.1', server_port: 8777, process_active: false },
  ];
  const readyStates = { 9: { state: 'starting' }, 11: { state: 'failed' } };
  const embed = serversEmbed('en', servers, readyStates);
  assert.match(embed.data.description, /🟠/);
  assert.match(embed.data.description, /🔴/);
  // Without the snapshot the emojis are the plain process ones.
  const plain = serversEmbed('en', servers);
  assert.match(plain.data.description, /🟢/);
  assert.match(plain.data.description, /⚪/);
  assert.doesNotMatch(plain.data.description, /🟠|🔴/);
});
