import { fetchProjects } from './github.js';
import { createRepositoryStore } from './cache.js';
import { createOffscreenParser } from './parse-in-offscreen.js';

const ALARM_NAME = 'discover-refresh';
const parseInOffscreen = createOffscreenParser();

const store = createRepositoryStore({
  storage: chrome.storage.local,
  fetchProjects: () => fetchProjects(parseInOffscreen)
});

async function ensureAlarm() {
  if (!await chrome.alarms.get(ALARM_NAME)) {
    // 每小时检查一次；是否联网由来源 TTL（日榜 24h、降级 1h）和冷却状态决定。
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
