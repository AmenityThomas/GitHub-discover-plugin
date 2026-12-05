import { isRepoName, normalizeRepo, truncate } from './model.js';

// Trending 没有官方仓库 ID；按名称保存独立快照，不猜测更名关系。
export const FAVORITES_PREFIX = 'discover.favorite.v1:';
export function favoriteKey(fullName) {
  return isRepoName(fullName) && fullName.length <= 200 ? `${FAVORITES_PREFIX}${fullName.toLowerCase()}` : null;
}

export function normalizeFavorite(value) {
  if (value?.version !== 1 || !favoriteKey(value.repo?.fullName)
      || !Number.isSafeInteger(value.savedAt) || value.savedAt <= 0
      || !Number.isSafeInteger(value.snapshotAt) || value.snapshotAt <= 0) return null;
  const repo = normalizeRepo(value.repo);
  // 快照保留卡片所需的完整摘要；限制外部文本大小，不保存任意额外字段。
  repo.description = truncate(repo.description, 2000);
  repo.language = repo.language ? truncate(repo.language, 60) : null;
  return { version: 1, savedAt: value.savedAt, snapshotAt: value.snapshotAt, repo };
}

export function createFavorite(repo, snapshotAt, now = Date.now()) {
  return normalizeFavorite({ version: 1, repo, snapshotAt, savedAt: now });
}

export function readFavorites(stored) {
  return Object.entries(stored).filter(([key]) => key.startsWith(FAVORITES_PREFIX))
    .map(([key, value]) => {
      const record = normalizeFavorite(value);
      return record && favoriteKey(record.repo.fullName) === key ? record : null;
    }).filter(Boolean)
    .sort((a, b) => b.savedAt - a.savedAt || a.repo.fullName.localeCompare(b.repo.fullName));
}

// 显式添加/移除，不根据过期的窗口状态反向切换。同仓库操作串行，不同仓库互不覆盖。
export async function saveFavorite(storage, repo, snapshotAt, now = Date.now()) {
  const record = createFavorite(repo, snapshotAt, now);
  if (!record) throw new Error('收藏数据无效');
  const key = favoriteKey(repo.fullName);
  const existing = readFavorites(await storage.get(key))[0];
  if (existing) return existing;
  await storage.set({ [key]: record });
  return record;
}
