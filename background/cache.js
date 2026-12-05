import { CACHE_KEY, ATTEMPT_KEY, isFresh, validateCache } from '../shared/model.js';

export const REFRESH_COOLDOWN = 60_000;
export const ERROR_RETRY_DELAY = 5 * 60_000;

// 注入存储、抓取函数和时钟，便于在无 Chrome 环境下测试 TTL 与网络失败。
export function createRepositoryStore({ storage, fetchProjects, now = Date.now }) {
  let inFlight = null;

  async function read() {
    const values = await storage.get([CACHE_KEY, ATTEMPT_KEY]);
    const cache = validateCache(values[CACHE_KEY]);
    const attempt = values[ATTEMPT_KEY] || null;
    const delay = attempt?.error ? ERROR_RETRY_DELAY : REFRESH_COOLDOWN;
    const retryAt = attempt?.at > 0 ? attempt.at + delay : 0;
    return {
      cache, stale: !isFresh(cache, now()), refreshing: Boolean(inFlight),
      error: typeof attempt?.error === 'string' ? attempt.error : '', retryAt
    };
  }

  function refresh(force = false) {
    // 安装、定时检查和 Popup 可能同时请求；共享任务，避免重复消耗请求额度。
    if (inFlight) return inFlight;
    inFlight = (async () => {
      const state = await read();
      // 手动刷新只跳过 TTL，仍遵守冷却；尝试时间落盘后可跨 Worker 重启生效。
      if (!force && !state.stale) return { ...state, refreshing: false };
      if (now() < state.retryAt) return { ...state, refreshing: false, throttled: true };
      await storage.set({ [ATTEMPT_KEY]: { at: now(), error: '' } });
      try {
        const result = await fetchProjects();
        const cache = validateCache({ version: 1, ...result, fetchedAt: now() });
        if (!cache) throw new Error('获取的数据不完整，请稍后重试。');
        await storage.set({ [CACHE_KEY]: cache, [ATTEMPT_KEY]: { at: now(), error: '' } });
        return { cache, stale: false, refreshing: false, error: '', retryAt: now() + REFRESH_COOLDOWN };
      } catch (error) {
        // 失败只更新尝试记录，不覆盖成功缓存及其数据时间，保证离线可读。
        const message = error instanceof Error ? error.message : '获取项目失败，请稍后重试。';
        await storage.set({ [ATTEMPT_KEY]: { at: now(), error: message } });
        return { ...state, refreshing: false, error: message, retryAt: now() + ERROR_RETRY_DELAY };
      }
    })().finally(() => { inFlight = null; });
    return inFlight;
  }

  return { read, refresh };
}
