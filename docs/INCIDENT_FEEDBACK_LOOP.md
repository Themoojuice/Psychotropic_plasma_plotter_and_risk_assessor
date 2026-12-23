# How a problem at the bedside becomes a fix

The app records its own failures and hands them to whoever is going to fix them — usually an AI agent
working in this repository. This describes the whole path, what it deliberately does not do, and how
to keep it honest.

## The loop

```
  Something goes wrong in a browser
            │
            ▼
  engine/incident_log.mjs records it          ← automatic
  (bounded, local, nothing sent anywhere)
            │
            ▼
  Diagnostics panel in the page footer         ← opens itself if a displayed number may be wrong
            │
            ▼
  Person exports the report                    ← THE HUMAN STEP. See "Why a person is in the loop".
   ├── Copy / download, paste into a chat with an agent
   └── "Open a GitHub issue" → prefilled issue in this repository
            │
            ▼
  Agent reproduces it FROM THE REPORT'S SCENARIO, as a failing test
            │
            ▼
  Agent fixes the cause; the test stays
            │
            ▼
  Pull request → merge → the problem can never come back silently
```

The last two steps are what make this a loop rather than a pile of logs. A report that produces a
fix but no test buys nothing: the same bug returns on the next refactor and nobody notices. The
report is written to push against that — it opens by telling the agent to write the test first, and
it hands over a scenario in exactly the shape `tests/helpers/lock_scenarios.mjs` uses, so there is no
excuse not to.

## Why a person is in the loop

Automatic telemetry would be easier to describe and worse in every way that matters here.

1. **There is nowhere to send it.** The app is static files on GitHub Pages with no server, and
   `AGENTS.md` section 2 forbids any external network call at run time. Adding a reporting endpoint
   would break offline operation on a hospital workstation, which is a main reason the app exists.
2. **The regimen is clinical content.** A report carries drug names, doses, timings and patient
   covariates, because without them nothing can be reproduced. That is not patient-identifying, but it
   is not something to ship off a hospital machine silently either.
3. **Silent collection from a clinical tool is the wrong default.** If reports left a ward computer
   without anyone choosing to send them, the honest thing would be to say so prominently — at which
   point you have a consent banner on a teaching tool. Better to make the export one click and let
   the person look at it first.

So: everything up to the export is automatic, the export is a decision, and everything after it is
ordinary repository work.

## What a report contains

- **Instructions to the agent first.** Write the test, then fix; treat `suspect` ahead of `error`;
  if the fix moves a number, `docs/MODEL_CHANGELOG.md` is mandatory.
- **The incidents**, worst first, deduplicated with a count, first and last seen, and the first few
  stack frames.
- **A reproduction scenario** — the regimen and covariates on screen, as doses with hour offsets from
  the first one, ready to paste into the lock scenarios.
- **The environment** — browser, language, online or not, window size, whether service workers are
  supported.
- **A privacy note**, so whoever is about to paste it into a chat window reads it first.

## What a report never contains

Binding, and tested:

- No patient identifiers. The app has no field for one (`AGENTS.md` section 1).
- **No text anybody typed.** Nothing from the handover scribe: not field values, not saved-session
  names, not truncated fragments. When something fails in a module that holds typed text, the log
  records the kind of failure and the size of the data, never the data.
- No automatic transmission of anything, anywhere.

`tests/incident_log.test.mjs` enforces the second point two ways: context strings are capped and
flattened by `sanitiseContext`, and a test reads `modules/mse/mse_ui.mjs` and fails if it ever passes
a context key outside `key`, `bytes`, `target`, `characters`. If you add reporting to a module that
holds typed text, extend that test rather than working around it.

## For an agent picking up a report

1. **Reproduce before you touch anything.** Paste the scenario into `tests/helpers/lock_scenarios.mjs`
   or write a focused test in `tests/incident_log.test.mjs`. If you cannot reproduce it, say so in
   the issue and ask what else was on screen — do not guess at a fix.
2. **Rank by severity, not by noise.** `suspect` means a clinician may have read a wrong number off a
   chart that looked fine. That outranks a loud crash.
3. **Fix the cause, keep the test.** The test is the deliverable as much as the fix is.
4. **If a displayed number moves**, `AGENTS.md` section 5 applies in full: changelog entry, then
   `node tools/update_regression_lock.mjs --changelog MC-000N`, committed together.
5. **Consider whether the invariant was missing.** Often the better fix is not only the bug but a new
   check in `checkSimulation` so the whole class of problem is caught next time.
6. **Close the issue with the pull request number**, so the next person can see the path from report
   to fix.

## Adding new incident reporting

Record something when a person could otherwise be misled, not whenever a branch is taken. A log full
of routine events is a log nobody reads.

Worth recording: a silent drop or fallback that changes what is displayed; an invariant violation; a
failure the person will assume succeeded (a copy, a save, offline caching).

Not worth recording: ordinary validation of something the person is still typing; anything that
happens on every render; anything whose context you cannot describe without including typed text.

Use the existing codes in `CODE` where one fits, add a new one where none does, and give the message
in plain words — the person reading it on a ward is a clinician, and the agent reading it has never
seen your change.
