import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePreferences, parseTerms, hasPreferences } from '../shared/preferences.js';
import { matchesKeyword, scoreRepository, rankRepositories } from '../shared/recommendation.js';

const preferences = overrides => ({ version: 1, ...overrides });
const repos = [
  { fullName: 'team/rails', language: 'Ruby', description: 'Send email using Rails' },
  { fullName: 'team/agent', language: 'Python', description: 'AI agent for DevOps' },
  { fullName: 'team/web', language: 'TypeScript', description: 'AI 前端工具' },
  { fullName: 'team/unknown', language: null, description: '' }
];

test('missing, damaged and future preferences fall back safely', () => {
  for (const value of [null, false, [], {}, { version: 2, languages: ['Python'] }]) {
    assert.equal(hasPreferences(value), false);
    assert.deepEqual(rankRepositories(repos, value).map(item => item.repo), repos);
  }
  assert.deepEqual(normalizePreferences(preferences({ languages: 123, keywords: [null, 1] })).languages, []);
});

test('terms normalize separators, whitespace, case duplicates and limits', () => {
  assert.deepEqual(parseTerms(' AI，ai; DevOps；机器学习\n machine   learning '), ['AI', 'DevOps', '机器学习', 'machine learning']);
  assert.equal(parseTerms(Array.from({ length: 40 }, (_, i) => `term${i}`)).length, 30);
  assert.deepEqual(parseTerms(['x'.repeat(61), 'ok']), ['ok']);
});

test('weights only apply to selected languages and accept integers 1–5', () => {
  const result = normalizePreferences(preferences({ languages: ['Python', 'Go', 'Rust'], languageWeights: { python: 5, Go: 0, Rust: '4', Ruby: 5 } }));
  assert.deepEqual(result.languageWeights, { Python: 5, Go: 1, Rust: 1 });
  assert.equal(scoreRepository(repos[1], result).score, 50);
  assert.equal(scoreRepository(repos[0], result).score, 0);
});

test('language weights and keyword hits reorder locally without changing input', () => {
  const original = structuredClone(repos);
  const value = preferences({ languages: ['TypeScript', 'Python'], languageWeights: { TypeScript: 5, Python: 1 }, keywords: ['AI', 'DevOps'] });
  const ranked = rankRepositories(repos, value);
  assert.deepEqual(ranked.map(item => item.repo.fullName), ['team/web', 'team/agent', 'team/rails', 'team/unknown']);
  assert.deepEqual(ranked.map(item => item.score), [55, 20, 0, 0]);
  assert.deepEqual(repos, original);
  assert.match(ranked[0].reasons.join(' '), /TypeScript.*关键词：AI/);
});

test('exclusions take precedence over positive preferences, case-insensitively', () => {
  const value = preferences({ languages: ['Python'], languageWeights: { Python: 5 }, keywords: ['AI'], excludedLanguages: ['python'], excludedKeywords: ['前端'] });
  assert.equal(scoreRepository(repos[1], value).excluded, true);
  assert.deepEqual(rankRepositories(repos, value).map(item => item.repo), [repos[0], repos[3]]);
  assert.deepEqual(rankRepositories(repos, preferences({ excludedKeywords: ['team'] })), []);
  assert.equal(repos.length, 4);
});

test('English keywords do not match inside words and special characters remain literal', () => {
  assert.equal(matchesKeyword('Rails email training', 'AI'), false);
  assert.equal(matchesKeyword('AI-powered ai AI', 'ai'), true);
  assert.equal(matchesKeyword('C++ and C# .NET', 'C++'), true);
  assert.equal(matchesKeyword('C++ and C# .NET', 'C'), false);
  assert.equal(matchesKeyword('a.b', 'a.b'), true);
  assert.equal(matchesKeyword('axb', 'a.b'), false);
  assert.equal(matchesKeyword('[test] (a+)+', '(a+)+'), true);
  assert.equal(matchesKeyword('这是前端工具', '前端'), true);
  assert.equal(matchesKeyword('anything', ''), false);
});

test('each keyword counts once and tied results keep source order', () => {
  const value = preferences({ keywords: ['AI', 'ai'] });
  assert.equal(scoreRepository({ description: 'AI ai AI', fullName: 'team/ai' }, value).score, 5);
  assert.deepEqual(rankRepositories(repos, value).map(item => item.repo), [repos[1], repos[2], repos[0], repos[3]]);
});
