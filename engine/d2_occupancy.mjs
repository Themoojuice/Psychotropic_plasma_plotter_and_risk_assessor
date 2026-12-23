// Striatal D2 Receptor Occupancy, Partial-Agonist Separation, Population IIV Bands, and RODOC
// Implements:
//   1. Competitive Extended Michaelis-Menten across multiple active moieties
//   2. Partial agonist separation (Aripiprazole alpha ~ 0.27): distinguishes Total Receptor Occupancy
//      from Antagonist-Equivalent Functional Blockade
//   3. Log-normal 5th-95th percentile population clearance spread (z = +/- 1.64485)
//   4. RODOC (Rate of D2 Occupancy Change, percentage points per 7 days and per 30 days)
//      for hyperbolic taper and cross-switch visual analysis (PMC11401015, PMC12451532).

import { singleDoseConcentration, buildAdaptiveGrid } from './pk_solver.mjs';
import { recordIncident, checkSimulation, SEVERITY, CODE } from './incident_log.mjs';

const Z_90 = 1.6448536269514722; // 5th / 95th percentile two-sided 90% PI

/**
 * Compute Total D2 Occupancy (%) and Antagonist-Equivalent Functional Blockade (%)
 * from a map of active moiety concentrations { [moietyKey]: conc_ng_ml }.
 */
export function computeCompetitiveD2(concByMoiety, moietiesMeta) {
    let sumAntag = 0;
    let sumPartial = 0;
    let weightedPartialBlock = 0;

    for (const [mKey, conc] of Object.entries(concByMoiety)) {
        if (!conc || conc <= 0) continue;
        const meta = moietiesMeta[mKey];
        if (!meta || !meta.ec50_ng_ml) continue;
        const ratio = conc / meta.ec50_ng_ml;
        if (meta.mechanism === 'partial_agonist') {
            sumPartial += ratio;
            weightedPartialBlock += ratio * (1.0 - (meta.intrinsic_activity ?? 0.27));
        } else {
            sumAntag += ratio;
        }
    }

    const denom = 1.0 + sumAntag + sumPartial;
    const totalOcc = 100.0 * ((sumAntag + sumPartial) / denom);
    const funcBlock = 100.0 * ((sumAntag + weightedPartialBlock) / denom);
    return { totalOcc, funcBlock };
}

/**
 * Log-normal clearance multipliers for 5th (low conc -> high CL) and 95th (high conc -> low CL) bounds.
 * Using sigma = sqrt(ln(1 + CV^2)).
 */
function iivClBounds(cv) {
    const sigma = Math.sqrt(Math.log(1 + cv * cv));
    return {
        highClScale: Math.exp(Z_90 * sigma),   // -> 5th percentile plasma concentration
        lowClScale: Math.exp(-Z_90 * sigma)    // -> 95th percentile plasma concentration
    };
}

/**
 * Full multi-drug pharmacokinetic + D2 occupancy + IIV + RODOC simulation.
 */
export function runFullSimulation(doses, library, cov = {}, durationWeeks = 12, options = {}) {
    if (!doses || doses.length === 0) {
        return {
            startMs: Date.now(),
            hours: [],
            timestampsMs: [],
            moietyConc: {},
            moietyConcP05: {},
            moietyConcP95: {},
            totalOcc: [],
            funcBlock: [],
            funcBlockP05: [],
            funcBlockP95: [],
            rodocPerMonth: [],
            rodocPerWeek: [],
            stats: { peakTotalOcc: 0, peakFuncBlock: 0, minRodocMonth: 0, activeMoieties: [] }
        };
    }

    const mapped = doses.map(d => ({
        ...d,
        form: library.formulations[d.formulationKey],
        route: library.formulations[d.formulationKey]?.route || 'PO'
    }));

    // A dose with an unrecognised formulation, or a non-positive amount, is dropped here. The chart
    // then renders perfectly while leaving one of the patient's drugs out of it, which is more
    // dangerous than failing outright — so every drop is recorded.
    for (const d of mapped) {
        if (!d.form) {
            recordIncident({
                severity: SEVERITY.DEGRADED, code: CODE.SIM_UNKNOWN_FORMULATION,
                message: `Dose ignored: no formulation "${d.formulationKey}" in the library, so this drug is missing from the chart`,
                context: { formulationKey: String(d.formulationKey), doseMg: d.doseMg }
            });
        } else if (!(d.doseMg > 0)) {
            recordIncident({
                severity: SEVERITY.DEGRADED, code: CODE.SIM_UNKNOWN_FORMULATION,
                message: 'Dose ignored: the amount is not a positive number, so this dose is missing from the chart',
                context: { formulationKey: String(d.formulationKey), doseMg: String(d.doseMg) }
            });
        }
    }

    const enriched = mapped
        .filter(d => d.form && d.doseMg > 0)
        .sort((a, b) => a.timestampMs - b.timestampMs);

    // Every dose was dropped. This previously read enriched[0].timestampMs and threw a TypeError,
    // blanking the page with no explanation.
    if (enriched.length === 0) {
        recordIncident({
            severity: SEVERITY.ERROR, code: CODE.SIM_ALL_DOSES_DROPPED,
            message: `All ${doses.length} dose(s) were unusable, so there is nothing to plot`,
            context: { doseCount: doses.length, keys: doses.map(d => String(d.formulationKey)) }
        });
        return runFullSimulation([], library, cov, durationWeeks);
    }

    // The first dose, as a separate name from the window's startMs below: historical doses move the
    // display window toward "now", so startMs can sit later than the first dose.
    const firstMs = enriched[0].timestampMs;
    const durationHours = Math.max(24, durationWeeks * 7 * 24);
    const durationMs = durationHours * 3600000;
    const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();

    let startMs = firstMs;
    if (Number.isFinite(options.windowStartMs)) {
        startMs = options.windowStartMs;
    } else {
        const futureMarginMs = Math.min(durationMs * 0.25, 14 * 86400000);
        if (firstMs < nowMs && (firstMs + durationMs) < (nowMs + futureMarginMs)) {
            startMs = Math.max(firstMs, nowMs - durationMs * 0.6);
        }
    }

    const hours = buildAdaptiveGrid(enriched, startMs, durationHours, 320);
    const timestampsMs = hours.map(h => startMs + h * 3600000);

    const activeMoietiesSet = new Set(enriched.map(d => d.form.moiety));
    const activeMoieties = Array.from(activeMoietiesSet);

    const moietyConc = {};
    const moietyConcP05 = {};
    const moietyConcP95 = {};
    for (const m of activeMoieties) {
        moietyConc[m] = new Array(hours.length).fill(0);
        moietyConcP05[m] = new Array(hours.length).fill(0);
        moietyConcP95[m] = new Array(hours.length).fill(0);
    }

    const totalOcc = new Array(hours.length).fill(0);
    const funcBlock = new Array(hours.length).fill(0);
    const funcBlockP05 = new Array(hours.length).fill(0);
    const funcBlockP95 = new Array(hours.length).fill(0);

    for (let i = 0; i < hours.length; i++) {
        const h = hours[i];
        const cMed = {};
        const cP05 = {};
        const cP95 = {};

        for (const d of enriched) {
            const dtH = h - (d.timestampMs - startMs) / 3600000;
            if (dtH <= 0) continue;
            const m = d.form.moiety;
            const { highClScale, lowClScale } = iivClBounds(d.form.iiv_cv_cl ?? 0.40);

            const vMed = singleDoseConcentration(dtH, d.doseMg, d.form, cov, 1.0);
            const vLow = singleDoseConcentration(dtH, d.doseMg, d.form, cov, highClScale);
            const vHigh = singleDoseConcentration(dtH, d.doseMg, d.form, cov, lowClScale);

            cMed[m] = (cMed[m] || 0) + vMed;
            cP05[m] = (cP05[m] || 0) + vLow;
            cP95[m] = (cP95[m] || 0) + vHigh;
        }

        for (const m of activeMoieties) {
            moietyConc[m][i] = cMed[m] || 0;
            moietyConcP05[m][i] = cP05[m] || 0;
            moietyConcP95[m][i] = cP95[m] || 0;
        }

        const resMed = computeCompetitiveD2(cMed, library.moieties);
        const resP05 = computeCompetitiveD2(cP05, library.moieties);
        const resP95 = computeCompetitiveD2(cP95, library.moieties);

        totalOcc[i] = resMed.totalOcc;
        funcBlock[i] = resMed.funcBlock;
        funcBlockP05[i] = Math.min(resP05.funcBlock, resP95.funcBlock);
        funcBlockP95[i] = Math.max(resP05.funcBlock, resP95.funcBlock);
    }

    // RODOC: trailing 7-day rolling rate of functional D2 occupancy change,
    // expressed as both percentage points / week and annualized to percentage points / 30 days.
    // Using a 7-day lookback window smooths daily oral troughs while faithfully exposing
    // cross-switch dips and hyperbolic taper rates (PMC12451532).
    const rodocPerWeek = new Array(hours.length).fill(null);
    const rodocPerMonth = new Array(hours.length).fill(null);
    const LOOKBACK_H = 168.0; // 7 days

    const evalMedianFuncBlockAtMs = (targetMs) => {
        const cMed = {};
        for (const d of enriched) {
            const dtH = (targetMs - d.timestampMs) / 3600000;
            if (dtH <= 0) continue;
            const m = d.form.moiety;
            cMed[m] = (cMed[m] || 0) + singleDoseConcentration(dtH, d.doseMg, d.form, cov, 1.0);
        }
        return computeCompetitiveD2(cMed, library.moieties).funcBlock;
    };

    let j = 0;
    for (let i = 0; i < hours.length; i++) {
        const targetH = hours[i] - LOOKBACK_H;
        let occPrev;
        if (targetH < 0) {
            const targetMs = startMs + targetH * 3600000;
            if (targetMs < firstMs) continue;
            occPrev = evalMedianFuncBlockAtMs(targetMs);
        } else {
            while (j + 1 < i && hours[j + 1] <= targetH) j++;
            // Linear interpolation at targetH
            const h0 = hours[j];
            const h1 = hours[j + 1] ?? h0;
            const frac = h1 > h0 ? (targetH - h0) / (h1 - h0) : 0;
            occPrev = funcBlock[j] + frac * ((funcBlock[j + 1] ?? funcBlock[j]) - funcBlock[j]);
        }
        const deltaWeek = funcBlock[i] - occPrev;
        rodocPerWeek[i] = deltaWeek;
        rodocPerMonth[i] = deltaWeek * (30.0 / 7.0);
    }

    const validRodoc = rodocPerMonth.filter(v => v !== null && Number.isFinite(v));
    const minRodocMonth = validRodoc.length ? Math.min(...validRodoc) : 0;

    const result = {
        startMs,
        hours,
        timestampsMs,
        moietyConc,
        moietyConcP05,
        moietyConcP95,
        totalOcc,
        funcBlock,
        funcBlockP05,
        funcBlockP95,
        rodocPerWeek,
        rodocPerMonth,
        stats: {
            peakTotalOcc: Math.max(...totalOcc, 0),
            peakFuncBlock: Math.max(...funcBlock, 0),
            minRodocMonth,
            activeMoieties
        }
    };

    // Check what is about to be handed to the charts. A value that is not a number, or an occupancy
    // outside 0-100, still draws as a line; this is the only thing that would notice.
    checkSimulation(result, { formulations: enriched.map(d => d.formulationKey), weeks: durationWeeks });

    return result;
}
