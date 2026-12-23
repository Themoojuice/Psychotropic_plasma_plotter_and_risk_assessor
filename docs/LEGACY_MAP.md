# Legacy map — where everything from the first-generation files went

The five files in `legacy/` are the first generation of this project (research pack dated
18 December 2026). The live app is the second generation (seeded 19–20 December 2026). This
table accounts for every feature and every roadmap item in those files.

**Status** — *Kept*: present and numerically the same. *Changed*: present but different. *Retired*:
removed on purpose, with a recorded reason. *Dropped*: gone, and no decision was recorded.

The **Decision** column on dropped rows is for the project owner. Suggestions are given; nothing has
been acted on. Restoring something is roadmap work package WP-07.

## Numbers

| Item | Status | Notes |
|---|---|---|
| Concentration and occupancy equations | Kept | Proven by `tests/legacy_parity.test.mjs` across 19 captured scenarios |
| Pharmacokinetic constants, all 10 formulations | Kept | Identical field for field (`docs/ANCHOR_REPORT.md`, last section) |
| Zuclopenthixol potency 0.7 ng/mL (borrowed from flupentixol) | Changed | Now 1.158 ng/mL from a published derivation (`MODEL_CHANGELOG.md` MC-0001; evidence still thin, audit M9) |
| Olanzapine potency 22.3 ng/mL | Changed | Now 10.0 ng/mL (MC-0001) |
| Calibration anchors listed in the pack and on the Paliplotter dashboard | Changed | Were static text; now executable in `tests/anchors/validation_anchors.json`. 11 of the 25 that came from the pack are missed (audit M2–M5) |

## Zuclopenthixol plotter (`zuclo_plotter_reconstructed_v2.html`)

| Feature | Status | Now | Decision |
|---|---|---|---|
| Oral, acetate, decanoate | Kept | | |
| CYP2D6 phenotype, interacting drug, age 65 and over, taken with food | Kept | | |
| Hepatic impairment tick-box (halves clearance) | Changed | Child-Pugh selector; class B gives the same halving for zuclopenthixol | |
| Reference range band (4–50 ng/mL) and log scale | Kept | Band shows only when a single molecule is plotted | |
| Repeat a dose *n* times at an interval | Kept | | |
| 14-day Acuphase running total | Kept | Read-out turns red above 400 mg; hover shows the trailing total | |
| Zoom 2 / 4 / 8 / 18 weeks and free entry of 1–52 weeks | Changed | Fixed 2 / 4 / 12 / 26 / 52 weeks | Suggest restoring free entry (audit U4) |
| Laboratory alert line at 100 ng/mL | Changed | Appears when the peak reaches 75 ng/mL (was 80) | |
| One curve per dose as well as the total | Dropped | Totals per molecule only | Suggest restoring as a toggle: it is how you see what each injection contributes |
| Peak plasma level read-out | Dropped | Peak occupancy is shown instead | Suggest restoring: it is the figure you compare with a measured level |
| 7-day decanoate running total | Dropped | | Low value; suggest leaving out |
| Clearance multiplier read-out | Changed | Moved into the equation inspector | |
| Warning text: peak above 50 or 100 ng/mL; more than 400 mg Acuphase in 14 days; single Acuphase dose above 100 mg at age 65 and over | Dropped | A red figure and an alert line remain | The cumulative-dose and elderly-dose limits are product-information facts, not diagnoses. Suggest restoring as neutral statements ("exceeds the licensed 400 mg in 2 weeks") if the regulatory position allows (audit R1) |
| "Academic" oral bioavailability of 65% switch | Dropped | | Suggest leaving out unless the oral constant is revisited |
| Preset: intensive Acuphase loading 150 / 150 / 100 mg | Dropped | | Suggest restoring: it is the scenario that exposes the Acuphase accumulation problem (audit M2) |
| Preset: oral 20 mg daily for 10 days | Dropped | | Covered by an anchor; leave out |
| Reference box (target range, "Acuphase is not rapid tranquillisation", calibration anchors) | Dropped | Range appears in a subtitle | Suggest restoring the one-line Acuphase caution |

## Paliplotter (`paliplotter_final_verbatim.html`)

| Feature | Status | Now | Decision |
|---|---|---|---|
| Oral risperidone; paliperidone palmitate 1-, 3-, 6-monthly | Kept | | |
| Therapeutic range band 20–60 ng/mL | Kept | | |
| Toxicity line at 120 ng/mL once the peak passes 100 | Changed | Alert line once the peak passes 90 | |
| No patient covariates | Changed | Kidney, liver and other covariates now apply; the untouched interface starts 11% higher for paliperidone than this tool did (audit M7) | Decide the reference patient (WP-03) |
| Preset: 1-monthly initiation with six maintenance doses | Changed | Merged into one "loading then 3-monthly" preset | |
| Preset: switch to 3-monthly | Changed | As above | |
| Preset: switch to 6-monthly | Dropped | Also cannot be viewed in full: needs about 68 weeks, maximum is 52 | Suggest restoring with a longer window (audit U4) |
| Free entry of the time window in weeks | Dropped | Fixed choices up to 52 weeks | Suggest restoring |
| One curve per dose as well as the total | Dropped | | As above |
| Model Validation Dashboard (printed reference figures) | Changed | Removed from the interface; every figure is now a tested anchor | |
| Doses entered as United States palmitate milligrams | Kept | Still palmitate milligrams | Change to Australian labelling (audit U1, WP-04) |

## D2 Vanguard (`d2_vanguard_v1.html`)

| Feature | Status | Now | Decision |
|---|---|---|---|
| Ten formulations, competitive occupancy across drugs | Kept | Plus haloperidol and aripiprazole, with partial-agonist handling | |
| eGFR, Child-Pugh class, sex and smoking (olanzapine) | Kept | eGFR floor 10 (was 5); starting value 100 (was 90) | |
| Plasma view by molecule | Kept | Always shown as the second panel | |
| 65–80% window and 80% line | Changed | Relabelled as reference band and reference line | See audit U2 |
| Equations and justification panel | Changed | Equation and citation inspector | |
| Doses entered as hours before or after "now"; a NOW marker; current-occupancy read-out | Restored (v1.1a, PR #1 / MC-0002) | A vertical NOW line on all three charts, bedside date chips (Today, -1d, -7d, -14d, -28d), pre-load-steady-state, Late Depot preset. Historical regimens auto-anchor the window around today. | Done |
| Windows of 72 hours, 7 days, 14 days, 6 weeks, 12 weeks | Changed | Minimum 2 weeks (v1.1a added the NOW anchor; a 72-hour view is still not available) | Partially addressed in v1.1a; 72-hour view remains open (audit U4) |
| Preset: depot paliperidone plus droperidol plus quetiapine | Changed | One depot dose 3 days earlier, rather than doses 2 and 6 weeks earlier | |
| Preset: renal impairment (eGFR 35) on monthly paliperidone | Dropped | | Suggest restoring: a clear teaching case |
| Preset: Acuphase plus oral olanzapine | Dropped | | Optional |
| Zuclopenthixol proxy-potency warning and "exclude from occupancy" switch | Retired | The proxy value was replaced | A visible evidence grade per molecule would serve the same purpose (audit M9) |
| Status headline ("high toxicity", "supratherapeutic", "within window", "below efficacy floor") | Retired | `AGENTS.md` section 1: no diagnostic conclusions | Keep retired |
| Chronic sensitisation switch (moves the risk line from 80% to 65%) | Retired | As above | Keep retired. No occupancy data support a threshold shift in that direction |
| Benzodiazepine switch (moves the risk line up 10 points) | Retired | As above | Keep retired. The 10 points had no source |
| Akathisia "concordance" check | Retired | As above | Keep retired |
| Lead-pipe rigidity switch and neuroleptic malignant syndrome banner ("immediate cessation… is indicated") | Retired | As above | Keep retired |
| Copy-ready summary for the medical record | Retired | As above | Keep retired while the numbers carry the problems in the audit |

**Why retiring the risk layer was right, from its own captured output** (`tests/golden/legacy/d2_vanguard.json`):

- One 10 mg droperidol injection put the headline at "HIGH TOXICITY / EPSE / NMS SATURATION ZONE" (peak 99.4%).
- Acuphase 100 mg with olanzapine 10 mg read 98.4% — the same headline. With zuclopenthixol switched out of the sum it read 54.9%, "BELOW TYPICAL ANTIPSYCHOTIC EFFICACY FLOOR". The verdict was decided by which potency value was trusted, not by the patient.
- The syndrome banner fired on a *predicted future peak* while current occupancy was 74.2%.
- Rigidity with a *low* computed occupancy produced a softer message, although the tool cannot know about unrecorded doses and the syndrome occurs at ordinary doses.

## The research pack's own roadmap (`HANDOFF_AND_ARCHITECTURE.md`, section 3)

| Item | Status | Notes |
|---|---|---|
| 1. Find a direct human PET potency for zuclopenthixol | Done | 1.158 ng/mL via O'Neill 2024. Two statements in the pack were wrong: the study is in *International Clinical Psychopharmacology*, not *Psychopharmacology*, and it did measure plasma levels (audit C5) |
| 2. One modular suite with tests asserting every calibration anchor | Done in this change | The app was unified at seeding; the tests asserting *every* anchor arrive with `tests/anchors.test.mjs` |
| 3. Missing agents: long-acting risperidone, oral paliperidone, haloperidol, aripiprazole, chlorpromazine | Part done | Haloperidol (oral, decanoate) and aripiprazole (oral, long-acting) added. Long-acting risperidone, oral extended-release paliperidone, short-acting intramuscular haloperidol and chlorpromazine not yet (WP-09) |
| 4. Population uncertainty bands | Done | 5th–95th percentile on clearance only |
| 5. Saved scenarios and offline packaging | Part done | Offline: done (no external loads, service worker). Saved scenarios and export/import for the plotter: not yet (WP-10) |
