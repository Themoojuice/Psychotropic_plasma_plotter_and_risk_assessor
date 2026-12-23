// Copies only the files the browser needs into _site/, ready to publish.
// Used by .github/workflows/pages.yml. Everything else (legacy/, tests/, tools/, docs/, Markdown)
// stays out of the live site. The file list comes from tests/helpers/runtime_files.mjs, the same
// list the tests check against the offline cache.
//
// Usage:  node tools/stage_site.mjs        then, to preview:  python3 -m http.server 8000 --directory _site

import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../tests/helpers/legacy_adapter.mjs';
import { listRuntimeFiles } from '../tests/helpers/runtime_files.mjs';

const out = path.join(ROOT, '_site');
fs.rmSync(out, { recursive: true, force: true });
const files = listRuntimeFiles();
for (const rel of files) {
    const target = path.join(out, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), target);
}
console.log(`Staged ${files.length} files into _site/:\n  ${files.join('\n  ')}`);
