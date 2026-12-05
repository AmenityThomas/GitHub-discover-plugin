import { SourceError, normalizeDiagnostic } from '../shared/diagnostics.js';

export function createOffscreenParser(api = chrome, timeoutMs = 10_000) {
  // 调用方 cache.js 合并整次刷新；这里的 creating 仅合并文档创建，不是解析任务队列。
  let creating = null;
  return async function parseInOffscreen(html) {
    const url = api.runtime.getURL('background/offscreen.html');
    try {
      const contexts = await api.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [url] });
      if (!contexts.length) {
        creating ||= api.offscreen.createDocument({
          url: 'background/offscreen.html', reasons: ['DOM_PARSER'],
          justification: 'Parse GitHub Trending HTML into repository data without executing remote scripts.'
        }).finally(() => { creating = null; });
        await creating;
      }
    } catch {
      throw new SourceError('offscreen', 'unavailable');
    }
    let timer;
    try {
      // 消息通道失去响应也必须允许降级，避免刷新按钮无限等待。
      const response = await Promise.race([
        api.runtime.sendMessage({ target: 'offscreen', type: 'PARSE_TRENDING', html }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new SourceError('offscreen', 'message_timeout')), timeoutMs); })
      ]);
      if (!response?.ok || !Array.isArray(response.repos)) {
        const diagnostic = normalizeDiagnostic(response?.diagnostic);
        throw diagnostic ? new SourceError(diagnostic.stage, diagnostic.code, diagnostic.status)
          : new SourceError('offscreen', 'message');
      }
      return response.repos;
    } catch (error) {
      throw error instanceof SourceError ? error : new SourceError('offscreen', 'message');
    } finally {
      clearTimeout(timer);
      // 释放临时 DOM 环境；关闭失败不应丢弃已解析的数据或掩盖原始失败阶段。
      await api.offscreen.closeDocument().catch(() => {});
    }
  };
}
