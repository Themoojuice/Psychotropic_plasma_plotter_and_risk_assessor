# Handover — 24 December 2026

> **Since this was written.** Pull requests #7 and #8 were merged on 24 December, so section 3 below is
> out of date and `AGENTS.md` section 9 is now binding. Work package WP-04 (Australian dose units) was
> done on 26 December — see `docs/ROADMAP.md`, which is the file to trust for what is left. Everything
> else here still holds. The next thing in the list is WP-11.


For whoever picks this project up next, person or model. Read this, then the five files in section 2, before
touching anything. It is written to stand alone when pasted into a fresh conversation.

## 1. What this is

**Psychotropic Plasma Plotter** — repository `Themoojuice/Psychotropic_plasma_plotter_and_risk_assessor`
(public, GitHub Pages). A static web app, no build step, no dependencies, works offline. Given a regimen of
antipsychotic doses it draws the plasma level of each drug over time, the share of dopamine D2 receptors
occupied, and the rate at which that occupancy is changing, each with a band for how much people differ.
It also holds a handover scribe and a literature lookup, which this handover does not cover.

It is an **educational pharmacometric visualiser**. It explains what a regimen is doing and how sure anyone
can be about it. It describes drugs and regimens. It does not diagnose, monitor, or say what to do, and it
takes no patient identifiers. Those limits are written into `AGENTS.md` section 1 and enforced by tests.

The project owner is a doctor working in psychiatry in Queensland, with a pharmacy degree. He built the
first tools, uses them for his own learning and for teaching, and is preparing a teaching session for
junior doctors from this work. Who else the tool is for, and on what footing, is an open governance
question that is his to settle (work package WP-08). Until it is settled, build to the stricter reading
above.

## 2. Read these first, in this order

1. `AGENTS.md` — the binding rules. Short. Section 5 ("numbers never change silently") and section 9
   (effect domains, proposed) matter most.
2. `docs/ARCHITECTURE.md` — layout, the dependency rule, what each test file protects and what to do when
   one fails.
3. `docs/ROADMAP.md` — the work packages. One package, one branch, one pull request.
4. `docs/MODEL_AUDIT.md` — every known problem with the model, with evidence. Findings are numbered
   (M1, U1, C1…) and the tests refer to them.
5. `docs/EFFECTS_DESIGN.md` — the design for the next stage: side effects, the patient card, uncertainty,
   the animated view.

Then run it:

```bash
node --test                       # must be green before and after every change. Node 20+, nothing to install
python3 tests/verify_anchors.py   # older script, still required
python3 -m http.server 8000       # then open http://localhost:8000
```

## 3. Where things stand

- **`main`** is the live site. Never push to it. The owner merges pull requests.
- **Pull request #7** (`wp-01/potency-values-and-evidence-grades`): quetiapine's D2 potency corrected from
  29.7 to 525 ng/mL, with its source; three defined evidence grades (A, B, C) on every potency value, shown
  on screen; a new test that checks a potency value against measured plasma-level and occupancy pairs.
  Tests green: 139 tests, 123 pass, 0 fail, 16 recorded as known discrepancies. The model meets 17 of 33
  published anchors.
- **The pull request containing this file** (`plan/effect-domains-design`): documents only. It is stacked on
  #7, so merge #7 first.
- **Nothing else is in flight.**

What the tool can be leaned on for today is stated in one paragraph near the top of `MODEL_AUDIT.md`. In
short: oral agents, haloperidol and aripiprazole are reasonable; paliperidone palmitate has the right shape
but probably reads 30–40% high; zuclopenthixol depot and Acuphase levels should not be compared with a
measured level; quetiapine occupancy is now the right size but its peak is under-called by about ten points.

## 4. The rules that matter most

These are in `AGENTS.md`. They are repeated here because breaking any one of them is how this project goes
wrong.

1. **Open the source.** Every pharmacological figure is tagged *retrieved* (you read it in the source; say
   when and how), *computed* (a test here reproduces it) or *recalled* (from memory or model knowledge,
   unchecked). A recalled figure may be written down as a lead. It may not go into a file the app loads.
2. **Never widen an anchor window to get a pass.** If the model misses a published figure, fix the model or
   record the miss as a known discrepancy with an audit finding.
3. **Any change to a constant or an equation needs a model changelog entry** before the regression lock can
   be re-recorded. The tool that re-records it refuses otherwise. This is deliberate.
4. **One purpose per pull request.** A refactor must leave the regression lock untouched. A change to a
   number must not ride along with a refactor.
5. **No directives, no diagnoses, no patient identifiers, no text meant for a clinical record.** The
   first-generation tool had a risk layer with banners and a paste-into-notes summary. It was retired on
   purpose (`docs/LEGACY_MAP.md`). Do not bring it back under another name.
6. **Show the uncertainty.** A median curve always has its band. A potency value always has its grade.
7. **`legacy/` is frozen.** Never edit it.
8. **Write for clinicians.** Spell acronyms out the first time. Say what changes on screen, not only in code.

## 5. What to do next

In this order. Each is specified in `docs/ROADMAP.md`.

| Order | Work package | Why now | Kind of work |
|---|---|---|---|
| 1 | **WP-04** Australian dose units | Small, and it removes a way the tool actively misleads: a charted paliperidone dose typed as labelled is modelled 36% low | Interface only; no number moves |
| 2 | **WP-11** Split the library into molecule and formulation levels | Everything in the next stage builds on it | Pure refactor; the regression lock must not move |
| 3 | **WP-14** Uncertainty engine | Every later output needs a band and a "what would narrow this" | New engine module behind tests |
| 4 | **WP-15** Patient card, kidney function, enzymes | Makes "unknown" a real value | Engine and data; needs sources read |
| 5 | **WP-16** Engagement of other receptors | Side effects cannot be explained from D2 alone | Data-heavy; every value needs a source and a grade |
| 6 | **WP-17** Effect-domain framework and anticholinergic burden | Proves the framework on the simplest domain | Engine, data, interface |
| 7 | **WP-18 to WP-21** Further domains, one per pull request | | Data-heavy |
| any time after 3 | **WP-22, WP-23** The animated view | Independent of the effect domains | Interface |
| in parallel | **WP-02, WP-03, WP-13** Re-fit zuclopenthixol, paliperidone, quetiapine curves | The biggest remaining errors in the plasma model | Need primary papers and careful fitting |
| owner | **WP-08** Governance | Must be settled before any effect domain is shown to colleagues | Not a coding task |

**Where care matters most.** Anything that puts a figure into a data file: read the source, record how it
was read, and have the owner check it. Refactors and interface work behind the test suite are much lower
risk. If the work is being shared between a stronger and a faster model, give the first kind to the
stronger one.

## 6. The decision already made about the next stage

The owner asked whether the next stage needs a synthetic patient with a simulated circulation, liver,
kidneys and mental state. **The design says no**, and `docs/EFFECTS_DESIGN.md` section 2 gives the reasons.
In brief: none of the wanted outputs comes out of simulated physiology; every unsourced constant makes the
picture look more exact while being less so; what organs contribute here is a change in clearance, which is
one sourced multiplier with a range; and a simulated mental state would be fiction with axes.

What is built instead:

- **Three layers.** Exposure (exists) → engagement of each receptor or channel → effect domains.
- **Two lines of evidence per domain**, shown side by side and never multiplied together: mechanism
  (receptor engagement) and measurement (trial results).
- **A patient card** in which every item may be *unknown*, and unknown widens the bands.
- **Three kinds of uncertainty kept apart**: how much people differ, how well the population value is
  known, and what is not known about this person.
- **Tiers with spreads, not numbers**, wherever the driving evidence is extrapolated.
- **An animated view drawn from the engine's real working**, one-way and read-only, on the pattern of
  "watch the maths" in the owner's `Themoojuice/spood-stacker` repository. Read the header comment of
  `maths.js` there before starting WP-22: it is the specification.

If a later request asks for organ simulation or a symptom trajectory, that is a change of design for the
owner to make with the reasons in front of him, not a work package to pick up.

## 7. Decisions waiting on the owner

1. **Merge pull request #7**, then the one containing this file.
2. **The risperidone / paliperidone potency value.** 11.06 ng/mL (nine patients, in use) or 8 ng/mL (98
   people, pooled, the same basis as the haloperidol and olanzapine values), or a paliperidone-only figure
   if the Arakawa 2008 full text gives one. Evidence under M9 in the audit.
3. **Governance (WP-08).** Who the tool is for and on what footing.
4. **Check two tables by eye**: Table 1 of Kapur 2000 against the PDF (it was read through a page-reading
   tool), and Table 1 of Nord 2011 (an image; it holds the area under the curve that WP-13 needs).
5. **A face-validity table**: ten everyday regimens and the side-effect tier a psychiatrist would expect in
   each domain, written *before* the model produces anything, so it cannot be fitted to the model.
6. **Full texts through library access**: the Huhn 2019 supplement, van Harten 1999, Arakawa 2008, Uchida
   2011, and the Australian product information for each molecule.

## 8. What was learned the hard way on 24 December

Worth knowing before the first literature task.

- **A figure can be real and still be about the wrong thing.** The old quetiapine value (29.7 ng/mL, labelled
  as D2) was almost certainly a serotonin 5-HT2A figure. It sat in the library with a confident label. Check
  what receptor, what unit, which molecule (parent or parent plus metabolite), and whether the maximum was
  fixed at 100%.
- **Abstracts often lack the number.** Uchida 2011 and Samtani 2009 do not give their key values in the
  abstract. Say so and leave the figure as a lead; do not fill it in from memory.
- **Tables are often images.** PubMed Central returned the text of Nord 2011 without its Table 1. Record
  that the table was not read.
- **Page-reading tools summarise.** When a figure came through one, read it twice with different questions
  and record that it was not checked by eye.
- **Check for retractions.** One quetiapine occupancy paper in the search was retracted (Nikisch 2010).
- **A single curve has limits no constant can fix.** A one-compartment curve that peaks at time T cannot be
  below 74% of its peak at 2T (audit M2). Quetiapine has the same kind of problem (M10). When an anchor
  cannot be met by any choice of constants, the equation is the problem: say so and stop tuning.
- **Compare a potency value at the *measured* plasma level**, not the modelled one. Otherwise a wrong
  plasma curve hides a right potency value, or the reverse. `tests/potency_sources.test.mjs` does this.
- **Look at the page.** A headless browser at phone and desktop width, both themes, console open, takes two
  minutes and has caught layout problems the tests cannot.

## 9. Leads that have not been checked

From memory. Treat as places to look, not as facts.

- The Australian product information for oral paliperidone is recalled as reporting clearance lower by about
  32%, 64% and 71% in mild, moderate and severe kidney impairment. The engine's formula gives 20%, 39% and
  49% (computed). If the recollection holds, the tool under-shows accumulation.
- The United States application number for olanzapine tablets is recalled as 20-592; the library says 20-595.
- Samtani 2009 is recalled as reporting a clearance near 4.95 L/h and a volume near 391 L for the 1-monthly
  paliperidone injection. The library uses the 3-monthly model's 1960 L for all three injections.
- Arakawa 2008 is recalled as giving a plasma level for half-occupancy of about 6.7 ng/mL for paliperidone.
- Every reference range in the library is recalled as matching the 2017 consensus guideline, although it is
  labelled 2026.

## 10. Sources opened on 24 December 2026

All found and read through PubMed unless noted. "Abstract" means only the abstract was read.

| Source | Read | Used for |
|---|---|---|
| Nord et al. Int J Neuropsychopharmacol 2011;14(10):1357-66. doi:10.1017/S1461145711000514 | Full text (PubMed Central), tables excepted | Quetiapine potency; plasma anchors |
| Kapur et al. Arch Gen Psychiatry 2000;57(6):553-9. doi:10.1001/archpsyc.57.6.553 | Full text on the publisher's site through a page reader, twice | Patient plasma-level and occupancy pairs; origin of the old value |
| Tauscher-Wisniewski et al. J Clin Psychiatry 2002;63(11):992-7. doi:10.4088/jcp.v63n1106 | Abstract | Quetiapine occupancy anchors |
| Vernaleken et al. Int J Neuropsychopharmacol 2010;13(7):951-60. doi:10.1017/S1461145710000374 | Full text through a page reader; tables missing | Cross-check |
| Uchida et al. J Clin Psychopharmacol 2011;31(3):318-25. doi:10.1097/JCP.0b013e318218d339 | Abstract | Which drugs the pooled analysis covers |
| Hart, Schmitz, Gründer. Front Psychiatry 2022;13:832209. doi:10.3389/fpsyt.2022.832209 | Full text (PubMed Central) | Haloperidol, olanzapine, risperidone, aripiprazole values |
| Remington et al. Am J Psychiatry 2006;163(3):396-401. doi:10.1176/appi.ajp.163.3.396 | Abstract | Risperidone active-moiety value |
| Arakawa et al. Psychopharmacology 2008;197(2):229-35. doi:10.1007/s00213-007-1029-z | Abstract | Paliperidone occupancy by dose |
| Nyberg et al. Int Clin Psychopharmacol 1995;10(4):221-7. doi:10.1097/00004850-199511000-00003 | Abstract | Zuclopenthixol evidence grade |
| Samtani et al. Clin Pharmacokinet 2009;48(9):585-600. doi:10.2165/11316870-000000000-00000 | Abstract | 1-monthly paliperidone model structure |
| Magnusson et al. Clin Pharmacokinet 2017;56(4):421-433. doi:10.1007/s40262-016-0459-3 | Abstract | 3-monthly paliperidone clearance and volume |
| Huhn et al. Lancet 2019;394(10202):939-951. doi:10.1016/S0140-6736(19)31135-3 | Abstract | Side-effect measurements (design) |
| Kapur et al. Am J Psychiatry 2000;157(4):514-20. doi:10.1176/appi.ajp.157.4.514 | Abstract | Occupancy and movement side effects (design) |
| Alper et al. Biol Psychiatry 2007;62(4):345-54. doi:10.1016/j.biopsych.2006.09.023 | Abstract | Seizure incidence (design) |
| Salahudeen et al. BMC Geriatr 2015;15:31. doi:10.1186/s12877-015-0029-9 | Abstract | Anticholinergic scales disagree (design) |
| Chew et al. J Am Geriatr Soc 2008;56(7):1333-41. doi:10.1111/j.1532-5415.2008.01737.x | Abstract | Anticholinergic activity (design) |
| Sato et al. Psychopharmacology 2015;232(19):3497-505. doi:10.1007/s00213-015-4002-2 | Abstract | Histamine H1 occupancy (design) |
| van Harten, Hoek, Kahn. BMJ 1999;319(7210):623-6. doi:10.1136/bmj.319.7210.623 | Citation only | Acute dystonia (design) |
| Beach et al. Psychosomatics 2018;59(2):105-122. doi:10.1016/j.psym.2017.10.009 | Citation only | QT lengthening (design) |

## 11. Working with the project owner

- He is a clinician and pharmacist, not a programmer. He is not familiar with Python. Do the work and say
  what changed on screen. Where he must do something himself, give the exact step.
- He knows the pharmacology better than this repository does. Assume specialist knowledge. Tell him plainly
  when the evidence contradicts something in the tool, including something he built.
- He wants attention to detail over speed, and plain words over jargon. Spell acronyms out.
- Australian context: Therapeutic Goods Administration, Pharmaceutical Benefits Scheme, Queensland. United
  States and United Kingdom sources are fine for evidence and wrong for labelling, units and regulation.
- He has hospital library access and can fetch a full text if given the DOI and told which table or figure
  is needed.
- He merges pull requests. Decisions about what the tool is for are his.
