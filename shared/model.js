import { normalizeDiagnostic } from './diagnostics.js';

export const LIMIT = 20;
export const TTL = 24 * 60 * 60 * 1000;
// 缩短降级结果的重试间隔，不删除过期数据；离线时仍由缓存层保留旧快照。
export const FALLBACK_TTL = 60 * 60 * 1000;
export const CACHE_KEY = 'discover.cache.v1';
export const ATTEMPT_KEY = 'discover.attempt.v1';
export const THEME_KEY = 'discover.theme';
export const TRENDING_URL = 'https://github.com/trending?since=daily';

export const LANGUAGE_COLORS = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572a5',
  Go: '#00add8', Rust: '#dea584', Java: '#b07219', 'C++': '#f34b7d',
  C: '#555555', 'C#': '#178600', Ruby: '#701516', Swift: '#f05138',
  Kotlin: '#a97bff', PHP: '#4f5d95', Dart: '#00b4ab', Shell: '#89e051',
  HTML: '#e34c26', CSS: '#663399', Vue: '#41b883', Jupyter: '#da5b0b',
  'Jupyter Notebook': '#da5b0b', Zig: '#ec915c', Lua: '#000080'
};

export function normalizeText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

export function truncate(value, length = 120) {
  // 按 Unicode 码点截断，避免切开 emoji 的 UTF-16 代理对；省略号计入长度。
  const chars = Array.from(normalizeText(value));
  return chars.length > length ? `${chars.slice(0, length - 1).join('')}…` : chars.join('');
}

export function parseCount(value) {
  const text = String(value ?? '').trim().replace(/,/g, '');
  const match = text.match(/^(\d+(?:\.\d+)?)\s*([kmb])?$/i);
  if (!match) return null;
  return Math.round(Number(match[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[match[2]?.toLowerCase()] || 1));
}

export function formatCount(value) {
  if (!Number.isFinite(value) || value < 0) return '—';
  for (const [divisor, unit] of [[1e9, 'b'], [1e6, 'm'], [1e3, 'k']]) {
    if (value >= divisor) return `${Number((value / divisor).toFixed(1))}${unit}`;
  }
  return String(value);
}

export function isRepoName(value) {
  return typeof value === 'string' && /^[\w.-]+\/[\w.-]+$/.test(value)
    && value.split('/').every(part => part !== '.' && part !== '..');
}

export function normalizeRepo(input) {
  // 所有来源和本地缓存都经过此边界；链接自行构造，未知计数用 null 而不是 0。
  if (!input || !isRepoName(input.fullName)) return null;
  const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
  const language = normalizeText(input.language) || null;
  return {
    fullName: input.fullName,
    url: `https://github.com/${input.fullName}`,
    description: normalizeText(input.description),
    language,
    languageColor: /^#[\da-f]{6}$/i.test(input.languageColor || '')
      ? input.languageColor : LANGUAGE_COLORS[language] || '#8c959f',
    stars: count(input.stars), forks: count(input.forks), todayStars: count(input.todayStars)
  };
}

export function normalizeRepos(items) {
  // 去重、限量但不重新排序，保留 Trending 或官方搜索给出的排名。
  const seen = new Set();
  return (Array.isArray(items) ? items : []).map(normalizeRepo).filter(repo => {
    if (!repo || seen.has(repo.fullName.toLowerCase())) return false;
    seen.add(repo.fullName.toLowerCase());
    return true;
  }).slice(0, LIMIT);
}

export function validateCache(value) {
  if (!value || value.version !== 1 || !['trending', 'search'].includes(value.source)
      || !Number.isFinite(value.fetchedAt) || value.fetchedAt <= 0) return null;
  const repos = normalizeRepos(value.repos);
  // 白名单重建兼容 v1 旧缓存；恢复日榜后不再携带搜索降级的历史诊断。
  return repos.length ? {
    version: 1, source: value.source, fetchedAt: value.fetchedAt, repos,
    sourceNote: typeof value.sourceNote === 'string' ? value.sourceNote.slice(0, 500) : '',
    ...(value.source === 'search' ? { diagnostic: normalizeDiagnostic(value.diagnostic) } : {})
  } : null;
}

export function isFresh(cache, now = Date.now()) {
  return Boolean(cache && now >= cache.fetchedAt
    && now - cache.fetchedAt < (cache.source === 'search' ? FALLBACK_TTL : TTL));
}
