// ENGINE UNIT TESTS
// Properties the mathematics must have whatever the constants are. These import and run the
// real engine modules (unlike tests/verify_anchors.py, which re-implements them in Python).

import test from 'node:test';
import assert from 'node:assert/strict';
import {
    LN2, computeAdjustedKe, batemanConc, singleDoseConcentration, buildAdaptiveGrid, trailingCumulativeDose
} from '../engine/pk_solver.mjs';
import { computeCompetitiveD2, runFullSimulation } from '../engine/d2_occupancy.mjs';
import { readJson, close } from './helpers/legacy_adapter.mjs';
import { REFERENCE_COV, steadyState, impliedClearanceLPerH } from './helpers/pk_metrics.mjs';

const library = readJson('data/pk_pd_library.json');
const F = library.formulations;
const DAY_MS = 86400000;
const T0 = Date.UTC(2026, 0, 14, 22, 0, 0); // fixed, arbitrary

// ----------------------------------------------------------------------------- batemanConc
test('batemanConc: zero at and before the dose, never negative, finite', () => {
    assert.equal(batemanConc(0, 100, 1, 1000, 0.03, 0.01), 0);
    assert.equal(batemanConc(-5, 100, 1, 1000, 0.03, 0.01), 0);
    assert.equal(batemanConc(10, 0, 1, 1000, 0.03, 0.01), 0);
    for (const t of [0.001, 1, 24, 1000, 1e5, 1e7]) {
        const c = batemanConc(t, 100, 1, 1000, 0.03, 0.01);
        assert.ok(Number.isFinite(c) && c >= 0, `t=${t}: ${c}`);
    }
});

test('batemanConc: the Ka = Ke special case joins smoothly onto the general formula', () => {
    const exact = batemanConc(24, 100, 1, 1000, 0.03, 0.03);
    const nearby = batemanConc(24, 100, 1, 1000, 0.03 * (1 + 1e-6), 0.03);
    assert.ok(exact > 0);
    assert.ok(close(exact, nearby, 1e-5), `${exact} vs ${nearby}`);
});

test('batemanConc: mass balance — area under the curve equals F x dose / clearance', () => {
    const [dose, bio, vd, ka, ke] = [100, 0.6, 870, 0.4, 0.035];
    let area = 0, prev = 0;
    const dt = 0.05;
    for (let t = dt; t <= 1500; t += dt) {
        const c = batemanConc(t, dose, bio, vd, ka, ke);
        area += 0.5 * (c + prev) * dt;
        prev = c;
    }
    const expected = bio * dose * 1e6 / (ke * vd * 1000); // ng.h/mL
    assert.ok(close(area, expected, 1e-4), `${area} vs ${expected}`);
});

test('batemanConc: swapping Ka and Ke only rescales the curve (flip-flop symmetry)', () => {
    const a = batemanConc(50, 100, 1, 1000, 0.05, 0.01);
    const b = batemanConc(50, 100, 1, 1000, 0.01, 0.05);
    assert.ok(close(a / 0.05, b / 0.01, 1e-12));
});

// ----------------------------------------------------------------------------- singleDoseConcentration
test('singleDoseConcentration: dose-proportional, and the salt factor converts labelled mg to active mg', () => {
    const one = singleDoseConcentration(200, 117, F.pp1m, REFERENCE_COV);
    const two = singleDoseConcentration(200, 234, F.pp1m, REFERENCE_COV);
    assert.ok(close(two, 2 * one, 1e-12));
    const asBase = { ...F.pp1m, ester_factor: 1 };
    assert.ok(close(singleDoseConcentration(200, 117 / F.pp1m.ester_factor, asBase, REFERENCE_COV), one, 1e-12));
});

test('singleDoseConcentration: a two-phase depot is the sum of its fast and slow fractions', () => {
    const f = F.pp3m;
    const { ke } = computeAdjustedKe(f, REFERENCE_COV);
    const active = 410 / f.ester_factor;
    const t = 500;
    const expected = batemanConc(t, active * f.fast_fraction, f.F, f.Vd_L, f.ka_fast_h_inv, ke)
        + batemanConc(t, active * (1 - f.fast_fraction), f.F, f.Vd_L, f.ka_slow_h_inv, ke);
    assert.ok(close(singleDoseConcentration(t, 410, f, REFERENCE_COV), expected, 1e-12));
});

test('singleDoseConcentration: the food effect applies to oral zuclopenthixol only', () => {
    const fed = { ...REFERENCE_COV, zucloWithFood: true };
    assert.ok(close(singleDoseConcentration(6, 20, F.zuclo_oral, fed), 1.25 * singleDoseConcentration(6, 20, F.zuclo_oral, REFERENCE_COV), 1e-12));
    for (const key of ['zuclo_acetate', 'zuclo_decanoate', 'risperidone_oral', 'olanzapine_oral']) {
        assert.equal(singleDoseConcentration(6, 20, F[key], fed), singleDoseConcentration(6, 20, F[key], REFERENCE_COV), key);
    }
});

test('singleDoseConcentration: faster clearance means lower steady-state exposure', () => {
    // Average steady-state level is inversely proportional to clearance (numerical integration, hence the loose tolerance).
    const base = steadyState(F.zuclo_decanoate, 200, 14 * 24, REFERENCE_COV, 400).cavg;
    const inducer = steadyState(F.zuclo_decanoate, 200, 14 * 24, { ...REFERENCE_COV, cypDdiMult: 3 }, 400).cavg;
    assert.ok(close(inducer, base / 3, 1e-4), `${inducer} vs ${base / 3}`);
});

// ----------------------------------------------------------------------------- computeAdjustedKe
test('computeAdjustedKe: the reference patient gets no adjustment at all', () => {
    for (const [key, f] of Object.entries(F)) {
        const adj = computeAdjustedKe(f, REFERENCE_COV);
        assert.equal(adj.clMult, 1, key);
        assert.equal(adj.ke, adj.baseKe, key);
    }
});

test('computeAdjustedKe: CHARACTERISATION — an untouched interface is NOT the reference patient', () => {
    // The interface starts at eGFR 100 and the engine falls back to 100 when no eGFR is given, but
    // the renal formula is referenced to 120. So renally cleared drugs start with clearance scaled
    // by 1 - f_e x (1 - 100/120). For the paliperidone moiety (f_e 0.59) that is 0.902, i.e. about
    // 11% more exposure than the published constants imply. Recorded here so it is visible and
    // cannot change silently; see docs/MODEL_AUDIT.md finding M7.
    const adj = computeAdjustedKe(F.pp1m, {});
    assert.ok(close(adj.renalFactor, 1 - 0.59 * (1 - 100 / 120), 1e-12));
    assert.ok(adj.clMult < 0.91 && adj.clMult > 0.90);
    assert.ok(close(computeAdjustedKe(F.olanzapine_oral, {}).clMult, 1 - 0.01 * (1 - 100 / 120), 1e-12));
});

test('computeAdjustedKe: renal scaling is monotonic, clamped, and proportional to the renally excreted fraction', () => {
    let last = 0;
    for (const egfr of [10, 20, 35, 60, 90, 120, 150]) {
        const k = computeAdjustedKe(F.pp1m, { ...REFERENCE_COV, egfr }).ke;
        assert.ok(k > last, `eGFR ${egfr}`);
        last = k;
    }
    assert.equal(computeAdjustedKe(F.pp1m, { ...REFERENCE_COV, egfr: 1 }).ke, computeAdjustedKe(F.pp1m, { ...REFERENCE_COV, egfr: 10 }).ke);
    assert.equal(computeAdjustedKe(F.pp1m, { ...REFERENCE_COV, egfr: 400 }).ke, computeAdjustedKe(F.pp1m, { ...REFERENCE_COV, egfr: 150 }).ke);
    const pali = computeAdjustedKe(F.pp1m, { ...REFERENCE_COV, egfr: 35 }).clMult;
    const olanz = computeAdjustedKe(F.olanzapine_oral, { ...REFERENCE_COV, egfr: 35 }).clMult;
    assert.ok(pali < 0.6 && olanz > 0.99);
});

test('computeAdjustedKe: hepatic scaling follows the Child-Pugh table and tolerates bad indices', () => {
    F.olanzapine_oral.hepatic_mult.forEach((mult, idx) => {
        assert.ok(close(computeAdjustedKe(F.olanzapine_oral, { ...REFERENCE_COV, childPughIdx: idx }).clMult, mult, 1e-12));
    });
    assert.equal(computeAdjustedKe(F.olanzapine_oral, { ...REFERENCE_COV, childPughIdx: 9 }).clMult, F.olanzapine_oral.hepatic_mult[3]);
    assert.equal(computeAdjustedKe(F.olanzapine_oral, { ...REFERENCE_COV, childPughIdx: 1.5 }).clMult, 1);
});

test('computeAdjustedKe: CYP2D6, interaction and age scalers touch only formulations flagged CYP2D6-sensitive', () => {
    const cov = { ...REFERENCE_COV, cyp2d6Mult: 0.67, cypDdiMult: 0.52, age65: true };
    for (const [key, f] of Object.entries(F)) {
        const mult = computeAdjustedKe(f, cov).clMult;
        if (f.cyp2d6_sensitive) assert.ok(close(mult, 0.67 * 0.52 * 0.77, 1e-12), key);
        else assert.equal(mult, 1, key);
    }
});

test('computeAdjustedKe: olanzapine clearance adds for male sex and smoking', () => {
    const f = F.olanzapine_oral;
    const ke = cov => computeAdjustedKe(f, { ...REFERENCE_COV, ...cov }).ke;
    assert.ok(close(ke({}), 13.6 / 660, 1e-12));
    assert.ok(close(ke({ male: true }), 17.6 / 660, 1e-12));
    assert.ok(close(ke({ smoker: true }), 18.1 / 660, 1e-12));
    assert.ok(close(ke({ male: true, smoker: true }), 22.1 / 660, 1e-12));
});

// ----------------------------------------------------------------------------- computeCompetitiveD2
test('computeCompetitiveD2: empty input gives zero; one antagonist follows C / (C + EC50)', () => {
    assert.deepEqual(computeCompetitiveD2({}, library.moieties), { totalOcc: 0, funcBlock: 0 });
    const ec50 = library.moieties.haloperidol.ec50_ng_ml;
    for (const c of [0.1, ec50, 2, 50]) {
        const { totalOcc, funcBlock } = computeCompetitiveD2({ haloperidol: c }, library.moieties);
        assert.ok(close(totalOcc, 100 * c / (c + ec50), 1e-12));
        assert.equal(totalOcc, funcBlock);
    }
    assert.ok(close(computeCompetitiveD2({ haloperidol: ec50 }, library.moieties).totalOcc, 50, 1e-12));
});

test('computeCompetitiveD2: always within 0-100, and adding an antagonist never lowers occupancy', () => {
    let last = -1;
    for (const c of [0, 0.5, 5, 50, 5000, 5e9]) {
        const { totalOcc } = computeCompetitiveD2({ paliperidone_moiety: 20, haloperidol: c }, library.moieties);
        assert.ok(totalOcc >= 0 && totalOcc <= 100);
        assert.ok(totalOcc >= last);
        last = totalOcc;
    }
});

test('computeCompetitiveD2: competitive, not additive — two drugs give less than the sum of each alone', () => {
    const a = computeCompetitiveD2({ paliperidone_moiety: 30 }, library.moieties).totalOcc;
    const b = computeCompetitiveD2({ droperidol: 2 }, library.moieties).totalOcc;
    const both = computeCompetitiveD2({ paliperidone_moiety: 30, droperidol: 2 }, library.moieties).totalOcc;
    assert.ok(both > Math.max(a, b) && both < a + b && both < 100);
});

test('computeCompetitiveD2: a partial agonist separates total occupancy from functional blockade', () => {
    const alpha = library.moieties.aripiprazole.intrinsic_activity;
    const { totalOcc, funcBlock } = computeCompetitiveD2({ aripiprazole: 150 }, library.moieties);
    assert.ok(close(funcBlock, totalOcc * (1 - alpha), 1e-12));
    // Adding a partial agonist to a strong antagonist raises total occupancy but lowers functional blockade.
    const alone = computeCompetitiveD2({ haloperidol: 6 }, library.moieties);
    const mixed = computeCompetitiveD2({ haloperidol: 6, aripiprazole: 200 }, library.moieties);
    assert.ok(mixed.totalOcc > alone.totalOcc && mixed.funcBlock < alone.funcBlock);
});

test('computeCompetitiveD2: unknown moieties and non-positive concentrations are ignored', () => {
    const base = computeCompetitiveD2({ haloperidol: 2 }, library.moieties);
    assert.deepEqual(computeCompetitiveD2({ haloperidol: 2, mystery: 99, quetiapine: 0, olanzapine: -3 }, library.moieties), base);
});

// ----------------------------------------------------------------------------- grid + cumulative dose
test('buildAdaptiveGrid: sorted, unique, inside the window, and dense around every dose', () => {
    const doses = [
        { timestampMs: T0, route: 'IM_LAI' },
        { timestampMs: T0 + 30 * DAY_MS + 3 * 3600000, route: 'PO' }
    ];
    const hours = buildAdaptiveGrid(doses, T0, 52 * 7 * 24);
    for (let i = 1; i < hours.length; i++) assert.ok(hours[i] > hours[i - 1]);
    assert.equal(hours[0], 0);
    assert.ok(hours[hours.length - 1] <= 52 * 7 * 24);
    const oral = 30 * 24 + 3;
    for (const dt of [0, 0.25, 0.5, 1, 2, 4]) assert.ok(hours.includes(oral + dt), `oral dose + ${dt} h`);
    for (const dt of [0.08, 0.25, 1, 24, 168]) assert.ok(hours.includes(dt), `injection + ${dt} h`);
});

test('trailingCumulativeDose: window is inclusive at both ends and ignores other formulations and later doses', () => {
    const doses = [
        { formulationKey: 'zuclo_acetate', doseMg: 150, timestampMs: T0 },
        { formulationKey: 'zuclo_acetate', doseMg: 150, timestampMs: T0 + 2 * DAY_MS },
        { formulationKey: 'zuclo_acetate', doseMg: 100, timestampMs: T0 + 14 * DAY_MS },
        { formulationKey: 'zuclo_decanoate', doseMg: 200, timestampMs: T0 + DAY_MS }
    ];
    assert.equal(trailingCumulativeDose(doses, 'zuclo_acetate', T0, 14), 150);
    assert.equal(trailingCumulativeDose(doses, 'zuclo_acetate', T0 + 14 * DAY_MS, 14), 400);
    assert.equal(trailingCumulativeDose(doses, 'zuclo_acetate', T0 + 14 * DAY_MS + 1, 14), 250);
    assert.equal(trailingCumulativeDose(doses, 'zuclo_acetate', T0 - 1, 14), 0);
});

// ----------------------------------------------------------------------------- runFullSimulation
test('runFullSimulation: empty regimen returns empty series', () => {
    const sim = runFullSimulation([], library, {}, 12);
    assert.deepEqual(sim.hours, []);
    assert.equal(sim.stats.peakFuncBlock, 0);
});

test('runFullSimulation: deterministic, aligned series, concentrations equal the sum of single doses', () => {
    const doses = [
        { formulationKey: 'zuclo_acetate', doseMg: 100, timestampMs: T0 },
        { formulationKey: 'zuclo_decanoate', doseMg: 200, timestampMs: T0 + 2 * DAY_MS },
        { formulationKey: 'olanzapine_oral', doseMg: 10, timestampMs: T0 + 3 * DAY_MS }
    ];
    const cov = { egfr: 80, male: true };
    const a = runFullSimulation(doses, library, cov, 8, { nowMs: T0 });
    const b = runFullSimulation(doses, library, cov, 8, { nowMs: T0 });
    assert.deepEqual(a, b);
    const n = a.hours.length;
    for (const series of [a.timestampsMs, a.totalOcc, a.funcBlock, a.funcBlockP05, a.funcBlockP95, a.rodocPerMonth, a.moietyConc.zuclopenthixol, a.moietyConc.olanzapine]) {
        assert.equal(series.length, n);
    }
    assert.deepEqual([...a.stats.activeMoieties].sort(), ['olanzapine', 'zuclopenthixol']);
    for (const i of [5, Math.floor(n / 3), Math.floor(n / 2), n - 1]) {
        const h = a.hours[i];
        const zuclo = singleDoseConcentration(h, 100, F.zuclo_acetate, cov) + singleDoseConcentration(h - 48, 200, F.zuclo_decanoate, cov);
        assert.ok(close(a.moietyConc.zuclopenthixol[i], zuclo, 1e-12), `index ${i}`);
        const occ = computeCompetitiveD2({ zuclopenthixol: a.moietyConc.zuclopenthixol[i], olanzapine: a.moietyConc.olanzapine[i] }, library.moieties);
        assert.ok(close(a.funcBlock[i], occ.funcBlock, 1e-12));
    }
});

test('runFullSimulation: for pure antagonists the variability band brackets the median', () => {
    const doses = Array.from({ length: 6 }, (_, i) => ({ formulationKey: 'pp1m', doseMg: 117, timestampMs: T0 + i * 28 * DAY_MS }));
    const sim = runFullSimulation(doses, library, REFERENCE_COV, 26);
    sim.funcBlock.forEach((v, i) => {
        assert.ok(sim.funcBlockP05[i] <= v + 1e-9 && v <= sim.funcBlockP95[i] + 1e-9, `index ${i}`);
        assert.ok(sim.moietyConcP05.paliperidone_moiety[i] <= sim.moietyConc.paliperidone_moiety[i] + 1e-9);
        assert.ok(sim.moietyConc.paliperidone_moiety[i] <= sim.moietyConcP95.paliperidone_moiety[i] + 1e-9);
    });
});

test('runFullSimulation: rate-of-change series is undefined for the first 7 days, ~0 at a plateau, negative on washout', () => {
    const daily = Array.from({ length: 60 }, (_, i) => ({ formulationKey: 'haloperidol_oral', doseMg: 4, timestampMs: T0 + i * DAY_MS }));
    const sim = runFullSimulation(daily, library, REFERENCE_COV, 12, { nowMs: T0 });
    sim.hours.forEach((h, i) => { if (h < 168) assert.equal(sim.rodocPerMonth[i], null); });
    const at = hTarget => sim.rodocPerMonth[sim.hours.findIndex(h => h >= hTarget)];
    assert.ok(Math.abs(at(50 * 24)) < 1, `plateau rate ${at(50 * 24)}`);
    assert.ok(at(63 * 24) < -10, `washout rate ${at(63 * 24)}`);
    assert.ok(close(sim.stats.minRodocMonth, Math.min(...sim.rodocPerMonth.filter(v => v !== null)), 1e-12));
});

// ----------------------------------------------------------------------------- cross-formulation consistency
test('CHARACTERISATION — one molecule, one clearance? (zuclopenthixol currently has three)', () => {
    // A drug's systemic clearance is a property of the molecule and the patient, not of the
    // formulation. In the current constants the three zuclopenthixol products imply three different
    // clearances, which is why their curves cannot be trusted when added together.
    // Recorded so it is visible; see docs/MODEL_AUDIT.md finding M1. When M1 is fixed, replace this
    // with an assertion that they agree.
    const cl = key => impliedClearanceLPerH(F[key]);
    assert.ok(close(cl('zuclo_oral'), LN2 / 20 * 870, 1e-12));
    assert.ok(cl('zuclo_oral') / cl('zuclo_decanoate') > 2.2, 'oral vs decanoate implied clearance');
    assert.ok(cl('zuclo_oral') / cl('zuclo_acetate') > 1.4, 'oral vs acetate implied clearance');
    // Molecules that ARE internally consistent today:
    assert.ok(close(cl('haloperidol_oral'), cl('haloperidol_decanoate'), 1e-12));
    assert.ok(close(cl('aripiprazole_oral'), cl('aripiprazole_lai'), 1e-12));
    assert.ok(close(cl('pp1m'), cl('pp3m'), 1e-12) && close(cl('pp3m'), cl('pp6m'), 1e-12));
});
