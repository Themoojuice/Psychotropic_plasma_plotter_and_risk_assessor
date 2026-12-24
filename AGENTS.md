# AGENTS.md — Shared Engineering & Pharmacometric Contract

Applies to **Google Antigravity**, **Gemini CLI (`@gemini-cli`)**, **Claude**, **ChatGPT/Codex**, and human contributors working in `Themoojuice/Psychotropic_plasma_plotter_and_risk_assessor`.

## 1. Regulatory & Clinical Scope Boundary (Non-Negotiable — Australia TGA)
This repository is an **educational pharmacometric visualiser, documentation scribe, and cited literature lookup**. To remain strictly outside Australia's Therapeutic Goods Administration (TGA) Software as a Medical Device (SaMD) / CDSS net (1 Nov 2026 amendments):
- **NEVER** add patient-identifying fields (names, URNs, DOBs) to the PK/PD Plotter.
- **NEVER** output diagnostic conclusions (e.g., *"NMS suspected"*, *"Secondary psychosis confirmed"*) or prescriptive treatment directives (e.g., *"Cease all D2 antagonists"*, *"Administer benztropine"*).
- **ALWAYS** keep the Equation & Citation Inspector up to date whenever a PK/PD constant or formula changes.
- **ALWAYS** show population uncertainty (5th–95th percentile IIV ribbon) alongside median curves so point estimates are never mistaken for individualised TDM predictions.

## 2. Architecture & Zero-CDN Discipline
- **No external runtime CDNs** (no Tailwind CDN, no Chart.js CDN, no external fonts). All UI styling (`styles/app.css`) and Canvas rendering (`engine/chart_canvas.mjs`) run 100% locally so the PWA works offline on hospital workstations.
- **Single source of truth for constants:** Every drug formulation, $EC_{50}$, IIV CV%, and primary citation lives exclusively in `data/pk_pd_library.json`. Do not hard-code drug constants inside UI modules.
- **Pure math separation:** Keep `engine/pk_solver.mjs` and `engine/d2_occupancy.mjs` 100% DOM-free.

## 3. Mandatory Mathematical Invariants
1. **Event-anchored adaptive time grid:** Never replace `buildAdaptiveGrid()` with a uniform fixed-step grid over multi-month horizons (which undersamples oral/IM acute peaks).
2. **L'Hôpital singularity guard:** Always preserve the `|Ka - Ke| < 1e-9` analytic limit in `batemanConc()`.
3. **Partial-agonist separation:** Never feed partial agonists (aripiprazole, brexpiprazole, cariprazine) into a pure-antagonist Michaelis–Menten sum without separating Total Receptor Occupancy from Antagonist-Equivalent Functional Blockade (`1 - intrinsic_activity`).
4. **Zuclopenthixol PET $EC_{50}$:** Use `1.158 ng/mL` (`2.887 nmol/L`, MW `400.965`, Nyberg 1995 / PMC11401015 / PMC12451532) unless superseded by a newer direct human PET meta-analysis with DOI cited in `data/pk_pd_library.json`.

## 4. Verification Gate (Run Before Every Commit / PR)
```bash
node --test                        # runs the real engine: unit, legacy-parity, regression-lock, anchor and integrity tests
python3 tests/verify_anchors.py    # older script, kept until docs/ROADMAP.md WP-06
```
Both must be green. `node --test` needs Node 20+ and no install. What each test file protects, and what to do when one fails, is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) ("The safety nets").
Every PR adding a drug formulation, modifying an equation, or touching `data/` MUST keep `tests/verify_anchors.py` green and add an anchor for any newly added drug to `tests/anchors/validation_anchors.json`.

## 5. Numbers Never Change Silently
1. **Any change to a constant in `data/pk_pd_library.json` or an equation in `engine/` trips `tests/regression_lock.test.mjs`.** That is its job. To proceed: write an entry in `docs/MODEL_CHANGELOG.md` (what, why, the source you actually opened, what moves on screen), then run `node tools/update_regression_lock.mjs --changelog MC-000N`, then `npm run anchors:report`. Commit all of it together. Never edit `tests/golden/**` by hand.
2. **Never widen an anchor window to get a pass.** Windows in `tests/anchors/validation_anchors.json` come from the source. If the model misses, fix the model or record the miss as `known_discrepancy` with a finding in `docs/MODEL_AUDIT.md`. A window drawn around the model's own output tests nothing.
3. **Say where every pharmacological figure came from.** In docs, commit messages, anchors and the library, mark a figure as *computed* (a test here reproduces it), *retrieved* (you read it in the cited source — give the date), or *recalled* (from memory or model knowledge — unverified). Do not present a recalled figure as sourced, and do not invent an author list: copy it from the paper.
4. **`legacy/` is frozen.** Never edit it. Never copy its risk-alert code into the live app (section 1). `docs/LEGACY_MAP.md` records what was kept, changed, retired or dropped, and why.

## 6. Incident Reports From Real Use
The app records its own failures (`engine/incident_log.mjs`) and the person using it can export a diagnostic report or open a prefilled issue. When one arrives:
1. **Reproduce it as a failing test before changing anything.** The report carries a scenario in the shape `tests/helpers/lock_scenarios.mjs` uses. If you cannot reproduce it, ask — do not guess at a fix.
2. **`suspect` outranks `error`.** A `suspect` incident means a clinician may have read a wrong number off a chart that looked normal. A crash is obvious; a wrong number is not.
3. **Keep the test.** A fix without one lets the same bug return on the next refactor.
4. **Ask whether the invariant was missing**, not just whether the bug was. Often the better fix adds a check to `checkSimulation()` so the whole class is caught next time.
5. **Never let the log record typed text.** No mental state examination field values, no session names, not even truncated. Record the kind of failure and the size of the data. `tests/incident_log.test.mjs` fails if `modules/mse/mse_ui.mjs` passes any context key outside `key`, `bytes`, `target`, `characters`; extend that test rather than working around it.
6. **Nothing is ever transmitted automatically.** The export is always the person's decision — see [`docs/INCIDENT_FEEDBACK_LOOP.md`](docs/INCIDENT_FEEDBACK_LOOP.md).

## 7. Where Things Go
| You are adding… | It goes in… |
|---|---|
| A drug constant, potency value, reference range, citation | `data/pk_pd_library.json` only |
| Mathematics (no page access, no constants) | `engine/` |
| Interface for a tab | `modules/<tab>/`, and every new runtime file into `ASSETS` in `sw.js` |
| A published figure the model should reproduce | `tests/anchors/validation_anchors.json` |
| A test | `tests/*.test.mjs` (run by `node --test`) |
| A maintenance script | `tools/` |
| A known model problem | `docs/MODEL_AUDIT.md` |
| Reporting of a new run-time failure | a code in `CODE` plus a `recordIncident` call at the failure site |
| A change to a number | `docs/MODEL_CHANGELOG.md` |
| Planned work | `docs/ROADMAP.md` |

Nothing the browser loads may reference `legacy/`, `tests/`, `tools/` or `docs/`; they are not published. Full map: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## 8. Working Alongside Other Agents and People
1. **Read first:** this file, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, and the findings in `docs/MODEL_AUDIT.md` that touch your task.
2. **One work package, one branch, one pull request.** Name the branch `wp-NN/short-description`. Claim the work package by setting its Owner and Status in `docs/ROADMAP.md` in your first commit, so two agents do not do the same thing.
3. **Do not push to `main` directly.** `main` deploys to the live site on every push. Open a pull request; the Tests workflow must be green; the project owner merges.
4. **Keep pull requests single-purpose.** A refactor that also changes a number cannot be reviewed. Pure refactors must leave the regression lock untouched.
5. **Leave the next agent able to continue:** update the roadmap status, the changelog if a number moved, and the audit if you closed or found a problem.
6. **No patient information anywhere** — not in code, test data, screenshots, issues, commit messages or pull-request text.
7. **Write for clinicians.** In documents and pull-request descriptions, spell acronyms out the first time unless they are everyday clinical ones, and say what a change means on screen, not only in code.

## 9. Effect Domains (proposed 24 December 2026; binding once the project owner merges it)
Applies to work packages WP-14 to WP-23. Reasons are in [`docs/EFFECTS_DESIGN.md`](docs/EFFECTS_DESIGN.md).
1. **No simulated organs and no simulated mental state.** Kidney, liver and enzymes are sourced modifiers of clearance. A request to add a circulation, an organ model or a symptom trajectory is a design change for the project owner, not a work package.
2. **A recalled figure never reaches the screen.** Every figure in a file the browser loads carries a source, how and when that source was read (`read_how`), and an evidence grade. Leads from memory go in `docs/MODEL_AUDIT.md` only.
3. **Grade C is shown in words, never as a number.** An engagement or effect whose driving evidence is extrapolated returns a tier with a soft edge and no numeric value.
4. **Two lines of evidence, never multiplied together.** Mechanism (receptor engagement) and measurement (trial results) are shown side by side. Do not combine them into a probability.
5. **No number without a band; unknown widens.** Any patient-card item may be unknown, and setting one to unknown must never narrow a band.
6. **Describe the regimen, not a person.** No thresholds that raise banners, no instructions, no clinical observations taken as inputs for a conclusion, no text meant for a clinical record. The wording test (design section 8) must pass.
7. **Say what is not modelled**, on screen, in every domain.
8. **The animated view is one-way and read-only.** The engine's output must be identical with the view on or off.
