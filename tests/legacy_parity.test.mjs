// LEGACY PARITY
// Proves that today's engine equations, fed the ORIGINAL constants, reproduce what the three
// archived first-generation tools actually plotted (tests/golden/legacy/*.json, captured by
// running the untouched legacy HTML files headlessly).
//
// This is an equation test, not a constants test: it stays valid when constants in
// data/pk_pd_library.json are deliberately changed. It should only ever need touching if a
// pharmacokinetic or binding EQUATION is deliberately changed — and that needs an entry in
// docs/MODEL_CHANGELOG.md.

import test from 'node:test';
import assert from 'node:assert/strict';
import { singleDoseConcentration, trailingCumulativeDose } from '../engine/pk_solver.mjs';
import { computeCompetitiveD2 } from '../engine/d2_occupancy.mjs';
import { readJson, legacyFormulation, legacyMoieties, LEGACY_TOOL_KEYS, close } from './helpers/legacy_adapter.mjs';

const legacyParams = readJson('legacy/pk_pd_parameters_master.json');
const REL = 1e-9;

function assertSeries(actual, expected, label) {
    assert.equal(actual.length, expected.length, `${label}: length`);
    let worst = 0, worstAt = -1;
    for (let i = 0; i < actual.length; i++) {
        const diff = Math.abs(actual[i] - expected[i]) / Math.max(1e-12, Math.abs(expected[i]), Math.abs(actual[i]));
        if (!close(actual[i], expected[i], REL) && diff > worst) { worst = diff; worstAt = i; }
    }
    assert.equal(worstAt, -1, `${label}: worst mismatch at index ${worstAt}: engine ${actual[worstAt]} vs legacy ${expected[worstAt]}`);
}

test('Paliplotter: current engine reproduces every plotted total concentration', async t => {
    const golden = readJson('tests/golden/legacy/paliplotter.json');
    const cov = { egfr: 120 }; // the legacy tool had no covariates; eGFR 120 is the engine's "no adjustment" value
    for (const s of golden.scenarios) {
        await t.test(s.id, () => {
            const firstH = Math.min(...s.doses.map(d => d.offsetDays)) * 24;
            const doses = s.doses.map(d => ({
                form: legacyFormulation(legacyParams, LEGACY_TOOL_KEYS.paliplotter[d.formulation]),
                doseMg: d.doseMg,
                atH: d.offsetDays * 24 - firstH
            }));
            let compared = 0;
            s.hours_from_first_dose.forEach((h, i) => {
                const total = doses.reduce((sum, d) => sum + singleDoseConcentration(h - d.atH, d.doseMg, d.form, cov), 0);
                const plotted = s.total_ng_ml[i];
                if (plotted === null) {
                    assert.ok(total <= 0.01 + 1e-12, `${s.id}[${i}]: legacy blanked this point but engine gives ${total}`);
                } else {
                    assert.ok(close(total, plotted, REL), `${s.id}[${i}] at ${h} h: engine ${total} vs legacy ${plotted}`);
                    compared++;
                }
            });
            assert.ok(compared > 400, `${s.id}: only ${compared} points compared`);
        });
    }
});

test('Zuclopenthixol plotter: current engine reproduces totals, peak and cumulative-dose read-outs', async t => {
    const golden = readJson('tests/golden/legacy/zuclo_plotter.json');
    for (const s of golden.scenarios) {
        await t.test(s.id, () => {
            const p = s.patient;
            const cov = {
                egfr: 120,
                childPughIdx: p.hepatic ? 2 : 0, // legacy "hepatic impairment" tick-box halved clearance = Child-Pugh B in the current table
                cyp2d6Mult: p.cyp2d6Mult,
                cypDdiMult: p.ddiMult,
                age65: p.age65,
                zucloWithFood: p.food
            };
            const doses = s.doses.map(d => {
                const form = legacyFormulation(legacyParams, LEGACY_TOOL_KEYS.zuclo[d.formulation]);
                if (p.academicF && d.formulation === 'oral') form.F = legacyParams.drugs.zuclo_oral.F_academic_alt;
                return { form, doseMg: d.doseMg, atH: d.offsetDays * 24, key: d.formulation };
            });
            const totals = s.hours_from_first_dose.map(h =>
                doses.reduce((sum, d) => sum + singleDoseConcentration(h - d.atH, d.doseMg, d.form, cov), 0));
            assertSeries(totals, s.total_ng_ml, s.id);

            const peak = Math.max(...totals);
            assert.equal(`${peak.toFixed(1)} ng/mL`, s.ui.peak_plasma, 'peak read-out');

            const asEngineDoses = s.doses.map(d => ({ formulationKey: d.formulation, doseMg: d.doseMg, timestampMs: d.offsetDays * 86400000 }));
            const maxTrailing = (key, days) => Math.max(0, ...asEngineDoses.map(d => trailingCumulativeDose(asEngineDoses, key, d.timestampMs, days)));
            assert.equal(`${maxTrailing('acetate', 14).toFixed(0)} mg`, s.ui.max_14d_acetate, '14-day acetate total');
            assert.equal(`${maxTrailing('decanoate', 7).toFixed(0)} mg`, s.ui.max_7d_decanoate, '7-day decanoate total');
        });
    }
});

test('D2 Vanguard: current engine reproduces every concentration and occupancy series', async t => {
    const golden = readJson('tests/golden/legacy/d2_vanguard.json');
    const moieties = legacyMoieties(legacyParams);
    for (const s of golden.scenarios) {
        await t.test(s.id, () => {
            const p = s.patient;
            const cov = { egfr: p.eGFR, childPughIdx: p.childPughIdx, male: p.male, smoker: p.smoker };
            const doses = s.doses.map(d => ({ form: legacyFormulation(legacyParams, d.formulation), doseMg: d.doseMg, atH: d.offsetHours }));
            const activeMoieties = [...new Set(doses.map(d => d.form.moiety))];
            assert.deepEqual(Object.keys(s.moiety_ng_ml).sort(), [...activeMoieties].sort(), 'moieties plotted');

            const perMoiety = Object.fromEntries(activeMoieties.map(m => [m, []]));
            const occupancy = [];
            for (const h of s.hours_from_now) {
                const conc = Object.fromEntries(activeMoieties.map(m => [m, 0]));
                for (const d of doses) conc[d.form.moiety] += singleDoseConcentration(h - d.atH, d.doseMg, d.form, cov);
                for (const m of activeMoieties) perMoiety[m].push(conc[m]);
                if (p.excludeZucloPD) delete conc.zuclopenthixol;
                const { totalOcc, funcBlock } = computeCompetitiveD2(conc, moieties);
                assert.ok(close(totalOcc, funcBlock, 1e-12), 'pure antagonists: total occupancy equals functional blockade');
                occupancy.push(funcBlock);
            }
            for (const m of activeMoieties) assertSeries(perMoiety[m], s.moiety_ng_ml[m], `${s.id} ${m}`);
            assertSeries(occupancy, s.occupancy_pct, `${s.id} occupancy`);

            const nowIndex = s.hours_from_now.findIndex(h => Math.abs(h) < 1e-4);
            assert.equal(`${occupancy[nowIndex].toFixed(1)}%`, s.ui.current_occupancy, 'current-occupancy read-out');
            assert.equal(`${Math.max(...occupancy).toFixed(1)}%`, s.ui.peak_occupancy, 'peak-occupancy read-out');
        });
    }
});

test('The archived parameter file and the three archived tools agree with each other', () => {
    // If the HTML files and the JSON file disagreed, the three tests above could not all pass.
    // This test just states the coverage explicitly: every legacy drug is exercised at least once.
    const used = new Set();
    for (const s of readJson('tests/golden/legacy/paliplotter.json').scenarios) s.doses.forEach(d => used.add(LEGACY_TOOL_KEYS.paliplotter[d.formulation]));
    for (const s of readJson('tests/golden/legacy/zuclo_plotter.json').scenarios) s.doses.forEach(d => used.add(LEGACY_TOOL_KEYS.zuclo[d.formulation]));
    for (const s of readJson('tests/golden/legacy/d2_vanguard.json').scenarios) s.doses.forEach(d => used.add(d.formulation));
    assert.deepEqual([...used].sort(), Object.keys(legacyParams.drugs).sort());
});
