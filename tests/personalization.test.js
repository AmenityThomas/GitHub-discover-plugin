import test from 'node:test';
import assert from 'node:assert/strict';
import { INTERESTS, initializeInterests, normalizeOnboarding, shouldOnboard } from '../shared/interests.js';
import { createFeedback, feedbackKey, normalizeFeedback, readFeedback, feedbackEffect } from '../shared/feedback.js';
import { rankRepositories } from '../shared/recommendation.js';

const repo = (name, language, description) => ({ fullName: `team/${name}`, language, description });
const repos = [repo('agent', 'Python', 'AI and machine learning'), repo('ml', 'Python', 'AI assistant'),
  repo('web', 'TypeScript', 'frontend framework'), repo('unknown', null, '')];

test('first use asks once, while skipped, completed and existing preferences are respected', () => {
  assert.equal(shouldOnboard(null, null), true);
  for (const status of ['skipped', 'existing']) {
    assert.equal(shouldOnboard({ version: 1, status }, null), false);
  }
  const result = initializeInterests(null, ['ai', 'frontend', 'devops']);
  assert.equal(shouldOnboard(result.onboarding, null), false);
  assert.equal(shouldOnboard(null, { version: 1, excludedKeywords: ['AI'] }), false);
  assert.equal(normalizeOnboarding({ version: 2, status: 'skipped' }), null);
  assert.equal(normalizeOnboarding({ version: 1, status: 'completed', interests: ['ai'] }), null);
});

test('onboarding enforces 3–5 distinct known interests, within keyword capacity', () => {
  for (const ids of [[], ['ai', 'ai', 'unknown'], INTERESTS.map(item => item.id)]) {
    assert.throws(() => initializeInterests(null, ids), /3–5/);
  }
  const result = initializeInterests(null, INTERESTS.slice(0, 5).map(item => item.id));
  assert.equal(result.onboarding.interests.length, 5);
  assert.equal(result.preferences.keywords.length, 20);
  assert.ok(result.preferences.keywords.includes('Kubernetes'));
});

test('onboarding does not overwrite preferences saved while the guide is open', () => {
  const value = { version: 1, languages: ['Rust'], languageWeights: { Rust: 5 }, excludedKeywords: ['AI'] };
  const original = structuredClone(value);
  const result = initializeInterests(value, ['ai', 'frontend', 'devops']);
  assert.equal(result.preferences, undefined);
  assert.equal(result.onboarding.status, 'existing');
  assert.deepEqual(value, original);
});

test('feedback is canonical, bounded and ignores malformed or mismatched storage records', () => {
  assert.equal(feedbackKey('Team/Agent'), feedbackKey('team/agent'));
  for (const fullName of ['https://example.com/repo', '../x', '', null]) assert.equal(feedbackKey(fullName), null);
  assert.equal(normalizeFeedback({ version: 2, fullName: 'team/agent' }), null);
  const record = createFeedback(repos[0], { version: 1, keywords: ['AI', 'unmatched'] }, 100);
  assert.deepEqual(record.interests, ['ai']);
  assert.deepEqual(record.keywords, ['AI']);
  assert.deepEqual(readFeedback({ [feedbackKey('TEAM/AGENT')]: record, [feedbackKey('team/wrong')]: record, unrelated: record }), [record]);
});

test('exact repository is hidden case-insensitively and related repositories are only demoted', () => {
  const record = createFeedback({ ...repos[0], fullName: 'TEAM/AGENT' }, null);
  const ranked = rankRepositories(repos, null, [record]);
  assert.deepEqual(ranked.map(item => item.repo.fullName), ['team/web', 'team/unknown', 'team/ml']);
  assert.equal(ranked.at(-1).score, -15);
});

test('similarity penalties are capped, not multiplied by repeated records; unknown language is neutral', () => {
  const record = createFeedback(repos[0], { version: 1, keywords: ['AI'] });
  assert.equal(feedbackEffect(repos[1], Array(50).fill(record)).penalty, 20);
  const unknown = createFeedback(repo('missing', null, ''), null);
  assert.equal(feedbackEffect(repos[3], [unknown]).penalty, 0);
  assert.equal(feedbackEffect(repo('rails', 'Ruby', 'Rails email'), [record]).penalty, 0);
});

test('restore removes corresponding penalty, preserves other feedback and honors exclusions', () => {
  const ai = createFeedback(repos[0], null);
  const web = createFeedback(repos[2], null);
  const restored = rankRepositories(repos, null, [web]);
  assert.deepEqual(restored.map(item => item.repo), [repos[0], repos[1], repos[3]]);
  assert.deepEqual(rankRepositories(repos, null, []).map(item => item.repo), repos);
  assert.equal(rankRepositories(repos, { version: 1, excludedLanguages: ['Python'] }, []).length, 2);
  assert.equal(rankRepositories(repos, null, [ai, web]).length, 2);
});

test('recommendation interactions never mutate original cache, preferences or feedback', () => {
  const cache = { fetchedAt: 1000, source: 'trending', repos: structuredClone(repos) };
  const preferences = { version: 1, languages: ['Python'], languageWeights: { Python: 5 } };
  const feedback = [createFeedback(repos[0], preferences)];
  const before = structuredClone({ cache, preferences, feedback });
  rankRepositories(cache.repos, preferences, feedback);
  rankRepositories(cache.repos, preferences, []);
  assert.deepEqual({ cache, preferences, feedback }, before);
});
