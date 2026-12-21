// SITE AND REPOSITORY INTEGRITY
// Mechanical checks on the rules in AGENTS.md that are easy to break without noticing:
// offline asset list, no external network loads, archived files untouched.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT } from './helpers/legacy_adapter.mjs';
import { listRuntimeFiles } from './helpers/runtime_files.mjs';

const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** Everything the browser needs at run time (defined once, in tests/helpers/runtime_files.mjs). */
const PUBLISHED = listRuntimeFiles();
const RUNTIME_FILES = PUBLISHED.filter(f => f !== 'sw.js' && f !== '.nojekyll'); // the worker does not cache itself

function serviceWorkerAssets() {
    const match = read('sw.js').match(/const ASSETS = \[([\s\S]*?)\];/);
    assert.ok(match, 'could not find the ASSETS list in sw.js');
    return [...match[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
}

test('offline: every file the app needs is in the service-worker cache list, and every listed file exists', () => {
    const assets = serviceWorkerAssets();
    for (const asset of assets) {
        if (asset === './') continue;
        assert.ok(fs.existsSync(path.join(ROOT, asset)), `sw.js lists ${asset} but it does not exist`);
    }
    const listed = new Set(assets.map(a => a.replace(/^\.\//, '')));
    const missing = RUNTIME_FILES.filter(f => !listed.has(f));
    assert.deepEqual(missing, [], `runtime files missing from sw.js ASSETS (the app would break offline): ${missing.join(', ')}`);
    const unpublished = [...listed].filter(f => f !== '' && !PUBLISHED.includes(f));
    assert.deepEqual(unpublished, [], `sw.js caches files that are not published. Add their folder to RUNTIME_DIRS in tests/helpers/runtime_files.mjs: ${unpublished.join(', ')}`);
});

test('zero-CDN: no runtime file loads anything from the network', () => {
    const offenders = [];
    const patterns = [
        /\b(?:src|href)\s*=\s*["']\s*(?:https?:)?\/\//i,        // <script src="https://...">, <link href="//...">
        /\bfrom\s+["']https?:\/\//,                              // import x from 'https://...'
        /\bimport\s*\(\s*["'`]https?:\/\//,                      // import('https://...')
        /\b(?:fetch|importScripts|Worker)\s*\(\s*["'`]https?:\/\//,
        /@import\s+(?:url\()?\s*["']?https?:\/\//i,              // CSS @import
        /url\(\s*["']?https?:\/\//i                              // CSS url(https://...)
    ];
    for (const file of [...RUNTIME_FILES, 'sw.js']) {
        if (file.endsWith('.json') || file.endsWith('.webmanifest')) continue;
        read(file).split('\n').forEach((line, i) => {
            if (patterns.some(p => p.test(line))) offenders.push(`${file}:${i + 1}: ${line.trim().slice(0, 100)}`);
        });
    }
    assert.deepEqual(offenders, []);
});

test('the archived first-generation files are byte-for-byte what was archived', () => {
    const lines = read('legacy/SHA256SUMS').trim().split('\n');
    assert.equal(lines.length, 5);
    for (const line of lines) {
        const [expected, name] = line.trim().split(/\s+/);
        const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'legacy', name))).digest('hex');
        assert.equal(actual, expected, `legacy/${name} has been modified. Archived files are frozen: put changes in the live app instead.`);
    }
});

test('the golden captures were taken from exactly those archived files', () => {
    const sums = Object.fromEntries(read('legacy/SHA256SUMS').trim().split('\n').map(l => l.trim().split(/\s+/).reverse()));
    for (const name of ['paliplotter.json', 'zuclo_plotter.json', 'd2_vanguard.json']) {
        const golden = JSON.parse(read(`tests/golden/legacy/${name}`));
        const source = golden.source_file.replace('legacy/', '');
        assert.equal(golden.source_sha256, sums[source], `${name} was captured from a different version of ${source}`);
    }
});

test('the live app does not depend on anything in legacy/, tests/, tools/ or docs/', () => {
    // Looks for real references — something the browser would try to load — not mere mentions.
    // Naming one of those paths in a comment or a message to a developer is fine and expected.
    const DEV_ONLY = '(?:legacy|tests|tools|docs)';
    const patterns = [
        new RegExp(`\\bfrom\\s+['"\`]\\.{0,2}/?${DEV_ONLY}/`),
        new RegExp(`\\bimport\\s*\\(\\s*['"\`]\\.{0,2}/?${DEV_ONLY}/`),
        new RegExp(`\\b(?:fetch|importScripts|open|XMLHttpRequest)\\s*\\(\\s*['"\`]\\.{0,2}/?${DEV_ONLY}/`),
        new RegExp(`\\b(?:src|href|action)\\s*=\\s*["']\\.{0,2}/?${DEV_ONLY}/`, 'i')
    ];
    const offenders = [];
    for (const file of [...RUNTIME_FILES, 'sw.js']) {
        read(file).split('\n').forEach((line, i) => {
            if (patterns.some(p => p.test(line))) offenders.push(`${file}:${i + 1}: ${line.trim().slice(0, 100)}`);
        });
    }
    assert.deepEqual(offenders, []);
});

test('every runtime module the page imports exists and is published', () => {
    const missing = [];
    for (const file of RUNTIME_FILES.filter(f => f.endsWith('.mjs') || f.endsWith('.html'))) {
        for (const m of read(file).matchAll(/\bfrom\s+['"](\.{1,2}\/[^'"]+)['"]/g)) {
            const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1]));
            if (!fs.existsSync(path.join(ROOT, target))) missing.push(`${file} -> ${m[1]} (does not exist)`);
            else if (!PUBLISHED.includes(target)) missing.push(`${file} -> ${m[1]} (exists but is not published: see tests/helpers/runtime_files.mjs)`);
        }
    }
    assert.deepEqual(missing, []);
});
