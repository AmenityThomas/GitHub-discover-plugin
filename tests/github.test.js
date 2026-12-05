import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchProjects, request, searchURL } from '../background/github.js';

test('official API fallback uses repository search, not GET /repos', () => {
  const url = new URL(searchURL(Date.UTC(2026, 11, 5)));
  assert.equal(url.pathname, '/search/repositories');
  assert.match(url.searchParams.get('q'), /created:>=2026-11-28/);
  assert.equal(url.searchParams.get('sort'), 'stars');
  assert.equal(url.searchParams.get('per_page'), '20');
});

test('valid Trending data makes only one network request', async () => {
  const calls = [];
  const fetcher = async (url, options) => { calls.push({ url, options }); return new Response('<html>fixture</html>', { headers: { 'content-type': 'text/html' } }); };
  const result = await fetchProjects(async () => [{ fullName: 'a/b', stars: 50, todayStars: 10 }], fetcher);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.credentials, 'omit');
  assert.equal(result.source, 'trending');
  assert.equal(result.repos[0].todayStars, 10);
});

test('parser breakage falls back to API with honest labels and no invented daily stars', async () => {
  const fetcher = async url => url.includes('api.github.com')
    ? Response.json({ items: [{ full_name: 'a/b', stargazers_count: 123, forks_count: 4, language: 'Go' }], incomplete_results: true })
    : new Response('<html>changed layout</html>', { headers: { 'content-type': 'text/html' } });
  const result = await fetchProjects(async () => { throw new Error('changed'); }, fetcher);
  assert.equal(result.source, 'search');
  assert.equal(result.repos[0].todayStars, null);
  assert.equal(result.repos[0].stars, 123);
  assert.match(result.sourceNote, /不代表今日增长/);
  assert.match(result.sourceNote, /不完整/);
});

test('total outage reports both failures', async () => {
  await assert.rejects(fetchProjects(() => [], async () => { throw new TypeError('Failed to fetch'); }), /日榜：.*搜索：/);
});

test('rate limit and timeout errors have useful messages', async () => {
  await assert.rejects(request('https://api.github.com', 'json', async () => new Response('', { status: 429 })), /限制/);
  await assert.rejects(request('https://api.github.com', 'json', async () => { throw new DOMException('aborted', 'AbortError'); }), /超时/);
});

test('fallback diagnostics distinguish HTTP, network, response and parse failures without private data', async () => {
  const cases = [
    [async () => new Response('', { status: 503 }), 'request', 'http', 503],
    [async () => { throw new TypeError('secret URL'); }, 'request', 'network'],
    [async () => { throw new DOMException('secret URL', 'AbortError'); }, 'request', 'timeout'],
    [async () => Response.json({ message: 'not HTML' }), 'response', 'content_type', 200],
    [async () => new Response('login', { headers: { 'content-type': 'text/html' } }), 'parse', 'empty']
  ];
  for (const [trending, stage, code, status] of cases) {
    const result = await fetchProjects(() => [], async url => url.includes('api.github.com')
      ? Response.json({ items: [{ full_name: 'a/b' }] }) : trending());
    assert.equal(result.source, 'search');
    assert.deepEqual(result.diagnostic, { stage, code, ...(status ? { status } : {}) });
    assert.equal(JSON.stringify(result).includes('secret'), false);
  }
});

test('redirected login pages and oversized HTML are rejected before parsing', async () => {
  for (const [response, code] of [
    [() => { const r = new Response('login', { headers: { 'content-type': 'text/html' } }); Object.defineProperty(r, 'url', { value: 'https://github.com/login?private=secret' }); return r; }, 'unexpected_url'],
    [() => new Response('x'.repeat(5_000_001), { headers: { 'content-type': 'text/html' } }), 'size']
  ]) {
    const result = await fetchProjects(() => { assert.fail('must not parse unexpected response'); }, async url =>
      url.includes('api.github.com') ? Response.json({ items: [{ full_name: 'a/b' }] }) : response());
    assert.equal(result.diagnostic.code, code);
    assert.equal(JSON.stringify(result).includes('private'), false);
  }
});
