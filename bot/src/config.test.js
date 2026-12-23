import { test } from 'node:test';
import assert from 'node:assert/strict';

const {
  __setConfig, guildConfig, resolveServer, canUseServer, feedTarget, isAnnounceOn, pollTargets,
  pluginNoticesEnabled, localeFor, localeSource, applyPluginNotices, noticeSources,
} = await import('./config.js');
const { t } = await import('./i18n/index.js');

const SERVERS = {
  8: { alias: 'mc-survival', label: 'MC Survival', announce: true },
  2: { alias: 'oceanblock', label: 'OceanBlock' },
};

const GUILDS = {
  defaults: { operatorRoleIds: [], feedChannelId: null, servers: null, locale: 'en' },
  guilds: {
    g1: { feedChannelId: 'chan-default', feeds: { 8: 'chan-eight' }, servers: ['8'], locale: 'es-MX' },
    g2: { operatorRoleIds: ['role-op'] },
  },
};

__setConfig(SERVERS, GUILDS);

test('unknown guild falls back to defaults', () => {
  const cfg = guildConfig('nope');
  assert.deepEqual(cfg.operatorRoleIds, []);
  assert.equal(cfg.feedChannelId, null);
  assert.equal(cfg.servers, null);
});

test('guild config wins over defaults', () => {
  assert.equal(guildConfig('g1').feedChannelId, 'chan-default');
  assert.deepEqual(guildConfig('g2').operatorRoleIds, ['role-op']);
});

test('server resolution accepts id and alias', () => {
  assert.equal(resolveServer('mc-survival'), '8');
  assert.equal(resolveServer('8'), '8');
  assert.equal(resolveServer('MC-SURVIVAL'), '8');
  assert.equal(resolveServer('nope'), null);
});

test('server allowlist per guild', () => {
  assert.equal(canUseServer('g1', '8'), true);
  assert.equal(canUseServer('g1', '2'), false);
  assert.equal(canUseServer('g2', '2'), true); // defaults: all servers
});

test('feed target resolution: per-server channel, then guild channel, then none', () => {
  assert.equal(feedTarget('g1', '8'), 'chan-eight'); // feeds[8] wins over feedChannelId
  assert.equal(feedTarget('g2', '8'), null); // no announce target in g2
  assert.equal(isAnnounceOn('g1', '2'), false);
});

test('a guild only receives the feed of the servers it can see', () => {
  __setConfig(
    { 8: { announce: true }, 2: { announce: true } },
    {
      defaults: {},
      guilds: {
        g1: { servers: ['8'], feedChannelId: 'chan' },
        g2: { servers: null, feedChannelId: 'chan2' },
      },
    },
  );
  assert.equal(feedTarget('g1', '8'), 'chan');
  assert.equal(feedTarget('g1', '2'), null, 'server 2 is not in the g1 allowlist');
  assert.equal(feedTarget('g2', '2'), 'chan2', 'g2 sees every server');

  __setConfig(SERVERS, GUILDS);
});

test('poll targets are the servers flagged with announce', () => {
  assert.deepEqual(pollTargets(), ['8']);
});

test('poll targets include servers with plugin notices even without announce', () => {
  __setConfig({ 8: { announce: true }, 11: { alias: 'sotf', pluginNotices: true }, 4: {} }, GUILDS);
  assert.deepEqual(pollTargets().sort(), ['11', '8']);
  __setConfig(SERVERS, GUILDS);
});

test('locale resolution: guild > defaults > base', () => {
  assert.equal(localeFor('g1'), 'es-MX'); // the guild sets its own language
  assert.equal(localeSource('g1'), 'guild');
  assert.equal(localeFor('g2'), 'en'); // no guild value: falls back to defaults
  assert.equal(localeSource('g2'), 'defaults');

  __setConfig(SERVERS, { defaults: {}, guilds: { g2: {} } });
  assert.equal(localeFor('g2'), 'en', 'no locale anywhere: base language');
  assert.equal(localeSource('g2'), 'base');
  __setConfig(SERVERS, GUILDS);
});

test('an unsupported locale is skipped, never half-served', () => {
  __setConfig(SERVERS, { defaults: { locale: 'en' }, guilds: { g1: { locale: 'de' }, g2: { locale: 'klingon' } } });
  assert.equal(localeFor('g1'), 'en', 'the unsupported value is ignored, defaults apply');
  assert.equal(localeSource('g1'), 'defaults');
  assert.equal(localeFor('g2'), 'en');
  __setConfig(SERVERS, GUILDS);
});

test('locale tags are tolerated in any case or separator, region variants resolve', () => {
  __setConfig(SERVERS, { defaults: {}, guilds: { g1: { locale: 'es_mx' }, g2: { locale: 'es-AR' } } });
  assert.equal(localeFor('g1'), 'es-MX');
  assert.equal(localeFor('g2'), 'es-AR', 'the tag the user asked for is kept');
  assert.equal(t(localeFor('g2'), 'errors.commandFailed', { message: 'boom' }), 'El comando falló: boom');
  __setConfig(SERVERS, GUILDS);
});

test('pluginNoticesEnabled follows the server pluginNotices flag', () => {
  __setConfig({ 11: { alias: 'sotf', pluginNotices: true }, 9: { alias: 'cuervitos' } }, GUILDS);
  assert.equal(pluginNoticesEnabled('11'), true);
  assert.equal(pluginNoticesEnabled('9'), false);
  assert.equal(pluginNoticesEnabled('99'), false);
  assert.deepEqual(pollTargets(), ['11'], 'un server solo-notices entra al sondeo');
  __setConfig(SERVERS, GUILDS);
});

test('noticeSources defaults to autostop and follows the notices section', () => {
  applyPluginNotices(null);
  assert.deepEqual(noticeSources(), ['autostop']);

  applyPluginNotices({ sources: { autostop: { enabled: false }, power: { enabled: true } } });
  assert.deepEqual(noticeSources(), ['power']);

  applyPluginNotices({ sources: { 'Bad Id!': { enabled: true }, ok_id: {} } });
  assert.deepEqual(noticeSources(), ['ok_id'], 'invalid plugin ids are ignored and enabled defaults to true');

  applyPluginNotices(null);
});