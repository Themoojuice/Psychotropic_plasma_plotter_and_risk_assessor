# legacy/ — the first-generation tools, frozen

These five files are the starting material for this project, archived byte-for-byte on
21 December 2026. They are kept so that the history is not lost and so that the live app can be
checked against them. **They are not part of the live app and are not published to the website.**

| File | What it is |
|---|---|
| `zuclo_plotter_reconstructed_v2.html` | Zuclopenthixol plasma-level plotter (oral, Acuphase, depot) |
| `paliplotter_final_verbatim.html` | Risperidone and paliperidone palmitate plasma-level plotter |
| `d2_vanguard_v1.html` | Multi-drug D2 occupancy simulator with a risk-alert layer |
| `pk_pd_parameters_master.json` | The constants all three were built from |
| `HANDOFF_AND_ARCHITECTURE.md` | The research pack's summary and roadmap (18 December 2026) |
| `SHA256SUMS` | Checksums; `tests/site_integrity.test.mjs` fails if any file changes |

## Rules

1. **Do not edit these files.** Improvements go in the live app (`engine/`, `modules/`, `data/`).
2. **Do not copy code out of them without reading `AGENTS.md` section 1.** `d2_vanguard_v1.html` produces
   diagnostic conclusions and treatment directives (for example a neuroleptic malignant syndrome banner
   telling the user to stop all D2 antagonists). The live app deliberately does not. The reasons, with the
   tool's own output as evidence, are in `docs/LEGACY_MAP.md`.
3. **Do not treat their numbers as validated.** The word "validated" in the Paliplotter's title referred to a
   table of reference figures it printed but never computed against. `docs/MODEL_AUDIT.md` lists where the
   model misses them.

## What they are used for

- `tools/capture_legacy_golden.mjs` ran each HTML file, unmodified, in a headless browser and recorded
  what it plotted for 19 scenarios → `tests/golden/legacy/*.json`.
- `tests/legacy_parity.test.mjs` proves the live engine's equations reproduce those outputs when given
  these constants.
- `docs/LEGACY_MAP.md` accounts for every feature: kept, changed, retired or dropped.

The HTML files still open in a browser (they load their styling and charting library from the internet),
if you want to see what they looked like.
