// Dose entry units: what the person types, and what the engine is given.
//
// The engine always works in the milligrams named on the vial's active ingredient as the
// pharmacokinetic model was fitted — for an ester depot, that is milligrams of the ester.
// `engine/pk_solver.mjs` divides by `ester_factor` to get the active moiety.
//
// What a prescriber types is whatever the medication chart says, and that is not the same
// thing everywhere. Paliperidone palmitate is labelled as paliperidone base in Australia
// (25-150 mg monthly) and as the palmitate in the United States (39-234 mg monthly). A dose
// typed as charted in Australia and read as palmitate milligrams models 36% less drug than
// was given (finding U1).
//
// So each formulation declares how its dose is entered:
//   dose_entry: "base"   the person types active-moiety (base) milligrams; multiply up
//   dose_entry: "ester"  the person types ester milligrams, as the model wants (the default)
//
// No DOM, no constants of its own: the factor comes from the library. Work package WP-04.

/** How this formulation's dose is entered. Formulations that do not say are entered as the model wants. */
export function doseEntryMode(form) {
    return form?.dose_entry === 'base' ? 'base' : 'ester';
}

/**
 * A dose, or NaN. Number() alone is too willing: it turns null, true and an empty field into 0,
 * which would read an empty dose box as a dose of nothing rather than as no dose at all.
 */
function asDoseNumber(value) {
    if (value === null || value === undefined || typeof value === 'boolean') return NaN;
    if (typeof value === 'string' && value.trim() === '') return NaN;
    const n = Number(value);
    return Number.isFinite(n) ? n : NaN;
}

/** The ester/base factor for a formulation, defaulting to 1 (no ester). */
export function esterFactor(form) {
    const f = Number(form?.ester_factor);
    return Number.isFinite(f) && f > 0 ? f : 1.0;
}

/**
 * Convert what the person typed into the milligrams the engine expects.
 * Entered in base milligrams -> multiply by the ester factor. Otherwise unchanged.
 */
export function toEngineMg(form, enteredMg) {
    const mg = asDoseNumber(enteredMg);
    if (!Number.isFinite(mg)) return NaN;
    return doseEntryMode(form) === 'base' ? mg * esterFactor(form) : mg;
}

/** Convert engine milligrams back to the units the person types. The exact inverse of toEngineMg. */
export function toEnteredMg(form, engineMg) {
    const mg = asDoseNumber(engineMg);
    if (!Number.isFinite(mg)) return NaN;
    return doseEntryMode(form) === 'base' ? mg / esterFactor(form) : mg;
}

/** What the dose field is asking for, for a label such as "Dose (mg paliperidone)". */
export function entryUnitName(form) {
    return doseEntryMode(form) === 'base'
        ? (form?.entry_unit_name || 'active moiety')
        : (form?.entry_unit_name || 'as labelled');
}

/** The strengths this product is labelled in, lowest first; empty when none are recorded. */
export function labelledStrengthsMg(form) {
    const s = form?.labelled_strengths_mg;
    return Array.isArray(s) ? s.filter(v => Number.isFinite(Number(v))).map(Number) : [];
}

/** The highest labelled strength, or null when none are recorded. */
export function highestLabelledStrengthMg(form) {
    const s = labelledStrengthsMg(form);
    return s.length ? Math.max(...s) : null;
}
