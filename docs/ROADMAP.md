# Roadmap

Work packages, in suggested order. One work package = one branch = one pull request.
To take one: put your name (person or agent) in **Owner**, set **Status** to *in progress* in the same
pull request that starts the work, and set it to *done* in the one that finishes it.

Findings referred to (M1, U1, …) are in [`MODEL_AUDIT.md`](MODEL_AUDIT.md).

| WP | Title | Why it matters | Size | Status | Owner |
|---|---|---|---|---|---|
| 01 | Potency values and evidence grades | Quetiapine is about ten times too potent; grades overstate the evidence | Small | **mostly done 24 Dec 2026** (MC-0003); one decision left for the project owner | Claude |
| 02 | Zuclopenthixol re-fit | Depot levels 1.6–3.5× too high; Acuphase accumulates too much | Large | open | — |
| 03 | Paliperidone calibration and the reference patient | Monthly average +43%; untouched interface +11% | Medium | open | — |
| 04 | Australian dose units | A charted paliperidone dose typed as labelled is under-modelled by 36% | Small | open | — |
| 05 | Reference ranges and citations | Ranges labelled 2026 look like 2017; two author lists wrong | Small | open | — |
| 06 | One test suite | The Python script copies the engine instead of running it | Small | open | — |
| 07 | Bedside usability | Start at steady state, "now" marker, time window, restore chosen legacy features | Medium | **partly done** via v1.1a (PR #1) and v1.1b (PR #5) | — |
| 08 | Governance | Regulatory position and hospital sign-off before use on real patients | — | open | project owner |
| 09 | More agents | Long-acting risperidone, oral paliperidone, intramuscular haloperidol, chlorpromazine | Medium each | open | — |
| 10 | Saved scenarios | A refresh loses the regimen | Small | open | — |
| 11 | Data model: molecule and formulation levels | Stops one molecule having several clearances, by construction | Medium | open | — |
| 12 | Incident log and diagnostic reports | A problem on a ward computer currently leaves no trace; this is how the app tells you what went wrong | Small | **done 22 Dec 2026** | Claude |
| 13 | Quetiapine two-phase plasma curve | Peak level about half the measured one, so peak occupancy is under-called by about ten points | Medium | open | — |

Suggested order: 12 first (done — everything after it is easier to debug once the app reports its own
failures), then 01 and 04 (small, and each removes a way the tool can actively mislead), then 08 in
parallel (it constrains what 07 may restore), then 02 and 03 (they need the primary papers), then the rest.

---

## WP-01 Potency values and evidence grades

**Findings:** M8, M9, C1, C3.
**Do:**
- Trace the quetiapine value (29.7 ng/mL) to a primary source or replace it with one derived from measured paired plasma and occupancy data. Add a quetiapine plasma-level anchor.
- Decide one basis for the risperidone/paliperidone value (the library's 11.1 against 8 from the review used for the other drugs) and write down why.
- Replace free-text confidence labels with three defined grades and show the grade beside each curve.
**Needs:** full texts (project owner has library access).
**Done when:** both quetiapine anchors are `expected_pass`; every molecule has a grade with a criterion; `MODEL_CHANGELOG.md` records each changed value.

**Progress, 24 December 2026 (MC-0003).**
- Done: quetiapine value replaced with a sourced one (525 ng/mL, Nord 2011) and the old one traced, probably, to a serotonin 5-HT2A figure. Three quetiapine plasma-level anchors added. Three defined grades replace the free-text labels, shown under the occupancy chart and in the inspector.
- Not met, and why: the trough anchor is now `expected_pass`; the peak anchor misses by 1.4 points because the plasma curve peaks too low, which no potency value can fix. That is finding M10 and work package WP-13.
- Left for the project owner: the basis for the risperidone / paliperidone value. The evidence is in `MODEL_AUDIT.md` under M9. It needs the Arakawa 2008 full text (doi:10.1007/s00213-007-1029-z) for a plasma figure, and ideally the Uchida 2011 full text.
- Also worth a human eye: Table 1 of Kapur 2000 against the PDF (it was read through a page-reading tool), and Table 1 of Nord 2011 (an image; it holds the area under the curve that WP-13 will want).

## WP-02 Zuclopenthixol re-fit

**Findings:** M1, M2, M3.
**Do:**
- Read the primary pharmacokinetic studies for the tablet, the acetate and the decanoate (and the manufacturer's product information).
- Give the molecule one clearance and one volume. Formulations differ only in absorption, bioavailability and salt factor (decanoate 200 mg = 144.4 mg base).
- Choose absorption models that can meet the sourced anchors: the Acuphase fall after its peak, and the swing between depot injections.
- Add the oral–depot conversion (8× the daily oral dose every two weeks) as an anchor.
**Depends on:** WP-11 makes this cleaner but is not required.
**Done when:** every zuclopenthixol anchor is `expected_pass` or has a written reason the *source* is wrong; the "one molecule, one clearance" characterisation test is replaced by an equality test.

## WP-03 Paliperidone calibration and the reference patient

**Findings:** M4, M5, M7.
**Do:**
- Check the constants against the three cited population models (1-, 3- and 6-monthly) and verify or correct each dashboard figure at source.
- Decide what the default patient is: either make the interface start at the reference (eGFR 120), or re-reference the renal formula to a typical trial population and say so in the inspector.
**Done when:** the monthly-average anchor passes; the default-patient decision is written in `MODEL_CHANGELOG.md`; the M7 characterisation test is replaced by one that asserts the decision.

## WP-04 Australian dose units

**Finding:** U1.
**Do:** enter paliperidone palmitate in Australian labelled milligrams (25–150, 175–525, 700–1000) by default; show the palmitate equivalent as a hint; make the presets read in the same units; add a test that 150 mg labelled equals 234 mg palmitate in the engine.
**Note:** the salt factor stays in the data file; only what the person types changes. No model number moves, so no changelog entry — but say so in the pull request.
**Done when:** a person can type the dose exactly as it appears on a Queensland medication chart.

## WP-05 Reference ranges and citations

**Findings:** U5, C1, C2, C3.
**Do:** check every range and alert level against the 2026 consensus guideline tables; correct the author lists for PMC11401015 and PMC9020768; reword the rate-of-change rails as modelling conventions (pre-set constraints from a 2024 modelling paper; a ten-person pilot followed in 2025), not thresholds.
**Done when:** each range carries the edition and table it was read from.

## WP-06 One test suite

**Findings:** T1, T2.
**Do:** move anything unique in `tests/verify_anchors.py` into the JavaScript suite (most already is), remove the script, update `AGENTS.md` section 4 and both workflows. Add a headless-browser smoke test that the page loads and draws.
**Done when:** `node --test` is the only gate.

## WP-07 Bedside usability

**Findings:** U2, U3, U4, U6 and the Decision column of [`LEGACY_MAP.md`](LEGACY_MAP.md).
**Do (each can be its own pull request):**
- "Already established on this regimen" switch that starts the simulation at steady state.
- A "now" marker and a read-out of today's level and occupancy.
- Free choice of time window from 72 hours to at least 80 weeks.
- Peak and trough plasma read-outs (move the calculators from `tests/helpers/pk_metrics.mjs` into `engine/`).
- Per-dose curves as a toggle.
- Whichever dropped presets and cautions the project owner marks for return.
- Per-drug context for the occupancy band (U2).
**Constraint:** `AGENTS.md` section 1 and the outcome of WP-08.

## WP-08 Governance

**Finding:** R1.
**Do (project owner):** decide who the tool is for (teaching, or use alongside real patients); take the regulator's decision-support guidance and the November 2026 amendment to the health service's digital and clinical governance people; record the outcome in `AGENTS.md` section 1; choose a licence for the repository.
**Done when:** `AGENTS.md` states the position with a date and who gave it.

## WP-09 More agents

Each new agent needs, in order: a sourced anchor, any new equation with unit tests (long-acting risperidone needs a release lag; oral extended-release paliperidone needs near-constant release over 24 hours), the data entry, a changelog entry. Chlorpromazine needs a decision about active metabolites first.

## WP-10 Saved scenarios

Save and reload regimens in the browser, export and import as a file. No patient identifiers (`AGENTS.md` section 1): label by free text only, and warn against names.

## WP-11 Data model: molecule and formulation levels

Split `data/pk_pd_library.json` into a molecule level (clearance, volume, potency, mechanism, covariate sensitivity, reference range) and a formulation level (absorption, bioavailability, salt factor, route, defaults). Move the constants now written inside `engine/` (food 1.25, age 0.77, fallback variability and intrinsic activity) into the data file. Must be a pure refactor: the regression lock may not move.

## WP-13 Quetiapine two-phase plasma curve

**Finding:** M10.
**Do:**
- Add a two-phase (two-compartment) disposition equation to `engine/pk_solver.mjs`, with unit tests for mass balance and for collapsing to the existing curve when the second phase is switched off.
- Fit quetiapine to the three plasma anchors already in `tests/anchors/validation_anchors.json` (volunteer peak, volunteer 24-hour level, patient 12–14 hour level), the product information, and a population pharmacokinetic paper read at source.
- Read Table 1 of Nord 2011 (an image in the full text) for the area under the curve, and add it as an anchor.
**Depends on:** nothing, but it is an equation change, so `legacy_parity` needs a conscious decision and the change needs its own changelog entry.
**Done when:** all three plasma anchors and both occupancy anchors are `expected_pass`.

## WP-12 Incident log and diagnostic reports — done 22 December 2026

**Why.** Until now a problem on a ward computer left no trace. Worse, the dangerous failures were the
quiet ones: `runFullSimulation` dropped any dose whose formulation it did not recognise and drew a
chart that looked perfectly normal while missing one of the patient's drugs, and a value that was not
a number would still render as a line.

**Delivered.**
- `engine/incident_log.mjs` — a bounded log in the browser, three severities, repeats counted rather
  than stored, never throws, never records typed text.
- Invariant checks on every completed simulation (finite, occupancy within 0–100, series aligned,
  functional blockade not above total occupancy).
- Silent failures made visible: dropped doses, a regimen where every dose was unusable (which used to
  throw a `TypeError` and blank the page), failed data loads, failed offline caching, failed chart
  rendering, and the two swallowed `catch {}` blocks in the handover scribe.
- `modules/diagnostics/diagnostics_ui.mjs` — a panel in the page shell that opens itself when a
  number on screen may be wrong, and exports a report by copy, download or prefilled GitHub issue.
- 26 tests in `tests/incident_log.test.mjs`, including one that fails if the handover scribe ever
  starts passing typed text to the log, and one that fails if any shipped preset records an incident.

**Still open, as follow-ups rather than blockers:**
- The loop has a human step (the person chooses to export). That is deliberate — see
  `docs/INCIDENT_FEEDBACK_LOOP.md` — but a one-click "report this" prompt when a `suspect` incident
  fires has not been built.
- `engine/chart_canvas.mjs` is not instrumented beyond the render guard in the plotter.
- The reference and handover tabs have no reproduction state, so a report raised there carries the
  plotter's regimen or nothing.
