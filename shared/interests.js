import { hasPreferences, normalizePreferences } from './preferences.js';

export const ONBOARDING_KEY = 'discover.onboarding.v1';
export const PREFERENCES_LOCK = 'discover.preferences';
// 明确的入门词表，不假装有 topics 或语义模型；后续可在 Options 自由编辑。
export const INTERESTS = [
  { id: 'ai', label: 'AI 与机器学习', keywords: ['AI', 'machine learning', '人工智能', 'LLM'] },
  { id: 'frontend', label: '前端开发', keywords: ['frontend', '前端', 'React', 'Vue'] },
  { id: 'backend', label: '后端与 API', keywords: ['backend', '后端', 'API', 'server'] },
  { id: 'devops', label: 'DevOps 与云', keywords: ['DevOps', 'Docker', 'Kubernetes', '云原生'] },
  { id: 'data', label: '数据与数据库', keywords: ['database', '数据库', 'analytics', 'SQL'] },
  { id: 'mobile', label: '移动应用', keywords: ['Android', 'iOS', 'Flutter', '移动应用'] },
  { id: 'tools', label: '开发工具', keywords: ['CLI', 'developer tools', '开发工具', 'editor'] },
  { id: 'security', label: '安全与隐私', keywords: ['security', '安全', 'privacy', '隐私'] }
];

export function normalizeOnboarding(value) {
  if (value?.version !== 1 || !['completed', 'skipped', 'existing'].includes(value.status)) return null;
  const interests = INTERESTS.filter(item => Array.isArray(value.interests) && value.interests.includes(item.id)).map(item => item.id);
  if (value.status === 'completed' && (interests.length < 3 || interests.length > 5)) return null;
  return { version: 1, status: value.status, interests: value.status === 'completed' ? interests : [] };
}

export function shouldOnboard(value, preferences) {
  return !normalizeOnboarding(value) && !hasPreferences(preferences);
}

export function initializeInterests(value, ids) {
  const choices = INTERESTS.filter(item => ids.includes(item.id));
  if (choices.length < 3 || choices.length > 5) throw new Error('请选择 3–5 个领域。');
  // 即使引导打开后，另一设置页刚保存了偏好，也不能覆盖它。
  if (hasPreferences(value)) return { onboarding: { version: 1, status: 'existing', interests: [] } };
  return {
    preferences: normalizePreferences({ version: 1, keywords: choices.flatMap(item => item.keywords) }),
    onboarding: { version: 1, status: 'completed', interests: choices.map(item => item.id) }
  };
}
