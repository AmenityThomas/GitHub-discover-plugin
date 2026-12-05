import { CACHE_KEY, ATTEMPT_KEY, THEME_KEY, TRENDING_URL, formatCount, truncate } from '../shared/model.js';
import { PREFERENCES_KEY, normalizePreferences, hasPreferences } from '../shared/preferences.js';
import { rankRepositories } from '../shared/recommendation.js';

const $ = selector => document.querySelector(selector);
// 小屏幕下适配浏览器实际允许的高度；忽略 Chrome 测量根节点前的极小临时视口。
// 420 / 600 与 popup.css 同步，避免重新引入弹窗尺寸计算循环。
function fitPopupHeight() {
  if (innerWidth >= 420 && innerHeight >= 240) {
    document.documentElement.style.height = `${Math.min(600, innerHeight)}px`;
  }
}
addEventListener('resize', fitPopupHeight);
requestAnimationFrame(fitPopupHeight);
const ui = {
  list: $('#repo-list'), loading: $('#loading'), empty: $('#empty'), end: $('#list-end'),
  notice: $('#notice'), refresh: $('#refresh'), refreshLabel: $('#refresh-label'),
  template: $('#repo-template'), count: $('#repo-count'), time: $('#data-time'),
  dot: $('#status-dot'), source: $('#source-label'), detail: $('#source-detail'), link: $('#source-link')
};
let busy = false;
let state = null;
let retryAt = 0;
let noticeOverride = '';
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
let selectedTheme = null;
let preferences = normalizePreferences(null);
let activeTab = 'recommended';

function applyTheme() {
  const dark = selectedTheme ? selectedTheme === 'dark' : systemTheme.matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const label = `切换到${dark ? '亮' : '暗'}色主题`;
  $('#theme-toggle').setAttribute('aria-label', label);
  $('#theme-toggle').title = label;
}
applyTheme();
systemTheme.addEventListener('change', applyTheme);

async function message(type, extra = {}) {
  const response = await chrome.runtime.sendMessage({ target: 'background', type, ...extra });
  if (!response?.ok) throw new Error(response?.error || '扩展后台未响应，请重新打开弹窗。');
  return response;
}

function renderCards(cache) {
  // 仓库描述属于外部输入，只用 textContent 渲染；不要改成拼接 innerHTML。
  const fragment = document.createDocumentFragment();
  // 个性化只生成视图；热门趋势始终从原始缓存读取，不继承推荐排序或排除项。
  const entries = activeTab === 'recommended'
    ? rankRepositories(cache.repos, preferences)
    : cache.repos.map(repo => ({ repo, reasons: [] }));
  entries.forEach(({ repo, reasons }, index) => {
    const card = ui.template.content.cloneNode(true);
    const find = selector => card.querySelector(selector);
    find('.repo-link').href = repo.url;
    const [owner, name] = repo.fullName.split('/');
    const ownerElement = document.createElement('span');
    ownerElement.className = 'repo-owner';
    ownerElement.textContent = `${owner} /`;
    const nameElement = document.createElement('span');
    nameElement.className = 'repo-title';
    nameElement.textContent = name;
    find('.repo-name').append(ownerElement, nameElement);
    find('.repo-link').title = repo.fullName;
    find('.repo-link').setAttribute('aria-label', repo.fullName);
    find('.repo-rank').textContent = `#${String(index + 1).padStart(2, '0')}`;
    find('.repo-description').textContent = truncate(repo.description) || '这个项目还没有填写描述。';
    const reason = find('.match-reason');
    reason.hidden = !reasons.length;
    reason.textContent = reasons.slice(0, 2).join(' · ');
    reason.title = reasons.join(' · ');
    find('.language-name').textContent = repo.language || '未标注语言';
    find('.language-dot').style.backgroundColor = repo.languageColor;
    for (const [selector, value, label] of [['.stars', repo.stars, 'Star'], ['.forks', repo.forks, 'Fork']]) {
      find(`${selector} span`).textContent = formatCount(value);
      find(selector).title = value === null ? `${label} 数据暂缺` : `${value.toLocaleString()} ${label}`;
      find(selector).setAttribute('aria-label', find(selector).title);
    }
    const daily = find('.today-stars');
    daily.hidden = repo.todayStars === null;
    daily.textContent = repo.todayStars === null ? '' : `今日 +${formatCount(repo.todayStars)}`;
    daily.title = `GitHub 日榜显示的今日新增 Star：${repo.todayStars ?? '暂无'}`;
    fragment.append(card);
  });
  ui.list.replaceChildren(fragment);
}

function updateView() {
  if (state?.cache) renderCards(state.cache);
  render();
}

function selectTab(tab, focus = false) {
  activeTab = tab.dataset.view;
  for (const button of document.querySelectorAll('[role="tab"]')) {
    const selected = button === tab;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
  }
  $('#project-panel').setAttribute('aria-labelledby', tab.id);
  if (focus) tab.focus();
  updateView();
  $('#scroll-region').scrollTop = 0;
}
const tabs = [...document.querySelectorAll('[role="tab"]')];
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', event => {
    const destination = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
    if (destination === undefined) return;
    event.preventDefault();
    selectTab(tabs[destination], true);
  });
});
for (const button of document.querySelectorAll('[data-open-options]')) {
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      try {
        await chrome.runtime.openOptionsPage();
      } catch {
        // 更新磁盘源码后，Chrome 可能仍保留没有 options_ui 的旧版声明。
        // 直接打开固定的扩展内部页面，不需要 tabs 权限，也不接受外部 URL。
        await chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html') });
      }
    } catch {
      noticeOverride = '无法打开设置。请打开 chrome://extensions，找到 GitHub Discover 并点击“重新加载”，然后重新打开弹窗。无需卸载，现有本地数据会保留。';
      render();
    } finally {
      button.disabled = false;
    }
  });
}

function updateRefreshButton() {
  const seconds = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
  ui.refresh.disabled = busy || seconds > 0;
  ui.refresh.classList.toggle('busy', busy);
  ui.refreshLabel.textContent = busy ? '获取中' : seconds > 0 ? `${seconds}s` : '刷新';
  ui.refresh.title = seconds > 0 ? `${seconds} 秒后可再次刷新，避免触发 GitHub 请求限制` : '重新获取项目';
  ui.refresh.setAttribute('aria-label', busy ? '正在获取项目' : seconds > 0 ? `${seconds} 秒后可刷新` : '刷新');
}

function render() {
  const cache = state?.cache;
  ui.loading.hidden = Boolean(cache) || !busy;
  ui.empty.hidden = Boolean(cache) || busy;
  ui.list.hidden = !cache;
  ui.list.setAttribute('aria-busy', String(busy));
  const shownCount = cache ? ui.list.children.length : 0;
  ui.count.textContent = cache ? String(shownCount) : '—';
  const recommended = activeTab === 'recommended';
  $('#recommendation-info').hidden = !recommended;
  $('#recommendation-hint').textContent = hasPreferences(preferences)
    ? '按兴趣排序 · 排除项已隐藏，同分保留来源顺序'
    : '设置兴趣，让更合口味的项目排在前面。';
  $('#filtered-empty').hidden = !cache || shownCount > 0;
  ui.end.hidden = !cache || shownCount === 0;
  ui.list.setAttribute('aria-label', recommended ? '为你推荐的开源项目' : '热门开源项目');
  const fallback = cache?.source === 'search';
  ui.source.textContent = fallback ? '近期热门项目' : 'GitHub 日榜';
  ui.detail.textContent = fallback ? ' · 近 7 天新建' : ' · 全部语言';
  const since = new Date((cache?.fetchedAt || Date.now()) - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  ui.link.href = fallback
    ? `https://github.com/search?${new URLSearchParams({ q: `created:>=${since} stars:>0 archived:false fork:false`, type: 'repositories', s: 'stars', o: 'desc' })}`
    : TRENDING_URL;
  const notes = [noticeOverride, state?.error, fallback ? cache.sourceNote : ''].filter(Boolean);
  if (state?.stale && cache && !state?.error) notes.push(busy ? '缓存已过期，正在获取最新项目。' : '当前显示上次缓存，等待刷新。');
  $('#notice-detail').textContent = notes.join(' ');
  const summary = noticeOverride ? '遇到一点问题，查看详情'
    : state?.error ? (cache ? '更新未成功，仍可浏览上次项目' : '暂时无法连接 GitHub')
    : fallback ? '已切换近期热门 · 按累计 Star 排序'
    : '当前为旧缓存，等待更新';
  $('#notice-summary').textContent = summary;
  ui.notice.dataset.tone = noticeOverride || state?.error ? 'warning' : 'info';
  ui.notice.hidden = !notes.length;
  if (!notes.length) ui.notice.open = false;
  if (cache) {
    const timestamp = new Date(cache.fetchedAt).toLocaleString('zh-CN', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
    });
    ui.time.textContent = `${timestamp} 更新${state.stale ? ' · 旧缓存' : ' · 已缓存'}`;
    ui.time.title = new Date(cache.fetchedAt).toLocaleString('zh-CN');
    ui.dot.className = `status-dot ${state.stale || state.error ? 'stale' : 'fresh'}`;
  } else {
    ui.time.textContent = busy ? '正在连接 GitHub' : '暂无缓存数据';
    ui.dot.className = 'status-dot';
  }
  updateRefreshButton();
}

function accept(next) {
  const previous = state?.cache;
  state = next;
  retryAt = next.retryAt || 0;
  // 仅新快照重建卡片；刷新状态和倒计时更新不打断当前阅读位置。
  if (next.cache && (previous?.fetchedAt !== next.cache.fetchedAt || !ui.list.children.length)) renderCards(next.cache);
  render();
}

async function refresh(force = false) {
  if (busy) return;
  busy = true;
  noticeOverride = '';
  render();
  try { accept(await message('REFRESH', { force })); }
  catch (error) { noticeOverride = error.message; }
  finally { busy = false; render(); }
}

ui.refresh.addEventListener('click', () => refresh(true));
$('#theme-toggle').addEventListener('click', async () => {
  selectedTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme();
  try { await chrome.storage.local.set({ [THEME_KEY]: selectedTheme }); }
  catch { noticeOverride = '主题已切换，但无法保存，下次打开将使用系统主题。'; render(); }
});

async function start() {
  busy = true;
  render();
  try {
    if (!globalThis.chrome?.runtime?.id) throw new Error('请先在 Chrome 扩展管理页加载本项目，再点击扩展图标打开。');
    const stored = await chrome.storage.local.get([THEME_KEY, PREFERENCES_KEY]);
    const theme = stored[THEME_KEY];
    preferences = normalizePreferences(stored[PREFERENCES_KEY]);
    selectedTheme = ['light', 'dark'].includes(theme) ? theme : null;
    applyTheme();
    // 先读缓存再按需刷新：联网失败或速度慢时，已有项目仍可立即浏览。
    accept(await message('GET_STATE'));
    busy = false;
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes[THEME_KEY]) {
        const theme = changes[THEME_KEY].newValue;
        selectedTheme = ['light', 'dark'].includes(theme) ? theme : null;
        applyTheme();
      }
      if (changes[PREFERENCES_KEY]) {
        preferences = normalizePreferences(changes[PREFERENCES_KEY].newValue);
        updateView();
      }
      if (!busy && (changes[CACHE_KEY] || changes[ATTEMPT_KEY])) {
        message('GET_STATE').then(accept).catch(() => {});
      }
    });
    if (state.stale || state.refreshing) await refresh();
    else render();
  } catch (error) { noticeOverride = error.message; busy = false; render(); }
}

setInterval(updateRefreshButton, 1000);
start();
