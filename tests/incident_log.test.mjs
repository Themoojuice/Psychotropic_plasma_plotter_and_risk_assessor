// INCIDENT LOG
// The log exists to make silent problems visible, so its own failure modes matter: it must never
// throw, never lose the app's data, never grow without bound, and never record typed text.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    recordIncident, getIncidents, clearIncidents, setStorage, sanitiseContext, checkSeries,
    checkSimulation, buildReport, buildIssueUrl, buildReproScenario, installGlobalHandlers,
    MAX_INCIDENTS, SEVERITY, CODE
} from '../engine/incident_log.mjs';
import { runFullSimulation } from '../engine/d2_occupancy.mjs';
import { ROOT, readJson } from './helpers/legacy_adapter.mjs';
import { LOCK_SCENARIOS } from './helpers/lock_scenarios.mjs';

const library = readJson('data/pk_pd_library.json');
const DAY_MS = 86400000;
const T0 = Date.UTC(2026, 0, 14, 22, 0, 0);

const memoryStore = () => {
    let value = null;
    return { getItem: () => value, setItem: (_k, v) => { value = v; }, removeItem: () => { value = null; } };
};
const fresh = () => { setStorage(memoryStore()); };

test.beforeEach(fresh);
test.after(() => setStorage(null));

// --------------------------------------------------------------------------------- recording

test('records an incident and reads it back', () => {
    recordIncident({ severity: SEVERITY.SUSPECT, code: CODE.SIM_NON_FINITE, message: 'bad value', context: { series: 'funcBlock' } });
    const [i] = getIncidents();
    assert.equal(i.code, CODE.SIM_NON_FINITE);
    assert.equal(i.severity, 'suspect');
    assert.equal(i.count, 1);
    assert.deepEqual(i.context, { series: 'funcBlock' });
    assert.ok(Date.parse(i.firstSeen) && Date.parse(i.lastSeen));
});

test('repeats are counted, not stored again', () => {
    for (let n = 0; n < 5; n++) recordIncident({ code: 'A', message: 'same', context: { series: 's' } });
    recordIncident({ code: 'A', message: 'different', context: { series: 's' } });
    const incidents = getIncidents();
    assert.equal(incidents.length, 2);
    assert.equal(incidents.find(i => i.message === 'same').count, 5);
});

test('the log is bounded: the oldest fall off', () => {
    for (let n = 0; n < MAX_INCIDENTS + 15; n++) recordIncident({ code: `C${n}`, message: `m${n}` });
    const incidents = getIncidents();
    assert.equal(incidents.length, MAX_INCIDENTS);
    assert.equal(incidents[incidents.length - 1].code, `C${MAX_INCIDENTS + 14}`);
    assert.ok(!incidents.some(i => i.code === 'C0'), 'oldest should have been discarded');
});

test('recording never throws, whatever the storage does', () => {
    setStorage({
        getItem: () => { throw new Error('storage read exploded'); },
        setItem: () => { throw new Error('storage write exploded'); },
        removeItem: () => { throw new Error('storage clear exploded'); }
    });
    assert.doesNotThrow(() => recordIncident({ code: 'X', message: 'y' }));
    assert.doesNotThrow(() => getIncidents());
    assert.doesNotThrow(() => clearIncidents());
    assert.deepEqual(getIncidents(), []);
});

test('corrupt stored data is treated as an empty log, not a crash', () => {
    const store = memoryStore();
    store.setItem('k', 'not json at all');
    setStorage(store);
    assert.deepEqual(getIncidents(), []);
    assert.doesNotThrow(() => recordIncident({ code: 'X', message: 'y' }));
});

test('a listener that throws does not stop recording', async () => {
    const { onIncident } = await import('../engine/incident_log.mjs');
    const seen = [];
    const offBad = onIncident(() => { throw new Error('a careless listener'); });
    const offGood = onIncident(incidents => seen.push(incidents.length));
    assert.doesNotThrow(() => recordIncident({ code: 'X', message: 'y' }));
    assert.equal(getIncidents().length, 1, 'the incident was still stored');
    assert.deepEqual(seen, [1], 'the well-behaved listener still ran');
    offBad();
    offGood();
});

test('clearIncidents empties the log', () => {
    recordIncident({ code: 'X', message: 'y' });
    clearIncidents();
    assert.deepEqual(getIncidents(), []);
});

// --------------------------------------------------------------------------------- privacy

test('context strings are capped, so a long value cannot be smuggled in whole', () => {
    const out = sanitiseContext({ note: 'z'.repeat(5000) });
    assert.ok(out.note.length < 260, `was ${out.note.length}`);
    assert.ok(out.note.endsWith(']'), 'should say how much was dropped');
    assert.ok(!out.note.includes('z'.repeat(1000)));
});

test('context is flattened and bounded: no nested objects, no unbounded arrays', () => {
    const out = sanitiseContext({
        n: 1, t: true, nil: null, nan: NaN, inf: Infinity,
        arr: Array.from({ length: 50 }, (_, i) => i),
        deep: { a: 1, b: { c: 2 } },
        fn: () => {}
    });
    assert.equal(out.n, 1);
    assert.equal(out.t, true);
    assert.equal(out.nil, null);
    assert.equal(out.nan, 'NaN');
    assert.equal(out.inf, 'Infinity');
    assert.ok(out.arr.length <= 13 && String(out.arr[out.arr.length - 1]).includes('more'));
    assert.equal(out.deep.a, 1);
    assert.equal(out.deep.b, undefined, 'second-level objects are dropped');
    assert.equal(typeof out.fn, 'string');
    assert.doesNotThrow(() => JSON.stringify(out));
});

test('the handover scribe never passes typed text to the log', () => {
    // The mental state examination module holds clinical free text. It may report THAT a save or a
    // copy failed and how big the data was, never what the data said.
    const src = fs.readFileSync(path.join(ROOT, 'modules', 'mse', 'mse_ui.mjs'), 'utf8');
    const calls = [...src.matchAll(/recordIncident\(\{[\s\S]*?\}\);/g)].map(m => m[0]);
    assert.ok(calls.length >= 2, 'expected the scribe to report its failures');
    const ALLOWED_CONTEXT_KEYS = ['key', 'bytes', 'target', 'characters'];
    for (const call of calls) {
        const ctx = call.match(/context:\s*\{([^}]*)\}/);
        if (!ctx) continue;
        for (const key of [...ctx[1].matchAll(/(\w+)\s*:/g)].map(m => m[1])) {
            assert.ok(ALLOWED_CONTEXT_KEYS.includes(key), `mse_ui.mjs records context key "${key}", which is not on the allowed list ${ALLOWED_CONTEXT_KEYS.join(', ')}`);
        }
        // The length of the text is fine; the text itself is not.
        assert.ok(!/\.value\b/.test(ctx[1]) && !/textContent(?!\.length)/.test(ctx[1]), `mse_ui.mjs passes field content: ${call.slice(0, 120)}`);
    }
});

// --------------------------------------------------------------------------------- invariants

test('checkSeries catches values that are not finite numbers', () => {
    assert.equal(checkSeries('ok', [1, 2, 3]).length, 0);
    assert.equal(getIncidents().length, 0);

    const problems = checkSeries('conc', [1, NaN, 3]);
    assert.equal(problems[0].rule, 'finite');
    assert.equal(problems[0].index, 1);
    assert.equal(getIncidents()[0].severity, 'suspect');
});

test('checkSeries catches values outside the allowed range', () => {
    const problems = checkSeries('occ', [10, 50, 120], { min: 0, max: 100 });
    assert.equal(problems.length, 1);
    assert.equal(problems[0].index, 2);
    assert.equal(getIncidents()[0].code, CODE.SIM_OUT_OF_RANGE);
});

test('checkSeries only reports the first offender of each kind', () => {
    checkSeries('occ', [NaN, NaN, NaN, 999, 999], { min: 0, max: 100 });
    assert.equal(getIncidents().length, 2, 'one for non-finite, one for out of range');
});

test('checkSeries respects nulls where they are legitimate', () => {
    assert.equal(checkSeries('rodoc', [null, null, 1.2], { allowNull: true }).length, 0);
    assert.equal(checkSeries('occ', [null, 1.2], { allowNull: false }).length, 1);
});

test('checkSimulation catches a misaligned series, a bad number, and impossible blockade', () => {
    const base = {
        hours: [0, 1, 2], timestampsMs: [1, 2, 3],
        totalOcc: [10, 20, 30], funcBlock: [5, 10, 15],
        funcBlockP05: [4, 9, 14], funcBlockP95: [6, 11, 16],
        rodocPerMonth: [null, null, 1], rodocPerWeek: [null, null, 0.2],
        moietyConc: { haloperidol: [1, 2, 3] }
    };
    assert.deepEqual(checkSimulation(base), []);
    assert.equal(getIncidents().length, 0);

    fresh();
    checkSimulation({ ...base, funcBlock: [5, 10, 999] });
    assert.ok(getIncidents().some(i => i.code === CODE.SIM_OUT_OF_RANGE));

    fresh();
    checkSimulation({ ...base, totalOcc: [10, 20, 30], funcBlock: [50, 10, 15] });
    assert.ok(getIncidents().some(i => /exceeded total occupancy/.test(i.message)));

    fresh();
    checkSimulation({ ...base, rodocPerWeek: [1] });
    assert.ok(getIncidents().some(i => i.code === CODE.SIM_SERIES_MISALIGNED));

    fresh();
    checkSimulation({ ...base, moietyConc: { haloperidol: [1, -2, 3] } });
    assert.ok(getIncidents().some(i => i.context.series === 'moietyConc.haloperidol'));
});

// --------------------------------------------------------------------------------- engine integration

test('a dose with an unknown formulation is reported, not silently dropped', () => {
    const sim = runFullSimulation([
        { formulationKey: 'pp1m', doseMg: 156, timestampMs: T0 },
        { formulationKey: 'not_a_real_drug', doseMg: 100, timestampMs: T0 + DAY_MS }
    ], library, {}, 4);

    const incident = getIncidents().find(i => i.code === CODE.SIM_UNKNOWN_FORMULATION);
    assert.ok(incident, 'the drop should have been recorded');
    assert.equal(incident.context.formulationKey, 'not_a_real_drug');
    assert.match(incident.message, /missing from the chart/);
    assert.deepEqual(sim.stats.activeMoieties, ['paliperidone_moiety'], 'the simulation still runs on what it understood');
});

test('a dose with a non-positive amount is reported', () => {
    runFullSimulation([
        { formulationKey: 'pp1m', doseMg: 156, timestampMs: T0 },
        { formulationKey: 'pp1m', doseMg: 0, timestampMs: T0 + DAY_MS }
    ], library, {}, 4);
    assert.ok(getIncidents().some(i => i.code === CODE.SIM_UNKNOWN_FORMULATION && /positive number/.test(i.message)));
});

test('a regimen of entirely unusable doses returns an empty result instead of throwing', () => {
    let sim;
    assert.doesNotThrow(() => {
        sim = runFullSimulation([{ formulationKey: 'nope', doseMg: 10, timestampMs: T0 }], library, {}, 4);
    });
    assert.deepEqual(sim.hours, []);
    assert.equal(sim.stats.peakFuncBlock, 0);
    assert.ok(getIncidents().some(i => i.code === CODE.SIM_ALL_DOSES_DROPPED));
});

test('the built-in presets run clean: no incidents from any shipped scenario', () => {
    for (const scenario of LOCK_SCENARIOS) {
        fresh();
        runFullSimulation(scenario.doses, library, scenario.cov, scenario.weeks);
        assert.deepEqual(
            getIncidents().map(i => `${i.code}: ${i.message}`), [],
            `preset "${scenario.id}" produced incidents`
        );
    }
});

// --------------------------------------------------------------------------------- the report

const APP_STATE = {
    weeks: 12,
    cov: { egfr: 100, childPughIdx: 0, cyp2d6Mult: 1, cypDdiMult: 1, age65: false, male: false, smoker: false, zucloWithFood: false },
    doses: [
        { formulationKey: 'zuclo_acetate', doseMg: 100, timestampMs: T0 },
        { formulationKey: 'zuclo_decanoate', doseMg: 200, timestampMs: T0 + 2 * DAY_MS }
    ]
};

test('the reproduction scenario is expressed as offsets from the first dose, so it replays anywhere', () => {
    const scenario = buildReproScenario(APP_STATE);
    assert.equal(scenario.weeks, 12);
    assert.deepEqual(scenario.doses.map(d => d.hoursFromFirst), [0, 48]);
    assert.equal(buildReproScenario({ doses: [] }), null);
});

test('the report tells the agent what to do, lists the incidents, and carries a repro scenario', () => {
    recordIncident({ severity: SEVERITY.SUSPECT, code: CODE.SIM_NON_FINITE, message: 'funcBlock went non-finite' });
    recordIncident({ severity: SEVERITY.DEGRADED, code: CODE.OFFLINE_CACHE_FAILED, message: 'no offline cache' });
    const { markdown, incidents } = buildReport({ appState: APP_STATE });

    assert.match(markdown, /## What to do with this/);
    assert.match(markdown, /reproduce the problem with a test, before changing any code/);
    assert.match(markdown, /docs\/MODEL_CHANGELOG\.md/, 'should point at the rule for changing numbers');
    assert.match(markdown, /funcBlock went non-finite/);
    assert.match(markdown, /zuclo_decanoate/);
    assert.match(markdown, /LOCK_T0_MS \+ 48 \* HOUR_MS/);
    assert.match(markdown, /## Privacy/);
    assert.equal(incidents[0].severity, 'suspect', 'worst first');
});

test('a report with nothing wrong still says so cleanly', () => {
    const { markdown } = buildReport({ appState: null });
    assert.match(markdown, /None recorded\./);
    assert.match(markdown, /nothing to replay/);
});

test('the issue link stays inside what a browser and GitHub will accept', () => {
    for (let n = 0; n < MAX_INCIDENTS; n++) {
        recordIncident({ code: `CODE_${n}`, message: `a fairly wordy failure message number ${n} `.repeat(4) });
    }
    const report = buildReport({ appState: APP_STATE });
    assert.ok(report.markdown.length > 6000, 'this report should be long enough to need trimming');
    const url = buildIssueUrl(report);
    assert.ok(url.length <= 8000, `issue URL was ${url.length} characters`);
    assert.ok(url.length > 6000, 'and it should use most of the budget rather than trimming to nothing');
    assert.match(url, /^https:\/\/github\.com\/Themoojuice\/Psychotropic_plasma_plotter_and_risk_assessor\/issues\/new\?/);
    assert.match(decodeURIComponent(url), /report truncated to fit a link/);
});

test('the issue title names the worst incident', () => {
    recordIncident({ severity: SEVERITY.DEGRADED, code: 'MINOR', message: 'minor thing' });
    recordIncident({ severity: SEVERITY.ERROR, code: 'BAD', message: 'the bad thing' });
    const url = buildIssueUrl(buildReport({ appState: null }));
    assert.match(decodeURIComponent(url), /title=\[error\] BAD: the bad thing/);
});

// --------------------------------------------------------------------------------- global handlers

test('global handlers capture uncaught errors and unhandled rejections', () => {
    const handlers = {};
    const fakeWindow = {
        addEventListener: (type, fn) => { handlers[type] = fn; },
        removeEventListener: type => { delete handlers[type]; }
    };
    const uninstall = installGlobalHandlers(fakeWindow);

    handlers.error({ message: 'boom', filename: 'modules/plotter/plotter_ui.mjs', lineno: 42, colno: 7, error: new Error('boom') });
    handlers.unhandledrejection({ reason: new Error('promise went bad') });

    const codes = getIncidents().map(i => i.code);
    assert.ok(codes.includes(CODE.UNCAUGHT_ERROR) && codes.includes(CODE.UNHANDLED_REJECTION));
    const uncaught = getIncidents().find(i => i.code === CODE.UNCAUGHT_ERROR);
    assert.equal(uncaught.context.line, 42);
    assert.ok(uncaught.stack, 'a stack is worth keeping');

    uninstall();
    assert.equal(handlers.error, undefined);
});

test('installing twice does not double-record', () => {
    const handlers = [];
    const fakeWindow = { addEventListener: (t, fn) => handlers.push([t, fn]), removeEventListener: () => {} };
    installGlobalHandlers(fakeWindow);
    installGlobalHandlers(fakeWindow);
    assert.equal(handlers.length, 2, 'error + unhandledrejection, once each');
});
