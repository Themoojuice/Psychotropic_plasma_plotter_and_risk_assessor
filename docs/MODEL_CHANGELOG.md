# Model changelog

Every change that alters a number the tool shows a clinician is recorded here, newest first.
"Number" means any constant in `data/pk_pd_library.json` or any equation in `engine/`.

**The rule.** `tests/regression_lock.test.mjs` fails whenever a constant or an engine output moves.
To make it pass again you must:

1. add an entry below (next free `MC-` number) saying what changed, why, the source you actually opened, and what moves on screen;
2. run `node tools/update_regression_lock.mjs --changelog MC-000N` (it refuses without a matching heading here, and prints exactly what moved);
3. commit the entry, the change and the re-recorded lock together.

Changes to wording, layout, colours or documentation do not belong here.

---

## MC-0001 — Baseline recorded (21 December 2026)

**What.** No change. This entry fixes the starting point: the engine and constants exactly as seeded on 19–20 December 2026 (repository commit `ad02619`).

**Relationship to the first-generation tools** (archived in `legacy/`, compared by `tests/legacy_parity.test.mjs`):

- Equations: identical. Fed the original constants, today's engine reproduces all 19 captured scenarios from the three original tools to within one part in a billion.
- Pharmacokinetic constants for the ten formulations the two generations share: identical, field for field.
- Potency (EC50, the plasma level giving 50% receptor occupancy) changed for two molecules when the repository was seeded:

| Molecule | First generation | Now | Stated source for the new value | Checked? |
|---|---|---|---|---|
| Zuclopenthixol | 0.7 ng/mL (borrowed from flupentixol) | 1.158 ng/mL | O'Neill, Taylor & Horowitz 2024, doi:10.1177/20451253241272790 | Yes — value read in the full text, 21 Dec 2026 |
| Olanzapine | 22.3 ng/mL | 10.0 ng/mL | Uchida 2011 via Hart, Schmitz & Gründer 2022, doi:10.3389/fpsyt.2022.832209 | Yes — value read in the 2022 review, 21 Dec 2026 |

- Added since the first generation: haloperidol (oral, decanoate), aripiprazole (oral, long-acting injection) with partial-agonist handling, population variability bands, the rate-of-occupancy-change panel.
- Removed since the first generation: the whole risk layer of the "D2 Vanguard" (sensitisation and benzodiazepine threshold shifts, akathisia concordance, the neuroleptic malignant syndrome banner, the paste-into-notes summary). See `docs/LEGACY_MAP.md`.
- Behavioural differences in covariate handling: eGFR is clamped at 10–150 (was 5–150); the interface starts at eGFR 100 (was 90); CYP2D6, interaction and age scalers now apply only to formulations flagged `cyp2d6_sensitive`.

**Known problems at this baseline.** Fifteen of thirty literature anchors are missed. They are listed, with evidence, in `docs/MODEL_AUDIT.md` and tracked as `known_discrepancy` in `tests/anchors/validation_anchors.json`. The baseline is a faithful record of where the model is, not a claim that it is right.

## MC-0002 — NOW-anchored display window; `options.nowMs` and `options.windowStartMs` accepted

**What.** `runFullSimulation(doses, library, cov, weeks, options?)` now accepts two optional fields in
`options`. `nowMs` defaults to `Date.now()`; `windowStartMs`, if finite, pins the window outright.
When any dose sits in the past relative to `nowMs` and the whole regimen would otherwise fit inside
a 25% forward margin, the display window slides to show 60% of history behind "now" and 40% ahead.
Up to that margin it is the same window as before.

The interface (`modules/plotter/plotter_ui.mjs`) passes `nowMs: Date.now()` on every render, together
with the new vertical NOW marker from PR #1. The plot shape for a *historical* regimen therefore
changes — a patient four weeks into a depot cycle now sees where they are, instead of the window
ending at the first injection. A forward-looking regimen (every dose at or after `nowMs`) sees
exactly the same plot as before.

**Lock.** None of the fingerprints move. The regression lock fingerprint pins `nowMs` to the
scenario's own `LOCK_T0_MS` (first dose at "now" means no history, which means no anchoring), so the
numeric content under the lock is unchanged. The same pattern is applied in the two engine unit
tests that exercise `runFullSimulation` directly.

**Checked.** `node --test`: 128 pass, 0 fail. `python3 tests/verify_anchors.py`: green. The lock file
was NOT re-recorded — its contents match MC-0001 exactly.

**Why no re-record.** The engine function now does two things: compute concentrations and occupancy
(unchanged), and choose the display window (new). The lock is a fingerprint of the former. Behavior
that is fully determined by inputs stays under the lock; behavior that depends on an external clock
gets pinned in test and exercised in production. See `docs/ARCHITECTURE.md`, "The safety nets".

## MC-0003 — Quetiapine potency corrected; potency evidence grades (24 December 2026)

Work package WP-01. Closes audit finding M8, updates M9, opens M10.

**What changed.**

1. `moieties.quetiapine.ec50_ng_ml`: **29.7 → 525.0 ng/mL**. This is the only number that moves.
2. The free-text `ec50_confidence` label on every molecule is replaced by `ec50_grade` (A, B or C, defined once in
   `potency_evidence_grades`) and `ec50_grade_basis` (one sentence saying what the grade rests on). Labels only.
3. The interface shows the grade under the occupancy chart and in the equation inspector.

**Why.** The old value made quetiapine about eighteen times too potent at the D2 receptor. A single 100 mg dose plotted
as about 80% occupancy; measured peak occupancy on 300 to 450 mg is 50 to 64%.

**Sources actually opened (all on 24 December 2026).**

| Source | How it was read | What was taken from it |
|---|---|---|
| Nord, Nyberg, Brogren, Jucaite, Halldin, Farde. Int J Neuropsychopharmacol 2011;14(10):1357-66. doi:10.1017/S1461145711000514 | **retrieved** — full text from PubMed Central (PMC3198174) | Apparent inhibition constant for quetiapine alone 1369 nmol/L (1373 immediate-release only, 1365 extended-release only), maximum occupancy fixed at 100%, [11C]raclopride, eleven healthy volunteers. Peak level 1850 (SD 820) nmol/L and level during the peak scan 1460 (SD 510) nmol/L on 300 mg immediate-release once daily; 20.3 (SD 7.8) nmol/L at the next-morning scan. Peak occupancy 50% (SD 4), next-morning 7% (SD 7). Table 1 is an image and was not read. |
| Kapur, Zipursky, Jones, Shammi, Remington, Seeman. Arch Gen Psychiatry 2000;57(6):553-9. doi:10.1001/archpsyc.57.6.553 | **retrieved** — full text on the publisher's site, through a page-reading tool, two separate passes that agreed. Not yet checked by eye against the PDF. | Table 1: plasma level and D2 occupancy for twelve patients 12 to 14 hours after a dose. One further patient: 58% at 770 ng/mL three hours after 400 mg, then 20% at 92 ng/mL nine hours later. The paper fits serotonin 5-HT2A occupancy with 29 ng/mL as the level for 50% occupancy (95% confidence interval 14 to 44) and states that no reliable equation could be obtained for D2. |
| Tauscher-Wisniewski and colleagues. J Clin Psychiatry 2002;63(11):992-7. doi:10.4088/jcp.v63n1106 | **retrieved** — abstract only | 62% (SD 10) two hours and 14% (SD 8) about twenty hours after a single daily dose averaging 427 mg. Already the source of two anchors. |
| Vernaleken and colleagues. Int J Neuropsychopharmacol 2010;13(7):951-60. doi:10.1017/S1461145710000374 | **retrieved** — full text on the publisher's site through a page-reading tool; tables did not come through | No valid potency fit in any brain region. Mean plasma level about 246 to 273 ng/mL with putamen occupancy 26% (SD 17). |
| Uchida and colleagues. J Clin Psychopharmacol 2011;31(3):318-25. doi:10.1097/JCP.0b013e318218d339 | **retrieved** — abstract only | The pooled analysis covered risperidone, clozapine, olanzapine, haloperidol and ziprasidone. Quetiapine is not in it. |

One paper found in the search was not used: Nikisch and colleagues, J Psychiatr Res 2010 (doi:10.1016/j.jpsychires.2010.02.004), is **retracted**.

**The conversion (computed).** 1369 nmol/L × 383.51 g/mol = 525.0 ng/mL. Parent quetiapine only, which is what the
model's plasma curve represents. Nord also reports 2004 nmol/L when norquetiapine is added to the plasma level; that
is not used here because the model does not simulate norquetiapine.

**Where 29.7 probably came from (judgement, moderate confidence).** No D2 measurement near 29.7 ng/mL was found. The
library described it as a "PET range 15.6–37.1 ng/mL". Kapur 2000 gives 29 ng/mL, confidence interval 14 to 44, for the
serotonin 5-HT2A receptor and says plainly that D2 could not be fitted. The likeliest explanation is that a 5-HT2A
figure was filed under D2. The numbers are not identical, so this is not proven.

**Checks (computed by `tests/potency_sources.test.mjs`, which feeds the measured plasma levels in
`tests/anchors/paired_plasma_occupancy.json` through the real occupancy equation).**

- Against Nord's own data: 1460 nmol/L gives 51.6% (measured 50%); 719 nmol/L gives 34.4% (measured 32%).
- Against Kapur's patient with paired levels: 770 ng/mL gives 59.5% (measured 58%); 92 ng/mL gives 14.9% (measured 20%).
- Against all fourteen of Kapur's patient measurements: root-mean-square error 19 points with 525 ng/mL, against 66 points
  with 29.7. Two of the twelve patients scanned at 12 to 14 hours had negative measured occupancy (−29% and −24%), which
  the paper attributes to baseline variance, so those twelve cannot pin the value down by themselves. A least-squares
  fit with the maximum fixed at 100% gives a higher number (about 850 to 2300 ng/mL depending on which points are kept;
  worked outside the repository, not reproduced by a test).
- Against Vernaleken's patients: about 260 ng/mL gives 33% (measured 26 to 29% in striatum).
- So in patients, late in the dosing interval, 525 ng/mL may still be slightly too potent. It is the only fitted value
  in the literature found so far, which is why it is used and why it is graded B, not A.

**Anchors.**

| Anchor | Before | After |
|---|---|---|
| `quetiapine_d2_trough_427mg_daily` (source 14%, window 6–22) | 74% — missed | 13.9% — **met**; status flipped to `expected_pass` |
| `quetiapine_d2_peak_427mg_daily` (source 62%, window 52–72) | 95% — missed (M8) | 50.6% — missed by 1.4 points; now attributed to the plasma curve (M10) |
| `quetiapine_cmax_300mg_daily` (new; source 709 ng/mL) | — | 378 ng/mL — missed (M10) |
| `quetiapine_24h_level_300mg_daily` (new; source 7.8 ng/mL) | — | 38.9 ng/mL — missed (M10) |
| `quetiapine_13h_level_twice_daily_patients` (new; source 162 ng/mL) | — | 161 ng/mL — met |

The model now meets 17 of 33 anchors (was 15 of 30).

**What moves on screen.**

- Any regimen containing quetiapine plots far lower occupancy. Twice-daily dosing at steady state, peak to trough:

| Daily dose | Before | After |
|---|---|---|
| 25 mg | 41% to 20% | 4% to 1% |
| 100 mg | 73% to 50% | 14% to 5% |
| 300 mg | 89% to 75% | 32% to 15% |
| 600 mg | 94% to 86% | 48% to 25% |
| 800 mg | 96% to 89% | 56% to 31% |

- Quetiapine 100 mg plotted alone peaks at 18% where it used to plot 80%.
- The "Polypharmacy PK View" preset (one depot paliperidone injection, droperidol 10 mg, quetiapine 100 mg): the peak
  stays at 99.4% because droperidol sets it, and droperidol's own potency value is grade C (extrapolated). Twenty-four
  hours after the quetiapine dose the plot reads 62.5% where it read 67.2%.
- Plasma curves are unchanged. No pharmacokinetic constant was touched.
- Every molecule now shows an evidence grade for its potency value.

**What deliberately did not change.**

- *Quetiapine pharmacokinetics.* The plasma curve matches patients 12 to 14 hours after a dose but peaks at about half
  the measured level and is about five times too high at 24 hours. A single first-order-in, first-order-out curve
  cannot do both. That needs a two-phase disposition model, which is an equation change and its own work package
  (M10, WP-13). Until then, expect quetiapine's peak occupancy to be under-called by roughly ten points.
- *The risperidone / paliperidone value (11.1 ng/mL).* Checked at source today: Remington 2006 gives 11.06 ng/mL from
  nine patients on long-acting injectable risperidone. The pooled analysis the library already uses for haloperidol and
  olanzapine gives 8 ng/mL for risperidone (98 people, maximum fixed at 100%). Switching would raise every paliperidone
  occupancy by five to seven points. That is the project owner's decision; the evidence is set out under M9.

**Lock.** Re-recorded with `node tools/update_regression_lock.mjs --changelog MC-0003`. Constants changed: one
(`moieties.quetiapine.ec50_ng_ml`). Scenarios that moved: `preset_acute_polypharmacy` and
`every_formulation_every_covariate`, the two that contain quetiapine.

**Checked.** `node --test`: 139 tests, 123 pass, 0 fail, 16 listed as known discrepancies. `python3 tests/verify_anchors.py`:
green. The page was loaded in a headless browser at desktop and phone width, in both themes, with no console errors;
the evidence strip shows, hides when the regimen is cleared, and does not overflow.
