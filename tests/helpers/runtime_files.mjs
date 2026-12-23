// The single definition of "what the browser needs". Used by tests/site_integrity.test.mjs
// (offline cache list, no-network rule) and by tools/stage_site.mjs (what gets published).
// Adding a new top-level runtime folder? Add it to RUNTIME_DIRS here — nowhere else.

import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './legacy_adapter.mjs';

export const RUNTIME_DIRS = ['styles', 'engine', 'modules', 'data'];
export const RUNTIME_ROOT_FILES = ['index.html', 'manifest.webmanifest', 'sw.js', '.nojekyll'];

const walk = dir => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
    .flatMap(e => (e.isDirectory() ? walk(path.posix.join(dir, e.name)) : [path.posix.join(dir, e.name)]));

/** Every file that must be published, as repository-relative paths. */
export const listRuntimeFiles = () => [...RUNTIME_ROOT_FILES, ...RUNTIME_DIRS.flatMap(walk)].sort();
