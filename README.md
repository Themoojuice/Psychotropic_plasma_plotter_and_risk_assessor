# Psychotropic Plasma Plotter, Competitive D₂ & Ward Toolkit

Offline-capable, zero-CDN clinical psychopharmacology workbench and ward utility hub built for Australian psychiatry registrars, RMOs, and medical students.

**Live GitHub Pages URL (once deployed):**
`https://themoojuice.github.io/Psychotropic_plasma_plotter_and_risk_assessor/`

## Modules

1. **PK / Competitive D₂ / RODOC Workbench (`modules/plotter/`)**
   - **14 Formulations:** Zuclopenthixol (Oral, Acetate/Acuphase, Decanoate), Risperidone Oral, Paliperidone Palmitate (PP1M, PP3M, PP6M), Olanzapine Oral (CYP1A2 sex/smoking covariates), Haloperidol (Oral, Decanoate), Aripiprazole (Oral, Monohydrate LAI — partial agonist), IM Droperidol, and IR Quetiapine.
   - **Synchronized 3-Panel Canvas:**
     1. Striatal D₂ receptor occupancy with **5th–95th percentile population IIV envelope** and **partial-agonist functional blockade separation** (aripiprazole $\alpha = 0.27$).
     2. Plasma concentration by active moiety with **AGNP 2026** therapeutic reference ranges & rolling 14-day Acuphase cumulative readout.
     3. **RODOC** (Rate of Functional D₂ Occupancy Change, pp/30 days) with hyperbolic taper rails (−2.5, −5.0, −10.0 pp/month; PMC12451532).
   - **Event-anchored adaptive time-stepping:** Preserves acute oral/IM $T_{\max}$ peaks across 52-week LAI timelines.
   - **Transparent Equation & Citation Inspector:** Inspect every active equation, adjusted $K_e$, and DOI/PMCID inline.
2. **Interactive MSE Handover Scribe (`modules/mse/`)**
   - Neurobiologically informed definitions, dedicated EPSE/Movement Disorders and Catatonia subsections, conditional SI/HI documentation drawers, restored named localStorage session slots, and one-click Narrative + Bulleted handover copy.
3. **Diagnostics & problem reporting (`modules/diagnostics/`)**
   - The app records its own failures locally and opens the panel by itself when a number on screen may be wrong — a dose silently dropped because its formulation is unknown, a value that is not a number, an occupancy outside 0–100%.
   - One click to copy, download, or raise a prefilled GitHub issue carrying a ready-to-run reproduction scenario. Nothing is ever sent anywhere automatically, and no typed text ever enters the log. See [`docs/INCIDENT_FEEDBACK_LOOP.md`](docs/INCIDENT_FEEDBACK_LOOP.md).
4. **Secondary Psychosis & Catatonia Reference (`modules/reference/`)**
   - Searchable, non-scoring epidemiological lookup (hallucination modality ORs/RRs, catatonia setting/age/motor stratification, and Lisbon / anti-NMDAR relapse cohorts).

## Status of the model — read before relying on a number

The pharmacokinetic model currently meets **17 of 33** published anchors. Known problems include zuclopenthixol depot levels that are too high, a quetiapine plasma curve that peaks at about half the measured level, and paliperidone palmitate doses entered in United States rather than Australian units. Every potency value carries an evidence grade (A, B or C) that the interface shows beside the occupancy chart. The problems are documented with evidence, not hidden:

- [`docs/MODEL_AUDIT.md`](docs/MODEL_AUDIT.md) — what is wrong, how big, how sure
- [`docs/ANCHOR_REPORT.md`](docs/ANCHOR_REPORT.md) — the model against every anchor (generated)
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — the work packages that fix them

## Repository map

| Folder | What lives there |
|---|---|
| `data/` | The only place drug constants and citations may live |
| `engine/` | Pure mathematics (plasma levels, receptor occupancy, charts) |
| `modules/` | One interface per tab: plotter, mental state examination scribe, literature reference |
| `tests/` | Tests that run the real engine, the published anchors, and golden outputs |
| `tools/` | Maintenance scripts |
| `docs/` | Architecture, roadmap, model audit, model changelog, legacy map, incident feedback loop |
| `legacy/` | The three first-generation tools and their research pack, frozen for reference (not published) |

Start with [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Contributors and AI agents: [`AGENTS.md`](AGENTS.md) is binding.

## Local Preview & Automated Tests

```bash
node --test                       # all tests; Node 20+, nothing to install
python3 tests/verify_anchors.py   # older script, kept for now
python3 -m http.server 8000
# Open http://localhost:8000
```

GitHub runs the same tests on every branch and pull request, and again before each deploy.

## Educational / Non-SaMD Notice
This toolkit is strictly an educational pharmacometric visualiser, local documentation formatter, and cited literature reference. It does not ingest patient identifiers, diagnose conditions, monitor patients, or prescribe treatment changes.
