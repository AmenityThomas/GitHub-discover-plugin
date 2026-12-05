export const PREFERENCES_KEY = 'discover.preferences.v1';
export const MAX_TERMS = 30;
export const MAX_TERM_LENGTH = 60;

// 存储读取采用宽容清洗；Options 保存前另做严格校验，向用户报告超限。
// 保留首个词项的原始大小写用于展示，仅用小写键去重。
export function parseTerms(value) {
  const entries = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[,，;；\n]/) : [];
  const seen = new Set();
  return entries.filter(item => typeof item === 'string').map(item => item.trim().replace(/\s+/g, ' '))
    .filter(item => {
      const key = item.toLowerCase();
      if (!item || item.length > MAX_TERM_LENGTH || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, MAX_TERMS);
}

// 唯一的偏好读取边界；旧版、损坏或未知版本回到无偏好默认值。
export function normalizePreferences(value) {
  const input = value?.version === 1 ? value : {};
  const languages = parseTerms(input.languages);
  const weights = input.languageWeights && typeof input.languageWeights === 'object' ? input.languageWeights : {};
  const weightEntries = Object.entries(weights);
  const languageWeights = Object.fromEntries(languages.map(language => {
    const entry = weightEntries.find(([key]) => key.toLowerCase() === language.toLowerCase());
    const weight = entry?.[1];
    return [language, Number.isInteger(weight) && weight >= 1 && weight <= 5 ? weight : 1];
  }));
  return {
    version: 1, languages, languageWeights,
    keywords: parseTerms(input.keywords),
    excludedLanguages: parseTerms(input.excludedLanguages),
    excludedKeywords: parseTerms(input.excludedKeywords)
  };
}

export function hasPreferences(value) {
  const preferences = normalizePreferences(value);
  return ['languages', 'keywords', 'excludedLanguages', 'excludedKeywords'].some(key => preferences[key].length);
}
