import { fetchProjects } from './github.js';
import { createRepositoryStore } from './cache.js';

const ALARM_NAME = 'discover-refresh';
let creatingOffscreen = null;

async function parseInOffscreen(html) {
  // MV3 Worker 没有 DOMParser；只在解析期间创建隐藏文档，用完即关闭。
  const url = chrome.runtime.getURL('background/offscreen.html');
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [url] });
  if (!contexts.length) {
    if (!creatingOffscreen) {
      creatingOffscreen = chrome.offscreen.createDocument({
        url: 'background/offscreen.html', reasons: ['DOM_PARSER'],
        justification: 'Parse GitHub Trending HTML into repository data without executing remote scripts.'
      }).finally(() => { creatingOffscreen = null; });
    }
    await creatingOffscreen;
  }
  try {
    const response = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'PARSE_TRENDING', html });
    if (!response?.ok) throw new Error(response?.error || '趋势页面解析失败。');
    return response.repos;
  } finally {
    await chrome.offscreen.closeDocument().catch(() => {});
  }
}

const store = createRepositoryStore({
  storage: chrome.storage.local,
  fetchProjects: () => fetchProjects(parseInOffscreen)
});

async function ensureAlarm() {
  if (!await chrome.alarms.get(ALARM_NAME)) {
    // 每小时检查一次；是否真正联网由 24 小时 TTL 和冷却状态决定。
    await chrome.alarms.create(ALARM_NAME, { delayInMinutes: 60, periodInMinutes: 60 });
  }
}

async function initialize() {
  // 仅扩展自身页面可访问存储；未来 Content Script 应通过受限消息获取数据。
  await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  await ensureAlarm();
}

chrome.runtime.onInstalled.addListener(() => {
  initialize().then(() => store.refresh()).catch(console.error);
});
chrome.runtime.onStartup.addListener(() => {
  initialize().then(() => store.refresh()).catch(console.error);
});
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === ALARM_NAME) store.refresh().catch(console.error);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || message?.target !== 'background') return;
  const allowedURL = chrome.runtime.getURL('popup/popup.html');
  if (!sender.url?.startsWith(allowedURL)) return;
  let operation;
  if (message.type === 'GET_STATE') operation = store.read();
  else if (message.type === 'REFRESH') operation = store.refresh(message.force === true);
  else return;
  operation.then(state => sendResponse({ ok: true, ...state }))
    .catch(() => sendResponse({ ok: false, error: '无法读取本地数据，请重新打开扩展。' }));
  ensureAlarm().catch(console.error);
  // 异步 sendResponse 需要显式保持消息通道，不能在这里直接返回 Promise。
  return true;
});
