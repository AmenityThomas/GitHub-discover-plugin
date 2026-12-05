import { parseTrending } from '../shared/trending-parser.js';
import { normalizeDiagnostic, SourceError } from '../shared/diagnostics.js';

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || message?.target !== 'offscreen'
      || message?.type !== 'PARSE_TRENDING') return;
  try {
    if (typeof message.html !== 'string' || message.html.length > 5_000_000) {
      throw new SourceError('response', 'size');
    }
    sendResponse({ ok: true, repos: parseTrending(message.html) });
  } catch (error) {
    sendResponse({ ok: false, diagnostic: normalizeDiagnostic(error.diagnostic) || { stage: 'parse', code: 'unknown' } });
  }
});
