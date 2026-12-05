import { normalizeRepos, normalizeText, parseCount } from './model.js';
import { SourceError } from './diagnostics.js';

// 在 offscreen 文档中运行；远程 HTML 仅解析为独立 DOM，不插入页面或执行脚本。
export function parseTrending(html) {
  const document = new DOMParser().parseFromString(html, 'text/html');
  const repos = [];
  for (const article of document.querySelectorAll('article.Box-row')) {
    const link = article.querySelector('h2 a[href]');
    const path = link?.getAttribute('href')?.replace(/^\//, '').replace(/\/$/, '');
    if (!path) continue;
    const stat = suffix => {
      const anchor = Array.from(article.querySelectorAll('a[href]'))
        .find(node => node.getAttribute('href') === `/${path}/${suffix}`);
      return parseCount(anchor?.textContent);
    };
    // 仅接受日榜明确标注的今日增量；缺失时留空，不能用累计 Star 替代。
    const daily = Array.from(article.querySelectorAll('span'))
      .map(node => normalizeText(node.textContent))
      .find(text => /^[\d,.]+\s*[kmb]?\s+stars? today$/i.test(text));
    const color = article.querySelector('.repo-language-color')?.getAttribute('style')
      ?.match(/background-color:\s*(#[\da-f]{6})/i)?.[1];
    repos.push({
      fullName: path,
      description: article.querySelector('p')?.textContent || '',
      language: article.querySelector('[itemprop="programmingLanguage"]')?.textContent,
      languageColor: color,
      stars: stat('stargazers'), forks: stat('forks'),
      todayStars: daily ? parseCount(daily.replace(/\s+stars? today$/i, '')) : null
    });
  }
  const normalized = normalizeRepos(repos);
  // 页面改版或返回非日榜内容时显式失败，由调用方切换官方 API。
  if (!normalized.length) throw new SourceError('parse', 'empty');
  return normalized;
}
