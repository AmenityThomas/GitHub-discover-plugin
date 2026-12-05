import { readFile, access, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
assert.equal(manifest.manifest_version, 3);
for (const file of [manifest.background.service_worker, manifest.action.default_popup, manifest.options_ui.page, ...Object.values(manifest.icons)]) {
  await access(path.join(root, file));
}
for (const directory of ['background', 'shared', 'popup', 'options', 'tests', 'scripts']) {
  for (const file of await readdir(path.join(root, directory))) {
    if (/\.(m?js)$/.test(file)) execFileSync(process.execPath, ['--check', path.join(root, directory, file)]);
  }
}
console.log('Manifest entries, icons, and JavaScript syntax: OK');
