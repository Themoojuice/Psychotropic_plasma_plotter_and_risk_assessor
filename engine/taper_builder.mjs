// Pure, DOM-Free Hyperbolic D2-Occupancy Taper Visualiser Engine
// Educational pharmacometric curve inversion (Horowitz et al. PMC11401015; PMC12451532).
// Computes theoretical population steady-state D2 occupancy steps and daily oral dose trajectories
// without individualising or prescribing clinical regimens.

import { computeAdjustedKe } from './pk_solver.mjs';
import { computeCompetitiveD2 } from './d2_occupancy.mjs';

export const ALLOWED_DELTA_OCC = [2.5, 5.0, 10.0];
export const ALLOWED_STEP_DAYS = [14, 28];
export const ALLOWED_INCREMENTS_MG = [0.25, 0.5, 1, 2.5, 5];
export const HORIZON_CHOICES_WEEKS = [2, 4, 12, 26, 52];
export const MAX_TAPER_STEPS = 24;

/**
 * Return all oral (route === 'PO') formulations from pk_pd_library.json.
 */
export function getOralFormulations(library) {
    if (!library || !library.formulations) return [];
    return Object.entries(library.formulations)
        .filter(([, form]) => form && form.route === 'PO')
        .map(([key, form]) => ({
            key,
            form,
            moiety: library.moieties?.[form.moiety] || null
        }));
}

/**
 * Effective oral bioavailability matching engine/pk_solver.mjs covariate rules.
 */
function effectiveBioavailability(form, cov = {}) {
    let F = form.F;
    if (form.route === 'PO' && form.moiety === 'zuclopenthixol' && cov.zucloWithFood) {
        F = Math.min(1.0, F * 1.25);
    }
    return F;
}

/**
 * Steady-state average plasma concentration C_avg,ss (ng/mL) for a daily oral dose (tau = 24 h),
 * computed analytically from computeAdjustedKe() in engine/pk_solver.mjs:
 *   C_avg,ss = (F * D_active_ng) / (Ke_adj * Vd_mL * 24 h)
 */
export function computeSteadyStateCavg(dailyDoseMg, form, cov = {}) {
    if (!Number.isFinite(dailyDoseMg) || dailyDoseMg <= 0 || !form) return 0;
    const { ke } = computeAdjustedKe(form, cov);
    if (!Number.isFinite(ke) || ke <= 0) return 0;
    const F = effectiveBioavailability(form, cov);
    const activeMg = dailyDoseMg / (form.ester_factor || 1.0);
    return (F * activeMg * 1e6) / (ke * (form.Vd_L * 1000.0) * 24.0);
}

/**
 * Invert the functional striatal D2 occupancy curve to target plasma concentration (ng/mL).
 * - Pure antagonists: C_k = EC50 * (O_k / (100 - O_k))
 * - Partial agonists (intrinsic activity alpha, max functional blockade 100 * (1 - alpha)):
 *   clamp O_k <= 100 * (1 - alpha) - 0.5, then
 *   u_k = (O_k / 100) / ((1 - alpha) - (O_k / 100)), C_k = EC50 * u_k.
 */
export function invertFunctionalD2(targetOccPct, moietyMeta) {
    if (!Number.isFinite(targetOccPct) || targetOccPct <= 0 || !moietyMeta || !moietyMeta.ec50_ng_ml) {
        return 0;
    }
    const ec50 = moietyMeta.ec50_ng_ml;
    if (moietyMeta.mechanism === 'partial_agonist') {
        const alpha = moietyMeta.intrinsic_activity ?? 0.27;
        const maxFuncBlock = 100.0 * (1.0 - alpha);
        const clampedOcc = Math.min(targetOccPct, maxFuncBlock - 0.5);
        if (clampedOcc <= 0) return 0;
        const occFrac = clampedOcc / 100.0;
        const u = occFrac / ((1.0 - alpha) - occFrac);
        return ec50 * u;
    }
    const clampedOcc = Math.min(targetOccPct, 99.5);
    return ec50 * (clampedOcc / (100.0 - clampedOcc));
}

function roundToIncrement(value, increment) {
    if (!Number.isFinite(value) || value <= 0) return 0;
    const rounded = Math.round(value / increment) * increment;
    return Number(rounded.toFixed(6));
}

function defaultStartMs() {
    const d = new Date();
    d.setHours(8, 0, 0, 0);
    return d.getTime();
}

/**
 * Build an educational hyperbolic D2-occupancy taper step sequence and daily dose events.
 *
 * @param {object} params
 * @param {string} params.formulationKey - Key of an oral (route === 'PO') formulation in library
 * @param {number} params.startDoseMg - Starting daily dose (mg)
 * @param {number} params.deltaOccPct - Target functional D2 reduction per step (2.5, 5.0, or 10.0 pp)
 * @param {number} params.stepDays - Duration of each step window in days (14 or 28)
 * @param {number} params.incrementMg - Practical rounding increment in mg (0.25, 0.5, 1, 2.5, or 5)
 * @param {object} params.library - Parsed data/pk_pd_library.json object
 * @param {object} [params.cov={}] - Active population PK covariates
 * @param {number} [params.startMs] - Starting epoch timestamp (ms) for generated daily events
 * @param {number} [params.maxSteps=24] - Cap on reduction steps (default 24)
 */
export function buildHyperbolicTaper({
    formulationKey,
    startDoseMg,
    deltaOccPct = 5.0,
    stepDays = 28,
    incrementMg = 0.5,
    library,
    cov = {},
    startMs = defaultStartMs(),
    maxSteps = MAX_TAPER_STEPS
}) {
    if (!library || !library.formulations || !library.moieties) {
        throw new Error('A valid pk_pd_library object is required.');
    }
    const form = library.formulations[formulationKey];
    if (!form) {
        throw new Error(`Unknown formulation key: ${formulationKey}`);
    }
    if (form.route !== 'PO') {
        throw new Error(`Hyperbolic taper builder supports oral (PO) formulations only; got route="${form.route}".`);
    }
    const moietyMeta = library.moieties[form.moiety];
    if (!moietyMeta || !moietyMeta.ec50_ng_ml) {
        throw new Error(`Missing moiety EC50 metadata for "${form.moiety}".`);
    }

    const d0 = Number(startDoseMg);
    const deltaO = Number(deltaOccPct);
    const daysPerStep = Math.max(1, Math.round(Number(stepDays)));
    const inc = Number(incrementMg);
    const cap = Math.max(1, Math.min(MAX_TAPER_STEPS, Math.round(Number(maxSteps) || MAX_TAPER_STEPS)));

    if (!Number.isFinite(d0) || d0 <= 0) {
        throw new Error('Starting daily dose must be a positive number.');
    }
    if (!Number.isFinite(deltaO) || deltaO <= 0) {
        throw new Error('Target functional D2 reduction per step must be a positive number.');
    }
    if (!Number.isFinite(inc) || inc <= 0) {
        throw new Error('Dose rounding increment must be a positive number.');
    }

    // Baseline steady-state C_0 and functional D2 occupancy O_0
    const c0 = computeSteadyStateCavg(d0, form, cov);
    const d2Base = computeCompetitiveD2({ [form.moiety]: c0 }, library.moieties);
    const o0 = d2Base.funcBlock;

    const steps = [{
        step: 0,
        startDay: 0,
        endDay: daysPerStep,
        dailyDoseMg: Number(d0.toFixed(6)),
        estCavg: c0,
        estFuncD2: o0,
        deltaD2: 0
    }];

    let prevDoseMg = d0;
    let prevOcc = o0;

    for (let k = 1; k <= cap; k++) {
        const targetOcc = Math.max(0, o0 - k * deltaO);
        let doseMg;
        if (targetOcc <= 0) {
            doseMg = 0;
        } else {
            const targetConc = invertFunctionalD2(targetOcc, moietyMeta);
            const rawDose = c0 > 0 ? d0 * (targetConc / c0) : 0;
            doseMg = roundToIncrement(rawDose, inc);
            // Enforce strictly decreasing practical steps so rounding never stalls
            if (doseMg >= prevDoseMg) {
                const stepped = Math.floor((prevDoseMg - 1e-9) / inc) * inc;
                doseMg = Math.max(0, Number(stepped.toFixed(6)));
            }
        }

        const estCavg = computeSteadyStateCavg(doseMg, form, cov);
        const estFuncD2 = computeCompetitiveD2({ [form.moiety]: estCavg }, library.moieties).funcBlock;
        const deltaD2 = estFuncD2 - prevOcc;

        steps.push({
            step: k,
            startDay: k * daysPerStep,
            endDay: (k + 1) * daysPerStep,
            dailyDoseMg: doseMg,
            estCavg,
            estFuncD2,
            deltaD2
        });

        prevDoseMg = doseMg;
        prevOcc = estFuncD2;

        if (doseMg <= 0) break;
    }

    // Generate daily dose events ready to load into the plotter ledger
    const events = [];
    for (const s of steps) {
        if (s.dailyDoseMg <= 0) continue;
        for (let day = s.startDay; day < s.endDay; day++) {
            events.push({
                formulationKey,
                doseMg: s.dailyDoseMg,
                timestampMs: startMs + day * 86400000
            });
        }
    }

    const totalDays = steps[steps.length - 1].endDay;
    const recommendedWeeks = HORIZON_CHOICES_WEEKS.find(w => w * 7 >= totalDays) ?? HORIZON_CHOICES_WEEKS[HORIZON_CHOICES_WEEKS.length - 1];
    const truncated = steps[steps.length - 1].dailyDoseMg > 0;

    return {
        formulationKey,
        formulationName: form.name,
        moietyKey: form.moiety,
        mechanism: moietyMeta.mechanism,
        baseline: {
            dailyDoseMg: Number(d0.toFixed(6)),
            estCavg: c0,
            estFuncD2: o0,
            estTotalD2: d2Base.totalOcc
        },
        steps,
        events,
        totalDays,
        recommendedWeeks,
        truncated
    };
}
