import test from 'node:test';
import assert from 'node:assert/strict';
import { FAVORITES_PREFIX, favoriteKey, createFavorite, normalizeFavorite, readFavorites, saveFavorite } from '../shared/favorites.js';
import { rankRepositories } from '../shared/recommendation.js';
import { createFeedback } from '../shared/feedback.js';

const repo = { fullName: 'Team/Project', description: 'AI project', language: 'Python', stars: 12345, forks: 32, todayStars: 20 };
function memoryStorage(seed = {}) {
  const data = structuredClone(seed);
  return { data, get: async key => ({ [key]: data[key] }), set: async patch => Object.assign(data, structuredClone(patch)) };
}

test('favorite identity ignores case, rejects invalid names, and does not guess renames', () => {
  assert.equal(favoriteKey('Team/Project'), favoriteKey('team/project'));
  assert.notEqual(favoriteKey('team/new-name'), favoriteKey('team/project'));
  for (const value of ['', '../repo', 'x/..', 'https://github.com/a/b', null, `${'x'.repeat(200)}/y`]) assert.equal(favoriteKey(value), null);
});

test('favorite snapshots are detached, bounded and use safe links and counts', () => {
  const input = { ...repo, url: 'javascript:alert(1)', stars: -5, todayStars: undefined,
    languageColor: 'url(https://example.com)', description: '😀'.repeat(3000), token: 'discard' };
  const original = structuredClone(input);
  const record = createFavorite(input, 100, 200);
  assert.deepEqual(input, original);
  assert.equal(record.repo.url, 'https://github.com/Team/Project');
  assert.equal(record.repo.stars, null);
  assert.equal(record.repo.todayStars, null);
  assert.equal(record.repo.languageColor, '#3572a5');
  assert.equal(Array.from(record.repo.description).length, 2000);
  assert.equal(record.repo.token, undefined);
  input.description = 'changed';
  assert.notEqual(record.repo.description, input.description);
});

test('corrupt, mismatched, unsupported and missing snapshot records are ignored', () => {
  const record = createFavorite(repo, 100, 200), key = favoriteKey(repo.fullName);
  for (const value of [null, {}, { ...record, version: 2 }, { ...record, repo: {} },
    { ...record, snapshotAt: 0 }, { ...record, savedAt: Infinity }, { ...record, savedAt: 1.5 }]) {
    assert.equal(normalizeFavorite(value), null);
  }
  assert.deepEqual(readFavorites({ [key]: record, unrelated: record, [`${FAVORITES_PREFIX}wrong/name`]: record }), [record]);
});

test('favorites survive without cache and are not capped to the trend limit', () => {
  const stored = Object.fromEntries(Array.from({ length: 25 }, (_, i) => {
    const record = createFavorite({ ...repo, fullName: `team/repo-${i}` }, 100, 200 + i);
    return [favoriteKey(record.repo.fullName), record];
  }));
  const original = structuredClone(stored);
  const favorites = readFavorites(stored);
  assert.equal(favorites.length, 25);
  assert.equal(favorites[0].repo.fullName, 'team/repo-24');
  assert.deepEqual(stored, original);
});

test('save only writes independent favorite keys and repeated saves preserve the first snapshot', async () => {
  const cache = { version: 1, fetchedAt: 100, repos: [repo] };
  const storage = memoryStorage({ 'discover.cache.v1': cache, 'discover.preferences.v1': { version: 1, keywords: ['AI'] } });
  const original = structuredClone(storage.data);
  await Promise.all([saveFavorite(storage, repo, 100, 200), saveFavorite(storage, { ...repo, fullName: 'team/other' }, 100, 300)]);
  const first = await saveFavorite(storage, { ...repo, fullName: 'team/project', stars: 99999 }, 400, 500);
  assert.equal(first.savedAt, 200);
  assert.equal(first.snapshotAt, 100);
  assert.equal(first.repo.stars, 12345);
  assert.equal(readFavorites(storage.data).length, 2);
  for (const [key, value] of Object.entries(original)) assert.deepEqual(storage.data[key], value);
});

test('failed writes reject without changing stored favorites or source data', async () => {
  const storage = memoryStorage();
  storage.set = async () => { throw new Error('quota exceeded'); };
  await assert.rejects(saveFavorite(storage, repo, 100, 200), /quota/);
  assert.deepEqual(storage.data, {});
  await assert.rejects(saveFavorite(storage, repo, undefined), /无效/);
});

test('feedback and exclusion affect recommendations only, leaving saved snapshots available', () => {
  const record = createFavorite(repo, 100, 200);
  const stored = { [favoriteKey(repo.fullName)]: record };
  const original = structuredClone(stored);
  assert.equal(rankRepositories([repo], { version: 1, excludedLanguages: ['Python'] }).length, 0);
  assert.equal(rankRepositories([repo], null, [createFeedback(repo, null)]).length, 0);
  assert.deepEqual(readFavorites(stored), [record]);
  assert.deepEqual(stored, original);
});
