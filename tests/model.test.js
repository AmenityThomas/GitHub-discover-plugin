import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCount, formatCount, truncate, normalizeRepos, validateCache, isFresh, TTL } from '../shared/model.js';

test('GitHub counts support separators and compact suffixes; missing values stay missing', () => {
  assert.equal(parseCount(' 12,345 '), 12345);
  assert.equal(parseCount('12.3k'), 12300);
  assert.equal(parseCount('1.2M'), 1200000);
  assert.equal(parseCount(''), null);
  assert.equal(parseCount(undefined), null);
  assert.equal(parseCount('NaN'), null);
  assert.equal(parseCount('-1'), null);
  assert.equal(formatCount(12345), '12.3k');
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(null), '—');
});

test('descriptions are limited to 120 Unicode characters without splitting emoji', () => {
  const description = truncate('😀'.repeat(150));
  assert.equal(Array.from(description).length, 120);
  assert.equal(description, '😀'.repeat(119) + '…');
  assert.equal(truncate(' a\n b '), 'a b');
});

test('only repository URLs are generated and duplicates are removed', () => {
  const repos = normalizeRepos([
    { fullName: 'owner/repo', url: 'javascript:alert(1)', languageColor: 'red;position:fixed', stars: -1 },
    { fullName: 'OWNER/REPO' }, { fullName: '../repo' }, { fullName: 'https://evil.test' }
  ]);
  assert.equal(repos.length, 1);
  assert.equal(repos[0].url, 'https://github.com/owner/repo');
  assert.equal(repos[0].languageColor, '#8c959f');
  assert.equal(repos[0].stars, null);
});

test('results are bounded to 20 repositories', () => {
  assert.equal(normalizeRepos(Array.from({ length: 30 }, (_, i) => ({ fullName: `owner/repo-${i}` }))).length, 20);
});

test('cache validity, TTL boundary, and future timestamps', () => {
  const cache = validateCache({ version: 1, source: 'trending', repos: [{ fullName: 'a/b' }], fetchedAt: 1000 });
  assert.ok(cache);
  assert.equal(isFresh(cache, 1000 + TTL - 1), true);
  assert.equal(isFresh(cache, 1000 + TTL), false);
  assert.equal(isFresh(cache, 999), false);
  assert.equal(validateCache({ ...cache, repos: [] }), null);
  assert.equal(validateCache({ ...cache, version: 9 }), null);
});
