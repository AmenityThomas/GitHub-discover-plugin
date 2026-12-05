// 错误协议跨 offscreen 消息和缓存持久化：仅保留已知阶段/错误码，不保存原始异常或 URL。
const STAGES = { request: '请求日榜', response: '检查日榜响应', offscreen: '启动解析页面', parse: '解析日榜' };
const REASONS = {
  network: '无法连接 GitHub，请检查网络后重试。',
  timeout: '连接 GitHub 超时，请检查网络后重试。',
  http: 'GitHub 请求失败。',
  rate_limit: 'GitHub 暂时限制了请求，请稍后重试。',
  unexpected_url: '日榜跳转到了非预期页面。',
  content_type: '日榜未返回 HTML 页面。',
  size: '趋势页面大小异常。',
  unavailable: '无法创建或访问隐藏的解析页面。',
  message: '隐藏解析页面未返回有效结果。',
  message_timeout: '等待隐藏解析页面响应超时。',
  empty: 'GitHub Trending 页面没有可识别的项目。',
  unknown: '日榜处理失败，请稍后重试。'
};

export function normalizeDiagnostic(value) {
  if (!value || !Object.hasOwn(STAGES, value.stage) || !Object.hasOwn(REASONS, value.code)) return null;
  const result = { stage: value.stage, code: value.code };
  if (Number.isInteger(value.status) && value.status >= 100 && value.status <= 599) result.status = value.status;
  return result;
}

export function describeDiagnostic(value) {
  const diagnostic = normalizeDiagnostic(value);
  // v0.1.1 的降级缓存没有诊断字段；不能把历史未知原因当作当前网络故障。
  if (!diagnostic) return '这份旧缓存没有记录日榜失败原因，刷新后可重新检查。';
  return `${STAGES[diagnostic.stage]}：${REASONS[diagnostic.code]}${diagnostic.status ? `（HTTP ${diagnostic.status}）` : ''}`;
}

export class SourceError extends Error {
  constructor(stage, code, status) {
    const diagnostic = normalizeDiagnostic({ stage, code, status });
    super(describeDiagnostic(diagnostic));
    this.diagnostic = diagnostic;
  }
}
