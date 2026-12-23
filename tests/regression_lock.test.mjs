// REGRESSION LOCK
// The numbers this tool shows must never change by accident. This test recomputes a fingerprint
// of the engine's output (the five built-in presets plus one everything-at-once case) and every
// model constant, and compares them with tests/golden/current/regression_lock.json.
//
// If this fails and you did NOT mean to change the model: you have a bug. Fix it.
// If you DID mean to: write an entry in docs/MODEL_CHANGELOG.md, then run
//     node tools/update_regression_lock.mjs --changelog MC-000N
// and commit the entry, the change and the re-recorded lock together.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readJson, close } from './helpers/legacy_adapter.mjs';
import { LOCK_SCENARIOS, fingerprint, modelConstants, diffConstants } from './helpers/lock_scenarios.mjs';

const library = readJson('data/pk_pd_library.json');
const lock = readJson('tests/golden/current/regression_lock.json');
const HOW = 'If intended: add a docs/MODEL_CHANGELOG.md entry, then run  node tools/update_regression_lock.mjs --changelog MC-000N';

test('the lock names a model changelog entry that exists', () => {
    assert.match(lock.changelog_ref, /^MC-\d{4}$/);
    const changelog = fs.readFileSync(path.join(ROOT, 'docs', 'MODEL_CHANGELOG.md'), 'utf8');
    assert.ok(changelog.includes(`## ${lock.changelog_ref} `), `docs/MODEL_CHANGELOG.md has no "## ${lock.changelog_ref}" heading`);
});

test('no model constant in data/pk_pd_library.json has changed since the lock was recorded', () => {
    const changes = diffConstants(lock.constants, JSON.parse(JSON.stringify(modelConstants(library))));
    assert.deepEqual(changes, [], `Model constants changed:\n  ${changes.join('\n  ')}\n${HOW}`);
});

function compare(actual, expected, where, problems) {
    if (Array.isArray(expected)) {
        if (!Array.isArray(actual) || actual.length !== expected.length) { problems.push(`${where}: length ${actual?.length} vs ${expected.length}`); return; }
        expected.forEach((e, i) => compare(actual[i], e, `${where}[${i}]`, problems));
    } else if (expected !== null && typeof expected === 'object') {
        for (const k of new Set([...Object.keys(expected), ...Object.keys(actual ?? {})])) compare(actual?.[k], expected[k], `${where}.${k}`, problems);
    } else if (typeof expected === 'number') {
        if (typeof actual !== 'number' || !close(actual, expected, 1e-9, 1e-9)) problems.push(`${where}: ${actual} vs ${expected}`);
    } else if (actual !== expected) {
        problems.push(`${where}: ${JSON.stringify(actual)} vs ${JSON.stringify(expected)}`);
    }
}

for (const scenario of LOCK_SCENARIOS) {
    test(`engine output unchanged: ${scenario.id}`, () => {
        const expected = lock.scenarios[scenario.id];
        assert.ok(expected, `scenario ${scenario.id} is not in the lock. ${HOW}`);
        const problems = [];
        compare(JSON.parse(JSON.stringify(fingerprint(library, scenario))), expected, scenario.id, problems);
        assert.equal(problems.length, 0, `${problems.length} value(s) moved, first few:\n  ${problems.slice(0, 6).join('\n  ')}\n${HOW}`);
    });
}

test('the lock holds no scenarios that no longer exist', () => {
    assert.deepEqual(Object.keys(lock.scenarios).sort(), LOCK_SCENARIOS.map(s => s.id).sort());
});
