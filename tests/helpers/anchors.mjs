// Evaluates the literature anchors in tests/anchors/validation_anchors.json against the REAL engine
// and the LIVE constants in data/pk_pd_library.json. Shared by tests/anchors.test.mjs (pass/fail)
// and tools/anchor_report.mjs (human-readable table).

import { computeCompetitiveD2 } from '../../engine/d2_occupancy.mjs';
import { singleDoseConcentration } from '../../engine/pk_solver.mjs';
import { REFERENCE_COV, singleDosePeak, steadyState, terminalHalfLifeH } from './pk_metrics.mjs';
import { readJson } from './legacy_adapter.mjs';

export const loadAnchors = () => readJson('tests/anchors/validation_anchors.json');
export const loadLibrary = () => readJson('data/pk_pd_library.json');

const HOURS_PER = { h: 1, d: 24 };

/** Compute the model's value for one anchor under the given covariates. */
export function computeMetric(anchor, library, cov = REFERENCE_COV) {
    const form = library.formulations[anchor.formulation];
    if (!form) throw new Error(`Anchor ${anchor.id}: unknown formulation "${anchor.formulation}"`);
    const r = anchor.regimen;
    const intervalH = r.interval_days !== undefined ? r.interval_days * 24 : undefined;
    const unit = HOURS_PER[anchor.unit] ?? 1;

    switch (anchor.metric) {
        case 'cmax_single': return singleDosePeak(form, r.dose_mg, cov).cmax;
        case 'tmax_single': return singleDosePeak(form, r.dose_mg, cov).tmaxH / unit;
        case 'terminal_half_life': return terminalHalfLifeH(form, r.dose_mg, cov) / unit;
        case 'fraction_of_cmax_at_single': {
            const { cmax } = singleDosePeak(form, r.dose_mg, cov);
            return singleDoseConcentration(anchor.at_hours, r.dose_mg, form, cov) / cmax;
        }
        case 'cavg_ss': return steadyState(form, r.dose_mg, intervalH, cov).cavg;
        case 'ctrough_ss': return steadyState(form, r.dose_mg, intervalH, cov).ctrough;
        case 'cmax_ss': return steadyState(form, r.dose_mg, intervalH, cov).cmax;
        case 'conc_ss_at': return steadyState(form, r.dose_mg, intervalH, cov).at(anchor.at_hours);
        case 'ratio_ss': {
            const ss = steadyState(form, r.dose_mg, intervalH, cov);
            return ss.at(anchor.numerator_at_hours) / ss.at(anchor.denominator_at_hours);
        }
        case 'functional_d2_ss_at': {
            const conc = steadyState(form, r.dose_mg, intervalH, cov).at(anchor.at_hours);
            return computeCompetitiveD2({ [form.moiety]: conc }, library.moieties).funcBlock;
        }
        case 'functional_d2_at_cavg_ss': {
            const { cavg } = steadyState(form, r.dose_mg, intervalH, cov);
            return computeCompetitiveD2({ [form.moiety]: cavg }, library.moieties).funcBlock;
        }
        default: throw new Error(`Anchor ${anchor.id}: unknown metric "${anchor.metric}"`);
    }
}

/** Acceptance window. A point value gets +/- tolerance_pct; a quoted range is widened by range_slack_pct each side. */
export function acceptanceWindow(anchor, defaults) {
    const e = anchor.expected;
    if (e.value !== undefined) {
        const tol = (e.tolerance_pct ?? defaults.point_tolerance_pct) / 100;
        return { lo: e.value * (1 - tol), hi: e.value * (1 + tol), nominal: e.value };
    }
    const slack = (e.range_slack_pct ?? defaults.range_slack_pct) / 100;
    return { lo: e.min * (1 - slack), hi: e.max * (1 + slack), nominal: (e.min + e.max) / 2 };
}

export function evaluateAnchor(anchor, library, defaults) {
    const actual = computeMetric(anchor, library, REFERENCE_COV);
    const window = acceptanceWindow(anchor, defaults);
    const within = actual >= window.lo && actual <= window.hi;
    return {
        anchor,
        actual,
        actualAtAppDefaults: computeMetric(anchor, library, {}), // {} = what the interface does before anyone touches a covariate
        window,
        within,
        ratioToNominal: actual / window.nominal
    };
}

export function evaluateAll() {
    const file = loadAnchors();
    const library = loadLibrary();
    return { file, library, results: file.anchors.map(a => evaluateAnchor(a, library, file.defaults)) };
}

export const describeExpected = a => (a.expected.value !== undefined
    ? `${a.expected.value}${a.expected.tolerance_pct !== undefined ? ` ±${a.expected.tolerance_pct}%` : ''}`
    : `${a.expected.min}–${a.expected.max}`);
