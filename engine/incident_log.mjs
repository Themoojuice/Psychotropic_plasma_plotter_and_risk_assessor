// INCIDENT LOG
//
// Records what went wrong while the app was running, so that a problem a clinician hit on a ward
// computer can be handed to an AI agent (or a person) with enough context to reproduce and fix it.
//
// Three things make this worth having rather than just printing to the console:
//
//   1. A wrong number is more dangerous than a crash. A crash is obvious. A chart that silently
//      leaves out one of the patient's medicines, or draws an occupancy curve built on a value that
//      is not a number, looks exactly like a correct chart. Most of what this module records is that
//      second kind: invariant violations in output that still rendered.
//   2. The app has no server and must never send anything anywhere (AGENTS.md section 2). So the log
//      stays in this browser until the person chooses to export it.
//   3. An export is only useful if it is enough to act on. buildReport() emits a ready-to-paste
//      reproduction scenario in the same shape as tests/helpers/lock_scenarios.mjs, so the agent
//      picking it up can turn the report into a failing test before changing anything.
//
// PRIVACY RULE, BINDING: free text that a person typed never enters this log. No mental state
// examination field values, no saved-session names, no note text — not even truncated. When
// something fails in a module that holds typed text, record the kind of failure and the size of the
// data, never the data. Strings that do reach context() are capped and are expected to be code-side
// labels (a formulation key, an error message from the browser), not user input.
//
// DOM-free at import time, so engine code and tests can import it anywhere.

export const INCIDENT_LOG_VERSION = 1;
export const STORAGE_KEY = 'ward_toolkit_incidents_v1';

/** Most incidents kept. Oldest are discarded first; repeats of one fingerprint are counted, not stored twice. */
export const MAX_INCIDENTS = 40;
const MAX_STRING = 200;
const MAX_ARRAY = 12;

/**
 * error    — something failed outright: an exception, a file that would not load, a simulation that
 *            could not run. The person saw a failure.
 * suspect  — the app produced output that violates an invariant, so a number on screen may be wrong.
 *            The person probably saw nothing unusual. This is the important one.
 * degraded — still working, but not as intended: offline caching failed, a missing constant fell back
 *            to a default, a dose was ignored.
 */
export const SEVERITY = Object.freeze({ ERROR: 'error', SUSPECT: 'suspect', DEGRADED: 'degraded' });

export const CODE = Object.freeze({
    UNCAUGHT_ERROR: 'UNCAUGHT_ERROR',
    UNHANDLED_REJECTION: 'UNHANDLED_REJECTION',
    DATA_LOAD_FAILED: 'DATA_LOAD_FAILED',
    BOOT_FAILED: 'BOOT_FAILED',
    OFFLINE_CACHE_FAILED: 'OFFLINE_CACHE_FAILED',
    SIM_FAILED: 'SIM_FAILED',
    SIM_UNKNOWN_FORMULATION: 'SIM_UNKNOWN_FORMULATION',
    SIM_ALL_DOSES_DROPPED: 'SIM_ALL_DOSES_DROPPED',
    SIM_NON_FINITE: 'SIM_NON_FINITE',
    SIM_OUT_OF_RANGE: 'SIM_OUT_OF_RANGE',
    SIM_SERIES_MISALIGNED: 'SIM_SERIES_MISALIGNED',
    LIBRARY_FALLBACK_USED: 'LIBRARY_FALLBACK_USED',
    CHART_RENDER_FAILED: 'CHART_RENDER_FAILED',
    LOCAL_SAVE_FAILED: 'LOCAL_SAVE_FAILED',
    LOCAL_LOAD_FAILED: 'LOCAL_LOAD_FAILED',
    CLIPBOARD_FAILED: 'CLIPBOARD_FAILED'
});

// --------------------------------------------------------------------------------- storage

const memoryStore = () => {
    let value = null;
    return { getItem: () => value, setItem: (_k, v) => { value = v; }, removeItem: () => { value = null; } };
};

let injected = null;
let resolved = null;

/** Point the log at a different store. Pass null to go back to automatic detection (used by tests). */
export function setStorage(store) {
    injected = store;
    resolved = null;
}

function storage() {
    if (injected) return injected;
    if (resolved) return resolved;
    try {
        if (typeof localStorage !== 'undefined') {
            const probe = `${STORAGE_KEY}__probe`;
            localStorage.setItem(probe, '1');
            localStorage.removeItem(probe);
            resolved = localStorage;
            return resolved;
        }
    } catch {
        // Private browsing, a disabled-storage policy, or a file:// page. Fall through to memory:
        // losing the log is acceptable, breaking the app because of the log is not.
    }
    resolved = memoryStore();
    return resolved;
}

// --------------------------------------------------------------------------------- sanitising

const sanitiseValue = v => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : String(v);
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') return v.length > MAX_STRING ? `${v.slice(0, MAX_STRING)}…[+${v.length - MAX_STRING}]` : v;
    if (Array.isArray(v)) {
        const head = v.slice(0, MAX_ARRAY).map(sanitiseValue);
        return v.length > MAX_ARRAY ? [...head, `…[+${v.length - MAX_ARRAY} more]`] : head;
    }
    if (typeof v === 'object') {
        const out = {};
        for (const [k, inner] of Object.entries(v).slice(0, MAX_ARRAY)) {
            if (inner === null || typeof inner !== 'object' || Array.isArray(inner)) out[k] = sanitiseValue(inner);
        }
        return out;
    }
    return String(v);
};

/** Keeps the log small, serialisable, and free of anything the privacy rule above forbids. */
export const sanitiseContext = ctx => {
    if (!ctx || typeof ctx !== 'object') return {};
    const out = {};
    for (const [k, v] of Object.entries(ctx)) out[k] = sanitiseValue(v);
    return out;
};

const fingerprint = (code, message, context) => {
    const salt = `${code}|${message}|${context.formulationKey ?? ''}|${context.series ?? ''}|${context.path ?? ''}`;
    let h = 2166136261;
    for (let i = 0; i < salt.length; i++) {
        h ^= salt.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
};

const firstFrames = (stack, n = 4) =>
    typeof stack === 'string'
        ? stack.split('\n').slice(0, n).map(l => l.trim()).join(' | ').slice(0, 600)
        : null;

// --------------------------------------------------------------------------------- recording

let listeners = [];
/** Call fn whenever an incident is recorded (the diagnostics panel uses this to update its badge). */
export function onIncident(fn) {
    listeners.push(fn);
    return () => { listeners = listeners.filter(f => f !== fn); };
}

export function getIncidents() {
    try {
        const raw = storage().getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed?.incidents) ? parsed.incidents : [];
    } catch {
        return [];
    }
}

export function clearIncidents() {
    try { storage().removeItem(STORAGE_KEY); } catch { /* nothing useful to do */ }
    for (const fn of listeners) { try { fn([]); } catch { /* a bad listener must not break recording */ } }
}

const write = incidents => {
    try {
        storage().setItem(STORAGE_KEY, JSON.stringify({ v: INCIDENT_LOG_VERSION, incidents }));
    } catch {
        // Storage full or unavailable. Drop the oldest half and try once; if that fails, give up
        // silently — a failure to record a problem must never itself become a problem.
        try { storage().setItem(STORAGE_KEY, JSON.stringify({ v: INCIDENT_LOG_VERSION, incidents: incidents.slice(-Math.ceil(MAX_INCIDENTS / 2)) })); } catch { /* give up */ }
    }
};

/**
 * Record one incident. Repeats of the same fingerprint increment a count instead of filling the log.
 * Never throws: callers are usually already handling a failure.
 */
export function recordIncident({ severity = SEVERITY.ERROR, code = 'UNSPECIFIED', message = '', context = {}, error = null } = {}) {
    try {
        const safeContext = sanitiseContext(context);
        const text = String(message || error?.message || code).slice(0, MAX_STRING);
        const fp = fingerprint(code, text, safeContext);
        const now = new Date().toISOString();
        const incidents = getIncidents();
        const existing = incidents.find(i => i.fingerprint === fp);

        if (existing) {
            existing.count += 1;
            existing.lastSeen = now;
        } else {
            incidents.push({
                fingerprint: fp,
                severity,
                code,
                message: text,
                context: safeContext,
                stack: error ? firstFrames(error.stack) : null,
                firstSeen: now,
                lastSeen: now,
                count: 1
            });
            while (incidents.length > MAX_INCIDENTS) incidents.shift();
        }

        write(incidents);
        for (const fn of listeners) { try { fn(incidents); } catch { /* a bad listener must not break recording */ } }
        return fp;
    } catch {
        return null;
    }
}

// --------------------------------------------------------------------------------- invariants

/**
 * Check one numeric series against the invariants it must satisfy, and record a `suspect` incident
 * for each violation. Returns the problems found so a caller can also act on them.
 *
 * Only the first offending index is reported per rule: forty copies of the same NaN tell nobody
 * anything the first one did not.
 */
export function checkSeries(seriesName, values, { min = -Infinity, max = Infinity, allowNull = false, context = {} } = {}) {
    const problems = [];
    if (!Array.isArray(values)) {
        problems.push({ rule: 'is-an-array', detail: typeof values });
    } else {
        let badIndex = -1;
        let rangeIndex = -1;
        for (let i = 0; i < values.length; i++) {
            const v = values[i];
            if (v === null || v === undefined) {
                if (!allowNull && badIndex < 0) badIndex = i;
                continue;
            }
            if (typeof v !== 'number' || !Number.isFinite(v)) { if (badIndex < 0) badIndex = i; continue; }
            if ((v < min || v > max) && rangeIndex < 0) rangeIndex = i;
        }
        if (badIndex >= 0) problems.push({ rule: 'finite', index: badIndex, value: String(values[badIndex]) });
        if (rangeIndex >= 0) problems.push({ rule: `within ${min}..${max}`, index: rangeIndex, value: values[rangeIndex] });
    }

    for (const p of problems) {
        recordIncident({
            severity: SEVERITY.SUSPECT,
            code: p.rule === 'finite' || p.rule === 'is-an-array' ? CODE.SIM_NON_FINITE : CODE.SIM_OUT_OF_RANGE,
            message: `Series "${seriesName}" failed the "${p.rule}" invariant`,
            context: { ...context, series: seriesName, ...p }
        });
    }
    return problems;
}

/**
 * Check a completed simulation. Called by runFullSimulation; separated so it can be tested on its own
 * and reused anywhere a simulation result is produced.
 */
export function checkSimulation(sim, context = {}) {
    if (!sim || !Array.isArray(sim.hours) || sim.hours.length === 0) return [];
    const n = sim.hours.length;
    const problems = [];

    const aligned = ['timestampsMs', 'totalOcc', 'funcBlock', 'funcBlockP05', 'funcBlockP95', 'rodocPerMonth', 'rodocPerWeek'];
    for (const key of aligned) {
        if (Array.isArray(sim[key]) && sim[key].length !== n) {
            problems.push({ rule: 'aligned', series: key });
            recordIncident({
                severity: SEVERITY.SUSPECT,
                code: CODE.SIM_SERIES_MISALIGNED,
                message: `Series "${key}" has ${sim[key].length} points but the time grid has ${n}`,
                context: { ...context, series: key, length: sim[key].length, expected: n }
            });
        }
    }

    problems.push(...checkSeries('hours', sim.hours, { min: 0, context }));
    problems.push(...checkSeries('totalOcc', sim.totalOcc, { min: 0, max: 100, context }));
    problems.push(...checkSeries('funcBlock', sim.funcBlock, { min: 0, max: 100, context }));
    problems.push(...checkSeries('funcBlockP05', sim.funcBlockP05, { min: 0, max: 100, context }));
    problems.push(...checkSeries('funcBlockP95', sim.funcBlockP95, { min: 0, max: 100, context }));
    problems.push(...checkSeries('rodocPerMonth', sim.rodocPerMonth, { allowNull: true, context }));
    for (const [moiety, series] of Object.entries(sim.moietyConc ?? {})) {
        problems.push(...checkSeries(`moietyConc.${moiety}`, series, { min: 0, context }));
    }

    // Functional blockade can never exceed total occupancy: it is total occupancy weighted by
    // (1 - intrinsic activity), and intrinsic activity is always between 0 and 1.
    if (Array.isArray(sim.totalOcc) && Array.isArray(sim.funcBlock)) {
        const i = sim.funcBlock.findIndex((v, idx) => Number.isFinite(v) && Number.isFinite(sim.totalOcc[idx]) && v > sim.totalOcc[idx] + 1e-9);
        if (i >= 0) {
            problems.push({ rule: 'funcBlock <= totalOcc', index: i });
            recordIncident({
                severity: SEVERITY.SUSPECT,
                code: CODE.SIM_OUT_OF_RANGE,
                message: 'Functional blockade exceeded total occupancy, which is impossible',
                context: { ...context, series: 'funcBlock', index: i, funcBlock: sim.funcBlock[i], totalOcc: sim.totalOcc[i] }
            });
        }
    }
    return problems;
}

// --------------------------------------------------------------------------------- global handlers

/** Catch anything that escapes to the window. Safe to call more than once. */
export function installGlobalHandlers(target = (typeof window !== 'undefined' ? window : null)) {
    if (!target || target.__incidentHandlersInstalled) return () => {};
    target.__incidentHandlersInstalled = true;

    const onError = event => {
        recordIncident({
            severity: SEVERITY.ERROR,
            code: CODE.UNCAUGHT_ERROR,
            message: event?.message || 'Uncaught error',
            error: event?.error ?? null,
            context: { file: event?.filename ?? null, line: event?.lineno ?? null, column: event?.colno ?? null }
        });
    };
    const onRejection = event => {
        const reason = event?.reason;
        recordIncident({
            severity: SEVERITY.ERROR,
            code: CODE.UNHANDLED_REJECTION,
            message: reason?.message || String(reason ?? 'Unhandled promise rejection'),
            error: reason instanceof Error ? reason : null
        });
    };

    target.addEventListener('error', onError);
    target.addEventListener('unhandledrejection', onRejection);
    return () => {
        target.removeEventListener('error', onError);
        target.removeEventListener('unhandledrejection', onRejection);
        target.__incidentHandlersInstalled = false;
    };
}

// --------------------------------------------------------------------------------- the report

let stateProvider = null;
/**
 * Register something that can describe what the app was doing, for inclusion in a report.
 * The plotter registers its regimen and covariates. Modules holding typed text must not register.
 */
export function setStateProvider(fn) { stateProvider = fn; }

export const REPO = 'Themoojuice/Psychotropic_plasma_plotter_and_risk_assessor';

const severityOrder = { error: 0, suspect: 1, degraded: 2 };

/** A reproduction scenario in the shape tests/helpers/lock_scenarios.mjs uses. */
export function buildReproScenario(appState) {
    if (!appState?.doses?.length) return null;
    const t0 = Math.min(...appState.doses.map(d => d.timestampMs));
    return {
        id: 'reported_incident',
        weeks: appState.weeks,
        cov: appState.cov,
        doses: appState.doses
            .map(d => ({ formulationKey: d.formulationKey, doseMg: d.doseMg, hoursFromFirst: Math.round((d.timestampMs - t0) / 36000) / 100 }))
            .sort((a, b) => a.hoursFromFirst - b.hoursFromFirst)
    };
}

const scenarioAsCode = scenario => scenario && [
    '// Paste into tests/helpers/lock_scenarios.mjs, then run:  node --test tests/regression_lock.test.mjs',
    'const HOUR_MS = 3600000;',
    '{',
    `    id: '${scenario.id}',`,
    `    weeks: ${scenario.weeks},`,
    `    cov: ${JSON.stringify(scenario.cov)},`,
    '    doses: [',
    ...scenario.doses.map(d => `        { formulationKey: '${d.formulationKey}', doseMg: ${d.doseMg}, timestampMs: LOCK_T0_MS + ${d.hoursFromFirst} * HOUR_MS },`),
    '    ]',
    '}'
].join('\n');

function environment(nav = (typeof navigator !== 'undefined' ? navigator : null), loc = (typeof location !== 'undefined' ? location : null)) {
    return {
        userAgent: nav?.userAgent ? String(nav.userAgent).slice(0, MAX_STRING) : 'unknown',
        language: nav?.language ?? 'unknown',
        online: nav?.onLine ?? null,
        url: loc?.href ? String(loc.href).split('?')[0].slice(0, MAX_STRING) : 'unknown',
        screen: typeof window !== 'undefined' && window.innerWidth ? `${window.innerWidth}x${window.innerHeight}` : 'unknown',
        serviceWorkerSupported: typeof navigator !== 'undefined' ? 'serviceWorker' in navigator : null
    };
}

/**
 * Build the whole report. `markdown` is written to be handed straight to an AI agent: it opens with
 * what the agent should do with it, because a wall of stack traces with no instructions tends to get
 * a summary back rather than a fix.
 */
export function buildReport({ incidents = getIncidents(), appState = (stateProvider ? stateProvider() : null), env = environment(), now = new Date() } = {}) {
    const sorted = [...incidents].sort((a, b) => (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9) || b.count - a.count);
    const scenario = buildReproScenario(appState);
    const counts = sorted.reduce((acc, i) => ({ ...acc, [i.severity]: (acc[i.severity] ?? 0) + i.count }), {});
    const tally = Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ') || 'none';

    const lines = [
        '# Diagnostic report — Psychotropic Plasma Plotter',
        '',
        `Repository: \`${REPO}\``,
        `Generated: ${now.toISOString()}`,
        `Incidents: ${tally}`,
        '',
        '## What to do with this',
        '',
        'This file was exported from a running copy of the app by the person using it. Please:',
        '',
        '1. Read the reproduction scenario below and reproduce the problem with a test, before changing any code.',
        '2. Add that test to the repository so this cannot come back silently.',
        '3. Fix the cause. If the fix changes any number the tool displays, `docs/MODEL_CHANGELOG.md` and',
        '   `tools/update_regression_lock.mjs` are mandatory — see `AGENTS.md` section 5.',
        '4. A `suspect` incident means the app showed a number that may be wrong while looking normal.',
        '   Treat those ahead of outright errors.',
        '',
        '## Incidents',
        ''
    ];

    if (sorted.length === 0) {
        lines.push('None recorded.', '');
    } else {
        sorted.forEach((i, n) => {
            lines.push(`### ${n + 1}. \`${i.code}\` — ${i.severity}${i.count > 1 ? ` (${i.count} times)` : ''}`, '');
            lines.push(`${i.message}`, '');
            lines.push(`- First seen: ${i.firstSeen}`, `- Last seen: ${i.lastSeen}`);
            if (Object.keys(i.context).length) lines.push(`- Context: \`${JSON.stringify(i.context)}\``);
            if (i.stack) lines.push(`- Stack: \`${i.stack}\``);
            lines.push('');
        });
    }

    lines.push('## Reproduction', '');
    if (scenario) {
        lines.push('The regimen on screen when this was exported:', '', '```js', scenarioAsCode(scenario), '```', '');
    } else {
        lines.push('No regimen was loaded when this report was exported, so there is nothing to replay.', '');
    }

    lines.push('## Environment', '', '```json', JSON.stringify(env, null, 2), '```', '');
    lines.push('## Privacy', '', 'This report holds no patient identifiers and no text typed into the mental state examination scribe.',
        'It contains drug names, doses, timings and patient covariates from the plotter, which are needed to reproduce the problem.',
        'Check it before you share it.', '');

    return { markdown: lines.join('\n'), incidents: sorted, scenario, env };
}

const TRUNCATION_NOTE = '\n\n…report truncated to fit a link. Ask the reporter for the full exported file, which has the rest.';

/**
 * A prefilled GitHub issue link.
 *
 * The limit that matters is the length of the FINISHED url, after percent-encoding — which inflates
 * a Markdown report roughly threefold, since newlines, backticks and braces all expand. So the body
 * is trimmed against the encoded length, not the raw length. 8000 characters is the smallest cap in
 * common use across browsers and servers.
 */
export function buildIssueUrl(report, { repo = REPO, maxUrlChars = 8000 } = {}) {
    const worst = report.incidents[0];
    const title = worst ? `[${worst.severity}] ${worst.code}: ${worst.message.slice(0, 90)}` : 'Diagnostic report (no incidents)';
    const prefix = `https://github.com/${repo}/issues/new?title=${encodeURIComponent(title)}&labels=incident-report&body=`;
    const budget = maxUrlChars - prefix.length;

    let body = report.markdown;
    if (encodeURIComponent(body).length > budget) {
        const noteCost = encodeURIComponent(TRUNCATION_NOTE).length;
        // Binary search for the longest prefix of the report that still fits once encoded.
        let lo = 0;
        let hi = body.length;
        while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            if (encodeURIComponent(body.slice(0, mid)).length + noteCost <= budget) lo = mid; else hi = mid - 1;
        }
        body = body.slice(0, lo) + TRUNCATION_NOTE;
    }
    return prefix + encodeURIComponent(body);
}
