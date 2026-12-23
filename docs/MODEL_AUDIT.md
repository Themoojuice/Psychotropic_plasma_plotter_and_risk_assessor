# Model audit — 21 December 2026

An outside read of the model as it stood at baseline `MC-0001` (see `docs/MODEL_CHANGELOG.md`),
done while the first-generation files were being archived and the test harness was built.
Nothing in the live app was changed by this audit. Each finding has an identifier that tests and
the roadmap point to.

## How to read the evidence tags

| Tag | Meaning |
|---|---|
| **computed** | Reproduced by a test or tool in this repository. Run `node --test` or `npm run anchors:report` to see it yourself. |
| **retrieved** | Read in the cited source on 21 December 2026 (PubMed, PubMed Central full text, or a regulator's site). |
| **recalled** | From memory. Not checked. Treat as a lead, not a fact. |

## Summary

| ID | Finding | Size of effect | Confidence it is real |
|---|---|---|---|
| M1 | Zuclopenthixol depot levels are too high, and one molecule has three different clearances | Plasma about 1.6× to 3.5× too high | High that it is too high; the true factor is uncertain because the two external references disagree with each other |
| M2 | Acuphase falls too slowly after its peak | 79% of peak left at 72 h versus about 33% quoted | High that the model cannot match the quoted figure; moderate that the quoted figure is right |
| M3 | Zuclopenthixol depot curve is too flat between injections | Day 3 : day 14 ratio 1.2 versus 3.2 quoted | Moderate (quoted figure not checked at source) |
| M4 | Paliperidone palmitate misses the figures printed on its own original dashboard | Monthly average 28.6 versus 20 ng/mL (+43%) | High for the average; low to moderate for the peak-time and peak-height items |
| M5 | Oral risperidone single-dose peak is low | 24.6 versus 34–45 ng/mL | Moderate |
| M6 | Haloperidol depot sits above a published model | 12.7 versus 9.65 ng/mL (+32%) | Low (model against model, only just outside tolerance) |
| M7 | An untouched interface is not the reference patient | +11% exposure for paliperidone before anyone touches a control | High |
| M8 | Quetiapine is modelled as roughly ten times too potent at the D2 receptor | 95% and 74% predicted where 62% and 14% were measured | High for direction and order of magnitude |
| M9 | Several potency values rest on thinner evidence than their labels say | — | High |
| T1–T4 | The existing test script cannot catch engine bugs, and two of its windows were fitted to the model | — | High |
| U1 | Paliperidone doses are entered in United States units, not Australian ones | 36% under-entry if an Australian dose is typed as labelled | High |
| U2–U6 | Other things that limit clinical usefulness | — | Judgement |
| C1–C6 | Citation check: every identifier is real; two author lists are wrong; one set of reference ranges is probably out of date | — | High |
| R1 | The regulatory position in `AGENTS.md` is stated more firmly than the regulator's guidance supports | — | Moderate; not legal advice |

**What the tool can be leaned on for today (judgement).** Shapes and timing for oral agents, haloperidol and aripiprazole: reasonable. Paliperidone palmitate: shape reasonable, absolute level probably 30–40% high. Zuclopenthixol depot and Acuphase: do not compare the plotted level against a measured one. Any occupancy figure involving quetiapine: do not use.

---

## Model findings

### M1 Zuclopenthixol depot levels are too high; one molecule, three clearances

- **computed** Implied systemic clearance (elimination rate × volume) is 30.2 L/h for oral, 20.1 L/h for acetate and 13.5 L/h for decanoate. Clearance belongs to the molecule and the patient, not the formulation; a formulation should change only how the drug gets in. Haloperidol and aripiprazole agree exactly across their formulations and the paliperidone family to within 7%; zuclopenthixol is the only molecule that is grossly inconsistent. (`tests/engine_unit.test.mjs`, last test.)
- **retrieved / computed** O'Neill, Taylor & Horowitz 2024 (doi:10.1177/20451253241272790, Table 1) model 600 mg weekly as a steady-state peak of 45.73 ng/mL. This model gives 161.7 ng/mL: 3.5× higher. That paper is where this repository takes its zuclopenthixol potency from, so the two should at least agree.
- **retrieved / computed** The manufacturer's conversion (Irish Summary of Product Characteristics for Clopixol 200 mg/mL): *x* mg oral daily corresponds to 8*x* mg decanoate every two weeks. So 25 mg/day oral should match 200 mg fortnightly. This model gives an average of 16.2 ng/mL for the former and 26.5 ng/mL for the latter: 1.6× apart.
- **retrieved** 200 mg zuclopenthixol decanoate contains 144.4 mg zuclopenthixol (New Zealand data sheet). The library sets the decanoate salt factor to 1.0 and bioavailability to 0.6, while the acetate correctly uses 1.105. The two esters are handled inconsistently.
- **On screen.** The flagship preset (Acuphase then 200 mg fortnightly) plots a trough of about 23 ng/mL. The two references imply an average somewhere between 7.5 and 16 ng/mL. On the occupancy scale the difference is smaller because the curve is saturating: 96% plotted versus roughly 87–93%.
- **Why it matters.** The plasma panel sits next to a therapeutic-drug-monitoring reference band. A measured 8 ng/mL beside a plotted 24 ng/mL invites the wrong conclusion about adherence or metabolism.
- **Suggested fix.** One set of disposition constants per molecule; formulations differ only in absorption and salt factor. Re-fit from the primary pharmacokinetic studies, then hold it to the oral–depot conversion and to O'Neill's table. Roadmap WP-02.

### M2 Acuphase falls too slowly after its peak

- **computed** Model: peak 42.6 ng/mL at 38.6 h (both inside their anchors), but 78.7% of peak remains at 72 h. The research pack quotes about 33%.
- **computed** This is structural, not a tuning problem. A single first-order-in, first-order-out curve that peaks at time *T* cannot be below 2/e = 73.6% of its peak at time 2*T*, whatever its constants. No choice of the two half-lives can peak at 36 h and be at one third by 72 h.
- **computed** Consequence: a course at the licensed maximum total (150, 150, 100 mg on days 1, 3 and 5; 400 mg) plots a peak of 114.7 ng/mL, above the 100 ng/mL laboratory alert level. A fatter-than-real tail over-predicts accumulation.
- **Caution.** The pack's own anchors pull against each other: falling from a 36 h peak to one third by 72 h needs a half-life of about 23 h or less during the fall, yet the pack also quotes an apparent half-life of 32 h. Someone needs to read the primary study before changing the model.
- **Suggested fix.** Read the source, then choose an absorption model that can do it (for example a release that ends, rather than an exponential tail). Roadmap WP-02.

### M3 Zuclopenthixol depot curve is too flat between injections

- **computed** At steady state on fortnightly dosing the model gives day 7 : day 14 = 1.19 and day 3 : day 14 = 1.18. The pack quotes 2.0 and 3.2 (attributed to Poulsen; not checked at source).
- A single slow release with a 19-day half-life cannot produce a threefold swing inside 14 days. If the quoted swing is right, the depot needs a faster early component as well as the slow tail — the same two-phase shape already used for paliperidone palmitate.
- Fix together with M1. Roadmap WP-02.

### M4 Paliperidone palmitate misses the figures printed on its own original dashboard

The original Paliplotter printed a "Model Validation Dashboard" of reference figures but never computed against them. Computed now:

| Item | Dashboard figure | Model | |
|---|---|---|---|
| 1-monthly 117 mg every 28 days, average level | about 20 ng/mL | 28.6 | +43% |
| 1-monthly single dose, time to peak | about 13 days | 16.3 | just outside ±25% |
| 1-monthly single 117 mg, peak | 20–25 ng/mL | 12.6 | low |
| 1-monthly apparent half-life | 25–49 days | 21.3 | short |
| 3-monthly single dose, time to peak | 23–34 days | 18.9 | early |
| 6-monthly single dose, time to peak | 33–35 days | 26.1 | early |
| 6-monthly single 1092 mg, peak | 103–110 ng/mL ("estimated") | 48.7 | see note |
| 3-monthly peak, 3- and 6-monthly half-lives | | | pass |

- **computed** The steady-state average is pure mass balance: dose ÷ (clearance × interval). 28.6 ng/mL follows directly from the library's clearance of 3.9 L/h. Nothing about absorption can change it.
- **recalled** Samtani 2009, cited as the source, reported a clearance near 4.95 L/h and a volume near 391 L with a zero-order plus first-order absorption. The library has 3.9 L/h, 1960 L and two first-order phases. If that recollection is right the library is a re-fit carrying Samtani's name, and using 4.95 L/h would give 22.5 ng/mL. Check the paper.
- The 6-monthly peak figure is labelled "estimated" by its own source and looks implausibly high for a single dose. Here the anchor is more likely wrong than the model.
- None of the dashboard figures has been checked against a primary source. Roadmap WP-03.

### M5 Oral risperidone single-dose peak is low

- **computed** Single 4 mg dose: model peak 24.6 ng/mL at 2.3 h; dashboard says 34–45 ng/mL. Steady-state trough fits (21.0 versus 19.4).
- A one-compartment curve fitted to the trough will under-call the peak when the real drug distributes in two phases. Matters for peak-related effects, not for trough monitoring. Low priority. Roadmap WP-03.

### M6 Haloperidol depot sits above a published model

- **retrieved / computed** O'Neill 2024 Table 1: 300 mg every 4 weeks, peak 9.65 ng/mL. This model: 12.7 ng/mL (+32%, tolerance was set at ±30% before looking).
- Model against model, marginal. Recorded so it is visible; not worth acting on until there is a measured anchor.

### M7 An untouched interface is not the reference patient

- **computed** The renal scaler is referenced to an eGFR of 120 mL/min, but the interface starts at 100 and the engine falls back to 100 when no value is given. For the paliperidone moiety that scales clearance by 0.902 before anyone touches a control: about 11% more exposure than the constants were fitted to. (`tests/engine_unit.test.mjs`, "CHARACTERISATION — an untouched interface…".)
- The Python script defaults to 120, so it tests a different patient from the one the app shows (see T1).
- **Decide:** either make the default equal the reference, or re-reference the formula to a typical trial population and say so in the inspector. Roadmap WP-03.

### M8 Quetiapine is modelled as roughly ten times too potent

- **retrieved** Tauscher-Wisniewski, Kapur and colleagues 2002 (doi:10.4088/jcp.v63n1106): fourteen first-episode patients on a single daily dose averaging 427 mg had 62% (SD 10) striatal D2 occupancy 2 hours after the dose and 14% (SD 8) about 20 hours after.
- **computed** This model, same regimen: 95% at 2 hours and 74% at 20 hours.
- **computed** Taking the model's own plasma predictions (537 and 85 ng/mL), the measured occupancies imply a potency value of roughly 330–520 ng/mL. The library has 29.7 ng/mL. As a check, setting the value to 400 ng/mL makes the model give 57% and 18%, inside both measured windows. That shows the size of the error; it is not a sourced replacement value.
- **On screen.** A single 100 mg dose plots as about 80% occupancy at its peak. The built-in polypharmacy preset includes one.
- **Caveat.** The individual plasma levels in that paper have not been read; the implied range leans on this model's quetiapine curve, which has no anchor of its own.
- **Suggested fix.** Find the primary source for 29.7 (the library cites only a "PET range 15.6–37.1 ng/mL"), re-derive from measured paired data, and add a quetiapine plasma anchor. Until then consider labelling quetiapine occupancy as unreliable in the interface. Roadmap WP-01 — first in the queue.

### M9 Potency values rest on thinner evidence than their labels say

| Molecule | Library label | What the evidence is |
|---|---|---|
| Zuclopenthixol 1.158 ng/mL | MODERATE-HIGH | **retrieved** Derived by O'Neill 2024 from Nyberg 1995 (doi:10.1097/00004850-199511000-00003): three healthy men, one 12.5 mg acetate injection, scans at 7 and 31 hours. Maximum occupancy fixed at 100%. |
| Droperidol 0.8 ng/mL | MODERATE | No droperidol occupancy study is cited. The value is borrowed from other butyrophenones. |
| Aripiprazole 9.9 ng/mL | HIGH | **retrieved** Hart 2022 attributes it to Takahata: eleven healthy men, single 6 mg dose, parent drug only. |
| Paliperidone moiety 11.1 ng/mL | HIGH | Cited to Remington 2006 (not checked). **retrieved** The review the library uses for haloperidol and olanzapine gives risperidone as 8 ng/mL on the same constrained basis. Choose one basis and say why. |
| Quetiapine 29.7 ng/mL | MODERATE-HIGH | See M8. |

Suggested: a three-level grade with written criteria (measured in patients at steady state; measured in volunteers or single dose; extrapolated), shown beside each curve. Roadmap WP-01.

---

## Test-suite findings

### T1 The Python script re-implements the equations instead of running them

`tests/verify_anchors.py` says it "mirrors the exact equations" of the engine. A copy cannot catch a bug in the original: the engine could be wrong and the script would still pass. Its default patient (eGFR 120) also differs from the app's (eGFR 100). The new `node --test` suite imports the real engine. The Python script is left in place because `AGENTS.md` and the deploy workflow call it; retire it once people are comfortable (Roadmap WP-06).

### T2 Two windows in the Python script were fitted to the model

- Paliperidone 1-monthly: the script accepts 25–32 ng/mL and comments that the analytical value is 28.62. The anchor it was meant to test is 20 ng/mL.
- Zuclopenthixol decanoate trough: accepts 15–35 ng/mL, labelled "inside AGNP 4–50". The model gives 23.4.

A window drawn around the model's own output tests nothing. In the new anchor file, windows come from the source and misses are recorded as misses.

### T3 Anchors the research pack listed but neither generation tested

Acuphase at 72 hours (M2), the depot swing ratios (M3), the risperidone single-dose peak (M5) and most of the paliperidone dashboard (M4). All are now in `tests/anchors/validation_anchors.json`.

### T4 Four formulations have no anchor at all

Olanzapine oral, droperidol, aripiprazole oral and aripiprazole long-acting injection. Their curves are unvalidated. Quetiapine has the two occupancy anchors from M8 but no plasma-level anchor. `tests/anchors.test.mjs` lists the uncovered formulations by name and will fail if the list grows.

---

## Clinical-usefulness findings

### U1 Paliperidone doses are entered in United States units

- **retrieved** In Australia the strengths are labelled as paliperidone: 25, 50, 75, 100, 150 mg monthly; 175, 263, 350, 525 mg three-monthly; 700, 1000 mg six-monthly (TGA public assessment report; Royal Children's Hospital injectable guideline: "expressed as paliperidone base", 1 mg base = 1.56 mg palmitate).
- The interface asks for palmitate milligrams (39 to 234 and so on), which is United States labelling. The hint text says so, but the repository's stated jurisdiction is Australia.
- **computed** A Queensland clinician who types the loading dose as charted (150) is modelling 36% less drug than was given.
- **Suggested fix.** Enter in Australian labelled milligrams by default, show the palmitate equivalent as the hint. Roadmap WP-04.

### U2 One occupancy window for every drug

The 65–80% band is drawn for whatever is plotted. **computed** With the current potency values the bottom and top of each drug's own reference range map to 78–98% for zuclopenthixol, 59–93% for haloperidol, 64–84% for paliperidone and 67–89% for olanzapine. A routine depot regimen therefore sits above the "80% line" for its whole course. Either that is true and worth saying plainly with its evidence, or the potency or level is off (M1, M9). Showing the band without that context will mislead.

### U3 No way to start at steady state

The simulation starts from the first dose entered. To look at a patient who has been on a depot for a year, you have to enter a year of injections.

### U4 The time window is fixed at 2 to 52 weeks

The original tools had a 72-hour view (useful for droperidol and Acuphase) and a free-text week count (the six-monthly switch needs about 68 weeks to show two doses). Both are gone.

### U5 The reference ranges are labelled 2026 but look like 2017

**retrieved** The 2026 consensus guideline is real (Hart, Gründer, Hiemke and colleagues, Pharmacopsychiatry 2026;59(4):166–295, doi:10.1055/a-2860-7861), and a companion paper (doi:10.1097/FTD.0000000000001567) says therapeutic reference ranges were revised for 92 medicines. **recalled** Every range in the library matches the 2017 edition. Each one needs checking against the 2026 tables. Roadmap WP-05.

### U6 Features dropped from the first generation without a recorded decision

Per-dose curves, the plain-language Acuphase cumulative-dose warning, the six-monthly switch preset, the peak plasma read-out and others. Full list with a keep-or-drop column for you to fill in: `docs/LEGACY_MAP.md`.

---

## Citation check

Every identifier the library cites resolves to a real paper. Details:

| ID | Item | Result |
|---|---|---|
| C1 | PMC11401015 | **retrieved** Real: O'Neill JR, Taylor DM, Horowitz MA. *Using in silico methods to determine optimal tapering regimens for decanoate-based long-acting injectable psychosis drugs.* Ther Adv Psychopharmacol 2024;14. The library lists the authors as "Horowitz, Jauhar, Natesan, Murray, Taylor" and shortens the title — wrong author list. The zuclopenthixol value (2.887 nmol/L = 1.158 ng/mL) is in the text. The same paper uses 0.51 ng/mL for haloperidol; the library uses 0.70. |
| C2 | PMC12451532 | **retrieved** Real: O'Neill and colleagues, the MIDILIA pilot, BJPsych Open 2025;11(5):e211, ten participants. The 2.5 / 5 / 10 points-per-month rails are the *pre-defined constraints* of the 2024 modelling paper, not a result of this pilot. They are a convention, not validated thresholds, and the interface should not suggest otherwise. |
| C3 | PMC9020768 | **retrieved** Real: Hart XM, Schmitz CN, Gründer G, Front Psychiatry 2022;13:832209 (library has the authors as "Grunder G, et al."). Haloperidol 0.70 and olanzapine 10 ng/mL (constrained) and aripiprazole 9.9 ng/mL are in the text. |
| C4 | Consensus guideline 2026 | **retrieved** Real, citation and DOI correct (PubMed 42392224). See U5 for the ranges. |
| C5 | Nyberg 1995 | **retrieved** Int Clin Psychopharmacol 1995;10(4):221–7 — the research pack had the wrong journal. The abstract states plasma concentrations *were* measured, contrary to the pack. |
| C6 | Not checked | Samtani 2009, Magnusson 2017, T'jollyn 2024, Remington 2006, Uchida 2011, the olanzapine regulatory review. |

---

## Regulatory note

### R1 "Strictly outside" the regulator's net is stronger than the guidance supports

`AGENTS.md` section 1 says its rules keep the tool strictly outside the Therapeutic Goods Administration's rules for software as a medical device. The amendment date it cites (1 November 2026) is real. But, **retrieved** from the administration's clinical-decision-support guidance on 21 December 2026:

- software that meets the exemption is *still a medical device*, with fewer requirements;
- the supplier must notify the administration within 30 working days of supplying it, comply with the Essential Principles, and report adverse events;
- that guidance is flagged as under review to align with the November 2026 amendments, and the amendment text itself was not readable today.

Whether this tool is "not a medical device" (an educational reference) or "exempt decision support" (which needs notifying) turns on intended purpose. "One factor in prescribing decisions" for a real patient leans toward the second. This is not legal advice. It is a question to settle with the health service's digital and clinical governance people before colleagues use it on real patients, and the wording in `AGENTS.md` should follow whatever they say. Roadmap WP-08.

---

## What this audit did not do

- It did not open the primary pharmacokinetic studies behind any constant.
- It did not review the mental-state-examination module or the secondary-psychosis reference tables.
- It did not test the interface beyond loading it and confirming it draws (desktop and phone width).
- It did not change any number.
