// POTENCY VALUES AGAINST MEASURED PAIRS
// A potency value (EC50) turns a plasma level into an occupancy. tests/anchors.test.mjs checks the
// whole chain (dose -> plasma curve -> occupancy), so a wrong plasma curve can hide a right potency
// value and the other way round. This file checks the potency value alone: it feeds the MEASURED
// plasma levels in tests/anchors/paired_plasma_occupancy.json through the real occupancy equation
// and compares the result with the occupancy that was measured in the same people.
//
// Written for model changelog MC-0003 (quetiapine). Add a study to the data file to cover another molecule.

import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCompetitiveD2 } from '../engine/d2_occupancy.mjs';
import { readJson } from './helpers/legacy_adapter.mjs';

const library = readJson('data/pk_pd_library.json');
const paired = readJson('tests/anchors/paired_plasma_occupancy.json');

const toNgPerMl = (value, unit, mw) => {
    if (unit === 'ng/mL') return value;
    if (unit === 'nmol/L') return value * mw / 1000;
    throw new Error(`unknown plasma unit "${unit}"`);
};
/** Occupancy the app would show for this molecule alone at this plasma level, using the real engine. */
const modelOccupancy = (moiety, ngPerMl, moieties = library.moieties) => computeCompetitiveD2({ [moiety]: ngPerMl }, moieties).funcBlock;
const rmse = (moiety, points, moieties) => Math.sqrt(points.reduce((s, p) => {
    const c = toNgPerMl(p.plasma, p.plasma_unit, library.moieties[moiety].mw_g_mol);
    return s + (modelOccupancy(moiety, c, moieties) - p.occupancy_pct) ** 2;
}, 0) / points.length);
const study = id => paired.studies.find(s => s.id === id);

test('paired-data file is well formed', () => {
    const ids = new Set();
    for (const s of paired.studies) {
        assert.ok(!ids.has(s.id), `duplicate study id ${s.id}`);
        ids.add(s.id);
        assert.ok(library.moieties[s.moiety], `${s.id}: moiety not in library`);
        for (const field of ['source', 'verification', 'who']) assert.ok(s[field], `${s.id}: missing "${field}"`);
        assert.ok(s.points.length > 0, `${s.id}: no points`);
        for (const p of s.points) {
            assert.ok(Number.isFinite(p.plasma) && p.plasma > 0, `${s.id} / ${p.label}: plasma`);
            assert.ok(['ng/mL', 'nmol/L'].includes(p.plasma_unit), `${s.id} / ${p.label}: plasma_unit`);
            assert.ok(Number.isFinite(p.occupancy_pct), `${s.id} / ${p.label}: occupancy_pct`);
        }
    }
});

test('quetiapine: the library value is the fitted constant from Nord 2011, converted with the library\'s own molecular weight', () => {
    const q = library.moieties.quetiapine;
    const fitted = study('nord_2011_quetiapine').fitted_potency;
    assert.equal(fitted.unit, 'nmol/L');
    const expected = fitted.value * q.mw_g_mol / 1000; // 1369 nmol/L x 383.51 g/mol = 525.03 ng/mL
    assert.ok(Math.abs(q.ec50_ng_ml - expected) < 0.5, `library has ${q.ec50_ng_ml} ng/mL; ${fitted.value} nmol/L converts to ${expected.toFixed(2)} ng/mL`);
});

test('quetiapine: at the measured plasma levels the model reproduces the group occupancies in Nord 2011', () => {
    const q = library.moieties.quetiapine;
    for (const p of study('nord_2011_quetiapine').points) {
        const model = modelOccupancy('quetiapine', toNgPerMl(p.plasma, p.plasma_unit, q.mw_g_mol));
        // Reported standard deviations of the group occupancies are 4 to 11 points; 6 is a strict reading of "agrees".
        assert.ok(Math.abs(model - p.occupancy_pct) <= 6, `${p.label}: model ${model.toFixed(1)}% vs measured ${p.occupancy_pct}%`);
    }
});

test('quetiapine: the model reproduces the one patient in Kapur 2000 whose level and occupancy are paired in the text', () => {
    const pts = study('kapur_2000_quetiapine').points.filter(p => p.paired_in_text);
    assert.equal(pts.length, 2);
    for (const p of pts) {
        const model = modelOccupancy('quetiapine', p.plasma);
        assert.ok(Math.abs(model - p.occupancy_pct) <= 6, `${p.label}: model ${model.toFixed(1)}% vs measured ${p.occupancy_pct}%`);
    }
});

test('quetiapine: across all fourteen patient measurements in Kapur 2000 the error is under 20 points, and a third of what 29.7 ng/mL gave', () => {
    const pts = study('kapur_2000_quetiapine').points;
    assert.equal(pts.length, 14);
    const now = rmse('quetiapine', pts, library.moieties);
    const before = rmse('quetiapine', pts, { ...library.moieties, quetiapine: { ...library.moieties.quetiapine, ec50_ng_ml: 29.7 } });
    // 19.1 points now (two patients had negative measured occupancy, which no curve can reach); 65.5 points with the old value.
    assert.ok(now < 20, `root-mean-square error is ${now.toFixed(1)} points`);
    assert.ok(now < before / 3, `error now ${now.toFixed(1)}, with the old value ${before.toFixed(1)}`);
});

test('quetiapine: patients late in the dosing interval sit at or below the model, never far above it', () => {
    // If this fails in the other direction the value is too WEAK and occupancy is being under-called.
    const pts = study('kapur_2000_quetiapine').points.filter(p => !p.paired_in_text);
    const meanMeasured = pts.reduce((s, p) => s + p.occupancy_pct, 0) / pts.length;
    const meanModel = pts.reduce((s, p) => s + modelOccupancy('quetiapine', p.plasma), 0) / pts.length;
    assert.ok(meanModel >= meanMeasured, `mean model ${meanModel.toFixed(1)}% vs mean measured ${meanMeasured.toFixed(1)}%`);
    assert.ok(meanModel - meanMeasured < 15, `model is ${(meanModel - meanMeasured).toFixed(1)} points above the measured mean; the value may be too potent for patients`);
});
