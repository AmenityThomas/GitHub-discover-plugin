// 英文按词边界匹配，避免 AI 命中 Rails / email；中文允许短语子串。
// 所有关键词先转义，不把用户输入当作正则表达式执行。
export function matchesKeyword(text, keyword) {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = /^[a-z0-9]/i.test(keyword) ? '(?<![a-z0-9_])' : '';
  const end = /[a-z0-9+#]$/i.test(keyword) ? '(?![a-z0-9_+#])' : '';
  return keyword.length > 0 && new RegExp(`${start}${escaped}${end}`, 'iu').test(text);
}

