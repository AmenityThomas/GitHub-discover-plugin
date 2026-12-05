import { LIMIT, TRENDING_URL, normalizeRepos } from '../shared/model.js';
import { SourceError, normalizeDiagnostic, describeDiagnostic } from '../shared/diagnostics.js';

export async function request(url, type = 'json', fetchImpl = fetch) {
  // 不带登录 Cookie；禁用 HTTP 缓存以便手动刷新，业务缓存由 cache.js 统一管理。
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal, credentials: 'omit', cache: 'no-store',
      headers: { Accept: type === 'text' ? 'text/html' : 'application/vnd.github+json',
        ...(type === 'json' ? { 'X-GitHub-Api-Version': '2022-11-28' } : {}) }
    });
    if (!response.ok) {
      throw new SourceError('request', [403, 429].includes(response.status) ? 'rate_limit' : 'http', response.status);
    }
    if (type === 'text') {
      if (response.url) {
        const finalURL = new URL(response.url);
        if (finalURL.origin !== 'https://github.com' || finalURL.pathname !== '/trending'
            || finalURL.searchParams.get('since') !== 'daily') throw new SourceError('response', 'unexpected_url', response.status);
      }
      if (!/^text\/html\b/i.test(response.headers.get('content-type') || '')) {
        throw new SourceError('response', 'content_type', response.status);
      }
    }
    return await (type === 'text' ? response.text() : response.json());
  } catch (error) {
    if (error.name === 'AbortError') throw new SourceError('request', 'timeout');
    if (error instanceof TypeError) throw new SourceError('request', 'network');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function searchURL(now = Date.now()) {
  // 官方搜索只能按累计 Star 排序；近 7 天新建项目不是过去 24 小时增速榜。
  const since = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const url = new URL('https://api.github.com/search/repositories');
  url.search = new URLSearchParams({
    q: `created:>=${since} stars:>0 archived:false fork:false`,
    sort: 'stars', order: 'desc', per_page: String(LIMIT)
  });
  return url.href;
}

export async function fetchProjects(parseHTML, fetchImpl = fetch, now = Date.now()) {
  // 注入 HTML 解析器：生产环境走 offscreen，测试无需依赖浏览器 DOM。
  let trendingError;
  let stage = 'request';
  try {
    const html = await request(TRENDING_URL, 'text', fetchImpl);
    if (html.length > 5_000_000) throw new SourceError('response', 'size');
    stage = 'parse';
    const repos = normalizeRepos(await parseHTML(html));
    if (!repos.length) throw new SourceError('parse', 'empty');
    return { source: 'trending', repos, sourceNote: '' };
  } catch (error) {
    trendingError = normalizeDiagnostic(error.diagnostic) || { stage, code: 'unknown' };
  }
  try {
    const result = await request(searchURL(now), 'json', fetchImpl);
    const repos = normalizeRepos(result.items?.map(repo => ({
      fullName: repo.full_name, description: repo.description, language: repo.language,
      stars: repo.stargazers_count, forks: repo.forks_count, todayStars: null
    })));
    if (!repos.length) throw new Error('GitHub 搜索暂时没有返回可用项目。');
    return {
      source: 'search', repos, diagnostic: trendingError,
      sourceNote: '日榜暂不可用，已展示近 7 天新建项目的累计 Star 排名，不代表今日增长。'
        + (result.incomplete_results ? ' GitHub 本次搜索结果不完整。' : '')
    };
  } catch (error) {
    throw new Error(`日榜：${describeDiagnostic(trendingError)} 搜索：${error.message}`);
  }
}
