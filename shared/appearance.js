// 风格与亮暗主题分别存储；旧安装没有此键时保留 GitHub 经典外观。
export const APPEARANCE_KEY = 'discover.appearance.v1';

export function normalizeAppearance(value) {
  return value === 'apple' ? 'apple' : 'github';
}

export function applyAppearance(value) {
  // 仅切换 CSS，不重建卡片或触发数据刷新，保留滚动位置与当前操作状态。
  document.documentElement.dataset.appearance = normalizeAppearance(value);
}
