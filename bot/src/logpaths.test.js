import test from 'node:test';
import assert from 'node:assert/strict';

import { buildAutoLogPath } from './logpaths.js';

test('buildAutoLogPath derives the game log under the server dir from the panel data', () => {
  assert.equal(
    buildAutoLogPath({ dir: 'servers/forest', game_id: 'sotf' }),
    '/gameap/servers/forest/config/logs/sotf_log_*.txt',
  );
  assert.equal(
    buildAutoLogPath({ dir: 'utt/cuervitos-mc', game_id: 'minecraft' }),
    '/gameap/utt/cuervitos-mc/logs/latest.log',
  );
  assert.equal(
    buildAutoLogPath({ dir: '/plebes/oceanblock/', game: { code: 'minecraft' } }, '/data/'),
    '/data/plebes/oceanblock/logs/latest.log',
  );
});

test('buildAutoLogPath returns null for unknown games, missing dir or traversal', () => {
  assert.equal(buildAutoLogPath({ dir: 'plebes/plebatale', game_id: 'hytale' }), null);
  assert.equal(buildAutoLogPath({ dir: '', game_id: 'minecraft' }), null);
  assert.equal(buildAutoLogPath({ game_id: 'minecraft' }), null);
  assert.equal(buildAutoLogPath({ dir: '../etc', game_id: 'minecraft' }), null);
  assert.equal(buildAutoLogPath({ dir: 'utt//cuervitos', game_id: 'minecraft' }), null);
  assert.equal(buildAutoLogPath(null), null);
});
