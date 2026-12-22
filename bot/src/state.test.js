import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'gameap-bot-state-'));
process.env.STATE_FILE = join(dir, 'state.json');

const { diff, load, save, getState, __resetStateForTests, recordControl } = await import('./state.js');

test('first poll is a silent baseline', () => {
  const result = diff(undefined, ['A', 'B']);
  assert.deepEqual(result, { joins: [], leaves: [], baseline: true });
});

test('detects joins and leaves between two polls', () => {
  const result = diff({ initialized: true, players: ['A', 'B'] }, ['B', 'C']);
  assert.deepEqual(result.joins, ['C']);
  assert.deepEqual(result.leaves, ['A']);
  assert.equal(result.baseline, false);
});

test('no changes means no announcements', () => {
  const result = diff({ initialized: true, players: ['A'] }, ['A']);
  assert.deepEqual(result.joins, []);
  assert.deepEqual(result.leaves, []);
});

test('state round-trips through disk with the expected shape', () => {
  const state = load();
  assert.deepEqual(state.servers, {});
  assert.deepEqual(state.feeds, {});
  assert.deepEqual(state.noticeCursors, {});
  assert.equal(state.lastInboxId, 0);

  state.servers['8'] = { players: ['A'], initialized: true, unknown: false };
  state.noticeCursors['autostop|8'] = 42;
  state.lastInboxId = 7;
  save(state);

  const reloaded = load();
  assert.deepEqual(reloaded.servers['8'].players, ['A']);
  assert.equal(reloaded.servers['8'].initialized, true);
  assert.equal(reloaded.noticeCursors['autostop|8'], 42);
  assert.equal(reloaded.lastInboxId, 7);
});

test('getState memoizes: watcher, inbox and commands share one object', () => {
  __resetStateForTests();
  const a = getState();
  const b = getState();
  assert.equal(a, b, 'mismo objeto en memoria');
  // refleja lo que hay en disco (el test anterior guardó el servidor 8)
  assert.deepEqual(a.servers['8'].players, ['A']);
});

test('recordControl stamps the last control marker on the shared state', () => {
  const st = recordControl('8', 'start', 1_700_000_000_000);
  assert.equal(st.lastControlAt, 1_700_000_000_000);
  assert.equal(st.lastControlAction, 'start');
  assert.equal(getState().servers['8'].lastControlAt, 1_700_000_000_000);
  assert.equal(recordControl('nuevo', 'restart', 1).players !== undefined, true);
});
