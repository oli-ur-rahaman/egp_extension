# CLAUDE.md

PDMS eGP Extractor: a private Chrome MV3 extension that collects report data from `eprocure.gov.bd` into Excel. The owner is a PWD employee with permission to develop it and has their own authorized e-GP account. No approvals from PWD need to be requested.

## Read first

0. `docs/BUILD_PLAN.md`: the stages and gates of the build, once approved.
1. `docs/EXECUTION_PLAN.md`. **§13 "Resume here"** says exactly what to do next; **§12 Progress log** says what has happened. Module sections (§7) carry task IDs (`M#-T##`), automated tests (`M#-AT#`) and the owner's manual checks (`M#-MC#`).
2. `docs/PROJECT_PLAN.md` for architecture and design decisions.
3. `docs/TIME_ESTIMATE.md` for the time estimate and sprints (D27); `docs/samples/` for the agreed output format (D24–D26; regenerate with `tools/make-output-demo.py`).
4. `docs/EGP_LIMITATIONS.md`: the portal's own faults, for re-audit on request. Add new ones as they are found. When one is fixed, propose its improvement to the owner.
4. `docs/INSIGHTS.md` for what we have learned about e-GP that shapes the build. **Add to it as soon as something is learned**; the owner asked for this.
5. When documents conflict: the owner's word > PROJECT_PLAN > EXECUTION_PLAN. The ToR and Proposal (`project_scope/*.docx`) no longer bind the work (D81).

## Two PCs

The owner works from two PCs and syncs through GitHub. Anything needed to continue the work belongs in the repo; nothing machine-specific (absolute paths, local profiles). At the end of each day: `npm run verify`, commit, push. At the start: double-click `setup.cmd` (pull, install if needed, build, opens `chrome://extensions`), then reload the PDMS card. Claude's memory and chat history stay on the PC where they were made: anything Claude needs on the other PC goes in this file or the docs, and §13 "Resume here" is updated before every push.

## After every piece of progress

Update `docs/EXECUTION_PLAN.md` in the same turn: tick task status markers (`[ ]` `[~]` `[x]` `[!]`) and add a line to §12 Progress log (date, week, task IDs, result, notes). This is how the other PC knows what happened.

**Also update the owner's atlas in the same turn** (owner, 2026-11-07): the "Progress log" sheet of the private e-GP Portal Atlas artifact, https://claude.ai/artifact/NTUYHCyYNW4HLYavtYz27Y. Read it by URL with the Artifact tool, edit, and publish to that URL. It holds counts and labels only.

## Hard rules

- No portal URL, CSS selector or column mapping outside `profiles/` and `tests/`. The `egp/no-site-knowledge` lint rule enforces it.
- Never read, log or store credentials, cookie values or tokens. Recon output is redacted before it touches disk (`tools/recon/redact.js`) and lives in the git-ignored `recon/raw/`.
- Never develop against the live portal. Build against fixtures and the mock server; live checks use the smallest filter selection that proves the point. On a CAPTCHA or block page, stop and record it; don't retry.
- No CAPTCHA solving, rate-limit evasion or IP rotation, ever.
- The owner has given Claude full control of commits and pushes: commit and push after each completed step. Never commit anything `.gitignore` excludes; check `git status` first. Conventional messages: `feat(m6): …`, `test(m4): …`, `recon(flow-3): …`, `docs: …`.

## Working with the owner

- **The owner is the ToR (D81, 2026-12-04, replacing D28's warnings):** what the owner says is the scope. Don't flag work as outside the ToR or Proposal, and don't cite them as a limit. Do say plainly when new work changes one of the owner's own earlier decisions, and record each decision as a `D#`. Never send them elsewhere for approval.
- The owner drives the browser and Claude observes. Give **numbered clicks for one small step**, then wait for "done". Say exactly what to report back. Don't assume a click happened: a background-task notice is not a reply.
- The owner knows the portal and the client. Their word on scope overrides the plan, so ask early for each flow: which filters, which fields, what limits the volume. Record each answer as a `D#` decision in `docs/PROJECT_PLAN.md` §8 and in the flow's note.
- **Detail-page data is the main purpose of the tool (D25),** not an extra. The two main uses of the output are analysing tenders by a department's PEs, and one contractor's whole journey (D24).
- Flow 2 set the pattern for what the owner wants: panel filters chosen per flow, a checkerboard for notice data, and mandatory filters that keep a run a sensible size. Measure a run's size (`totalPages`) before agreeing a limit, and give the time estimate.
- Recommend one option; don't just list them. Plain language, short messages. Say so plainly when a check failed or was skipped.
- **Officials' names, addresses and numbers are public official data, and are collected (D40).** Don't treat them as a security matter in the output. Only this public repo's test files stay cleaned.
- **What a user can't see doesn't exist for this tool (D41).** Before saying a page has something, check a user can see it; hidden content isn't collected or raised with the owner.
- **Speak in what the owner sees on the page, with evidence they can check:** the page, the label, a tender ID to open. Read a real example before describing a field; never present a guess as fact.

## Recon traps (learned the hard way)

- **Log every self-run flow test in `docs/recon/self-run-log.md`** (owner, 2026-11-06), including failed ones, so runs can be repeated logged in and compared (`tools/recon/study.js`, `study-compare.js`). A run that only waits on the portal must end with FINISHED or a stated stop reason: an exit code of 0 alone proves nothing.

- **Login state:** Flow 1 logged in; Flows 3–5 either state (D35); **Flow 2 in whichever state the user is in** (D23), because logged-out Flow 2 hides LTM tenders. The panel warns before a logged-out Flow 2 run.
- **Page counts:** record the size beside them. R8 used 20 rows, the flow notes 10. On Flows 4 and 5, an empty search reports 1 page.
- `npm run recon -- watch` records one tab only. A new tab or popup needs its own `--tab N` recording; tab numbers shift, so run `tabs` first. Start the recording **before** asking for the clicks, and give it plenty of time, because the owner may take a while.
- **`TaskStop` does not stop a recorder on Windows:** the node child survives. Always run `npm run recon -- stop`, and always **before asking the owner to log in**. Login and account pages are skipped by the recorder, but no recording should overlap a login anyway.
- Compare requests field by field before crediting a cause: a single space in `office` undid a confident conclusion. Print whole rows when comparing; four rows of ten gave a wrong claim about status.
- Tab numbers shift, and `watch --tab N` can land on DevTools: run `tabs` first and read the title it prints. `watch` also caught 0 requests on the right tab once, cause unknown, so check the count straight after the clicks. `snapshot` reads rows from the page and is the reliable fallback.
- Look at breakdowns before asking for more clicks: the LTM answer was already in a printed table.
- The recorder once missed requests with no error, and the cause is unknown. It now prints `LINK LOST` if its connection closes. Confirm a click's request really appears in `network.json`, and fall back to reading the page's inline JS, which often tells you more anyway.
- The response body in `network.json` is often the quickest source: a list response carries `totalPages` and the rows, so several clicks can be read from one recording.
- Print structure, not personal values. When reading captures, don't echo field values, account IDs or officials' names. A "skeleton" of a cell's HTML still prints its text: print booleans and counts instead. Nothing with those goes into a commit; this repo is **public**.
- Never open `project_scope/id and pass.txt`.
- Run `npm run verify` before every commit, not just lint. Run it from PowerShell: from Git Bash (`cd /c/egp_extension`) every unit suite fails with "Vitest failed to find the runner" before any test runs (2026-11-12).
- Shell: backticks inside a double-quoted `node -e` or `sed` string run as commands, and regex backslashes get mangled. Write helper scripts to the scratchpad with the Write tool and pass the repo as the working directory. `require()` resolves relative to the script, so read files with `fs` and `process.cwd()`.
- `tools/launch-chrome.ps1 -WithExtension` doesn't load the extension: tested on Chrome 156, the flag is ignored. Load `dist/` once via `chrome://extensions` (Developer mode, Load unpacked). After a rebuild, press the extension's reload button there.

## Layout and commands

`src/background` service worker · `src/content` content scripts · `src/panel` side panel · `src/shared` bus, schemas · `profiles/` Site Profile · `vendor/` pinned libs (hash-checked) · `tests/unit|golden|e2e|fixtures|mock-server` · `tools/` build, vendor, recon, launch-chrome.

`npm run verify` (lint + typecheck + unit + build) must be green before any commit. `npm run e2e` needs `npm run build` first. `npm run mock` runs the fake portal. `npm run fixtures` rebuilds `tests/fixtures/` from the git-ignored `recon/raw/`, so it only runs on the PC holding it.
