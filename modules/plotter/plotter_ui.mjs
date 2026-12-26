// Flagship Module 1: Antipsychotic Plasma, Competitive D2 Occupancy & RODOC Switch/Taper Workbench
// Scope: Transparent educational/pharmacometric visualiser. Zero diagnostic or prescriptive alerts.

import { runFullSimulation } from '../../engine/d2_occupancy.mjs';
import { computeAdjustedKe, trailingCumulativeDose } from '../../engine/pk_solver.mjs';
import { TimeSeriesCanvas } from '../../engine/chart_canvas.mjs';
import { getOralFormulations, buildHyperbolicTaper } from '../../engine/taper_builder.mjs';
import { recordIncident, SEVERITY, CODE } from '../../engine/incident_log.mjs';
import {
    doseEntryMode, esterFactor, toEngineMg, toEnteredMg,
    entryUnitName, labelledStrengthsMg, highestLabelledStrengthMg
} from '../../engine/dose_units.mjs';

export function mountPlotter(container, library) {
    const state = {
        doses: [],
        weeks: 12,
        logScale: false,
        showIIV: true,
        showTdmBands: true,
        rodocAutoScale: false,
        cov: {
            egfr: 100,
            childPughIdx: 0,
            cyp2d6Mult: 1.0,
            cypDdiMult: 1.0,
            age65: false,
            male: false,
            smoker: false,
            zucloWithFood: false
        }
    };

    container.innerHTML = `
    <div class="grid-main">
        <!-- CHARTS COLUMN (First on mobile) -->
        <div class="col-charts">
            <div class="card">
                <div class="toolbar">
                    <div class="btn-group" id="zoom-bar">
                        <span class="lbl-muted">Horizon:</span>
                        <button class="btn-chip" data-w="2">2w</button>
                        <button class="btn-chip" data-w="4">4w</button>
                        <button class="btn-chip active" data-w="12">12w</button>
                        <button class="btn-chip" data-w="26">26w</button>
                        <button class="btn-chip" data-w="52">52w</button>
                    </div>
                    <div class="btn-group">
                        <label class="chk-inline"><input type="checkbox" id="opt-iiv" checked> 5th–95th IIV Band</label>
                        <label class="chk-inline"><input type="checkbox" id="opt-tdm" checked> AGNP Ref Band</label>
                        <label class="chk-inline"><input type="checkbox" id="opt-log"> Log Plasma</label>
                    </div>
                </div>

                <!-- Synchronized Crosshair Readout Strip -->
                <div id="hover-readout" class="readout-strip">
                    Hover or drag across any chart to inspect synchronized Plasma, Striatal D2, IIV Spread, and RODOC values.
                </div>

                <div class="chart-panel">
                    <div class="panel-hdr">
                        <h3>1. Striatal D₂ Receptor Occupancy &amp; Population IIV Envelope (%)</h3>
                        <span class="panel-sub">Solid: Antagonist-equivalent functional blockade · Dashed: Total occupancy (diverges with Aripiprazole)</span>
                    </div>
                    <div class="canvas-wrap h-md"><canvas id="cv-d2"></canvas></div>
                    <!-- How good the evidence is behind each potency value that feeds this chart (docs/MODEL_AUDIT.md M9) -->
                    <div id="potency-evidence" class="evidence-strip" hidden></div>
                </div>

                <div class="chart-panel">
                    <div class="panel-hdr">
                        <h3>2. Plasma Concentration by Active Moiety (ng/mL = µg/L)</h3>
                        <span class="panel-sub" id="tdm-sub">AGNP 2026 / literature therapeutic reference bands</span>
                    </div>
                    <div class="canvas-wrap h-md"><canvas id="cv-pk"></canvas></div>
                </div>

                <div class="chart-panel">
                    <div class="panel-hdr">
                        <h3>3. RODOC — Rate of Functional D₂ Change (pp / 30 days, trailing 7-day slope)</h3>
                        <label class="chk-inline"><input type="checkbox" id="opt-rodoc-auto"> Auto-scale</label>
                        <span class="panel-sub" id="rodoc-sub" style="flex-basis:100%">Clamped ±25 pp/mo · Hyperbolic taper rails: −2.5 (very slow), −5.0 (gradual), −10.0 pp/mo (PMC12451532)</span>
                    </div>
                    <div class="canvas-wrap h-sm"><canvas id="cv-rodoc"></canvas></div>
                </div>

                <!-- Summary Metrics -->
                <div class="stats-grid">
                    <div class="stat-box"><div class="stat-k">Peak Functional D₂</div><div class="stat-v" id="st-func">—</div></div>
                    <div class="stat-box"><div class="stat-k">Peak Total D₂</div><div class="stat-v" id="st-tot">—</div></div>
                    <div class="stat-box"><div class="stat-k">Steepest Drop (RODOC)</div><div class="stat-v" id="st-rodoc">—</div></div>
                    <div class="stat-box"><div class="stat-k">Max 14d Acuphase</div><div class="stat-v" id="st-ace14">0 mg</div></div>
                </div>
            </div>

            <!-- Transparent Equation & Parameter Inspector -->
            <details class="card" id="eq-inspector">
                <summary class="summary-hdr">Inspect Pharmacometric Equations, Active Constants &amp; Primary Citations</summary>
                <div id="eq-body" class="eq-body"></div>
            </details>
        </div>

        <!-- CONTROLS COLUMN -->
        <div class="col-controls">
            <div class="card">
                <h2 class="sec-hdr">Illustrative Clinical Scenarios</h2>
                <div class="preset-stack">
                    <button class="btn-preset" id="pre-zuclo-bridge">Zuclo Acuphase 100 mg → Decanoate 200 mg Q2W</button>
                    <button class="btn-preset" id="pre-pp1m-switch">Paliperidone 1-monthly loading 150 / 100 / 75 mg → 3-monthly 263 mg</button>
                    <button class="btn-preset" id="pre-late-depot">Late depot: paliperidone 1-monthly 100 mg every 28 days (last dose 42 days ago)</button>
                    <button class="btn-preset" id="pre-arip-cross">Cross-Switch: Olanzapine 15 mg → Aripiprazole 15 mg</button>
                    <button class="btn-preset" id="pre-hyperbolic">Hyperbolic Taper: Haloperidol 4 → 2 → 1 → 0.5 mg</button>
                    <button class="btn-preset" id="pre-acute-poly">Several agents at once: paliperidone 1-monthly 100 mg + intramuscular droperidol + immediate-release quetiapine</button>
                </div>
            </div>

            <details class="card" id="taper-card">
                <summary class="summary-hdr">Hyperbolic Taper Visualiser</summary>
                <div class="taper-body">
                    <div class="taper-scope">
                        <strong>Educational Hyperbolic Occupancy Curve Visualiser (not a clinical prescribing schedule)</strong> — plots equal theoretical decrements in population striatal D₂ functional blockade using active PK covariates (PMC11401015 / PMC12451532).
                    </div>
                    <div class="form-stack">
                        <div>
                            <label class="field-lbl" for="taper-form">Oral Agent (PO)</label>
                            <select id="taper-form" class="input"></select>
                        </div>
                        <div class="row-2">
                            <div>
                                <label class="field-lbl" for="taper-dose">Starting Dose (mg/d)</label>
                                <input type="number" id="taper-dose" class="input" value="4" step="any" min="0.1">
                            </div>
                            <div>
                                <label class="field-lbl" for="taper-delta">Func D₂ Step (pp)</label>
                                <select id="taper-delta" class="input">
                                    <option value="2.5">2.5 pp</option>
                                    <option value="5.0" selected>5.0 pp</option>
                                    <option value="10.0">10.0 pp</option>
                                </select>
                            </div>
                        </div>
                        <div class="row-2">
                            <div>
                                <label class="field-lbl" for="taper-days">Step Window</label>
                                <select id="taper-days" class="input">
                                    <option value="14">14 days</option>
                                    <option value="28" selected>28 days</option>
                                </select>
                            </div>
                            <div>
                                <label class="field-lbl" for="taper-inc">Rounding Increment</label>
                                <select id="taper-inc" class="input">
                                    <option value="0.25">0.25 mg</option>
                                    <option value="0.5" selected>0.5 mg</option>
                                    <option value="1">1 mg</option>
                                    <option value="2.5">2.5 mg</option>
                                    <option value="5">5 mg</option>
                                </select>
                            </div>
                        </div>
                    </div>
                    <div id="taper-meta" class="taper-meta"></div>
                    <div class="table-wrap taper-table-wrap">
                        <table class="ref-table taper-table">
                            <thead>
                                <tr>
                                    <th>Step</th>
                                    <th>Window</th>
                                    <th>Daily mg</th>
                                    <th>Est. Func D₂ %</th>
                                    <th>Step Delta</th>
                                </tr>
                            </thead>
                            <tbody id="taper-tbody"></tbody>
                        </table>
                    </div>
                    <button id="btn-load-taper" class="btn-primary">Load Taper into Charts</button>
                    <div id="taper-status" class="hint"></div>
                </div>
            </details>

            <div class="card">
                <h2 class="sec-hdr">Add Medication Doses</h2>
                <div class="form-stack">
                    <div>
                        <label class="field-lbl" for="sel-form">Agent &amp; Formulation</label>
                        <select id="sel-form" class="input"></select>
                        <div id="form-note" class="hint"></div>
                    </div>
                    <div class="row-2">
                        <div>
                            <label class="field-lbl" for="inp-dose"><span id="dose-lbl">Dose (mg)</span></label>
                            <input type="number" id="inp-dose" class="input" value="100" step="any" min="0.1" list="dose-strengths">
                            <datalist id="dose-strengths"></datalist>
                            <div id="dose-conv" class="hint"></div>
                        </div>
                        <div>
                            <label class="field-lbl" for="inp-date">Start Date</label>
                            <input type="date" id="inp-date" class="input">
                        </div>
                    </div>
                    <div class="quick-date-row" id="date-chips" aria-label="Quick-fill start date">
                        <span class="lbl-muted">Quick Date:</span>
                        <button type="button" class="btn-chip active" data-offset="0">Today</button>
                        <button type="button" class="btn-chip" data-offset="1">-1d</button>
                        <button type="button" class="btn-chip" data-offset="7">-7d</button>
                        <button type="button" class="btn-chip" data-offset="14">-14d</button>
                        <button type="button" class="btn-chip" data-offset="28">-28d</button>
                    </div>
                    <div class="row-3">
                        <div>
                            <label class="field-lbl" for="inp-time">Time</label>
                            <input type="time" id="inp-time" class="input" value="08:00">
                        </div>
                        <div>
                            <label class="field-lbl" for="inp-count">Count</label>
                            <input type="number" id="inp-count" class="input" value="1" min="1" max="90">
                        </div>
                        <div>
                            <label class="field-lbl" for="inp-int">Every (days)</label>
                            <input type="number" id="inp-int" class="input" value="14" min="0.25" step="any">
                        </div>
                    </div>
                    <div class="btn-action-row">
                        <button id="btn-add" class="btn-primary">+ Add to Regimen</button>
                        <button id="btn-preload-ss" class="btn-secondary" type="button">Pre-load steady state (6 prior intervals)</button>
                    </div>
                </div>
            </div>

            <div class="card">
                <h2 class="sec-hdr">Population PK Covariates</h2>
                <div class="form-stack">
                    <div class="row-2">
                        <div>
                            <label class="field-lbl" for="cov-egfr">eGFR (mL/min)</label>
                            <input type="number" id="cov-egfr" class="input" value="100" min="10" max="150">
                        </div>
                        <div>
                            <label class="field-lbl" for="cov-cp">Hepatic (Child-Pugh)</label>
                            <select id="cov-cp" class="input">
                                <option value="0">Normal</option>
                                <option value="1">Class A (Mild)</option>
                                <option value="2">Class B (Mod)</option>
                                <option value="3">Class C (Severe)</option>
                            </select>
                        </div>
                    </div>
                    <div class="row-2">
                        <div>
                            <label class="field-lbl" for="cov-2d6">CYP2D6 Phenotype</label>
                            <select id="cov-2d6" class="input">
                                <option value="1.0">Normal (NM 1.0×)</option>
                                <option value="0.77">Intermediate (0.77×)</option>
                                <option value="0.67">Poor (PM 0.67×)</option>
                            </select>
                        </div>
                        <div>
                            <label class="field-lbl" for="cov-ddi">CYP DDI Scaling</label>
                            <select id="cov-ddi" class="input">
                                <option value="1.0">None (1.0×)</option>
                                <option value="0.52">Strong 2D6 Inhib (0.52×)</option>
                                <option value="3.0">Strong 3A4 Inducer (3.0×)</option>
                            </select>
                        </div>
                    </div>
                    <div class="chk-grid">
                        <label class="chk-inline"><input type="checkbox" id="cov-age65"> Age ≥65 (CYP2D6 0.77×)</label>
                        <label class="chk-inline"><input type="checkbox" id="cov-male"> Male (Olanz +4 L/h)</label>
                        <label class="chk-inline"><input type="checkbox" id="cov-smoke"> Smoker (Olanz +4.5 L/h)</label>
                        <label class="chk-inline"><input type="checkbox" id="cov-food"> Zuclo PO w/ food (+25% F)</label>
                    </div>
                </div>
            </div>

            <div class="card">
                <div class="hdr-between">
                    <h2 class="sec-hdr" style="margin:0;border:0;padding:0">Regimen Ledger</h2>
                    <button id="btn-clear" class="btn-link-danger">Clear All</button>
                </div>
                <div id="ledger" class="ledger-list"></div>
            </div>
        </div>
    </div>`;

    const q = sel => container.querySelector(sel);

    // Populate formulation selector
    const selForm = q('#sel-form');
    for (const [k, f] of Object.entries(library.formulations)) {
        const opt = document.createElement('option');
        opt.value = k;
        opt.textContent = f.name;
        selForm.appendChild(opt);
    }
    const formatLocalDate = (d) => {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    };

    const dateForOffset = (daysAgo) => {
        const d = new Date();
        d.setHours(12, 0, 0, 0);
        d.setDate(d.getDate() - daysAgo);
        return formatLocalDate(d);
    };

    const syncDateChips = () => {
        const val = q('#inp-date').value;
        q('#date-chips').querySelectorAll('.btn-chip').forEach(b => {
            const off = parseInt(b.dataset.offset, 10);
            b.classList.toggle('active', dateForOffset(off) === val);
        });
    };

    selForm.value = 'zuclo_acetate';
    q('#inp-date').value = dateForOffset(0);
    syncDateChips();

    // Dose entry units (WP-04). The field asks for the dose as the chart writes it; the engine is
    // always given its own units. engine/dose_units.mjs does the conversion, the library holds the
    // factor, and nothing here knows the name of any drug.

    /** One number for a person to read: at most one decimal, no trailing zero. */
    const fmtMg = mg => {
        if (!Number.isFinite(mg)) return '\u2014';
        const r = Math.round(mg * 10) / 10;
        return Number.isInteger(r) ? String(r) : r.toFixed(1);
    };

    /** A prefilled default should be a strength that can actually be ordered. */
    const roundForEntry = (form, mg) => {
        if (!Number.isFinite(mg)) return mg;
        const near = labelledStrengthsMg(form).find(s => Math.abs(s - mg) <= 1);
        return near !== undefined ? near : Math.round(mg * 10) / 10;
    };

    const syncDoseUnits = () => {
        const f = library.formulations[selForm.value];
        const asBase = doseEntryMode(f) === 'base';
        const unit = entryUnitName(f);
        // "paliperidone" + "palmitate" reads as the full ester name where there is room for it.
        const esterShort = f.ester_unit_name || 'ester';
        const esterName = asBase ? `${unit} ${esterShort}` : esterShort;
        q('#dose-lbl').textContent = asBase ? `Dose (mg ${unit})` : 'Dose (mg)';
        // labelledStrengthsMg returns finite numbers only, so these cannot carry markup.
        q('#dose-strengths').innerHTML = labelledStrengthsMg(f)
            .map(s => `<option value="${s}"></option>`).join('');

        const conv = q('#dose-conv');
        const typed = parseFloat(q('#inp-dose').value);
        if (!asBase || !Number.isFinite(typed) || typed <= 0) { conv.textContent = ''; return; }
        const top = highestLabelledStrengthMg(f);
        const engineMg = fmtMg(toEngineMg(f, typed));
        conv.textContent = (top !== null && typed > top)
            ? `= ${engineMg} mg ${esterName}. Above the highest Australian strength (${fmtMg(top)} mg) \u2014 this field asks for mg ${unit}, not ${esterShort}.`
            : `= ${engineMg} mg ${esterName} (\u00d7 ${esterFactor(f)}), the figure the model is given.`;
    };

    const syncFormDefaults = () => {
        const f = library.formulations[selForm.value];
        q('#inp-dose').value = roundForEntry(f, toEnteredMg(f, f.default_dose_mg));
        q('#inp-int').value = f.default_interval_days;
        q('#form-note').textContent = f.dose_note || '';
        syncDoseUnits();
    };
    selForm.addEventListener('change', syncFormDefaults);
    q('#inp-dose').addEventListener('input', syncDoseUnits);
    syncFormDefaults();

    // Chart instances with synchronized hover
    const cvD2 = new TimeSeriesCanvas(q('#cv-d2'), { yLabel: 'Striatal D2 (%)', yMin: 0, yMax: 100 });
    const cvPk = new TimeSeriesCanvas(q('#cv-pk'), { yLabel: 'Plasma (ng/mL)', yMin: 0, yMax: null });
    const cvRodoc = new TimeSeriesCanvas(q('#cv-rodoc'), { yLabel: 'RODOC (pp/mo)', yMin: -25, yMax: 25 });

    let lastSim = null;

    const handleSyncHover = (idx) => {
        cvD2.setHoverIndex(idx);
        cvPk.setHoverIndex(idx);
        cvRodoc.setHoverIndex(idx);
        const strip = q('#hover-readout');
        if (idx === null || !lastSim || idx >= lastSim.timestampsMs.length) {
            strip.textContent = 'Hover or drag across any chart to inspect synchronized Plasma, Striatal D2, IIV Spread, and RODOC values.';
            return;
        }
        const ts = lastSim.timestampsMs[idx];
        const dtStr = new Date(ts).toLocaleString('en-AU', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        const fOcc = lastSim.funcBlock[idx];
        const tOcc = lastSim.totalOcc[idx];
        const p05 = lastSim.funcBlockP05[idx];
        const p95 = lastSim.funcBlockP95[idx];
        const rMo = lastSim.rodocPerMonth[idx];
        const rWk = lastSim.rodocPerWeek[idx];
        const ace14 = trailingCumulativeDose(state.doses, 'zuclo_acetate', ts, 14);

        const concParts = lastSim.stats.activeMoieties.map(m => {
            const c = lastSim.moietyConc[m][idx];
            return `${library.moieties[m].label.split(' ')[0]}: ${c.toFixed(1)} ng/mL`;
        }).join(' · ');

        strip.innerHTML = `<strong>${dtStr}</strong> — Func D₂: <strong>${fOcc.toFixed(1)}%</strong> (IIV 5–95%: ${p05.toFixed(0)}–${p95.toFixed(0)}%)`
            + (Math.abs(tOcc - fOcc) > 0.5 ? ` · Total D₂: <strong>${tOcc.toFixed(1)}%</strong>` : '')
            + ` · RODOC: <strong>${rMo !== null ? `${rMo.toFixed(1)} pp/mo (${rWk.toFixed(1)}/wk)` : 'n/a (<7d)'}</strong>`
            + (ace14 > 0 ? ` · 14d Acuphase: <strong>${ace14.toFixed(0)} mg</strong>` : '')
            + `<br><span class="panel-sub">${concParts}</span>`;
    };

    cvD2.onHover = handleSyncHover;
    cvPk.onHover = handleSyncHover;
    cvRodoc.onHover = handleSyncHover;

    const addDose = (formulationKey, doseMg, timestampMs) => {
        state.doses.push({ formulationKey, doseMg, timestampMs });
    };

    const renderLedger = () => {
        state.doses.sort((a, b) => a.timestampMs - b.timestampMs);
        const box = q('#ledger');
        if (!state.doses.length) {
            box.innerHTML = '<div class="hint" style="text-align:center;padding:12px">No doses in regimen.</div>';
            return;
        }
        box.innerHTML = state.doses.map((d, i) => {
            const f = library.formulations[d.formulationKey];
            const dt = new Date(d.timestampMs).toLocaleString('en-AU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
            // Shown as it was charted, with the engine's own units after it, so neither is hidden. (WP-04)
            const asBase = doseEntryMode(f) === 'base';
            const shownMg = fmtMg(toEnteredMg(f, d.doseMg));
            const doseTxt = asBase ? `${shownMg} mg ${entryUnitName(f)}` : `${shownMg} mg`;
            const asEster = asBase
                ? ` <span class="hint">= ${fmtMg(d.doseMg)} mg ${f.ester_unit_name || 'ester'}</span>`
                : '';
            // The dose already names the moiety, so drop that much from the front of the product name:
            // "150 mg paliperidone  Paliperidone Palmitate 1-Month" becomes "150 mg paliperidone  1-Month".
            let shownName = f.name.split('(')[0].trim();
            if (asBase) {
                const prefix = new RegExp(`^${entryUnitName(f)}\\s+${f.ester_unit_name || ''}\\s*`, 'i');
                shownName = shownName.replace(prefix, '').trim() || shownName;
            }
            return `<div class="ledger-item">
                <span class="dot" style="background:${f.color}"></span>
                <div class="ledger-txt"><strong>${doseTxt}</strong> ${shownName}${asEster} <span class="hint">(${dt})</span></div>
                <button class="rm-btn" data-i="${i}" aria-label="Remove dose">&times;</button>
            </div>`;
        }).join('');
    };

    // Library text goes into the page as text, never as markup.
    const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const grades = library.potency_evidence_grades || {};
    const gradeChip = m => {
        const g = grades[m.ec50_grade];
        return g ? `<span class="grade-chip grade-${esc(m.ec50_grade)}">Evidence ${esc(m.ec50_grade)}</span>` : '';
    };

    // One line per molecule on the chart: its potency value, the evidence grade behind it, and what that grade means.
    const renderPotencyEvidence = (sim) => {
        const box = q('#potency-evidence');
        const active = sim.stats.activeMoieties.map(k => library.moieties[k]).filter(Boolean);
        if (!active.length) { box.hidden = true; box.innerHTML = ''; return; }
        box.hidden = false;
        box.innerHTML = '<div class="evidence-hdr">Evidence behind each potency value on this chart</div>' + active.map(m => {
            const g = grades[m.ec50_grade];
            // The grade and what it means stay visible; the study behind it opens on tap, so the strip stays short on a phone.
            return `<details class="evidence-item">
                <summary><span class="dot" style="background:${esc(m.color)}"></span>
                <strong>${esc(m.label)}</strong> · EC50 ${esc(m.ec50_ng_ml)} ng/mL ${gradeChip(m)}
                <span class="evidence-lbl">${g ? esc(g.label) : 'No evidence grade recorded'}</span></summary>
                <div class="evidence-txt">${esc(m.ec50_grade_basis)}</div>
            </details>`;
        }).join('');
    };

    const renderEquationInspector = (sim) => {
        const activeFormKeys = Array.from(new Set(state.doses.map(d => d.formulationKey)));
        const rows = activeFormKeys.map(k => {
            const f = library.formulations[k];
            const m = library.moieties[f.moiety];
            const adj = computeAdjustedKe(f, state.cov);
            return `<tr>
                <td><strong>${f.name}</strong></td>
                <td>${f.model_type}</td>
                <td>F=${f.F}, Vd=${f.Vd_L} L, Ke_adj=${adj.ke.toFixed(4)} h⁻¹ (${adj.clMult.toFixed(2)}×)</td>
                <td>EC50=${m.ec50_ng_ml} ng/mL (${m.mechanism === 'partial_agonist' ? `α=${m.intrinsic_activity}` : 'antagonist'}) · CV=${Math.round((f.iiv_cv_cl || 0.4)*100)}% ${gradeChip(m)}<br><span class="hint">${esc(m.ec50_source)}</span></td>
            </tr>`;
        }).join('') || '<tr><td colspan="4">Add doses to inspect active model parameters.</td></tr>';

        const zucloEc50 = library.moieties.zuclopenthixol.ec50_ng_ml;
        q('#eq-body').innerHTML = `
            <p><strong>1. Bateman PK (1-compartment &amp; dual-phase flip-flop):</strong> <code>C(t) = [F·Ka·D_active / (Vd·(Ka−Ke))] · (e^(−Ke·t) − e^(−Ka·t))</code> with exact L'Hôpital limit as <code>Ka → Ke</code> and event-anchored adaptive time grid.</p>
            <p><strong>2. Competitive D₂ Binding with Partial-Agonist Separation:</strong> Let <code>u_i = C_i / EC50_i</code>. Total occupancy <code>Occ_tot = 100·(Σu_A + u_p)/(1 + Σu_A + u_p)</code>; antagonist-equivalent functional blockade <code>Occ_func = 100·(Σu_A + (1−α_p)·u_p)/(1 + Σu_A + u_p)</code> (Aripiprazole <code>α_p = 0.27</code>).</p>
            <p><strong>3. Population IIV Envelope (5th–95th percentile):</strong> Log-normal clearance spread <code>CL_scale = exp(±1.645 · √ln(1 + CV²))</code> illustrating inter-individual pharmacokinetic variability.</p>
            <p><strong>4. RODOC:</strong> Trailing 7-day slope <code>ΔOcc_func / 7d × (30/7)</code> (pp/30d), compared against hyperbolic taper reference rails (−2.5, −5.0, −10.0 pp/mo; PMC12451532).</p>
            <p><strong>5. Hyperbolic Occupancy Inversion (Educational Taper Visualiser):</strong> Steady-state oral average concentration <code>C_0 = (F·D_0)/(Ke_adj·Vd·24h)</code>. For step target <code>O_k = max(0, O_0 − k·ΔO)</code>: antagonists invert via <code>C_k = EC50·O_k/(100 − O_k)</code>; partial agonists clamp <code>O_k &lt; 100(1−α) − 0.5</code> and invert via <code>u_k = (O_k/100)/((1−α) − O_k/100)</code>, <code>C_k = EC50·u_k</code>, then linearly scale <code>D_k = D_0·(C_k / C_0)</code> rounded to practical increments (PMC11401015 / PMC12451532).</p>
            <p><strong>6. Potency evidence grades:</strong> every EC50 carries a grade. ${Object.entries(grades).map(([k, g]) => `<span class="grade-chip grade-${esc(k)}">${esc(k)}</span> ${esc(g.label)}: ${esc(g.criterion)}`).join(' ')}</p>
            <p class="eq-note"><strong>Zuclopenthixol PET Context (Nyberg 1995 / PMC11401015):</strong> With a high-affinity striatal D₂ constant of <code>EC50 = ${zucloEc50} ng/mL</code>, ~10 ng/mL zuclopenthixol already achieves ~90% striatal D₂ occupancy (<code>10 / (10 + ${zucloEc50}) ≈ 90%</code>). This explains why standard zuclopenthixol decanoate maintenance regimens (typical troughs within the AGNP 4–50 ng/mL range) routinely plot at &gt;85–95% modeled occupancy. See also docs/MODEL_AUDIT.md finding M9 on the evidence behind this value.</p>
            <div class="table-wrap"><table class="ref-table"><thead><tr><th>Formulation</th><th>Model</th><th>Active PK Constants</th><th>PD / IIV</th></tr></thead><tbody>${rows}</tbody></table></div>
            <div class="cite-list">
                ${Object.values(library.references).map(r => `<div>• ${r}</div>`).join('')}
            </div>`;
    };

    const renderAll = () => {
        renderLedger();
        const nowMs = Date.now();
        const sim = runFullSimulation(state.doses, library, state.cov, state.weeks, { nowMs });
        lastSim = sim;

        const ts = sim.timestampsMs;
        const nowVLines = (ts.length >= 2 && nowMs >= ts[0] && nowMs <= ts[ts.length - 1])
            ? [{ timestampMs: nowMs, color: 'var(--chart-now)', labelColor: 'var(--chart-now-label)', dash: [4, 4], label: 'NOW' }]
            : [];

        // 1. D2 Chart
        const d2Series = [
            { label: 'Functional D2 Blockade', values: sim.funcBlock, color: '#22d3ee', width: 2.8 }
        ];
        const hasPartial = sim.stats.activeMoieties.some(m => library.moieties[m].mechanism === 'partial_agonist');
        if (hasPartial) {
            d2Series.push({ label: 'Total D2 Occupancy', values: sim.totalOcc, color: '#a855f7', width: 2.0, dash: [6, 4] });
        }
        cvD2.setData({
            timestampsMs: sim.timestampsMs,
            series: d2Series,
            envelopes: state.showIIV ? [{ upper: sim.funcBlockP95, lower: sim.funcBlockP05, color: 'rgba(34, 211, 238, 0.16)' }] : [],
            bands: [
                { yMin: 65, yMax: 80, color: 'rgba(16, 185, 129, 0.14)', borderColor: 'rgba(16, 185, 129, 0.45)', label: '65–80% Reference Antagonist Window', labelColor: '#10b981' }
            ],
            hLines: [
                { y: 80, color: 'rgba(244, 63, 94, 0.75)', dash: [5, 4], label: '80% Classical EPSE Reference Line' }
            ],
            vLines: nowVLines
        });

        // 2. Plasma PK Chart
        const pkSeries = sim.stats.activeMoieties.map(m => ({
            label: library.moieties[m].label,
            values: sim.moietyConc[m],
            color: library.moieties[m].color,
            width: 2.4
        }));
        const pkBands = [];
        const pkLines = [];
        if (state.showTdmBands && sim.stats.activeMoieties.length === 1) {
            const m = library.moieties[sim.stats.activeMoieties[0]];
            pkBands.push({
                yMin: m.tdm_ref_ng_ml[0],
                yMax: m.tdm_ref_ng_ml[1],
                color: 'rgba(16, 185, 129, 0.12)',
                borderColor: 'rgba(16, 185, 129, 0.45)',
                label: `AGNP Ref (${m.tdm_ref_ng_ml[0]}–${m.tdm_ref_ng_ml[1]} ng/mL)`,
                labelColor: '#10b981'
            });
            const peakC = Math.max(...sim.moietyConc[sim.stats.activeMoieties[0]], 0);
            if (peakC >= m.tdm_alert_ng_ml * 0.75) {
                pkLines.push({ y: m.tdm_alert_ng_ml, color: '#ef4444', dash: [8, 4], label: `AGNP Lab Alert (${m.tdm_alert_ng_ml} ng/mL)` });
            }
            q('#tdm-sub').textContent = m.tdm_note;
        } else {
            q('#tdm-sub').textContent = sim.stats.activeMoieties.length > 1
                ? 'Multi-moiety view active (hover crosshair for per-drug ng/mL; AGNP band displays in single-moiety mode)'
                : 'AGNP 2026 / literature therapeutic reference bands';
        }
        cvPk.setData({
            timestampsMs: sim.timestampsMs,
            series: pkSeries,
            bands: pkBands,
            hLines: pkLines,
            vLines: nowVLines
        }, { logScale: state.logScale, yMin: state.logScale ? 0.5 : 0, yMax: null });

        // 3. RODOC Chart
        const validR = sim.rodocPerMonth.filter(v => v !== null && Number.isFinite(v));
        const rawMinR = validR.length ? Math.min(...validR) : 0;
        const rawMaxR = validR.length ? Math.max(...validR) : 0;
        let rMin = -25;
        let rMax = 25;
        if (state.rodocAutoScale) {
            rMin = validR.length ? Math.min(-15, rawMinR * 1.15) : -15;
            rMax = validR.length ? Math.max(15, rawMaxR * 1.15) : 15;
        }
        const isClipped = !state.rodocAutoScale && validR.length && (rawMaxR > 25 || rawMinR < -25);
        const rodocSub = q('#rodoc-sub');
        if (rodocSub) {
            if (state.rodocAutoScale) {
                rodocSub.textContent = 'Auto-scaled full range · Hyperbolic taper rails: −2.5 (very slow), −5.0 (gradual), −10.0 pp/mo (PMC12451532)';
            } else if (isClipped) {
                const clipParts = [];
                if (rawMaxR > 25) clipParts.push(`+${rawMaxR.toFixed(0)}`);
                if (rawMinR < -25) clipParts.push(`${rawMinR.toFixed(0)}`);
                rodocSub.textContent = `Clamped ±25 pp/mo (out-of-range extrema ${clipParts.join(' / ')} pp/mo — enable Auto-scale for full range) · Rails: −2.5, −5.0, −10.0 pp/mo`;
            } else {
                rodocSub.textContent = 'Clamped ±25 pp/mo · Hyperbolic taper rails: −2.5 (very slow), −5.0 (gradual), −10.0 pp/mo (PMC12451532)';
            }
        }
        cvRodoc.setData({
            timestampsMs: sim.timestampsMs,
            series: [{ label: 'RODOC (pp/30d)', values: sim.rodocPerMonth, color: '#f59e0b', width: 2.3 }],
            hLines: [
                { y: 0, color: 'rgba(148,163,184,0.5)', dash: [], width: 1, label: '' },
                ...library.rodoc_rails_pp_per_month.map(r => ({ y: r.value, color: r.color, dash: [5, 4], label: r.label }))
            ],
            vLines: nowVLines
        }, { yMin: rMin, yMax: rMax });

        // Summary metrics
        q('#st-func').textContent = state.doses.length ? `${sim.stats.peakFuncBlock.toFixed(1)}%` : '—';
        q('#st-tot').textContent = state.doses.length ? `${sim.stats.peakTotalOcc.toFixed(1)}%` : '—';
        q('#st-rodoc').textContent = validR.length ? `${sim.stats.minRodocMonth.toFixed(1)} pp/mo` : '—';
        let maxAce = 0;
        for (const d of state.doses) {
            if (d.formulationKey === 'zuclo_acetate') {
                maxAce = Math.max(maxAce, trailingCumulativeDose(state.doses, 'zuclo_acetate', d.timestampMs, 14));
            }
        }
        q('#st-ace14').textContent = `${maxAce.toFixed(0)} mg`;
        q('#st-ace14').style.color = maxAce > 400 ? '#ef4444' : '';

        renderPotencyEvidence(sim);
        renderEquationInspector(sim);
    };

    // Event bindings
    q('#date-chips').addEventListener('click', e => {
        const btn = e.target.closest('[data-offset]');
        if (!btn) return;
        const offset = parseInt(btn.dataset.offset, 10);
        if (!Number.isFinite(offset)) return;
        q('#inp-date').value = dateForOffset(offset);
        syncDateChips();
    });

    q('#inp-date').addEventListener('change', syncDateChips);

    q('#btn-add').addEventListener('click', () => {
        const key = selForm.value;
        // What was typed is in the chart's units; the regimen is kept in the engine's. (WP-04)
        const dose = toEngineMg(library.formulations[key], parseFloat(q('#inp-dose').value));
        const dateStr = q('#inp-date').value;
        const timeStr = q('#inp-time').value || '08:00';
        const count = Math.max(1, Math.min(90, parseInt(q('#inp-count').value, 10) || 1));
        const intDays = Math.max(0.25, parseFloat(q('#inp-int').value) || 1);
        if (!Number.isFinite(dose) || dose <= 0 || !dateStr) return;
        const baseMs = new Date(`${dateStr}T${timeStr}:00`).getTime();
        if (isNaN(baseMs)) return;
        for (let i = 0; i < count; i++) {
            addDose(key, dose, baseMs + i * intDays * 86400000);
        }
        renderAll();
    });

    q('#btn-preload-ss').addEventListener('click', () => {
        const key = selForm.value;
        const dose = toEngineMg(library.formulations[key], parseFloat(q('#inp-dose').value));
        const dateStr = q('#inp-date').value;
        const timeStr = q('#inp-time').value || '08:00';
        const intDays = Math.max(0.25, parseFloat(q('#inp-int').value) || 1);
        if (!Number.isFinite(dose) || dose <= 0 || !dateStr) return;
        const baseMs = new Date(`${dateStr}T${timeStr}:00`).getTime();
        if (isNaN(baseMs)) return;
        for (let i = 6; i >= 1; i--) {
            addDose(key, dose, baseMs - i * intDays * 86400000);
        }
        renderAll();
    });

    q('#ledger').addEventListener('click', e => {
        const btn = e.target.closest('.rm-btn');
        if (!btn) return;
        state.doses.splice(parseInt(btn.dataset.i, 10), 1);
        renderAll();
    });

    q('#btn-clear').addEventListener('click', () => { state.doses = []; renderAll(); });

    q('#zoom-bar').addEventListener('click', e => {
        const btn = e.target.closest('[data-w]');
        if (!btn) return;
        state.weeks = parseInt(btn.dataset.w, 10);
        q('#zoom-bar').querySelectorAll('.btn-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderAll();
    });

    const setWeeksUI = (w) => {
        state.weeks = w;
        q('#zoom-bar').querySelectorAll('.btn-chip').forEach(b => b.classList.toggle('active', parseInt(b.dataset.w, 10) === w));
    };

    q('#opt-iiv').addEventListener('change', e => { state.showIIV = e.target.checked; renderAll(); });
    q('#opt-tdm').addEventListener('change', e => { state.showTdmBands = e.target.checked; renderAll(); });
    q('#opt-log').addEventListener('change', e => { state.logScale = e.target.checked; renderAll(); });
    q('#opt-rodoc-auto').addEventListener('change', e => { state.rodocAutoScale = e.target.checked; renderAll(); });

    // Hyperbolic Taper Visualiser (PO agents only)
    const taperFormSel = q('#taper-form');
    const taperDoseInp = q('#taper-dose');
    const taperDeltaSel = q('#taper-delta');
    const taperDaysSel = q('#taper-days');
    const taperIncSel = q('#taper-inc');
    const taperMetaEl = q('#taper-meta');
    const taperTbody = q('#taper-tbody');
    const taperStatusEl = q('#taper-status');

    const oralForms = getOralFormulations(library);
    for (const { key, form } of oralForms) {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = form.name;
        taperFormSel.appendChild(opt);
    }
    if (library.formulations.haloperidol_oral) {
        taperFormSel.value = 'haloperidol_oral';
    } else if (oralForms.length) {
        taperFormSel.value = oralForms[0].key;
    }

    const formatMg = (mg) => Number(mg.toFixed(2)).toString();

    const syncTaperDefaults = () => {
        const form = library.formulations[taperFormSel.value];
        if (!form) return;
        const defDose = form.default_dose_mg || 10;
        taperDoseInp.value = defDose;
        if (defDose <= 5) taperIncSel.value = '0.25';
        else if (defDose <= 25) taperIncSel.value = '0.5';
        else taperIncSel.value = '5';
    };

    let lastTaper = null;

    const renderTaperPreview = () => {
        const formulationKey = taperFormSel.value;
        const startDoseMg = parseFloat(taperDoseInp.value);
        const deltaOccPct = parseFloat(taperDeltaSel.value);
        const stepDays = parseInt(taperDaysSel.value, 10);
        const incrementMg = parseFloat(taperIncSel.value);

        if (!formulationKey || !Number.isFinite(startDoseMg) || startDoseMg <= 0) {
            lastTaper = null;
            taperMetaEl.textContent = 'Enter a positive starting daily dose (mg) to preview theoretical occupancy steps.';
            taperTbody.innerHTML = '';
            return;
        }

        const taper = buildHyperbolicTaper({
            formulationKey,
            startDoseMg,
            deltaOccPct,
            stepDays,
            incrementMg,
            library,
            cov: state.cov,
            startMs: t0Today()
        });
        lastTaper = taper;

        const base = taper.baseline;
        const reductionCount = taper.steps.length - 1;
        const partialNote = taper.mechanism === 'partial_agonist'
            ? ` · Total D₂ ${base.estTotalD2.toFixed(1)}%`
            : '';
        const capNote = taper.truncated ? ' · Capped at 24 reduction steps' : '';
        taperMetaEl.innerHTML = `Baseline C<sub>avg,ss</sub>: <strong>${base.estCavg.toFixed(1)} ng/mL</strong> · Func D₂: <strong>${base.estFuncD2.toFixed(1)}%</strong>${partialNote}<br><span class="hint">${reductionCount} reduction step${reductionCount === 1 ? '' : 's'} · ${taper.totalDays} days total (auto-horizon: ${taper.recommendedWeeks}w)${capNote}</span>`;

        taperTbody.innerHTML = taper.steps.map(s => {
            const rowCls = s.step === 0 ? 'taper-row-base' : (s.dailyDoseMg === 0 ? 'taper-row-zero' : '');
            const stepLbl = s.step === 0 ? 'Base' : String(s.step);
            const deltaLbl = s.step === 0 ? 'Baseline' : `${s.deltaD2.toFixed(1)} pp`;
            return `<tr class="${rowCls}">
                <td>${stepLbl}</td>
                <td>d${s.startDay}–${s.endDay}</td>
                <td>${formatMg(s.dailyDoseMg)} mg</td>
                <td>${s.estFuncD2.toFixed(1)}%</td>
                <td>${deltaLbl}</td>
            </tr>`;
        }).join('');
    };

    const t0Today = () => { const d = new Date(); d.setHours(8, 0, 0, 0); return d.getTime(); };

    syncTaperDefaults();
    renderTaperPreview();

    taperFormSel.addEventListener('change', () => {
        syncTaperDefaults();
        taperStatusEl.textContent = '';
        renderTaperPreview();
    });
    taperDoseInp.addEventListener('input', () => { taperStatusEl.textContent = ''; renderTaperPreview(); });
    taperDeltaSel.addEventListener('change', () => { taperStatusEl.textContent = ''; renderTaperPreview(); });
    taperDaysSel.addEventListener('change', () => { taperStatusEl.textContent = ''; renderTaperPreview(); });
    taperIncSel.addEventListener('change', () => { taperStatusEl.textContent = ''; renderTaperPreview(); });

    q('#btn-load-taper').addEventListener('click', () => {
        renderTaperPreview();
        if (!lastTaper || !lastTaper.events.length) return;
        state.doses = lastTaper.events.map(ev => ({ ...ev }));
        setWeeksUI(lastTaper.recommendedWeeks);
        renderAll();
        taperStatusEl.textContent = `Loaded ${lastTaper.events.length} daily events into charts (${lastTaper.recommendedWeeks}w horizon; educational population median + 5th–95th IIV envelope).`;
    });

    const onCovChange = () => { renderAll(); renderTaperPreview(); };
    q('#cov-egfr').addEventListener('input', e => { state.cov.egfr = parseFloat(e.target.value) || 100; onCovChange(); });
    q('#cov-cp').addEventListener('change', e => { state.cov.childPughIdx = parseInt(e.target.value, 10); onCovChange(); });
    q('#cov-2d6').addEventListener('change', e => { state.cov.cyp2d6Mult = parseFloat(e.target.value); onCovChange(); });
    q('#cov-ddi').addEventListener('change', e => { state.cov.cypDdiMult = parseFloat(e.target.value); onCovChange(); });
    q('#cov-age65').addEventListener('change', e => { state.cov.age65 = e.target.checked; onCovChange(); });
    q('#cov-male').addEventListener('change', e => { state.cov.male = e.target.checked; onCovChange(); });
    q('#cov-smoke').addEventListener('change', e => { state.cov.smoker = e.target.checked; onCovChange(); });
    q('#cov-food').addEventListener('change', e => { state.cov.zucloWithFood = e.target.checked; onCovChange(); });

    // Clinical Scenarios

    q('#pre-zuclo-bridge').addEventListener('click', () => {
        state.doses = []; setWeeksUI(12);
        const t0 = t0Today();
        addDose('zuclo_acetate', 100, t0);
        for (let i = 0; i < 5; i++) addDose('zuclo_decanoate', 200, t0 + (2 + i * 14) * 86400000);
        renderAll();
    });

    q('#pre-pp1m-switch').addEventListener('click', () => {
        state.doses = []; setWeeksUI(52);
        const t0 = t0Today();
        addDose('pp1m', 234, t0);
        addDose('pp1m', 156, t0 + 7 * 86400000);
        for (let i = 1; i <= 3; i++) addDose('pp1m', 117, t0 + (7 + i * 28) * 86400000);
        const sw = t0 + (7 + 4 * 28) * 86400000;
        addDose('pp3m', 410, sw);
        addDose('pp3m', 410, sw + 91 * 86400000);
        renderAll();
    });

    q('#pre-late-depot').addEventListener('click', () => {
        state.doses = []; setWeeksUI(12);
        const lastDoseMs = t0Today() - 42 * 86400000;
        for (let i = 4; i >= 0; i--) {
            addDose('pp1m', 156, lastDoseMs - i * 28 * 86400000);
        }
        renderAll();
    });

    q('#pre-arip-cross').addEventListener('click', () => {
        state.doses = []; setWeeksUI(4);
        const t0 = t0Today();
        for (let d = 0; d < 10; d++) addDose('olanzapine_oral', 15, t0 + d * 86400000);
        for (let d = 10; d < 15; d++) addDose('olanzapine_oral', 7.5, t0 + d * 86400000);
        for (let d = 7; d < 28; d++) addDose('aripiprazole_oral', 15, t0 + d * 86400000);
        renderAll();
    });

    q('#pre-hyperbolic').addEventListener('click', () => {
        state.doses = []; setWeeksUI(12);
        const t0 = t0Today();
        const stages = [[0, 21, 4], [21, 42, 2], [42, 63, 1], [63, 84, 0.5]];
        for (const [s, e, mg] of stages) {
            for (let d = s; d < e; d++) addDose('haloperidol_oral', mg, t0 + d * 86400000);
        }
        renderAll();
    });

    q('#pre-acute-poly').addEventListener('click', () => {
        state.doses = []; setWeeksUI(2);
        const t0 = t0Today();
        addDose('pp1m', 156, t0);
        addDose('droperidol_im', 10, t0 + 3 * 86400000);
        addDose('quetiapine_ir', 100, t0 + 3 * 86400000 + 2 * 3600000);
        renderAll();
    });

    window.addEventListener('resize', () => {
        cvD2.render(); cvPk.render(); cvRodoc.render();
    });

    // Boot with flagship scenario
    q('#pre-zuclo-bridge').click();
    return {
        rerender: () => {
            try {
                cvD2.render();
                cvPk.render();
                cvRodoc.render();
            } catch (err) {
                recordIncident({
                    severity: SEVERITY.ERROR, code: CODE.CHART_RENDER_FAILED,
                    message: `Chart rendering failed: ${err.message}`, error: err,
                    context: { doseCount: state.doses.length, weeks: state.weeks }
                });
                throw err;
            }
        },
        // Read by the diagnostics panel so a report can replay the regimen that caused a problem.
        // Structured values only: there is no free text in the plotter and none must be added.
        getState: () => ({
            weeks: state.weeks,
            cov: { ...state.cov },
            doses: state.doses.map(d => ({ formulationKey: d.formulationKey, doseMg: d.doseMg, timestampMs: d.timestampMs }))
        })
    };
}
