// Scenarios and extraction logic shared by tests/regression_lock.test.mjs and
// tools/update_regression_lock.mjs. Everything here runs the real engine.

import { runFullSimulation } from '../../engine/d2_occupancy.mjs';

const DAY_MS = 86400000;
const HOUR_MS = 3600000;
export const LOCK_T0_MS = Date.UTC(2026, 0, 14, 22, 0, 0); // 08:00 on 15 Jan 2026 in Brisbane; arbitrary but fixed

/** What the interface starts with before anyone touches a covariate (modules/plotter/plotter_ui.mjs). */
export const UI_DEFAULT_COV = Object.freeze({
    egfr: 100, childPughIdx: 0, cyp2d6Mult: 1.0, cypDdiMult: 1.0, age65: false, male: false, smoker: false, zucloWithFood: false
});

const range = (from, to) => Array.from({ length: to - from }, (_, i) => from + i);
const d = (formulationKey, doseMg, day, extraHours = 0) => ({ formulationKey, doseMg, timestampMs: LOCK_T0_MS + day * DAY_MS + extraHours * HOUR_MS });

/** The five built-in presets, transcribed from modules/plotter/plotter_ui.mjs, plus one kitchen-sink case. */
export const LOCK_SCENARIOS = [
    {
        id: 'preset_zuclo_bridge', weeks: 12, cov: UI_DEFAULT_COV,
        doses: [d('zuclo_acetate', 100, 0), ...range(0, 5).map(i => d('zuclo_decanoate', 200, 2 + i * 14))]
    },
    {
        id: 'preset_pp1m_to_pp3m', weeks: 52, cov: UI_DEFAULT_COV,
        doses: [d('pp1m', 234, 0), d('pp1m', 156, 7), ...range(1, 4).map(i => d('pp1m', 117, 7 + i * 28)), d('pp3m', 410, 119), d('pp3m', 410, 210)]
    },
    {
        id: 'preset_olanzapine_to_aripiprazole', weeks: 4, cov: UI_DEFAULT_COV,
        doses: [...range(0, 10).map(i => d('olanzapine_oral', 15, i)), ...range(10, 15).map(i => d('olanzapine_oral', 7.5, i)), ...range(7, 28).map(i => d('aripiprazole_oral', 15, i))]
    },
    {
        id: 'preset_haloperidol_taper', weeks: 12, cov: UI_DEFAULT_COV,
        doses: [[0, 21, 4], [21, 42, 2], [42, 63, 1], [63, 84, 0.5]].flatMap(([s, e, mg]) => range(s, e).map(i => d('haloperidol_oral', mg, i)))
    },
    {
        id: 'preset_acute_polypharmacy', weeks: 2, cov: UI_DEFAULT_COV,
        doses: [d('pp1m', 156, 0), d('droperidol_im', 10, 3), d('quetiapine_ir', 100, 3, 2)]
    },
    {
        // Every formulation and every covariate switch at once, so no code path is left unlocked.
        id: 'every_formulation_every_covariate', weeks: 26,
        cov: { egfr: 35, childPughIdx: 2, cyp2d6Mult: 0.67, cypDdiMult: 0.52, age65: true, male: true, smoker: true, zucloWithFood: true },
        doses: [
            d('zuclo_oral', 20, 0), d('zuclo_acetate', 100, 1), d('zuclo_decanoate', 200, 3), d('risperidone_oral', 4, 5),
            d('pp1m', 156, 7), d('pp3m', 410, 35), d('pp6m', 1092, 60), d('olanzapine_oral', 10, 9),
            d('haloperidol_oral', 4, 11), d('haloperidol_decanoate', 100, 13), d('aripiprazole_oral', 15, 15),
            d('aripiprazole_lai', 400, 17), d('droperidol_im', 10, 19), d('quetiapine_ir', 100, 21)
        ]
    }
];

const SAMPLES = 60;
const sampleIndices = n => [...new Set(Array.from({ length: SAMPLES }, (_, i) => Math.round(i * (n - 1) / (SAMPLES - 1))))];

/** Run one scenario and keep a thinned, fully reproducible fingerprint of the result. */
export function fingerprint(library, scenario) {
    // Pin nowMs to the scenario's T0 so runFullSimulation's NOW-anchoring behavior does not make
    // the lock fingerprint drift with wall-clock time. See MC-0002 in docs/MODEL_CHANGELOG.md.
    const sim = runFullSimulation(scenario.doses, library, scenario.cov, scenario.weeks, { nowMs: LOCK_T0_MS });
    const idx = sampleIndices(sim.hours.length);
    const pick = arr => idx.map(i => arr[i]);
    const moieties = [...sim.stats.activeMoieties].sort();
    return {
        points: sim.hours.length,
        active_moieties: moieties,
        stats: { peakTotalOcc: sim.stats.peakTotalOcc, peakFuncBlock: sim.stats.peakFuncBlock, minRodocMonth: sim.stats.minRodocMonth },
        sampled: {
            hours: pick(sim.hours),
            funcBlock: pick(sim.funcBlock),
            totalOcc: pick(sim.totalOcc),
            funcBlockP05: pick(sim.funcBlockP05),
            funcBlockP95: pick(sim.funcBlockP95),
            rodocPerMonth: pick(sim.rodocPerMonth),
            moietyConc: Object.fromEntries(moieties.map(m => [m, pick(sim.moietyConc[m])])),
            moietyConcP05: Object.fromEntries(moieties.map(m => [m, pick(sim.moietyConcP05[m])])),
            moietyConcP95: Object.fromEntries(moieties.map(m => [m, pick(sim.moietyConcP95[m])]))
        }
    };
}

// Dose-entry fields (WP-04) describe how a person is asked for a dose, not what the model does with
// it: the interface converts to the engine's units before the engine sees anything, so none of these
// can move an output. The conversion itself is pinned by tests/dose_units.test.mjs.
const NOT_A_MODEL_CONSTANT = new Set(['name', 'label', 'color', 'dose_note', 'tdm_note', 'ec50_source', 'ec50_alt_note', 'ec50_grade', 'ec50_grade_basis',
    'dose_entry', 'entry_unit_name', 'ester_unit_name', 'labelled_strengths_mg', 'labelled_strengths_source']);
const strip = obj => Object.fromEntries(Object.entries(obj).filter(([k]) => !NOT_A_MODEL_CONSTANT.has(k)).sort(([a], [b]) => a.localeCompare(b)));

/** Every number in the library that changes what the model outputs (labels, colours and notes removed). */
export function modelConstants(library) {
    const sortObj = (o, f) => Object.fromEntries(Object.keys(o).sort().map(k => [k, f(o[k])]));
    return {
        moieties: sortObj(library.moieties, strip),
        formulations: sortObj(library.formulations, strip),
        rodoc_rails_pp_per_month: library.rodoc_rails_pp_per_month.map(r => r.value)
    };
}

/** Flat list of "path: old -> new" differences between two constants objects. */
export function diffConstants(before, after, prefix = '') {
    const out = [];
    const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
    for (const k of [...keys].sort()) {
        const a = before?.[k], b = after?.[k];
        const here = prefix ? `${prefix}.${k}` : k;
        const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
        if (isObj(a) || isObj(b)) out.push(...diffConstants(isObj(a) ? a : {}, isObj(b) ? b : {}, here));
        else if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${here}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
    }
    return out;
}
