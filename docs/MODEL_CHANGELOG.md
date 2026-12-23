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
