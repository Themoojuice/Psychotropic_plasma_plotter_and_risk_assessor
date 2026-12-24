// LIBRARY INTEGRITY
// Structural checks on data/pk_pd_library.json, so that a malformed entry is caught here
// instead of as a blank chart on a ward computer.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson } from './helpers/legacy_adapter.mjs';

const library = readJson('data/pk_pd_library.json');
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const HEX = /^#[0-9a-f]{6}$/i;

test('every moiety has a usable potency, mechanism and reference band', () => {
    for (const [key, m] of Object.entries(library.moieties)) {
        assert.ok(m.label, `${key}: label`);
        assert.ok(isNum(m.ec50_ng_ml) && m.ec50_ng_ml > 0, `${key}: ec50_ng_ml`);
        assert.ok(m.ec50_source, `${key}: potency must state its source`);
        assert.ok(library.potency_evidence_grades[m.ec50_grade], `${key}: ec50_grade "${m.ec50_grade}" is not one of the defined evidence grades`);
        assert.ok(typeof m.ec50_grade_basis === 'string' && m.ec50_grade_basis.length > 20, `${key}: ec50_grade_basis must say in a sentence what the grade rests on`);
        assert.equal(m.ec50_confidence, undefined, `${key}: free-text ec50_confidence was replaced by ec50_grade (docs/MODEL_CHANGELOG.md MC-0003)`);
        assert.ok(['antagonist', 'partial_agonist'].includes(m.mechanism), `${key}: mechanism`);
        assert.ok(isNum(m.intrinsic_activity) && m.intrinsic_activity >= 0 && m.intrinsic_activity < 1, `${key}: intrinsic_activity`);
        if (m.mechanism === 'antagonist') assert.equal(m.intrinsic_activity, 0, `${key}: an antagonist has zero intrinsic activity`);
        if (m.mechanism === 'partial_agonist') assert.ok(m.intrinsic_activity > 0, `${key}: a partial agonist needs intrinsic activity > 0`);
        assert.ok(Array.isArray(m.tdm_ref_ng_ml) && m.tdm_ref_ng_ml.length === 2, `${key}: tdm_ref_ng_ml`);
        assert.ok(m.tdm_ref_ng_ml[0] < m.tdm_ref_ng_ml[1] && m.tdm_ref_ng_ml[1] <= m.tdm_alert_ng_ml, `${key}: reference band ordering`);
        assert.ok(isNum(m.mw_g_mol) && m.mw_g_mol > 100, `${key}: molecular weight`);
        assert.match(m.color, HEX, `${key}: color`);
    }
});

test('potency evidence grades are exactly A, B and C, each with a label and a written criterion', () => {
    assert.deepEqual(Object.keys(library.potency_evidence_grades), ['A', 'B', 'C']);
    for (const [grade, g] of Object.entries(library.potency_evidence_grades)) {
        assert.ok(typeof g.label === 'string' && g.label.length > 5, `grade ${grade}: label`);
        assert.ok(typeof g.criterion === 'string' && g.criterion.length > 20, `grade ${grade}: criterion`);
    }
});

test('a potency value with no measurement of its own is never graded above C', () => {
    // Droperidol has no occupancy study; its value is borrowed. If that changes, cite the study and regrade it.
    assert.equal(library.moieties.droperidol.ec50_grade, 'C');
});

test('every formulation is complete for the model it declares', () => {
    for (const [key, f] of Object.entries(library.formulations)) {
        assert.ok(f.name, `${key}: name`);
        assert.ok(library.moieties[f.moiety], `${key}: moiety "${f.moiety}" is not defined`);
        assert.ok(['PO', 'IM_acute', 'IM_short_depot', 'IM_LAI'].includes(f.route), `${key}: route "${f.route}"`);
        assert.ok(isNum(f.F) && f.F > 0 && f.F <= 1, `${key}: F`);
        assert.ok(isNum(f.Vd_L) && f.Vd_L > 0, `${key}: Vd_L`);
        assert.ok(isNum(f.ester_factor) && f.ester_factor >= 1, `${key}: ester_factor`);
        assert.ok(isNum(f.f_e_renal) && f.f_e_renal >= 0 && f.f_e_renal <= 1, `${key}: f_e_renal`);
        assert.ok(Array.isArray(f.hepatic_mult) && f.hepatic_mult.length === 4 && f.hepatic_mult.every(v => isNum(v) && v > 0 && v <= 1), `${key}: hepatic_mult`);
        assert.equal(f.hepatic_mult[0], 1, `${key}: normal liver function must not scale clearance`);
        assert.equal(typeof f.cyp2d6_sensitive, 'boolean', `${key}: cyp2d6_sensitive`);
        assert.ok(isNum(f.iiv_cv_cl) && f.iiv_cv_cl > 0 && f.iiv_cv_cl < 1.5, `${key}: iiv_cv_cl`);
        assert.ok(isNum(f.default_dose_mg) && f.default_dose_mg > 0, `${key}: default_dose_mg`);
        assert.ok(isNum(f.default_interval_days) && f.default_interval_days > 0, `${key}: default_interval_days`);
        assert.match(f.color, HEX, `${key}: color`);

        const hasClearance = isNum(f.CL_L_h) && f.CL_L_h > 0;
        const hasHalfLife = isNum(f.t_half_elim_h) && f.t_half_elim_h > 0;
        assert.ok(hasClearance !== hasHalfLife, `${key}: give exactly one of CL_L_h or t_half_elim_h`);

        if (f.model_type === 'dual_phase_flip_flop') {
            assert.ok(isNum(f.fast_fraction) && f.fast_fraction > 0 && f.fast_fraction < 1, `${key}: fast_fraction`);
            assert.ok(isNum(f.ka_fast_h_inv) && isNum(f.ka_slow_h_inv) && f.ka_fast_h_inv > f.ka_slow_h_inv && f.ka_slow_h_inv > 0, `${key}: ka_fast / ka_slow`);
        } else {
            assert.equal(f.model_type, 'bateman_1cpt', `${key}: unknown model_type "${f.model_type}"`);
            const hasKa = isNum(f.ka_h_inv) && f.ka_h_inv > 0;
            const hasAbsHalfLife = isNum(f.t_half_abs_h) && f.t_half_abs_h > 0;
            assert.ok(hasKa !== hasAbsHalfLife, `${key}: give exactly one of ka_h_inv or t_half_abs_h`);
        }
    }
});

test('every moiety is used, and the interface\'s hard-wired formulation keys exist', () => {
    const used = new Set(Object.values(library.formulations).map(f => f.moiety));
    for (const key of Object.keys(library.moieties)) assert.ok(used.has(key), `moiety ${key} has no formulation`);
    // Keys referenced by name in modules/plotter/plotter_ui.mjs (presets, default selection, Acuphase cumulative read-out).
    for (const key of ['zuclo_acetate', 'zuclo_decanoate', 'pp1m', 'pp3m', 'olanzapine_oral', 'aripiprazole_oral', 'haloperidol_oral', 'droperidol_im', 'quetiapine_ir']) {
        assert.ok(library.formulations[key], `interface expects formulation "${key}"`);
    }
});

test('reference rails are present and ordered', () => {
    const values = library.rodoc_rails_pp_per_month.map(r => r.value);
    assert.ok(values.length >= 1 && values.every(v => isNum(v) && v < 0));
    assert.deepEqual([...values].sort((a, b) => b - a), values, 'rails should run from gentlest to steepest');
});
