// Keeps the notices fixtures aligned with contract/notices.schema.json: the
// fields the bot renders must exist in the published schema and the examples
// must respect its limits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildNoticeEmbed, messageEmbed } from './notices.js';

const schema = JSON.parse(readFileSync(new URL('../../contract/notices.schema.json', import.meta.url), 'utf8'));
const noticeProps = schema.properties.items.items.properties;
const messageProps = noticeProps.message.properties;

test('the notices schema requires items with id and kind', () => {
  assert.deepEqual(schema.required, ['items']);
  assert.deepEqual(schema.properties.items.items.required, ['id', 'kind']);
});

test('every field the bot renders for idle/stopped/message is in the schema', () => {
  const idle = { id: 1, kind: 'idle', at: 1, server_id: 9, idle_sec: 1200, minutes: 5, idle_limit: 120 };
  const stopped = { id: 2, kind: 'stopped', at: 2, server_id: 9, idle_sec: 7200, dry_run: false };
  const message = {
    id: 3, kind: 'message', at: 3, channel_id: '222',
    message: { title: 'T', text: 'X', color: '#f59e0b', url: 'https://example.com',
      fields: [{ name: 'n', value: 'v', inline: true }], footer: 'f' },
  };
  for (const notice of [idle, stopped, message]) {
    for (const key of Object.keys(notice)) {
      assert.ok(key in noticeProps, `notice field ${key} is missing from the schema`);
    }
  }
  for (const key of Object.keys(message.message)) {
    assert.ok(key in messageProps, `message field ${key} is missing from the schema`);
  }
  for (const key of Object.keys(message.message.fields[0])) {
    assert.ok(key in messageProps.fields.items.properties, `field ${key} is missing from the schema`);
  }
});

test('the notice fixtures respect the schema limits and render', () => {
  const limits = {
    title: messageProps.title.maxLength,
    text: messageProps.text.maxLength,
    footer: messageProps.footer.maxLength,
    fields: messageProps.fields.maxItems,
    fieldName: messageProps.fields.items.properties.name.maxLength,
    fieldValue: messageProps.fields.items.properties.value.maxLength,
  };
  const fixture = { id: 4, kind: 'message', at: 4, message: {
    title: 'UPS en batería', text: 'El UPS reporta 20% de carga', color: 'f59e0b',
    fields: [{ name: 'UPS', value: 'cyberpower', inline: true }], footer: 'Plugin de energía',
  } };
  assert.ok(fixture.message.title.length <= limits.title);
  assert.ok(fixture.message.text.length <= limits.text);
  assert.ok(fixture.message.footer.length <= limits.footer);
  assert.ok(fixture.message.fields.length <= limits.fields);
  for (const f of fixture.message.fields) {
    assert.ok(f.name.length <= limits.fieldName && f.value.length <= limits.fieldValue);
  }
  assert.ok(messageEmbed(fixture), 'message fixture must render');
  assert.ok(buildNoticeEmbed('en', { id: 5, kind: 'idle', server_id: '9', idle_sec: 600, minutes: 5, idle_limit: 120 }));
  assert.ok(buildNoticeEmbed('en', { id: 6, kind: 'stopped', server_id: '9', idle_sec: 600 }));
});

test('the schema documents exactly the kinds the bot renders', () => {
  for (const kind of ['idle', 'stopped', 'message']) {
    assert.match(noticeProps.kind.description, new RegExp(kind));
  }
});
