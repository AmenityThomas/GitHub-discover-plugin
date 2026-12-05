// Runs in a real browser DOM, without an extension or a third-party DOM emulator.
import { parseTrending } from '/shared/trending-parser.js';
const equal = (actual, expected, label) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${label}: ${JSON.stringify(actual)}`);
};
try {
  const fixture = await (await fetch('/tests/fixtures/trending-2026-12-05.html')).text();
  const repos = parseTrending(fixture);
  equal(repos.map(r => [r.fullName, r.stars, r.forks, r.todayStars, r.language]), [
    ['mattpocock/skills', 339890, 28776, 694, 'Shell'],
    ['bitcoin/bitcoin', 91141, 39574, 49, 'C++']
  ], 'real markup fields');
  const row = (name, extra = '') => `<article class="Box-row"><h2><a href="/${name}">project</a></h2><p>&lt;script&gt;literal&lt;/script&gt;</p>${extra}</article>`;
  const missing = parseTrending(row('a/b', '<span>20 stars this week</span>'))[0];
  equal([missing.language, missing.stars, missing.forks, missing.todayStars], [null, null, null, null], 'optional fields');
  equal(missing.description, '<script>literal</script>', 'safe plain text');
  equal(parseTrending(row('a/b') + row('A/B')).length, 1, 'deduplication');
  equal(parseTrending(Array.from({ length: 25 }, (_, i) => row(`a/r${i}`)).join('')).length, 20, 'limit');
  for (const html of ['<html>Sign in</html>', row('../bad'), '<article class="Box-row"><h2><a href="https://evil.test/a/b">bad</a></h2></article>']) {
    let diagnostic;
    try { parseTrending(html); } catch (error) { diagnostic = error.diagnostic; }
    equal(diagnostic, { stage: 'parse', code: 'empty' }, 'invalid markup');
  }
  document.body.textContent = 'PASS: real Trending fixture, optional fields, daily-only counts, plain text, deduplication, limit, invalid HTML and links.';
  document.body.dataset.result = 'pass';
} catch (error) {
  document.body.textContent = error.stack;
  document.body.dataset.result = 'fail';
}
