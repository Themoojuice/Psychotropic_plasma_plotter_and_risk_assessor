// LITERATURE ANCHORS
// Runs every entry in tests/anchors/validation_anchors.json through the REAL engine with the
// LIVE constants in data/pk_pd_library.json.
//
//   expected_pass      -> must land inside its window, or the run fails.
//   known_discrepancy  -> reported as TODO (visible, but does not fail the run). If the model
//                         starts landing inside the window, the run FAILS until the status is
//                         flipped to expected_pass — so the list of known problems cannot go stale.
//
// Windows are set from the source, before looking at the model. Never widen one to get a pass.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { evaluateAll, describeExpected } from './helpers/anchors.mjs';
import { renderAnchorReport } from './helpers/anchor_report.mjs';
import { ROOT } from './helpers/legacy_adapter.mjs';

const { file, library, results } = evaluateAll();
const audit = fs.readFileSync(path.join(ROOT, 'docs', 'MODEL_AUDIT.md'), 'utf8');

test('anchor file is well formed', () => {
    const ids = new Set();
    for (const a of file.anchors) {
        assert.ok(!ids.has(a.id), `duplicate anchor id ${a.id}`);
        ids.add(a.id);
        assert.ok(library.formulations[a.formulation], `${a.id}: formulation not in library`);
        assert.ok(['expected_pass', 'known_discrepancy'].includes(a.status), `${a.id}: bad status`);
        for (const field of ['claim', 'source', 'origin', 'verification', 'unit', 'metric']) {
            assert.ok(a[field], `${a.id}: missing "${field}"`);
        }
        if (a.status === 'known_discrepancy') {
            assert.ok(a.audit_ref, `${a.id}: a known discrepancy must name an audit_ref`);
            assert.ok(audit.includes(`### ${a.audit_ref} `), `${a.id}: audit_ref ${a.audit_ref} has no heading in docs/MODEL_AUDIT.md`);
        }
    }
});

for (const r of results) {
    const a = r.anchor;
    const summary = `model ${r.actual.toPrecision(4)} ${a.unit} vs source ${describeExpected(a)} (x${r.ratioToNominal.toFixed(2)})`;
    test(`${a.id}: ${summary}`, t => {
        if (a.status === 'known_discrepancy') {
            assert.ok(!r.within,
                `${a.id} is listed as a known discrepancy but the model now lands inside the window. ` +
                `Set its status to expected_pass and close ${a.audit_ref} in docs/MODEL_AUDIT.md.`);
            t.todo(`known discrepancy ${a.audit_ref} — see docs/MODEL_AUDIT.md`);
            return;
        }
        assert.ok(r.within,
            `${a.id}: ${summary}; accepted ${r.window.lo.toPrecision(4)}–${r.window.hi.toPrecision(4)}. Source: ${a.source}`);
    });
}

test('every formulation in the library is covered by at least one anchor, or is listed as uncovered', () => {
    const covered = new Set(file.anchors.map(a => a.formulation));
    const uncovered = Object.keys(library.formulations).filter(k => !covered.has(k)).sort();
    // Update this list when you add an anchor (shrink it) or a formulation (do not grow it: add an anchor instead).
    assert.deepEqual(uncovered, [
        'aripiprazole_lai',
        'aripiprazole_oral',
        'droperidol_im',
        'olanzapine_oral'
    ]);
});

test('docs/ANCHOR_REPORT.md is up to date', () => {
    const committed = fs.readFileSync(path.join(ROOT, 'docs', 'ANCHOR_REPORT.md'), 'utf8');
    assert.ok(committed === renderAnchorReport(), 'docs/ANCHOR_REPORT.md is stale. Run:  npm run anchors:report');
});

test('README.md quotes the current anchor score', () => {
    const met = results.filter(r => r.within).length;
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    assert.ok(readme.includes(`**${met} of ${results.length}**`), `README.md should say the model meets **${met} of ${results.length}** published anchors`);
});
