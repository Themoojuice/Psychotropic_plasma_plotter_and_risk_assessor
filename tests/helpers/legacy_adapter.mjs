// Translates the archived first-generation parameter file (legacy/pk_pd_parameters_master.json)
// into the shape the current engine expects, so the CURRENT equations can be run with the
// ORIGINAL constants and compared against what the original tools actually plotted.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const readJson = rel => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

/** Names used by each legacy tool -> key in legacy/pk_pd_parameters_master.json */
export const LEGACY_TOOL_KEYS = {
    paliplotter: { oralRisperidone: 'oral_risperidone', pp1m: 'pp1m', pp3m: 'pp3m', pp6m: 'pp6m' },
    zuclo: { oral: 'zuclo_oral', acetate: 'zuclo_acetate', decanoate: 'zuclo_decanoate' },
    vanguard: null // already uses the parameter-file keys
};

/** Legacy parameter-file key -> key in today's data/pk_pd_library.json */
export const LEGACY_TO_CURRENT_FORMULATION = {
    zuclo_oral: 'zuclo_oral',
    zuclo_acetate: 'zuclo_acetate',
    zuclo_decanoate: 'zuclo_decanoate',
    oral_risperidone: 'risperidone_oral',
    pp1m: 'pp1m',
    pp3m: 'pp3m',
    pp6m: 'pp6m',
    oral_olanzapine: 'olanzapine_oral',
    droperidol_im: 'droperidol_im',
    quetiapine_ir: 'quetiapine_ir'
};

export const LEGACY_TO_CURRENT_MOIETY = {
    zuclopenthixol: 'zuclopenthixol',
    paliperidone_active_moiety: 'paliperidone_moiety',
    olanzapine: 'olanzapine',
    droperidol: 'droperidol',
    quetiapine: 'quetiapine'
};

/** One legacy drug entry, re-keyed to the current engine's field names. Values are untouched. */
export function legacyFormulation(legacyParams, legacyKey) {
    const d = legacyParams.drugs[legacyKey];
    if (!d) throw new Error(`No legacy drug "${legacyKey}"`);
    const dual = d.fast_fraction !== undefined;
    const form = {
        name: d.name,
        moiety: d.active_moiety,
        route: legacyKey.includes('oral') || legacyKey === 'quetiapine_ir' ? 'PO' : 'IM',
        model_type: dual ? 'dual_phase_flip_flop' : 'bateman_1cpt',
        F: d.F,
        Vd_L: d.Vd_L ?? d.Vd_F_L,
        ester_factor: d.ester_conversion_factor,
        f_e_renal: d.f_e_renal,
        hepatic_mult: d.hepatic_scaling_child_pugh,
        // The legacy zuclopenthixol plotter applied its CYP2D6 / age / interaction multipliers to all three formulations.
        cyp2d6_sensitive: d.active_moiety === 'zuclopenthixol'
    };
    const cl = d.CL_L_h ?? d.CL_F_baseline_female_nonsmoker_L_h;
    if (cl !== undefined) form.CL_L_h = cl; else form.t_half_elim_h = d.t_half_elim_h;
    if (d.CL_F_add_male_L_h !== undefined) form.cl_add_male_L_h = d.CL_F_add_male_L_h;
    if (d.CL_F_add_smoker_L_h !== undefined) form.cl_add_smoker_L_h = d.CL_F_add_smoker_L_h;
    if (dual) {
        form.fast_fraction = d.fast_fraction;
        form.ka_fast_h_inv = d.ka_fast_h_inv;
        form.ka_slow_h_inv = d.ka_slow_h_inv;
    } else if (d.ka_h_inv !== undefined) {
        form.ka_h_inv = d.ka_h_inv;
    } else {
        form.t_half_abs_h = d.t_half_abs_h;
    }
    return form;
}

/** Legacy potency table in the shape computeCompetitiveD2() expects (all pure antagonists). */
export function legacyMoieties(legacyParams) {
    const out = {};
    for (const d of Object.values(legacyParams.drugs)) {
        out[d.active_moiety] = { ec50_ng_ml: d.EC50_ng_ml, mechanism: 'antagonist', intrinsic_activity: 0 };
    }
    return out;
}

/** Numeric closeness with both a relative and an absolute allowance. */
export function close(actual, expected, rel = 1e-9, abs = 1e-12) {
    return Math.abs(actual - expected) <= Math.max(abs, rel * Math.max(Math.abs(actual), Math.abs(expected)));
}
