# Antipsychotic PK & D2 Receptor Occupancy Project — Consolidated Handoff & Resume Pack

Compiled: 18 December 2026
Scope: Consolidates all retrieved code, pharmacometric research, architectural specifications, and Gemini chat milestones across:
1. **Zuclopenthixol PK Plotter (`zucloplotter2`)**
2. **Risperidone / Paliperidone PK Plotter (`Paliplotter final`)**
3. **The D2 Vanguard — Polypharmacy Striatal D2 Receptor Occupancy & EPSE/NMS Risk Simulator**

---

## 1. Source Inventory & Version Provenance

| Artifact | Location | Date | Status / Notes |
|---|---|---|---|
| `zucloplotter2 (1) (1).html` | Gmail (`psych tools`, 26 Mar 2026; also 10 Feb & 26 Feb 2026) | Feb–Mar 2026 | Deployed single-file HTML (Oral, Acetate, Decanoate; 4–50 µg/L trough band; >100 µg/L auto-alert). Grab raw bytes directly from Gmail if needed (API strips `<script>` tags on HTML attachments). |
| `Pali_plotter_feb26.html` / `Paliplotter final` | Drive & Gmail | Oct 2025 – Mar 2026 | Full source recovered verbatim from Drive (`paliplotter_final_verbatim.html`). |
| `Google Keep Document` | Drive | 6 Sep 2025 | Early Zuclopenthixol PK Simulator (`Vd/F=1400`, `CL/F=17.4`, `Ka_ace=0.0217`, `Ka_dec=0.0015`). Had slow-Ke Acetate Tmax bug (~60 h), later fixed in `zucloplotter2` & March 2026 spec. |
| `Clinical Tool Development: D2 Occupancy` | Drive | 6 Mar 2026 | Authoritative architectural spec for **The D2 Vanguard** (Bateman + L'Hôpital + Extended Michaelis-Menten + eGFR + Child-Pugh + Chronic D2 sensitisation + Diazepam masking + Akathisia/NMS gates). |
| `Antipsychotic D₂ Occupancy Simulator Design` | Drive | Oct 2025 / Mar 2026 | PopPK/PD synthesis: Olanzapine sex/smoking covariates, Risperidone/Paliperidone EC50 = 11.1 ng/mL, Zuclopenthixol proxy EC50 = ~0.7 ng/mL (flupentixol) + Nyberg 1995 gap. |
| `Zuclopenthixol Pharmacokinetic Target Research` | Drive | 7 Sep 2025 | AGNP Level 3 trough range 4–50 ng/mL, lab alert 100 ng/mL, Acuphase sustained-plateau vs rapid-tranquilisation analysis, Poulsen fluctuation ratios. |
| `Zuclopenthixol Acetate Plasma Concentration` | Drive | 7 Sep 2025 | Intensive 150/150/100 mg Acuphase superposition model, CYP2D6 PM (+50%)/IM (+30%), Age >=65 (+30%), multiplicative (+104%), CYP2D6/3A4 DDIs. |
| `Zuclopenthixol Oral PK Parameters` | Drive | 7 Sep 2025 | F = 47% (44–49% regulatory) vs 60–80% academic, food effect (+20–26% AUC, unchanged Tmax 4 h), steady-state anchors (20 mg/d -> ~13 ng/mL; 10 mg/d -> 6.5 ng/mL 12h trough). |

---

## 2. What Is Included in This Resume Bundle

1. **`zuclo_plotter_reconstructed_v2.html`** — Single-file, mobile-first Zuclopenthixol PK Simulator combining all recovered features from `zucloplotter2`, the mobile-optimized Gemini chat iteration (graph-on-top, 8w/18w quick-zoom, sticky Add Dose, trailing 14-day Acetate & 7-day Decanoate cumulative tooltip + 400 mg ceiling alert), and all CYP2D6 / Age / Hepatic / Food / DDI covariates from your 3 Zuclopenthixol Drive papers.
2. **`d2_vanguard_v1.html`** — Runnable v1.0 implementation of **The D2 Vanguard** faithfully encoding the March 2026 Architectural Specification:
   - Unidirectional data flow + pure JS PK/PD engine + adaptive time-stepping around acute bolus spikes
   - Extended Michaelis-Menten competitive binding (`Occ_net = 100 * sum(Ci/EC50_i) / (1 + sum(Ci/EC50_i))`)
   - eGFR renal clearance scaling (`f_e`) + Child-Pugh hepatic scaling + Olanzapine Male/Smoker CYP1A2 covariates
   - Chronic D2 Sensitisation danger-floor shift (80% -> 65%), Concurrent Diazepam phenotypic masking (+10% visual band shift without altering occupancy curve), Akathisia concordance check, non-dismissible NMS critical alert (>85% + lead-pipe rigidity)
   - Persistent low-confidence warning banner + graceful-degradation toggle for Zuclopenthixol proxy EC50
   - One-click Copy-to-Clipboard **EMR Clinical Note Summary**
3. **`paliplotter_final_verbatim.html`** — Clean, runnable export of your validated Risperidone/Paliperidone PopPK tool (Samtani 2009 / Magnusson 2017 / T'jollyn 2024).
4. **`pk_pd_parameters_master.json`** — Machine-readable single source of truth for all drug parameters, covariates, DDI multipliers, validation anchors, and confidence ratings.

---

## 3. Known Scientific Gaps & Uncompleted Roadmap Items

1. **Resolve Zuclopenthixol Direct Human PET EC50:** Pull full text of Nyberg et al. (1995, *Psychopharmacology*, PMID 8748043) to check for paired plasma levels alongside striatal D2 occupancy (51%, 71%, 75% at 7 h) and replace the interim flupentixol proxy (`~0.7 ng/mL`).
2. **Unify into One Modular Clinical Suite (`Serendipity_studies` / GitHub Pages / PWA):** Extract the PK/PD math engine from `pk_pd_parameters_master.json` into a shared ES module with Vitest unit tests asserting every calibration anchor (Oral Zuclo 20 mg/d = 13 ng/mL; Acuphase 100 mg Cmax = 41 ng/mL at 36 h; Oral Risperidone 4 mg/d Cmin,ss = 19.4 ng/mL; PP1M 117 mg/mo Cavg,ss = 20 ng/mL; Droperidol + PP1M competitive displacement).
3. **Add Missing Agents & Kinetics:**
   - Risperdal Consta (21-day hard-coded lag phase)
   - Oral Paliperidone ER (zero-order 24-hour OROS input)
   - Haloperidol (PO/IM/Decanoate), Aripiprazole (partial agonist — requires distinct Emax/intrinsic-activity PD logic, NOT simple antagonist competitive binding!), and Chlorpromazine
4. **Population Uncertainty Bands (5th–95th Percentile Shaded Envelope):** Add Monte Carlo or closed-form CV% ribbons (e.g., ±30–50% IIV) so clinicians see inter-individual spread instead of false point-estimate precision.
5. **Local Session Persistence & Offline Packaging:** Bundle Chart.js + date-fns + annotation plugin locally (zero CDN dependency for air-gapped Queensland Health / hospital intranet desktops) and add `localStorage` saved scenarios + JSON export/import.
