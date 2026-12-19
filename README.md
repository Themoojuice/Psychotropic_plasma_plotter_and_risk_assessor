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
3. **Secondary Psychosis & Catatonia Reference (`modules/reference/`)**
   - Searchable, non-scoring epidemiological lookup (hallucination modality ORs/RRs, catatonia setting/age/motor stratification, and Lisbon / anti-NMDAR relapse cohorts).

## Local Preview & Automated Tests

```bash
python3 tests/verify_anchors.py
python3 -m http.server 8000
# Open http://localhost:8000
```

## Educational / Non-SaMD Notice
This toolkit is strictly an educational pharmacometric visualiser, local documentation formatter, and cited literature reference. It does not ingest patient identifiers, diagnose conditions, monitor patients, or prescribe treatment changes.
