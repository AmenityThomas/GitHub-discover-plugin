import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepositoryStore, REFRESH_COOLDOWN, ERROR_RETRY_DELAY } from '../background/cache.js';
import { CACHE_KEY, TTL } from '../shared/model.js';

const result = { source: 'trending', repos: [{ fullName: 'owner/project', stars: 100, forks: 2 }] };
function setup(fetcher = async () => result) {
  const values = {};
  let time = 1_000_000;
  let calls = 0;
  const storage = {
    async get(keys) { return Object.fromEntries(keys.map(key => [key, values[key]])); },
    async set(update) { Object.assign(values, structuredClone(update)); }
  };
  const store = createRepositoryStore({ storage, now: () => time, fetchProjects: () => { calls++; return fetcher(); } });
  return { store, values, advance: ms => { time += ms; }, get calls() { return calls; } };
}

test('first request fetches; fresh cache avoids a second request; expired cache refreshes', async () => {
  const env = setup();
  const first = await env.store.refresh();
  assert.equal(first.cache.repos[0].fullName, 'owner/project');
  assert.equal(env.calls, 1);
  await env.store.refresh();
  assert.equal(env.calls, 1);
  env.advance(TTL);
  const next = await env.store.refresh();
  assert.equal(env.calls, 2);
  assert.ok(next.cache.fetchedAt > first.cache.fetchedAt);
});

test('simultaneous requests share one network operation', async () => {
  const env = setup();
  const [a, b] = await Promise.all([env.store.refresh(true), env.store.refresh(true)]);
  assert.deepEqual(a, b);
  assert.equal(env.calls, 1);
});

test('manual refresh honors cooldown and can refresh before cache expires', async () => {
  const env = setup();
  await env.store.refresh();
  assert.equal((await env.store.refresh(true)).throttled, true);
  env.advance(REFRESH_COOLDOWN);
  await env.store.refresh(true);
  assert.equal(env.calls, 2);
});

test('offline refresh keeps the last good cache and backs off between retries', async () => {
  let offline = false;
  const env = setup(async () => { if (offline) throw new Error('offline'); return result; });
  const original = await env.store.refresh();
  offline = true;
  env.advance(TTL);
  const failed = await env.store.refresh();
  assert.equal(failed.error, 'offline');
  assert.equal(failed.stale, true);
  assert.deepEqual(failed.cache, original.cache);
  assert.deepEqual(env.values[CACHE_KEY], original.cache);
  await env.store.refresh(true);
  assert.equal(env.calls, 2);
  env.advance(ERROR_RETRY_DELAY);
  await env.store.refresh(true);
  assert.equal(env.calls, 3);
});

test('first-run errors are recoverable and never manufacture projects', async () => {
  const env = setup(async () => { throw new Error('network down'); });
  const state = await env.store.refresh();
  assert.equal(state.cache, null);
  assert.equal(state.error, 'network down');
  assert.equal(state.refreshing, false);
});

test('malformed network results cannot overwrite good cached data', async () => {
  let malformed = false;
  const env = setup(async () => malformed ? { source: 'trending', repos: [] } : result);
  const original = await env.store.refresh();
  env.advance(TTL);
  malformed = true;
  const failed = await env.store.refresh();
  assert.deepEqual(failed.cache, original.cache);
  assert.match(failed.error, /不完整/);
});

// Search fallback is usable, but should not prevent recovery for a whole day.
test('fallback expires after one hour, respects cooldown, and recovers without changing favorites', async () => {
  let recovered = false;
  const env = setup(async () => recovered ? result : { ...result, source: 'search', sourceNote: 'fallback', diagnostic: { stage: 'request', code: 'network' } });
  const original = await env.store.refresh();
  env.values['discover.favorite.v1:owner/project'] = { snapshotAt: original.cache.fetchedAt, repo: original.cache.repos[0] };
  const favorite = structuredClone(env.values['discover.favorite.v1:owner/project']);
  await env.store.refresh();
  assert.equal(env.calls, 1);
  env.advance(60 * 60_000 - 1);
  await env.store.refresh();
  assert.equal(env.calls, 1);
  recovered = true;
  env.advance(1);
  const next = await env.store.refresh();
  assert.equal(next.cache.source, 'trending');
  assert.equal(next.cache.diagnostic, undefined);
  assert.equal(next.cache.sourceNote, '');
  assert.deepEqual(env.values['discover.favorite.v1:owner/project'], favorite);
});

test('manual recovery from legacy fallback clears old warning; total outage retains diagnostic and timestamp', async () => {
  let offline = false;
  const env = setup(async () => { if (offline) throw new Error('both unavailable'); return result; });
  env.values[CACHE_KEY] = { version: 1, source: 'search', sourceNote: 'old fallback', fetchedAt: 1_000_000, repos: result.repos };
  const legacy = (await env.store.read()).cache;
  offline = true;
  const failed = await env.store.refresh(true);
  assert.deepEqual(failed.cache, legacy);
  env.advance(ERROR_RETRY_DELAY);
  offline = false;
  const next = await env.store.refresh(true);
  assert.equal(next.cache.source, 'trending');
  assert.equal(next.cache.sourceNote, '');
  assert.equal(next.cache.diagnostic, undefined);
});
