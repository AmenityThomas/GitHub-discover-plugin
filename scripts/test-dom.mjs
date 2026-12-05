import { createServer } from 'node:http';
import { readFile, mkdir, mkdtemp, access } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const candidates = [process.env.CHROMIUM_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean);
let browser;
for (const candidate of candidates) { try { await access(candidate); browser = candidate; break; } catch {} }
if (!browser) throw new Error('Set CHROMIUM_PATH to a Chrome, Chromium, or Edge executable to run real DOM tests.');
const files = new Set(['/tests/trending.browser.js', '/tests/fixtures/trending-2026-12-05.html', '/shared/trending-parser.js', '/shared/model.js', '/shared/diagnostics.js']);
const server = createServer(async (req, res) => {
  if (req.url === '/') { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><html><body>Running<script type="module" src="/tests/trending.browser.js"></script></body></html>'); return; }
  if (!files.has(req.url)) { res.writeHead(404); res.end(); return; }
  try { res.setHeader('Content-Type', req.url.endsWith('.js') ? 'text/javascript' : 'text/html'); res.end(await readFile(path.join(root, req.url))); }
  catch { res.writeHead(500); res.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  const out = path.join(root, '.local-artifacts', 'dom-tests');
  await mkdir(out, { recursive: true });
  const profile = await mkdtemp(path.join(out, 'profile-'));
  const stdout = await new Promise((resolve, reject) => {
    const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, '--dump-dom', '--timeout=15000', '--virtual-time-budget=5000', `http://127.0.0.1:${server.address().port}/`], { windowsHide: true });
    let output = '', errors = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Browser DOM test timed out.')); }, 30000);
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { errors = (errors + data).slice(-2000); });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => { clearTimeout(timer); code === 0 ? resolve(output) : reject(new Error(`Browser exited ${code}: ${errors}`)); });
  });
  if (!stdout.includes('data-result="pass"')) throw new Error(stdout);
  console.log('Real browser DOMParser regression: PASS');
} finally { await new Promise(resolve => server.close(resolve)); }
