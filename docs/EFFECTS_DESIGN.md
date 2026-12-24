# Design: what else a regimen is doing

*Written 24 December 2026. A plan, not a description of anything built. Work packages WP-14 to WP-23 in
[`ROADMAP.md`](ROADMAP.md) carry it out. Rules it adds are proposed in `AGENTS.md` section 9.*

Evidence tags are the same as in `MODEL_AUDIT.md`: **retrieved** (read in the source on the date given),
**computed** (a test here reproduces it), **recalled** (from memory, unchecked, a lead only).

## 1. What is being asked for

The tool today answers one question about a regimen: how much drug is in the blood and how much of the
dopamine D2 receptor it occupies. The next stage is to show, for the same regimen, the other things it is
doing: sedation, lengthening of the QT interval on the electrocardiogram, movement side effects
(parkinsonism, acute dystonia, akathisia), lowering of the seizure threshold, anticholinergic burden, and
whichever others earn their place. It should take account of the person's kidney function, liver function
and drug-metabolising enzymes where these change the answer, show how uncertain every output is, explain
itself case by case, and animate its own working the way Spood Stacker does.

## 2. The decision that shapes everything: no simulated organs

The request raised the idea of a full synthetic patient with a circulation, a liver, kidneys and a mental
state. **This design does not build one.** The reasons:

1. **None of the wanted outputs comes out of simulated physiology.** Sedation, QT lengthening, movement
   side effects, seizures and anticholinergic burden are predicted, as far as they can be predicted at all,
   from two things: which receptors and channels a drug engages at the level reached, and what trials
   measured. A simulated cardiac output or hepatic blood flow adds nothing to either.
2. **Every unsourced constant makes the picture look more exact and be less so.** At baseline this
   repository missed 15 of 30 published anchors with about a hundred constants, and one potency value turned
   out to belong to a different receptor (model changelog MC-0003). A physiology engine needs hundreds more
   constants, most of which have no human source at all.
3. **What organs contribute here is a change in clearance.** That is one multiplier per drug with a stated
   range. It already exists in `computeAdjustedKe`. The work is to source those multipliers and show their
   uncertainty, not to model the organ.
4. **Mental state is not simulated.** There is no validated quantitative link from receptor occupancy to one
   person's mental state over time. Drawing one would be fiction with axes. It is also the point where a tool
   stops describing drugs and starts predicting a patient, which `AGENTS.md` section 1 rules out.

What replaces the synthetic patient is smaller and more honest: **a patient card**. It is a short set of
characteristics (age band, sex, weight band, smoking, kidney function, liver function, enzyme status,
co-medications, and a few domain-specific facts such as a known baseline QT interval), every one of which
may be set to *unknown*. Unknown is a real value: it widens the bands instead of being silently replaced by
a guess.

## 3. Three layers

```
Layer A  Exposure            doses  ──►  plasma level of each molecule, with a between-person band     (exists)
Layer B  Target engagement   level  ──►  how much of each receptor or channel is engaged               (D2 exists)
Layer C  Effect domains      engagement + trial evidence + patient card  ──►  a tier with a spread, and its reasons
```

### Layer B: target engagement

The competitive-binding equation already used for D2 applies to any receptor. The new targets, in order of
how much they explain:

| Target | What it explains here | Human occupancy data? |
|---|---|---|
| Dopamine D2 | Parkinsonism, dystonia, akathisia, prolactin | Yes, for most molecules (already in the library) |
| Histamine H1 | Sedation, appetite | For olanzapine and quetiapine: Sato and colleagues 2015, doi:10.1007/s00213-015-4002-2. **retrieved** (abstract, 24 Dec 2026): six healthy men; cortical H1 occupancy about 61–80% after olanzapine 2.5 mg and 56–81% after quetiapine 25 mg; occupancy tracked sleepiness but not plasma level |
| Muscarinic M1 | Anticholinergic burden; offsets parkinsonism | Rarely. Mostly laboratory affinity |
| Alpha-1 adrenergic | Postural drop in blood pressure, sedation | No. Laboratory affinity |
| Serotonin 5-HT2A | Offsets movement side effects (contested) | Yes for several molecules. Kapur 2000 gives 29 ng/mL (14–44) for quetiapine: this is the number that was mis-filed as D2 |
| hERG potassium channel | QT lengthening | No occupancy data; laboratory concentration for half-block, compared with unbound plasma level |

**The rule that keeps this honest.** Each (molecule, target) potency carries the same evidence grade as the
D2 values do (A, B, C; defined in `data/pk_pd_library.json`). Where the grade is C, which will be most
non-D2 pairs, the engagement is **never drawn as a curve against a numeric axis and never printed as a
percentage**. It is shown as one of four words (negligible, partial, substantial, near-complete) with a
visibly soft edge. A laboratory affinity turned into "73% M1 occupancy" is exactly the false precision this
project exists to avoid.

The quetiapine teaching point this layer makes visible: a 25 mg dose plots as about 5% D2 occupancy at its
peak (computed with the corrected potency; the true peak may be about twice that, audit M10), while Sato
2015 measured well over half of H1 receptors occupied at the same dose. At that dose it is an antihistamine.

### Layer C: effect domains

Each domain rests on **two independent lines of evidence**, shown side by side and never multiplied into a
single made-up probability:

- **Mechanism**: engagement of the relevant targets from Layer B.
- **Measurement**: what trials found for that molecule. The main source is the network meta-analysis by Huhn
  and colleagues, Lancet 2019;394:939–951, doi:10.1016/S0140-6736(19)31135-3 (a correction was published:
  doi:10.1016/S0140-6736(19)31677-0). **retrieved** (abstract, 24 Dec 2026): 402 trials, 53,463 participants,
  32 oral antipsychotics; risk ratios against placebo for sedation from 0.92 (pimozide) to 10.20
  (zuclopenthixol, credible interval 4.72–29.41) and for use of antiparkinson medication from 0.46
  (clozapine) to 6.14 (pimozide); mean QT change from −2.21 ms (lurasidone) to +23.90 ms (sertindole); and
  the authors' own statement that confidence in the evidence was often low or very low. Those wide intervals
  are the uncertainty to show. The per-drug tables are in the full text and supplement, which have **not**
  been read.

When the two lines agree, the tier is firmer. When they disagree, the tool says so and shows both. That
disagreement is often the most interesting thing on the screen.

| Domain | Mechanism | Measurement | Patient-card items that change it | Output |
|---|---|---|---|---|
| Anticholinergic burden | M1 engagement | Published burden scales, and laboratory anticholinergic activity: Chew and colleagues 2008, doi:10.1111/j.1532-5415.2008.01737.x. **retrieved** (abstract): at typical doses clozapine above 15 pmol/mL atropine equivalents; chlorpromazine and olanzapine 5–15; quetiapine below 5 | Age; co-medications (benzatropine counts here) | Tier. The published scales disagree with each other (Salahudeen 2015, doi:10.1186/s12877-015-0029-9, **retrieved**: seven scales; quetiapine rated high in one, moderate in one, low in two), so the spread across scales *is* the band |
| QT lengthening | hERG block at unbound level | Huhn 2019 mean change in milliseconds per molecule; review by Beach and colleagues 2018, doi:10.1016/j.psym.2017.10.009 (**retrieved**: citation only) | Sex, age, baseline QT interval if known, potassium and magnesium if known, slow heart rate, other QT-lengthening medicines | An estimated *shift* in milliseconds with a band, plus a count of context factors present. **Never** a probability of arrhythmia |
| Sedation | H1, alpha-1, M1 | Huhn 2019 risk ratios | Age; other sedating medicines (listed as "present, not modelled" until sourced) | Tier with spread, following the plasma curve through the day |
| Parkinsonism | D2 occupancy relative to the region where it becomes likely; M1 offsets | Kapur and colleagues 2000, doi:10.1176/appi.ajp.157.4.514. **retrieved** (abstract): 22 first-episode patients on haloperidol; likelihood of response, raised prolactin and extrapyramidal effects rose as occupancy passed 65%, 72% and 78%. Plus Huhn 2019 antiparkinson-medication risk ratios | Age; never treated before | Tier with spread. The 78% figure is one small haloperidol study, so it is drawn as a soft zone, not a line |
| Acute dystonia | *Rate of rise* of D2 occupancy over the first days, and its peak | van Harten, Hoek and Kahn 1999, doi:10.1136/bmj.319.7210.623 (**retrieved**: citation only; its list of risk factors is **recalled**: young, male, never treated, high-potency drug) | Age, sex, never treated, previous dystonia | Tier. Reuses the rate-of-change machinery the taper panel already has, pointed upward |
| Akathisia | D2 occupancy; partial agonists handled separately | Huhn 2019 | — | Tier |
| Seizure threshold | None usable | Alper and colleagues 2007, doi:10.1016/j.biopsych.2006.09.023. **retrieved** (abstract): 75,873 trial participants; raised seizure incidence with antipsychotics accounted for by clozapine and olanzapine; quetiapine also associated | Epilepsy, other threshold-lowering medicines | Tier only, from measurement alone. Say plainly that there is no mechanism model |
| Postural drop in blood pressure | Alpha-1 | Trial rates where reported | Age, speed of dose increase | Tier only |
| Prolactin | D2 occupancy at the pituitary, which sits outside the blood–brain barrier | Huhn 2019 | Sex | Tier |
| Weight and metabolic | None usable | Huhn 2019 mean weight change | — | A property of the molecule, not a curve over time |

**Build order:** anticholinergic burden first (purely tabular, and it proves the framework), then QT
lengthening (best measurement data), sedation, the three movement domains (they reuse D2), then the rest.

**Always on screen: what is not modelled.** Neuroleptic malignant syndrome, serotonin toxicity, breathing
suppression from combined sedatives, clozapine's blood and heart effects, and anything else a clinician
might assume is covered. A tool that shows ten domains invites the belief that it shows them all.

**This is not the first-generation risk layer coming back.** `LEGACY_MAP.md` records that layer as retired on
purpose: threshold shifts, a concordance check against observed akathisia, a neuroleptic malignant syndrome
banner, a summary to paste into notes. The differences are the point: no thresholds that trigger banners, no
instructions, no clinical observations taken as inputs, no text meant for a record, and every output a tier
with a spread and its sources.

## 4. Kidney, liver and enzymes

These stay as modifiers of clearance. What changes is that each becomes a sourced value with a range.

**Kidney function.** Three ways to fill the card, in order of preference:

1. A measured estimated glomerular filtration rate, entered.
2. Creatinine, age, sex and weight, from which the tool computes an estimate and attaches the known
   inaccuracy of such equations as a band (source to be read; do not invent the width).
3. Unknown. The tool then uses a population range for the person's age band and sex, widened when any of a
   short list of flags is ticked (diabetes, long-standing high blood pressure, long-term lithium, known
   kidney disease, very low muscle mass).

There is **no validated way to estimate kidney function from how someone looks**, so the tool does not
pretend to. What appearance and history can honestly do is move and widen a prior. The gain is real even so:
the band for a renally cleared drug such as paliperidone visibly widens when kidney function is unknown,
which is the right thing to see.

Two existing problems belong to this work: the untouched interface is not the reference patient (audit M7),
and a lead worth checking at source. **recalled, unchecked:** the product information for oral paliperidone
reports clearance lower by about 32%, 64% and 71% in mild, moderate and severe kidney impairment. **computed:**
the engine's formula gives 20%, 39% and 49% at filtration rates of 80, 40 and 20. If the recollection is
right the tool under-shows accumulation, which is the unsafe direction. Read the Australian product
information before changing anything.

**Liver.** Keep the Child-Pugh class multipliers, source each one, grade them (most will be C).

**Enzymes.** Replace the three ad hoc switches (CYP2D6 multiplier, interacting-drug multiplier, smoker) with
a table: for each molecule, the fraction cleared by each enzyme, with a source; for each modifier (genetic
phenotype, inhibitor, inducer, smoking), its effect on that enzyme's activity, with a source. The clearance
multiplier is then the sum over enzymes of fraction × activity, plus the fraction not metabolised. Unknown
phenotype samples from the population frequencies. This is the standard static model; it needs no simulated
liver.

**Co-medications.** A small list of non-antipsychotic medicines that matter to these domains (benzatropine,
benzodiazepines, valproate, lithium, carbamazepine, common QT-lengthening and anticholinergic medicines),
each carrying only the properties a domain uses: enzyme effect, burden score, QT contribution, sedation
flag. No pharmacokinetic curves for them at first.

## 5. Uncertainty

Three kinds, kept apart because they answer different questions:

| Kind | Question it answers | Where it comes from |
|---|---|---|
| Between-person variability | How different could two similar people be? | The clearance spread already drawn as the 5th–95th percentile band |
| Evidence uncertainty | How well is the population value known? | The source's own interval where it gives one; otherwise a default width set by the evidence grade (a stated convention, not a fact) |
| Missing information | What do we not know about this person? | Every patient-card item left at unknown |

**How.** A seeded random sampler (`engine/uncertainty.mjs`) draws a few hundred to a thousand sets of values,
runs the layers for each, and reports percentiles. Seeded, so the same inputs always give the same output and
the regression lock still works.

**What it gives the interface that nothing else does: "what would narrow this?"** Re-run with each source of
uncertainty held at its middle value and see how much of the spread disappears. The answer is shown in
words: *most of the spread in this estimate comes from not knowing kidney function*. That is a statement
about the model, not an instruction, and it is the single feature most likely to make someone curious.

**Display rules.**

- No number without a band. No band without its source.
- Where the driving evidence is grade C, show a tier in words with a soft edge, not a number.
- Tiers are five steps (minimal, low, moderate, high, very high) shown as a probability across steps, drawn as
  a marker with a spread. A marker that covers three steps is the correct picture of weak evidence.
- Colour does not carry alarm. No red banners. The first-generation tool had them and they were retired.

## 6. Data model

Do work package WP-11 first (split the library into a molecule level and a formulation level). Then add:

| File | Holds |
|---|---|
| `data/targets.json` | The targets, what engagement of each means, the four engagement words and where their boundaries sit, with sources |
| `data/effect_domains.json` | Per domain: which targets drive it; the per-molecule trial figure with interval, source and grade; patient-card modifiers with size and source; the rule for combining drugs; the tier wording; the "not modelled" notes; explanation templates; the questions it poses |
| `data/patient_card.json` | Each characteristic, its allowed values, and the population range used when it is unknown, with sources |
| `data/metabolism.json` | Enzyme fractions per molecule and modifier effects |
| `data/comedications.json` | The short list of other medicines and the few properties each carries |

**Every figure in every data file carries four things:** value with unit, source with a DOI or regulator
link, `read_how` (how and when the source was actually read), and an evidence grade.

**A recalled figure never reaches the screen.** A figure from memory may be recorded as a lead in
`MODEL_AUDIT.md`. It may not be put in a file the browser loads. A test enforces this by rejecting any
runtime data entry whose `read_how` is missing or says recalled.

## 7. Engine

All pure, none touching the page, the clock or the network.

```
engine/
  pk_solver.mjs        (exists)  level after a dose; clearance scaling; time grid
  d2_occupancy.mjs     (exists)  competitive occupancy; becomes one caller of targets.mjs
  targets.mjs          the competitive-binding equation for any target; partial agonists per target
  uncertainty.mjs      seeded sampler; percentiles; "what would narrow this" shares
  patient.mjs          patient card -> clearance multipliers with ranges; kidney-function estimate
  effects/
    index.mjs          registry; evaluateEffects(simulation, patientCard, library, options)
    anticholinergic.mjs  qt.mjs  sedation.mjs  movement.mjs  seizure.mjs  postural.mjs  prolactin.mjs  metabolic.mjs
  explain.mjs          turns a domain result into ordered explanation blocks, from templates in the data
  peeks.mjs            read-only snapshots of the working, for the animated view (section 9)
```

**One shape for every domain's result**, so the interface and the tests are written once:

```js
{
  domain: 'sedation',
  tierProbability: [0.05, 0.25, 0.45, 0.20, 0.05],   // minimal .. very high; sums to 1
  band: { p05, p25, p50, p75, p95 } | null,          // null whenever the driving evidence is grade C
  overTime: [{ hour, tierProbability }] | null,      // null for domains that are properties, not curves
  drivers:  [{ kind: 'target' | 'measurement' | 'patient', key, label, share, direction, grade, source }],
  evidence: [{ claim, value, interval, source, grade, read_how }],
  agreement: 'agree' | 'mechanism_higher' | 'measurement_higher' | 'one_line_only',
  unknowns: [{ item, shareOfSpread }],
  notModelled: ['…'],
  questions: ['…']
}
```

**Properties every domain must have** (one generic test file runs them over every registered domain):

1. More of a drug never lowers a burden. The one documented exception is a partial agonist added to an
   antagonist, which already lowers functional D2 blockade.
2. Removing a drug never raises a burden (same exception).
3. Setting a patient-card item to unknown never narrows a band.
4. Tier probabilities are finite, non-negative and sum to 1.
5. A domain whose driving evidence is grade C returns `band: null`.
6. The same seed gives the same result.
7. The plasma and D2 outputs are identical whether or not effects are evaluated.

## 8. Interface

- **A shared regimen store.** The plotter holds the regimen today. Move it into a small shared module so the
  plotter, the effects board and the animated view read the same doses and patient card.
- **Patient card.** Every field has *unknown*. No names, no record numbers, no dates of birth, no free text
  (unchanged from `AGENTS.md` section 1).
- **Effects board.** One row per domain: tier marker with its spread, evidence-grade chip (the A, B, C chips
  already built), the top two drivers. Tap a row for the detail: drivers in order, the evidence table with
  sources, what would narrow the spread, what is not modelled, and the questions.
- **Time.** The board follows the plotter's time cursor, so sedation two hours after a dose and twenty hours
  after are different pictures.
- **Explanations are assembled, not generated.** `explain.mjs` picks template blocks from the data file
  according to the top drivers and fills in this regimen's values. Offline, repeatable, and every sentence
  traceable to a template someone reviewed.
- **Questions, not directions.** Each domain may pose one or two questions about mechanism (*which receptor
  accounts for most of this?*). It may not pose a question that is a direction in disguise (*should the dose
  be reduced?*).
- **Wording is tested.** A test scans every string the browser can show for directive and diagnostic words
  (cease, stop, withhold, administer, give, must, should, recommend, urgent, immediately, suspected,
  confirmed, diagnos-) and fails on a match outside an allow-list of quoted source titles. The tool says
  "this regimen", "the model", "estimated". It never says "your patient".

## 9. The animated view: "watch the working"

Borrowed directly from Spood Stacker's "watch the maths" (`maths.js` and `opts.onPeek` in `engine.js` of
`Themoojuice/spood-stacker`, read 24 December 2026). What made that work, and carries over unchanged:

1. **Drawn from the engine's real working, not a canned film.** The engine hands out small read-only
   snapshots as it goes. Here: the release rate of each dose, each molecule's level, each target's engagement,
   each domain's result.
2. **One-way.** The view never talks back to the engine, and the engine's output is identical with the view
   on or off (property 7 above).
3. **Scenes in the engine's own order**, each with its title and its equation in the picture and a plain
   "what's this?" underneath.
4. **One object per thing that persists.** There, each photograph glided from scene to scene. Here, each
   dose and each molecule does.
5. **`frame(t)` draws exactly one frame for time t**, so tests and screenshots are repeatable.
6. **Tap to hold, swipe back; cuts and fades under the reduce-motion setting; draws only while something
   moves; stops drawing when scrolled out of sight.**

Scenes:

| | Scene | What moves | Equation in the picture |
|---|---|---|---|
| 1 | Where the dose sits | Each dose as a reservoir draining at its real release rate: a tablet in hours, a depot over weeks | First-order release |
| 2 | Into the blood | The level curve drawing itself; the between-person band breathing around it | The two-exponential curve |
| 3 | Competing for the receptor | A hundred D2 tiles filling, coloured by molecule, as the time cursor moves; a partial agonist's tiles half-lit | Competitive binding |
| 4 | The other receptors | The same grid for H1, M1, alpha-1 | Same equation |
| 5 | What it adds up to | Domain rows settling to their tiers, spreads included | The combining rule for the domain in view |
| 6 | What we do not know | Each spread separating into its three kinds, then the list of what would narrow it | — |

**Uncertainty is drawn, not footnoted.** In scene 4 the texture of the tiles is the evidence grade: crisp for
A, slightly soft for B, hatched and blurred for C, with no count shown. Someone who watches it once will not
mistake a laboratory affinity for a measurement again.

**Built so it can be tested.** A scene is a pure function from (snapshots, time) to a list of shapes. A small
renderer draws the list. Tests check the lists, not pixels. The existing `TimeSeriesCanvas` stays for the
charts.

## 10. Tests

- `tests/anchors/effect_anchors.json`, same rules as the existing anchors: from a source that was opened,
  window from the source, misses recorded and never widened. Many will be *orderings* (at usual doses the
  anticholinergic tier of clozapine is at or above olanzapine's, which is at or above quetiapine's: Chew
  2008) because orderings are what the evidence supports.
- The generic property tests in section 7.
- The wording test in section 8 and the recalled-figure test in section 6.
- The regression lock extended to effect outputs (possible because the sampler is seeded).
- **A face-validity table written by the project owner before looking at the model:** ten everyday regimens
  and the tier a psychiatrist would expect in each domain. Written first, so it cannot be fitted.

## 11. What this needs from the project owner

1. **Governance (WP-08) before any effect domain is shown to colleagues.** Estimates about a regimen entered
   alongside a real person's characteristics sit closer to the regulator's definition of decision support
   than a plasma curve does. That is for the health service's digital and clinical governance people to
   settle, and the answer may change section 8.
2. **Full texts**, through library access: the Huhn 2019 supplement (per-drug tables for every domain), van
   Harten 1999, Arakawa 2008, Uchida 2011, and the Australian product information for each molecule.
3. **The face-validity table** in section 10.
4. **Which domains matter most on the ward.** The build order above is a guess about that.
