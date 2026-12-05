import { normalizePreferences } from './preferences.js';

// 分值与 Options 提示、README 保持一致；不引入热度加分，避免改变同分的源站顺序。
const LANGUAGE_MATCH_POINTS = 10;
const KEYWORD_MATCH_POINTS = 5;

// 英文按词边界匹配，避免 AI 命中 Rails / email；中文允许短语子串。
// 所有关键词先转义，不把用户输入当作正则表达式执行。
export function matchesKeyword(text, keyword) {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = /^[a-z0-9]/i.test(keyword) ? '(?<![a-z0-9_])' : '';
  const end = /[a-z0-9+#]$/i.test(keyword) ? '(?![a-z0-9_+#])' : '';
  return keyword.length > 0 && new RegExp(`${start}${escaped}${end}`, 'iu').test(text);
}

function score(repo, preferences) {
  const language = (repo.language || '').toLowerCase();
  const text = `${repo.fullName || ''} ${repo.description || ''}`;
  // 排除优先，不能被高语言权重或多个关键词命中抵消。
  if (preferences.excludedLanguages.some(item => item.toLowerCase() === language)
      || preferences.excludedKeywords.some(item => matchesKeyword(text, item))) {
    return { excluded: true, score: 0, reasons: [] };
  }
  const selected = preferences.languages.find(item => item.toLowerCase() === language);
  const hits = preferences.keywords.filter(item => matchesKeyword(text, item));
  const weight = selected ? preferences.languageWeights[selected] : 0;
  return {
    excluded: false,
    score: weight * LANGUAGE_MATCH_POINTS + hits.length * KEYWORD_MATCH_POINTS,
    reasons: [...(selected ? [`${selected} · 权重 ${weight}`] : []), ...hits.map(item => `关键词：${item}`)]
  };
}

export function scoreRepository(repo, value) {
  return score(repo, normalizePreferences(value));
}

// 返回新的视图数据；不改写缓存及仓库对象，同分保持源站顺序。
export function rankRepositories(repos, value) {
  const preferences = normalizePreferences(value);
  return repos.map((repo, index) => ({ repo, index, ...score(repo, preferences) }))
    .filter(item => !item.excluded)
    .sort((a, b) => b.score - a.score || a.index - b.index);
}
