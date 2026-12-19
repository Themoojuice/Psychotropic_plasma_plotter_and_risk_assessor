// Pure Pharmacokinetic Solver (Zero DOM / Zero External Dependencies)
// Implements 1-compartment Bateman, dual-phase flip-flop (PP1M/PP3M/PP6M),
// L'Hopital Ka == Ke singularity guard, covariate clearance scaling, and
// event-anchored adaptive time-stepping so acute oral/IM peaks are never undersampled.

export const LN2 = Math.LN2;

/**
 * Compute adjusted elimination rate constant Ke (1/h) for a formulation given covariates.
 * @param {object} form - Formulation entry from pk_pd_library.json
 * @param {object} cov - { egfr, childPughIdx, cyp2d6Mult, cypDdiMult, age65, male, smoker }
 * @returns {{ ke: number, clMult: number, baseKe: number, renalFactor: number, hepaticFactor: number }}
 */
export function computeAdjustedKe(form, cov = {}) {
    const egfr = Math.max(10, Math.min(150, Number.isFinite(cov.egfr) ? cov.egfr : 100));
    const cpIdx = Math.max(0, Math.min(3, Number.isInteger(cov.childPughIdx) ? cov.childPughIdx : 0));
    const cyp2d6Mult = Number.isFinite(cov.cyp2d6Mult) ? cov.cyp2d6Mult : 1.0;
    const cypDdiMult = Number.isFinite(cov.cypDdiMult) ? cov.cypDdiMult : 1.0;
    const age65 = Boolean(cov.age65);

    let baseKe;
    if (form.CL_L_h !== undefined) {
        let cl = form.CL_L_h;
        if (form.cl_add_male_L_h && cov.male) cl += form.cl_add_male_L_h;
        if (form.cl_add_smoker_L_h && cov.smoker) cl += form.cl_add_smoker_L_h;
        baseKe = cl / form.Vd_L;
    } else {
        baseKe = LN2 / form.t_half_elim_h;
    }

    // Renal scaling referenced to eGFR = 120 mL/min
    const f_e = form.f_e_renal ?? 0.01;
    const renalFactor = Math.max(0.15, 1.0 - f_e * (1.0 - egfr / 120.0));

    // Hepatic Child-Pugh scaling
    const hepaticArr = form.hepatic_mult || [1.0, 1.0, 1.0, 1.0];
    const hepaticFactor = hepaticArr[cpIdx] ?? 1.0;

    // CYP2D6 & Age >= 65 scaling (applied only to CYP2D6-sensitive agents)
    let metabolicFactor = 1.0;
    if (form.cyp2d6_sensitive) {
        metabolicFactor *= cyp2d6Mult * cypDdiMult;
        if (age65) metabolicFactor *= 0.77;
    }

    const clMult = renalFactor * hepaticFactor * metabolicFactor;
    return {
        ke: baseKe * clMult,
        clMult,
        baseKe,
        renalFactor,
        hepaticFactor
    };
}

/**
 * 1-compartment first-order Bateman concentration in ng/mL (= ug/L).
 * Includes exact L'Hopital limit when |Ka - Ke| < 1e-9.
 */
export function batemanConc(tHours, activeDoseMg, F, VdL, Ka, Ke) {
    if (tHours <= 0 || activeDoseMg <= 0) return 0;
    const doseNg = activeDoseMg * 1e6;
    const volMl = VdL * 1000.0;
    if (Math.abs(Ka - Ke) < 1e-9) {
        const c = (F * Ka * doseNg / volMl) * tHours * Math.exp(-Ke * tHours);
        return c > 0 && Number.isFinite(c) ? c : 0;
    }
    const c = (F * Ka * doseNg) / (volMl * (Ka - Ke)) * (Math.exp(-Ke * tHours) - Math.exp(-Ka * tHours));
    return c > 0 && Number.isFinite(c) ? c : 0;
}

/**
 * Single-dose concentration (ng/mL) at elapsed time tHours, optionally scaling clearance by iivScale.
 */
export function singleDoseConcentration(tHours, doseMg, form, cov = {}, iivClScale = 1.0) {
    if (tHours <= 0 || doseMg <= 0) return 0;
    let F = form.F;
    if (form.route === 'PO' && form.moiety === 'zuclopenthixol' && cov.zucloWithFood) {
        F = Math.min(1.0, F * 1.25);
    }

    const activeMg = doseMg / (form.ester_factor || 1.0);
    const { ke } = computeAdjustedKe(form, cov);
    const effKe = ke * iivClScale;

    if (form.model_type === 'dual_phase_flip_flop') {
        const fFast = form.fast_fraction;
        const cFast = batemanConc(tHours, activeMg * fFast, F, form.Vd_L, form.ka_fast_h_inv, effKe);
        const cSlow = batemanConc(tHours, activeMg * (1.0 - fFast), F, form.Vd_L, form.ka_slow_h_inv, effKe);
        return cFast + cSlow;
    }

    const Ka = form.ka_h_inv !== undefined ? form.ka_h_inv : (LN2 / form.t_half_abs_h);
    return batemanConc(tHours, activeMg, F, form.Vd_L, Ka, effKe);
}

/**
 * Build an event-anchored adaptive timeline (hours relative to startMs).
 * Guarantees dense sampling around every dose administration so rapid oral/IM peaks
 * are captured accurately even across 26- or 52-week depot horizons.
 */
export function buildAdaptiveGrid(doses, startMs, durationHours, basePoints = 320) {
    const tSet = new Set();
    for (let i = 0; i <= basePoints; i++) {
        tSet.add(Number(((i / basePoints) * durationHours).toFixed(4)));
    }
    const localOffsetsPO = [0, 0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8, 12, 18, 24, 36, 48];
    const localOffsetsIM = [0, 0.08, 0.25, 0.5, 1, 2, 4, 8, 12, 24, 36, 48, 72, 120, 168];

    for (const d of doses) {
        const doseH = (d.timestampMs - startMs) / 3600000;
        const offsets = d.route === 'PO' ? localOffsetsPO : localOffsetsIM;
        for (const dt of offsets) {
            const h = doseH + dt;
            if (h >= 0 && h <= durationHours) {
                tSet.add(Number(h.toFixed(4)));
            }
        }
    }
    return Array.from(tSet).sort((a, b) => a - b);
}

/**
 * Compute trailing cumulative dose (mg) for a given formulation key over windowDays ending at tsMs.
 */
export function trailingCumulativeDose(doses, formulationKey, tsMs, windowDays) {
    const winMs = windowDays * 86400000;
    let total = 0;
    for (const d of doses) {
        if (d.formulationKey === formulationKey) {
            const dt = tsMs - d.timestampMs;
            if (dt >= 0 && dt <= winMs) total += d.doseMg;
        }
    }
    return total;
}
