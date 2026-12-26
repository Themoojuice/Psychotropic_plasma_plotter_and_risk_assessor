// DOSE ENTRY UNITS (WP-04, finding U1)
// A dose typed as it appears on an Australian medication chart must reach the engine as the
// milligrams the pharmacokinetic model was fitted to. For paliperidone palmitate those are not the
// same number: the chart says paliperidone base, the model wants palmitate, and the two differ by a
// factor of 1.56. Typed as charted and read as palmitate, 36% of the drug goes missing.
//
// These tests pin the conversion in both directions, pin it against the real engine, and check that
// the interface's own preset buttons still say what they do.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    doseEntryMode, esterFactor, toEngineMg, toEnteredMg,
    entryUnitName, labelledStrengthsMg, highestLabelledStrengthMg
} from '../engine/dose_units.mjs';
import { singleDoseConcentration } from '../engine/pk_solver.mjs';
import { readJson, close, ROOT } from './helpers/legacy_adapter.mjs';
import { REFERENCE_COV } from './helpers/pk_metrics.mjs';

const library = readJson('data/pk_pd_library.json');
const F = library.formulations;

/** Every formulation whose dose is typed in active-moiety milligrams. */
const baseEntry = Object.entries(F).filter(([, f]) => doseEntryMode(f) === 'base');

// ------------------------------------------------------------------ the figure in the work package

test('150 mg paliperidone as charted in Australia is 234 mg palmitate in the engine', () => {
    assert.equal(toEngineMg(F.pp1m, 150), 234);
    assert.equal(toEnteredMg(F.pp1m, 234), 150);
});

test('the whole Australian 1-monthly range maps onto the palmitate vial strengths', () => {
    // Australian label (mg paliperidone) -> United States label (mg palmitate).
    for (const [auMg, palmitateMg] of [[25, 39], [50, 78], [75, 117], [100, 156], [150, 234]]) {
        assert.equal(toEngineMg(F.pp1m, auMg), palmitateMg, `${auMg} mg paliperidone`);
    }
});

test('entering an Australian dose as palmitate would lose 36% of the drug (finding U1)', () => {
    // This is the error the work package removes: the same typed number, read the two ways.
    const typed = 150;
    const wasted = typed / toEngineMg(F.pp1m, typed);
    assert.ok(close(wasted, 1 / 1.56, 1e-12), `${wasted}`);
    assert.equal(Math.round((1 - wasted) * 100), 36);
});

// ------------------------------------------------------------------------------- the conversion

test('converting to engine units and back returns the same number', () => {
    for (const [key, f] of Object.entries(F)) {
        for (const mg of [0.5, 4, 25, 100, 263, 1000]) {
            assert.ok(close(toEnteredMg(f, toEngineMg(f, mg)), mg, 1e-9), `${key} at ${mg} mg`);
        }
    }
});

test('a formulation that does not declare base entry is passed through untouched', () => {
    for (const [key, f] of Object.entries(F)) {
        if (doseEntryMode(f) === 'base') continue;
        assert.equal(toEngineMg(f, 100), 100, `${key}`);
        assert.equal(toEnteredMg(f, 100), 100, `${key}`);
    }
});

test('zuclopenthixol acetate is still typed as the ester, as its vial is labelled', () => {
    // Its ester factor is 1.105, but in Australia the Acuphase ampoule is labelled as the acetate,
    // so what the person types already is what the model wants. Only paliperidone differs.
    assert.equal(esterFactor(F.zuclo_acetate), 1.105);
    assert.equal(doseEntryMode(F.zuclo_acetate), 'ester');
    assert.equal(toEngineMg(F.zuclo_acetate, 100), 100);
});

test('only the paliperidone palmitate products are entered in base milligrams', () => {
    assert.deepEqual(baseEntry.map(([k]) => k).sort(), ['pp1m', 'pp3m', 'pp6m']);
});

test('a dose that is not a number stays not a number', () => {
    for (const bad of [undefined, null, '', 'abc', NaN]) {
        assert.ok(Number.isNaN(toEngineMg(F.pp1m, bad)), `${bad}`);
        assert.ok(Number.isNaN(toEnteredMg(F.pp1m, bad)), `${bad}`);
    }
});

test('a missing or broken ester factor falls back to 1 rather than destroying the dose', () => {
    assert.equal(esterFactor({}), 1);
    assert.equal(esterFactor({ ester_factor: 0 }), 1);
    assert.equal(esterFactor({ ester_factor: 'x' }), 1);
    assert.equal(toEngineMg({ dose_entry: 'base' }, 100), 100);
});

// ----------------------------------------------------------------- the library holds what is needed

test('every base-entry formulation declares its units and its labelled strengths', () => {
    for (const [key, f] of baseEntry) {
        assert.ok(f.entry_unit_name, `${key}: entry_unit_name`);
        assert.ok(f.ester_unit_name, `${key}: ester_unit_name`);
        assert.ok(f.labelled_strengths_source, `${key}: labelled_strengths_source`);
        assert.ok(library.references[f.labelled_strengths_source], `${key}: source is not in references`);
        const s = labelledStrengthsMg(f);
        assert.ok(s.length >= 2, `${key}: needs its labelled strengths`);
        assert.deepEqual(s, [...s].sort((a, b) => a - b), `${key}: strengths must be lowest first`);
        assert.ok(s.every(v => v > 0), `${key}: strengths must be positive`);
        assert.equal(highestLabelledStrengthMg(f), s[s.length - 1], `${key}`);
        assert.equal(entryUnitName(f), f.entry_unit_name, `${key}`);
    }
});

test('each default dose is one of the strengths a prescriber can actually order', () => {
    // The default is stored in engine units; the field shows it converted. It must land on a real vial.
    for (const [key, f] of baseEntry) {
        const shown = toEnteredMg(f, f.default_dose_mg);
        const nearest = labelledStrengthsMg(f).reduce((a, b) => Math.abs(b - shown) < Math.abs(a - shown) ? b : a);
        assert.ok(Math.abs(nearest - shown) <= 1, `${key}: default shows as ${shown} mg, nearest strength ${nearest} mg`);
    }
});

test('the recorded Australian strengths are the ones the audit retrieved', () => {
    assert.deepEqual(labelledStrengthsMg(F.pp1m), [25, 50, 75, 100, 150]);
    assert.deepEqual(labelledStrengthsMg(F.pp3m), [175, 263, 350, 525]);
    assert.deepEqual(labelledStrengthsMg(F.pp6m), [700, 1000]);
    assert.match(library.references.au_pp_labelling, /paliperidone base/);
});

// ------------------------------------------------------------------------- against the real engine

test('the engine gives the same curve for 150 mg typed as for 234 mg palmitate', () => {
    // The conversion is the only thing between the field and the model, so these must agree exactly.
    for (const hours of [1, 24, 168, 672]) {
        const viaEntry = singleDoseConcentration(hours, toEngineMg(F.pp1m, 150), F.pp1m, REFERENCE_COV);
        const direct = singleDoseConcentration(hours, 234, F.pp1m, REFERENCE_COV);
        assert.ok(close(viaEntry, direct, 1e-12), `at ${hours} h: ${viaEntry} vs ${direct}`);
    }
});

test('a dose typed as charted now models more drug than it did before this change', () => {
    // Guards the direction of the fix: if the conversion is ever inverted, this fails.
    const before = singleDoseConcentration(336, 150, F.pp1m, REFERENCE_COV);
    const after = singleDoseConcentration(336, toEngineMg(F.pp1m, 150), F.pp1m, REFERENCE_COV);
    assert.ok(after > before, `${after} should exceed ${before}`);
    assert.ok(close(after / before, 1.56, 1e-9), `ratio ${after / before}`);
});

// --------------------------------------------------------------- the buttons say what they do

test('every paliperidone preset button names the dose the preset actually gives', () => {
    // The preset bodies pass engine units; the labels are written in Australian ones. If one is
    // edited without the other, a clinician reads a dose the tool is not modelling.
    const src = fs.readFileSync(path.join(ROOT, 'modules/plotter/plotter_ui.mjs'), 'utf8');
    const calls = [...src.matchAll(/addDose\('(pp1m|pp3m|pp6m)',\s*([0-9.]+)/g)];
    assert.ok(calls.length >= 4, 'expected the paliperidone presets to still be there');

    for (const [, key, mg] of calls) {
        const shown = toEnteredMg(F[key], Number(mg));
        const strengths = labelledStrengthsMg(F[key]);
        const nearest = strengths.reduce((a, b) => Math.abs(b - shown) < Math.abs(a - shown) ? b : a);
        assert.ok(Math.abs(nearest - shown) <= 1,
            `a preset gives ${mg} mg to ${key}, which is ${shown} mg ${F[key].entry_unit_name} — not a labelled strength`);
        assert.match(src, new RegExp(`btn-preset[^<]*>[^<]*${nearest}[^<]*</button>`),
            `no preset button mentions ${nearest} mg, but a preset gives that dose`);
    }
});

test('no preset button still advertises a palmitate milligram figure', () => {
    const src = fs.readFileSync(path.join(ROOT, 'modules/plotter/plotter_ui.mjs'), 'utf8');
    const labels = [...src.matchAll(/class="btn-preset"[^>]*>([^<]*)</g)].map(m => m[1]);
    const palmitateOnly = [39, 78, 117, 156, 234, 273, 410, 546, 819, 1092, 1560];
    for (const label of labels) {
        for (const n of palmitateOnly) {
            assert.ok(!new RegExp(`\\b${n}\\b`).test(label),
                `preset button still reads "${label.trim()}", which quotes the palmitate figure ${n}`);
        }
    }
});
