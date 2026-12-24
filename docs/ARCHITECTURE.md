# Architecture

How this repository is organised, why, and how to change it without breaking it.
Rules that agents must follow are in [`AGENTS.md`](../AGENTS.md); this file explains the shape behind them.

## The idea in one paragraph

A static web app with no build step and no dependencies: plain files that a browser loads directly,
so it works from GitHub Pages and offline on a hospital workstation. Drug constants live in one data
file. Pure mathematics lives in `engine/` and knows nothing about the page. Interface code lives in
`modules/` and contains no drug constants. Around that sit four things the browser never loads:
the archived first-generation tools (`legacy/`), tests that run the real engine (`tests/`),
maintenance scripts (`tools/`) and documents (`docs/`).

## Layout

```
index.html                 Page shell, tab routing, loads the three modules
manifest.webmanifest       Lets the page be installed as an app
sw.js                      Service worker: caches every runtime file for offline use
styles/app.css             All styling (no frameworks)

data/                      RUNTIME DATA — the only place constants may live
  pk_pd_library.json         Every formulation, potency value, variability figure and citation
  mse_schema.json            Mental state examination form definition
  secondary_psychosis_ref.json  Literature lookup tables

engine/                    RUNTIME MATHS — no page access, no constants of its own
  pk_solver.mjs              Concentration after a dose; clearance scaling; time grid; cumulative dose
  d2_occupancy.mjs           Competitive receptor occupancy; variability band; rate of occupancy change; full simulation
  chart_canvas.mjs           Canvas chart drawing (the one engine file that touches the page)
  incident_log.mjs           Records what went wrong; checks simulation invariants; builds the diagnostic report

modules/                   RUNTIME INTERFACE — one folder per tab
  plotter/plotter_ui.mjs     Plasma level, occupancy and rate-of-change workbench
  mse/mse_ui.mjs             Mental state examination handover scribe
  reference/reference_ui.mjs Secondary psychosis and catatonia literature lookup
  diagnostics/diagnostics_ui.mjs  Problem log and report export (sits in the page shell, not a tab)

legacy/                    FROZEN — the five first-generation files, byte-for-byte (see legacy/README.md)

tests/                     Run with:  node --test      (no install needed)
  engine_unit.test.mjs       Properties the maths must always have
  legacy_parity.test.mjs     Today's equations reproduce what the first-generation tools plotted
  regression_lock.test.mjs   Nothing the tool outputs has moved since the last recorded model change
  anchors.test.mjs           The model against published figures (known misses are listed, not hidden)
  potency_sources.test.mjs   A potency value against measured plasma-level and occupancy pairs, plasma curve left out
  library_integrity.test.mjs The data file is complete and well formed
  site_integrity.test.mjs    Offline cache list, no network loads, archived files untouched
  incident_log.test.mjs      The problem log: bounded, never throws, never records typed text
  anchors/validation_anchors.json   The published figures, with source and whether it was checked
  anchors/paired_plasma_occupancy.json  Measured plasma level and occupancy pairs, study by study
  golden/legacy/*.json       What the three first-generation tools plotted (captured once)
  golden/current/regression_lock.json  Fingerprint of current output and constants
  helpers/                   Shared test code (metrics, adapters, report renderer)
  verify_anchors.py          Older Python script; kept for now (see MODEL_AUDIT T1)

tools/                     Maintenance scripts (never loaded by the page)
  anchor_report.mjs          Regenerates docs/ANCHOR_REPORT.md
  update_regression_lock.mjs Re-records the lock; refuses without a changelog entry
  capture_legacy_golden.mjs  Re-runs the archived tools headlessly (needs `npm install` once)
  stage_site.mjs             Copies only the runtime files into _site/ for publishing

docs/
  ARCHITECTURE.md            This file
  ROADMAP.md                 Work packages: what, why, done-when, who
  MODEL_AUDIT.md             Known problems with the model, with evidence
  MODEL_CHANGELOG.md         Every change to a number, and why
  LEGACY_MAP.md              First-generation features: kept, changed, dropped, undecided
  ANCHOR_REPORT.md           Generated: model versus every anchor
  INCIDENT_FEEDBACK_LOOP.md  How a problem on a ward computer becomes a fix
  EFFECTS_DESIGN.md          Design for the next stage: side effects, patient card, uncertainty, animated view
  HANDOVER.md                Where things stand and what to do next, for whoever picks the project up

AGENTS.md                  Binding rules for every AI agent and human contributor
GEMINI.md, CLAUDE.md       One-line pointers to AGENTS.md
package.json               Command shortcuts only; the app has no dependencies
.github/workflows/         Tests on every branch; tests then deploy on main
```

## Dependency rule

```
data/*.json  ──►  engine/*.mjs  ──►  modules/**  ──►  index.html
                       ▲
                       └── tests/ and tools/ import the engine; nothing in the app imports them
```

- `engine/` never reads the page and never fetches data: the library object is passed in.
- `modules/` never contains a drug constant.
- Nothing the browser loads may reference `legacy/`, `tests/`, `tools/` or `docs/`. Those folders are also left out of the published site.
- `tests/site_integrity.test.mjs` enforces the last point, the offline cache list and the no-network rule.

## What happens when a regimen is plotted

1. `plotter_ui.mjs` holds the state: a list of doses (`formulationKey`, `doseMg`, `timestampMs`), covariates, and display options.
2. It calls `runFullSimulation(doses, library, covariates, weeks)` in `d2_occupancy.mjs`.
3. That builds a time grid that is dense around every dose (`buildAdaptiveGrid`), and for each time point sums `singleDoseConcentration(...)` over all doses, per molecule.
4. `computeCompetitiveD2(...)` turns the per-molecule levels into total occupancy and functional blockade (they differ only when a partial agonist is present).
5. The same is done twice more with clearance scaled to the 5th and 95th percentile to make the variability band.
6. The rate of occupancy change is a trailing 7-day slope of functional blockade.
7. The interface hands the series to three `TimeSeriesCanvas` charts and fills the read-outs.

Units throughout: time in hours inside the engine and milliseconds at its boundary; dose in labelled
milligrams (the salt factor converts to active drug); concentration in ng/mL.

## The safety nets, and what to do when one trips

| Test file | What it catches | If it fails |
|---|---|---|
| `engine_unit` | A broken equation: negative levels, lost mass, occupancy outside 0–100, covariates applied to the wrong drug | You have a bug. Fix the engine. |
| `legacy_parity` | An equation that no longer matches the first-generation tools | Unless you meant to change an equation, you have a bug. If you meant to, record it in the model changelog and update the test's expectations in the same change. |
| `regression_lock` | *Any* movement in constants or outputs | Unintended: bug. Intended: write a `MODEL_CHANGELOG.md` entry, then `node tools/update_regression_lock.mjs --changelog MC-000N`. |
| `anchors` | The model drifting away from published figures, or a known problem quietly disappearing | A new miss: fix the model or record it as a known discrepancy with an audit finding. A known miss now passing: flip its status and close the finding. Never widen a window. |
| `potency_sources` | A potency value that disagrees with occupancy measured at a known plasma level | The value or the data is wrong. Re-open the source. Do not loosen the tolerance. |
| `library_integrity` | A malformed or incomplete entry in the data file | Fix the entry. |
| `site_integrity` | A file missing from the offline cache; a network load; an edited archive file | Add the file to `sw.js`; remove the network load; restore the archive file. |
| `incident_log` | A problem log that throws, grows without bound, or starts recording text a clinician typed | Fix it. The log must never become a reason the app fails or a place patient information ends up. |

Two of these are deliberately strict in opposite directions. The regression lock says *nothing moved*.
The anchors say *whether what we have is right*. A change that fixes a model problem will trip the
first and improve the second, and the changelog entry ties them together.

## How to…

**Change a constant** (for example a potency value)
1. Open the source. Note the DOI and the page or table.
2. Edit `data/pk_pd_library.json` (value, source text, confidence).
3. `node --test` — the regression lock fails and tells you what moved.
4. Add the `MC-` entry to `docs/MODEL_CHANGELOG.md`; run `node tools/update_regression_lock.mjs --changelog MC-000N`.
5. `npm run anchors:report`. If an anchor changed state, update its status and the audit.
6. `node --test` again; commit everything together.

**Add a formulation**
1. Add at least one anchor to `tests/anchors/validation_anchors.json` first, from a source you have opened.
2. Add the entry to `data/pk_pd_library.json` (and a moiety entry if the molecule is new). `library_integrity` tells you what is missing.
3. If it needs an equation the engine does not have (a lag time, zero-order release, a second compartment), add that to `engine/pk_solver.mjs` with unit tests before using it.
4. Then the same steps 3–6 as above.

**Change an equation**
Same as changing a constant, plus: add or update unit tests, and expect `legacy_parity` to need a conscious decision.

**Add a tab**
New folder under `modules/`, a `mount…` function, a line in `index.html`, and every new runtime file added to the `ASSETS` list in `sw.js` (bump `CACHE_NAME`). `site_integrity` fails until the list is complete. If you add a new top-level runtime folder, add it to `RUNTIME_DIRS` in `tests/helpers/runtime_files.mjs` — the one list that decides both what the tests check and what gets published.

**Bring back a first-generation feature**
Check its row in `docs/LEGACY_MAP.md` and `AGENTS.md` section 1 first. Some were dropped on purpose.

## Running things

Nothing needs installing to run the tests: Node 20 or later is enough (developed and run on Node 22).

```bash
node --test                      # all tests (about a second)
npm run anchors:report           # regenerate docs/ANCHOR_REPORT.md
python3 -m http.server 8000      # preview the app at http://localhost:8000
npm install                      # only if you need to re-capture the legacy golden files
```

If you never want to touch a terminal: GitHub runs the tests on every branch and pull request, and
shows a green tick or red cross beside the commit.

## Publishing

`.github/workflows/pages.yml` runs on every push to `main`: tests first, then `tools/stage_site.mjs`
copies only the runtime files into `_site/`, and that folder is deployed to GitHub Pages. `legacy/`, `tests/`, `tools/`, `docs/` and the
Markdown files are not published — the archived Vanguard contains exactly the diagnostic and
directive output that `AGENTS.md` section 1 forbids, and it should not be reachable from the live site.
`.github/workflows/tests.yml` runs the tests on every other branch and on pull requests.

## When something goes wrong at the bedside

The app reports its own failures. `engine/incident_log.mjs` records them in the browser; the panel in
the page footer exports them. Nothing is ever sent anywhere on its own.

Three severities, and the middle one is the point of the whole thing:

| Severity | Means | Example |
|---|---|---|
| `error` | Something failed outright and the person saw it fail | A data file would not load |
| `suspect` | Output violated an invariant, so a number on screen may be wrong, and it looked normal | Functional blockade came back as `NaN` and still drew as a line |
| `degraded` | Working, but not as intended | A dose was dropped because its formulation is not in the library, so a drug is missing from the chart |

A `suspect` incident opens the panel by itself. The others wait to be looked for.

The full path from a problem to a fix, and why there is a deliberate human step in it, is in
[`INCIDENT_FEEDBACK_LOOP.md`](INCIDENT_FEEDBACK_LOOP.md).

## Known architectural debts

Recorded so nobody mistakes them for design decisions. Each is in the roadmap.

- **Constants inside the engine.** The food multiplier (1.25), the age multiplier (0.77), the fallback variability (0.40) and fallback intrinsic activity (0.27) are written into `engine/`, against the single-source rule. The engine also names zuclopenthixol directly for the food rule.
- **Formulation carries what belongs to the molecule.** Volume and clearance are stored per formulation, which is how one molecule came to have three clearances (audit M1). The data file wants a molecule level (disposition, potency, covariate sensitivity) and a formulation level (absorption, salt factor, bioavailability).
- **One 28 kB interface file.** `plotter_ui.mjs` mixes the page template, state, rendering and presets. Fine at this size; split before it doubles.
- **Two test suites.** The Python script duplicates the engine rather than running it (audit T1).
- **No saved state in the plotter.** A refresh loses the regimen.
- **Summary metrics live in the tests.** Steady-state average, trough and peak calculators are in `tests/helpers/pk_metrics.mjs`; the interface will want them.
