import test from 'node:test';
import assert from 'node:assert/strict';
import { createOffscreenParser } from '../background/parse-in-offscreen.js';

function setup({ existing = false, createError = false, response = { ok: true, repos: [{ fullName: 'a/b' }] }, send } = {}) {
  const calls = [];
  const api = {
    runtime: {
      getURL: path => `chrome-extension://test/${path}`,
      getContexts: async () => { calls.push('contexts'); return existing ? [{}] : []; },
      sendMessage: async message => { calls.push(message.type); return send ? send() : response; }
    },
    offscreen: {
      createDocument: async () => { calls.push('create'); if (createError) throw new Error('private detail'); },
      closeDocument: async () => { calls.push('close'); }
    }
  };
  return { calls, parse: createOffscreenParser(api, 10) };
}

test('offscreen creates, parses, closes and can recreate on the next refresh', async () => {
  const env = setup();
  assert.deepEqual(await env.parse('<html>'), [{ fullName: 'a/b' }]);
  await env.parse('<html>');
  assert.deepEqual(env.calls, ['contexts', 'create', 'PARSE_TRENDING', 'close', 'contexts', 'create', 'PARSE_TRENDING', 'close']);
});

test('existing offscreen is reused; parser diagnostic survives serialization', async () => {
  const env = setup({ existing: true, response: { ok: false, diagnostic: { stage: 'parse', code: 'empty' } } });
  await assert.rejects(env.parse('invalid'), error => error.diagnostic.stage === 'parse' && error.diagnostic.code === 'empty');
  assert.deepEqual(env.calls, ['contexts', 'PARSE_TRENDING', 'close']);
});

test('creation, missing response and disconnected message failures have distinct safe diagnostics', async () => {
  for (const [options, code] of [
    [{ createError: true }, 'unavailable'],
    [{ response: null }, 'message'],
    [{ send: () => { throw new Error('private detail'); } }, 'message']
  ]) {
    const env = setup(options);
    await assert.rejects(env.parse('html'), error => error.diagnostic.code === code && !error.message.includes('private detail'));
    assert.equal(env.calls.includes('close'), !options.createError);
  }
});

test('unanswered parse messages time out and close the offscreen document', async () => {
  const env = setup({ send: () => new Promise(() => {}) });
  await assert.rejects(env.parse('html'), error => error.diagnostic.code === 'message_timeout');
  assert.equal(env.calls.at(-1), 'close');
});
