import { LANGUAGE_COLORS, THEME_KEY } from '../shared/model.js';
import { APPEARANCE_KEY, normalizeAppearance, applyAppearance } from '../shared/appearance.js';
import { PREFERENCES_KEY, MAX_TERMS, MAX_TERM_LENGTH, normalizePreferences, parseTerms } from '../shared/preferences.js';
import { INTERESTS, PREFERENCES_LOCK, ONBOARDING_KEY, normalizeOnboarding } from '../shared/interests.js';
import { FEEDBACK_PREFIX, feedbackKey, readFeedback } from '../shared/feedback.js';

const $ = selector => document.querySelector(selector);
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
let selectedTheme = 'system';
let selectedAppearance = 'github';
let dirty = false;
let saving = false;
function applyTheme() {
  document.documentElement.dataset.theme = selectedTheme === 'system' ? (systemTheme.matches ? 'dark' : 'light') : selectedTheme;
}
applyTheme();
systemTheme.addEventListener('change', applyTheme);

function status(text, error = false) {
  $('#status').textContent = text;
  $('#status').dataset.error = String(error);
}

function populate(value, theme, appearance) {
  const preferences = normalizePreferences(value);
  // 内置语言与用户自定义语言按同一小写键合并，防止 Python/python 重复出现。
  const languages = [...new Map([...Object.keys(LANGUAGE_COLORS), ...preferences.languages]
    .map(language => [language.toLowerCase(), language])).values()];
  const fragment = document.createDocumentFragment();
  languages.forEach((language, index) => {
    const row = document.createElement('div');
    row.className = 'language-choice';
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = language;
    checkbox.id = `language-${index}`;
    const selected = preferences.languages.find(item => item.toLowerCase() === language.toLowerCase());
    checkbox.checked = Boolean(selected);
    label.append(checkbox, document.createTextNode(` ${language}`));
    const weight = document.createElement('select');
    weight.setAttribute('aria-label', `${language} 权重`);
    for (let number = 1; number <= 5; number++) weight.add(new Option(`×${number}`, String(number)));
    weight.value = String(preferences.languageWeights[selected] || 1);
    weight.disabled = !checkbox.checked;
    checkbox.addEventListener('change', () => { weight.disabled = !checkbox.checked; });
    row.append(label, weight);
    fragment.append(row);
  });
  $('#languages').replaceChildren(fragment);
  $('#other-languages').value = '';
  $('#keywords').value = preferences.keywords.join(', ');
  $('#excluded-languages').value = preferences.excludedLanguages.join(', ');
  $('#excluded-keywords').value = preferences.excludedKeywords.join(', ');
  selectedTheme = ['dark', 'light'].includes(theme) ? theme : 'system';
  $('#theme').value = selectedTheme;
  selectedAppearance = normalizeAppearance(appearance);
  $('#appearance').value = selectedAppearance;
  applyAppearance(selectedAppearance);
  applyTheme();
  dirty = false;
}

function readTerms(selector, name) {
  const items = $(selector).value.split(/[,，;；\n]/).map(item => item.trim()).filter(Boolean);
  if (items.some(item => item.length > MAX_TERM_LENGTH) || new Set(items.map(item => item.toLowerCase())).size > MAX_TERMS) {
    $(selector).focus();
    throw new Error(`${name}最多 ${MAX_TERMS} 项，每项最多 ${MAX_TERM_LENGTH} 字符。`);
  }
  return parseTerms(items);
}

$('#preferences-form').addEventListener('input', () => { dirty = true; status('有未保存的更改'); });
$('#theme').addEventListener('change', () => { selectedTheme = $('#theme').value; applyTheme(); });
$('#appearance').addEventListener('change', () => {
  selectedAppearance = normalizeAppearance($('#appearance').value);
  applyAppearance(selectedAppearance);
  dirty = true;
  status('正在预览外观，保存后同步到弹窗。');
});
$('#reset').addEventListener('click', () => {
  populate(null, 'system');
  dirty = true;
  status('已恢复默认表单，点击“保存设置”后生效。');
});
$('#preferences-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (saving) return;
  try {
    const selected = [...document.querySelectorAll('.language-choice')]
      .filter(row => row.querySelector('input').checked)
      .map(row => ({ language: row.querySelector('input').value, weight: Number(row.querySelector('select').value) }));
    const languageTerms = [...selected.map(item => item.language), ...readTerms('#other-languages', '其他语言')];
    // 规范化会截断超额项，因此必须先校验完整选择，避免静默丢失输入。
    if (new Set(languageTerms.map(item => item.toLowerCase())).size > MAX_TERMS) {
      throw new Error(`语言总计最多 ${MAX_TERMS} 项。`);
    }
    const preferences = normalizePreferences({
      version: 1, languages: languageTerms,
      languageWeights: Object.fromEntries(selected.map(item => [item.language, item.weight])),
      keywords: readTerms('#keywords', '兴趣关键词'),
      excludedLanguages: readTerms('#excluded-languages', '排除语言'),
      excludedKeywords: readTerms('#excluded-keywords', '排除关键词')
    });
    saving = true;
    $('#form-fields').disabled = true;
    // 偏好、主题与风格一起写入；只有保存成功才重建表单并清除未保存状态。
    await navigator.locks.request(PREFERENCES_LOCK, async () => {
      const stored = await chrome.storage.local.get(ONBOARDING_KEY);
      // 主动保存设置（包括空偏好）也视为已有用户，不再弹首次引导。
      await chrome.storage.local.set({ [PREFERENCES_KEY]: preferences, [THEME_KEY]: selectedTheme, [APPEARANCE_KEY]: selectedAppearance,
        ...(!normalizeOnboarding(stored[ONBOARDING_KEY]) ? { [ONBOARDING_KEY]: { version: 1, status: 'existing', interests: [] } } : {}) });
    });
    populate(preferences, selectedTheme, selectedAppearance);
    status('设置已保存，今日推荐已更新。');
  } catch (error) { status(`保存失败：${error.message}`, true); }
  finally { saving = false; $('#form-fields').disabled = false; }
});

async function start() {
  try {
    const stored = await chrome.storage.local.get([PREFERENCES_KEY, THEME_KEY, APPEARANCE_KEY]);
    populate(stored[PREFERENCES_KEY], stored[THEME_KEY], stored[APPEARANCE_KEY]);
    $('#form-fields').disabled = false;
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || saving || (!changes[PREFERENCES_KEY] && !changes[THEME_KEY] && !changes[APPEARANCE_KEY])) return;
      if (dirty) { status('其他窗口更改了设置；保存将使用当前表单，重新加载可读取最新设置。'); return; }
      syncStoredPreferences().catch(() => status('无法同步设置，请重新加载页面。', true));
    });
  } catch { $('#load-error').hidden = false; $('#load-error').textContent = '无法读取本地设置，请重新加载此扩展页面。'; }
}
async function syncStoredPreferences() {
  const stored = await chrome.storage.local.get([PREFERENCES_KEY, THEME_KEY, APPEARANCE_KEY]);
  // 等待存储返回时用户可能已开始编辑，再检查一次，避免覆盖刚输入的内容。
  if (!dirty && !saving) populate(stored[PREFERENCES_KEY], stored[THEME_KEY], stored[APPEARANCE_KEY]);
}
addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
start();

let feedbackStore = {};
let restoring = false;
function renderFeedback() {
  const records = readFeedback(feedbackStore);
  $('#feedback-empty').hidden = records.length > 0;
  $('#restore-all').disabled = restoring || !records.length;
  const fragment = document.createDocumentFragment();
  for (const record of records) {
    const row = document.createElement('li');
    const details = document.createElement('div');
    const link = document.createElement('a');
    link.href = `https://github.com/${record.fullName}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = record.fullName;
    const features = document.createElement('p');
    features.className = 'hint';
    const labels = INTERESTS.filter(item => record.interests.includes(item.id)).map(item => item.label);
    features.textContent = [record.language, ...labels, ...record.keywords].filter(Boolean).join(' · ') || '没有相关特征，仅隐藏此仓库';
    details.append(link, features);
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.textContent = '恢复';
    restore.setAttribute('aria-label', `恢复 ${record.fullName}`);
    restore.disabled = restoring;
    restore.addEventListener('click', () => restoreFeedback([feedbackKey(record.fullName)]));
    row.append(details, restore);
    fragment.append(row);
  }
  $('#feedback-list').replaceChildren(fragment);
}
async function restoreFeedback(keys) {
  if (restoring || !keys.length) return;
  restoring = true;
  renderFeedback();
  try {
    await chrome.storage.local.remove(keys);
    keys.forEach(key => delete feedbackStore[key]);
    $('#feedback-status').textContent = '已恢复所选反馈及其降权。项目仍遵循排除项和其他反馈；无需保存设置。';
  } catch { $('#feedback-status').textContent = '恢复失败，请重试。'; }
  finally { restoring = false; renderFeedback(); $('#feedback-status').focus(); }
}
$('#restore-all').addEventListener('click', () => restoreFeedback(readFeedback(feedbackStore).map(record => feedbackKey(record.fullName))));
async function startFeedback() {
  try {
    const stored = await chrome.storage.local.get(null);
    feedbackStore = Object.fromEntries(Object.entries(stored).filter(([key]) => key.startsWith(FEEDBACK_PREFIX)));
    renderFeedback();
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      for (const [key, change] of Object.entries(changes)) {
        if (!key.startsWith(FEEDBACK_PREFIX)) continue;
        if (change.newValue === undefined) delete feedbackStore[key];
        else feedbackStore[key] = change.newValue;
      }
      if (Object.keys(changes).some(key => key.startsWith(FEEDBACK_PREFIX))) renderFeedback();
    });
  } catch { $('#feedback-status').textContent = '无法读取不感兴趣记录，请重新加载页面。'; }
}
startFeedback();
