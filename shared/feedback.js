import { isRepoName } from './model.js';
import { parseTerms, normalizePreferences } from './preferences.js';
import { INTERESTS } from './interests.js';
import { matchesKeyword } from './keywords.js';

// 每个仓库独立存储，跨窗口恢复一条记录不会覆盖其他仓库的反馈。
export const FEEDBACK_PREFIX = 'discover.feedback.v1:';
export function feedbackKey(fullName) {
  return isRepoName(fullName) && fullName.length <= 200 ? `${FEEDBACK_PREFIX}${fullName.toLowerCase()}` : null;
}

export function normalizeFeedback(value) {
  if (value?.version !== 1 || !feedbackKey(value.fullName)) return null;
  return {
    version: 1, fullName: value.fullName,
    language: parseTerms([value.language])[0] || null,
    interests: INTERESTS.filter(item => Array.isArray(value.interests) && value.interests.includes(item.id)).map(item => item.id),
    keywords: parseTerms(value.keywords),
    hiddenAt: Number.isSafeInteger(value.hiddenAt) && value.hiddenAt > 0 ? value.hiddenAt : 0
  };
}

export function readFeedback(stored) {
  return Object.entries(stored).filter(([key]) => key.startsWith(FEEDBACK_PREFIX))
    .map(([key, value]) => { const record = normalizeFeedback(value); return record && feedbackKey(record.fullName) === key ? record : null; })
    .filter(Boolean).sort((a, b) => b.hiddenAt - a.hiddenAt || a.fullName.localeCompare(b.fullName));
}

function interestHits(text) {
  return INTERESTS.filter(item => item.keywords.some(keyword => matchesKeyword(text, keyword))).map(item => item.id);
}

export function createFeedback(repo, preferences, now = Date.now()) {
  const text = `${repo.fullName || ''} ${repo.description || ''}`;
  return normalizeFeedback({ version: 1, fullName: repo.fullName, language: repo.language,
    interests: interestHits(text), hiddenAt: now,
    keywords: normalizePreferences(preferences).keywords.filter(keyword => matchesKeyword(text, keyword)) });
}

export function feedbackEffect(repo, records) {
  if (records.some(record => feedbackKey(record.fullName) === feedbackKey(repo.fullName))) return { hidden: true, penalty: 0 };
  const text = `${repo.fullName || ''} ${repo.description || ''}`;
  const language = (repo.language || '').toLowerCase();
  const sameLanguage = language && records.some(record => (record.language || '').toLowerCase() === language);
  const interests = new Set(records.flatMap(record => record.interests));
  const sameInterest = interestHits(text).some(id => interests.has(id));
  const keywords = new Set(records.flatMap(record => record.keywords).map(keyword => keyword.toLowerCase()));
  const sameKeyword = [...keywords].some(keyword => matchesKeyword(text, keyword));
  // 每类只扣一次，反馈数量不会无限叠加；未知语言不与未知语言互相降权。
  return { hidden: false, penalty: (sameLanguage ? 10 : 0) + (sameInterest ? 5 : 0) + (sameKeyword ? 5 : 0) };
}
