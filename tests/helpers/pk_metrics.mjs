// Summary pharmacokinetic metrics computed with the REAL engine (engine/pk_solver.mjs).
// Test-side helpers only: nothing here is shipped to the browser.
// Candidates for promotion into engine/ once the interface wants to display them
// (see docs/ROADMAP.md, work package WP-07).

import { singleDoseConcentration, computeAdjustedKe, LN2 } from '../../engine/pk_solver.mjs';

/** Reference covariates: the one patient for whom every clearance scaler equals exactly 1. */
export const REFERENCE_COV = Object.freeze({ egfr: 120, childPughIdx: 0, cyp2d6Mult: 1, cypDdiMult: 1, age65: false, male: false, smoker: false, zucloWithFood: false });

/** First-order rate constants (per hour) that shape a formulation's curve. */
export function rateConstants(form, cov = REFERENCE_COV) {
    const { ke } = computeAdjustedKe(form, cov);
    const absorption = form.model_type === 'dual_phase_flip_flop'
        ? [form.ka_fast_h_inv, form.ka_slow_h_inv]
        : [form.ka_h_inv !== undefined ? form.ka_h_inv : LN2 / form.t_half_abs_h];
    return { ke, absorption, slowest: Math.min(ke, ...absorption) };
}

/** Systemic clearance implied by the model, in litres per hour (Ke x Vd). */
export function impliedClearanceLPerH(form, cov = REFERENCE_COV) {
    return computeAdjustedKe(form, cov).ke * form.Vd_L;
}

function goldenSectionMax(f, lo, hi, iterations = 80) {
    const phi = (Math.sqrt(5) - 1) / 2;
    let a = lo, b = hi;
    let c = b - phi * (b - a), d = a + phi * (b - a);
    let fc = f(c), fd = f(d);
    for (let i = 0; i < iterations; i++) {
        if (fc > fd) { b = d; d = c; fd = fc; c = b - phi * (b - a); fc = f(c); }
        else { a = c; c = d; fc = fd; d = a + phi * (b - a); fd = f(d); }
    }
    const t = (a + b) / 2;
    return { t, value: f(t) };
}

/** Peak of a single dose: scans a geometric time grid (so hours and months are both resolved), then refines. */
export function singleDosePeak(form, doseMg, cov = REFERENCE_COV) {
    const c = t => singleDoseConcentration(t, doseMg, form, cov);
    const horizon = 12 * LN2 / rateConstants(form, cov).slowest;
    const n = 6000;
    const tMin = 0.01;
    const ratio = Math.pow(horizon / tMin, 1 / n);
    let best = 0, bestT = tMin, t = tMin, prevT = tMin, bracketLo = tMin, bracketHi = tMin * ratio;
    for (let i = 0; i <= n; i++) {
        const v = c(t);
        if (v > best) { best = v; bestT = t; bracketLo = prevT; bracketHi = t * ratio; }
        prevT = t;
        t *= ratio;
    }
    const refined = goldenSectionMax(c, bracketLo, bracketHi);
    return refined.value >= best ? { tmaxH: refined.t, cmax: refined.value } : { tmaxH: bestT, cmax: best };
}

function bisect(f, lo, hi, iterations = 200) {
    let a = lo, b = hi, fa = f(a);
    for (let i = 0; i < iterations; i++) {
        const m = (a + b) / 2, fm = f(m);
        if ((fa > 0) === (fm > 0)) { a = m; fa = fm; } else { b = m; }
    }
    return (a + b) / 2;
}

/** Apparent terminal half-life (hours) of a single dose, from the fall between 10% and 1% of peak. */
export function terminalHalfLifeH(form, doseMg, cov = REFERENCE_COV) {
    const c = t => singleDoseConcentration(t, doseMg, form, cov);
    const { tmaxH, cmax } = singleDosePeak(form, doseMg, cov);
    const far = tmaxH + 60 * LN2 / rateConstants(form, cov).slowest;
    const t1 = bisect(t => c(t) - 0.10 * cmax, tmaxH, far);
    const t2 = bisect(t => c(t) - 0.01 * cmax, tmaxH, far);
    return (t2 - t1) * LN2 / Math.log(c(t1) / c(t2));
}

/**
 * Steady state under repeated identical dosing, by superposition of enough past doses that the
 * oldest one contributes nothing measurable (40 half-lives of the slowest process).
 */
export function steadyState(form, doseMg, intervalH, cov = REFERENCE_COV, points = 1200) {
    const slowest = rateConstants(form, cov).slowest;
    const nPast = Math.min(50000, Math.ceil((40 * LN2 / slowest) / intervalH) + 2);
    const at = tAfterDoseH => {
        let sum = 0;
        for (let k = 0; k <= nPast; k++) sum += singleDoseConcentration(tAfterDoseH + k * intervalH, doseMg, form, cov);
        return sum;
    };
    let cmax = -Infinity, tmaxH = 0, cmin = Infinity, area = 0, prev = null;
    for (let i = 0; i <= points; i++) {
        const t = (i / points) * intervalH;
        const v = at(t);
        if (v > cmax) { cmax = v; tmaxH = t; }
        if (v < cmin) cmin = v;
        if (prev !== null) area += 0.5 * (v + prev) * (intervalH / points);
        prev = v;
    }
    return {
        at,                       // concentration t hours after a dose, at steady state
        cavg: area / intervalH,   // time-averaged concentration over one interval
        ctrough: at(0),           // immediately before the next dose
        cmin,                     // lowest point in the interval (can fall just after a slow depot injection)
        cmax,
        tmaxH,
        dosesSummed: nPast + 1
    };
}
