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
python3 tests/verify_anchors.py
```
Every PR adding a drug formulation, modifying an equation, or touching `data/` MUST keep `tests/verify_anchors.py` green and add an anchor assertion for any newly added drug.
