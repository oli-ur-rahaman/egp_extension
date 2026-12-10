# eGP Data Extraction Extension — Master Plan

**Project codename:** `egp_ext`
**Target portal:** Bangladesh e-GP — `https://www.eprocure.gov.bd`
**Artifact:** Unpacked Chrome MV3 extension (private distribution, never published to Chrome Web Store)
**Document status:** v0.1 — Plan of record, with decisions up to D27 in §8. **Where §1–§7 and §8 disagree, §8 and `docs/recon/` win:** they hold what recon found and what the owner decided (e.g. Tender Info is List + Detail, filters are live, export is About + Data).
**Last updated:** 2026-09-09

---

## 0. How to read this document

| Section | Answers |
|---|---|
| [1. Scope](#1-scope-of-work) | What we are building, and explicitly what we are not |
| [2. Discovery](#2-discovery-plan--how-i-learn-the-pages) | How I learn the site, page by page, with you driving |
| [3. Architecture](#3-system-architecture) | How the thing is built |
| [4. Phases](#4-delivery-phases-tests--your-manual-checklists) | Build order, tests, and your manual checklist per phase |
| [5. UI/UX](#5-uiux-design) | What it looks like and why |
| [6. Guardian](#6-guardian--continuous-review--self-healing) | Surviving eGP changing its HTML; the secret code |
| [7. Extras](#7-things-you-didnt-ask-for-but-need) | Risk register, legal, data integrity, repo layout |
| [8. Decisions](#8-decision-log) | Locked decisions and open questions |

Terms used throughout:

- **Flow** — one of the five report pages we extract from.
- **Sprint** — one complete execution of a flow with a chosen filter configuration. Produces exactly one `.xlsx`.
- **Combination** — one concrete set of filter values within a sprint (e.g. Ministry=X, Agency=Y, Year=2025).
- **Site Profile** — the versioned JSON file holding every selector, URL and page rule. The single place the site's structure is described.

---

## 1. Scope of work

### 1.1 Goal

A private Chrome extension that turns a slow, manual, click-heavy reporting task on the Bangladesh e-GP portal into a supervised, resumable, one-click data sprint that ends in a clean Excel table.

### 1.2 The five flows

| # | Flow ID | Page | Special behaviour |
|---|---|---|---|
| 1 | `procurement_transaction_report` | Procurement Transaction Report | List page only |
| 2 | `tender_info` | Tender Info | List page only |
| 3 | `app_info` | APP Info | Per-row **detail page in a new tab** → extract → close → return |
| 4 | `contract_info` | Contract Info | Per-row **detail page in a new tab** → extract → close → return |
| 5 | `experience_info` | Experience Info | Per-row **detail page in a new tab** → extract → close → return |

Flows 1–2 share the **List Pattern**. Flows 3–5 share the **List + Detail Pattern**. Two patterns, five configurations — this is why the engine is flow-agnostic and the flows are data, not code.

### 1.3 Core user journey (the contract)

1. User opens Chrome and navigates to eGP. **(user)**
2. User logs in with their own credentials. **(user — the extension never sees, stores or transmits credentials)**
3. User navigates to the target report page. **(user)**
4. User opens the extension side panel and picks the flow. **(user)**
5. Extension reads the page's filter controls and **mirrors every dropdown into its own UI**, each with an **"All"** checkbox. **(extension)**
6. User selects the values they want; any filter left on "All" will be iterated exhaustively. **(user)**
7. Extension computes the execution plan, shows an estimate, and waits for **Start**. **(user confirms)**
8. Extension applies filters to the real page, walks every combination and every result page, extracts rows, checkpoints continuously, and recovers from throttles/logouts without losing progress. **(extension)**
9. Extension exports **one `.xlsx`, one sheet, one flat database-style table** containing everything from that sprint. **(extension)**
10. User analyses, sorts and filters in Excel. **(user)**

### 1.4 In scope

- Filter mirroring, including **cascading/dependent dropdowns** (Ministry → Agency → PE), where the child option list only exists after the parent is chosen.
- Exhaustive **"All" iteration**, expanded lazily as a tree walk (see §3.5).
- Pagination handling on result lists.
- Detail-page harvesting in a managed background tab for flows 3–5.
- Durable, crash-safe progress; **resume after browser restart**.
- Adaptive pacing and a graded recovery ladder for throttling, logout and server errors.
- Single-sheet flat Excel export with full filter provenance on every row.
- A hidden Developer mode, unlocked by a secret code, offering **both** a drift report and an AI-assisted repair path — developer chooses which.
- Full run logs and an audit trail.

### 1.5 Explicitly out of scope

- Chrome Web Store publication, auto-update infrastructure, or multi-tenant distribution.
- Storing, typing or automating **login credentials**. The user always logs in personally.
- Downloading tender attachments/PDFs (can be a later phase; not v1).
- Any attempt to bypass CAPTCHA, WAF rules, or authentication.
- IP rotation / proxy chaining as a default operating mode (see §7.2).
- Server-side components. Everything runs locally in the user's browser.

### 1.6 Definition of done (v1)

- All five flows complete a full "All"-iterated sprint on live eGP without manual babysitting beyond re-login.
- A killed browser mid-sprint resumes to within one combination of where it stopped, with zero duplicate and zero lost rows.
- Row counts reconcile against the portal's own reported totals for a sampled set of combinations (§7.4).
- Every selector lives in the Site Profile; zero selectors hard-coded in logic files.
- Preflight health check catches an intentionally broken selector before a run starts.
- Secret code unlocks Dev mode; drift report exports and is machine-readable by me.

---

## 2. Discovery plan — how I learn the pages

I cannot design against a site I have not seen. This phase is **you and me at the browser together**, and it is the highest-value part of the project — everything downstream is generated from what we capture here.

### 2.1 The mechanism (agreed: CDP attach)

You launch Chrome with a debugging port open. I attach from this session over the Chrome DevTools Protocol and can read the DOM, the dropdown option lists, and the network traffic of whatever page you are on. **You** do all navigation, login and clicking. **I** observe, ask, and write down what I learn.

Setup (I will script this as `tools/launch-chrome.ps1` in Phase 0):

```
chrome.exe --remote-debugging-port=9222 --user-data-dir="D:\Laragon-root\www\egp_ext\.chrome-profile"
```

Notes on this:
- A **separate profile directory** is used deliberately. Your everyday Chrome profile stays untouched, and your normal browsing is never exposed to this session.
- You log in inside that window. Cookies live in that profile only.
- I read page structure. I do not read, log or store credential fields — the recon scripts explicitly redact `input[type=password]` and any field named like a password/token.
- You can close the window at any moment and the link is severed.

### 2.2 Recon sessions

Seven short sessions. Each ends with a written artifact, so nothing lives only in conversation.

| Session | What we do | Artifact produced |
|---|---|---|
| **R0 — Link-up** | Launch the debug Chrome, I verify attach, we confirm I can read a trivial page | `tools/launch-chrome.ps1`, confirmed CDP link |
| **R1 — Orientation** | You log in; we map the portal shell: nav, session cookie name, logout behaviour, what an expired session looks like, what an error page looks like | `docs/recon/00-portal-shell.md` |
| **R2 — Flow 1** | Procurement Transaction Report, full checklist below | `docs/recon/flow-1.md` + profile fragment |
| **R3 — Flow 2** | Tender Info | `docs/recon/flow-2.md` + fragment |
| **R4 — Flow 3** | APP Info, incl. the detail-tab behaviour | `docs/recon/flow-3.md` + fragment |
| **R5 — Flow 4** | Contract Info | `docs/recon/flow-4.md` + fragment |
| **R6 — Flow 5** | Experience Info | `docs/recon/flow-5.md` + fragment |

### 2.3 The per-flow recon checklist

For each flow I will walk you through exactly these questions, in this order, and ask you to perform specific clicks. This is the script I will follow — you will always know what I need and why.

**A. Identity**
1. Exact URL of the page. Is it reachable directly, or only via navigation?
2. Does a hard refresh keep you on the page, or bounce you to a menu/login?

**B. Filters**
3. Enumerate every filter control: label, HTML type (select / multiselect / date / text / radio), and its `name`/`id`.
4. Which filters are **dependent**? I will ask you to change a parent dropdown while I watch what fires — an XHR? a full postback? — and how long the child takes to populate.
5. Are there filters that are **mandatory** before Search will run?
6. Is there a date range, and what is its format and any maximum span the server enforces?
7. What does the option list look like — are there `--Select--` / `All` placeholder options we must skip or can exploit?

**C. Search & results**
8. What does clicking Search actually do — XHR into a container, or full page reload? *(This is the single biggest determinant of speed and block-risk.)*
9. The result table: exact column headers, and for each, what the value means and its type.
10. Does the page report a total ("Showing 1–20 of 437")? **Critical** — this is our correctness oracle.
11. Pagination model: numbered pages / next button / infinite scroll / page-size selector. Can page size be raised (20 → 100)? Raising it is the cheapest possible throttle mitigation.
12. What is shown for **zero results**? We must distinguish "legitimately empty" from "failed".

**D. Detail pages (flows 3–5 only)**
13. How is the detail opened — `target="_blank"`, `window.open`, JS handler, or a plain link we could navigate directly?
14. Is the detail URL **deterministic** (contains an id we can construct)? If yes, we can skip clicking entirely and navigate straight to it — a large win.
15. What fields does the detail page carry, and which are one-to-many (tables inside the detail)?
16. Does closing the tab disturb the parent page's state (lost pagination, reset filters)?

**E. Failure surfaces**
17. I will ask you to deliberately let the session idle/expire so I can capture the logged-out page signature.
18. We record any error/maintenance page HTML we encounter.
19. We note response timings under normal load, to calibrate the "site is slowing down" detector.

**F. Network**
20. I capture the request/response shape of the search call. If it returns JSON or a clean HTML fragment, we register it as a fast path.

### 2.4 What I hand back after each session

- A human-readable recon note (`docs/recon/flow-N.md`) — findings, screenshots, decisions.
- A **Site Profile fragment** — machine-readable selectors with fallbacks.
- **HTML fixtures** — saved snapshots of the page in each meaningful state (loaded, results, empty, error, detail). These become our offline test suite and our drift baseline. This is why we can test later without hammering the live portal.

> **You do not need to prepare anything.** I will give you one instruction at a time — "click X", "now change the Ministry dropdown", "let this sit for 20 minutes" — and I will explain what I am looking for each time.

---

## 3. System architecture

### 3.1 Shape

```
┌─────────────────────────────────────────────────────────┐
│  SIDE PANEL (UI) — vanilla JS + Web Components           │
│  state is projected from the service worker, never owned │
└───────────────▲─────────────────────────────────────────┘
                │  typed message bus (request/response + events)
┌───────────────▼─────────────────────────────────────────┐
│  SERVICE WORKER — the brain. Owns all state.             │
│   • Job Engine      (plan → queue → execute → checkpoint)│
│   • Rate Governor   (adaptive pacing)                    │
│   • Sentinel        (classifies every page outcome)      │
│   • Recovery Ladder (retry → reset → cooldown → pause)   │
│   • Store           (IndexedDB: rows, checkpoints, logs) │
│   • Exporter        (SheetJS → single-sheet .xlsx)       │
│   • Guardian        (preflight, drift, dev mode)         │
└───────────────▲─────────────────────────────────────────┘
                │  scripting.executeScript / tab messaging
┌───────────────▼─────────────────────────────────────────┐
│  CONTENT SCRIPTS — dumb hands, no state                  │
│   • Filter Reader   • Filter Applier   • Table Parser    │
│   • Detail Parser   • Page Classifier                    │
│  All driven by the SITE PROFILE. Zero hard-coded rules.  │
└─────────────────────────────────────────────────────────┘
```

**Why the service worker owns all state:** MV3 service workers get killed. Content scripts die on navigation. A popup dies when it closes. Only a design where *every* mutation is written to IndexedDB before it is acknowledged survives that. The UI is a pure view. This is what makes "resume after crash" real instead of aspirational.

**Why the Side Panel, not a popup:** a popup closes the instant you click the page — which is constantly, during a run. The side panel stays open beside the page, which is exactly the supervised-run experience you asked for.

### 3.2 The Site Profile — the keystone

Every URL, selector, column mapping and page rule lives in one versioned JSON document. No selector appears anywhere else in the codebase. This one decision is what makes §6 (self-healing) possible at all.

```jsonc
{
  "site": "eprocure.gov.bd",
  "profileVersion": "1.0.0",
  "capturedAt": "2026-09-XX",
  "flows": {
    "procurement_transaction_report": {
      "url": "...",
      "pattern": "list",
      "pageAssert": { "must": ["#reportContainer"], "mustNot": ["#loginForm"] },
      "filters": [
        {
          "id": "ministry",
          "label": "Ministry",
          "selector": "#ddlMinistry",
          "fallbacks": ["select[name*='Ministry']", "label:has-text('Ministry') + select"],
          "type": "select",
          "dependsOn": null,
          "children": ["agency"],
          "skipOptionPatterns": ["^--", "^Select", "^All$"]
        }
      ],
      "search": { "selector": "#btnSearch", "mode": "xhr|postback", "settle": {} },
      "results": {
        "table": "#gvReport",
        "row": "tbody tr",
        "totalText": ".pager-info",
        "columns": [ { "key": "tender_id", "header": "Tender ID", "cell": "td:nth-child(2)", "type": "string" } ]
      },
      "pagination": { "mode": "numbered", "next": "...", "pageSizeControl": "..." }
    }
  }
}
```

Three layers are merged at load time, highest priority last:

1. **Shipped profile** — what we captured and committed.
2. **Override layer** — patches written by Dev mode repairs. Never touches the shipped file, so rollback is one click.
3. **Session layer** — ephemeral, for a single run.

### 3.3 Job model & durability

```
Run ─┬─ Sprint (one flow, one filter config, one .xlsx)
     └─ Combination[] ─┬─ Page[] ─┬─ Row[]
                       └─ Detail[] (flows 3-5)
```

- Every unit has a stable, deterministic ID derived from its filter values — so a resume recomputes identical IDs and knows exactly what is already done.
- Rows are written to IndexedDB **as they are parsed**, not at the end.
- A checkpoint is committed after every completed page and every completed combination.
- Every row carries a `row_hash` (stable hash of its natural key) so overlapping combinations dedupe automatically.

### 3.4 Extraction strategy (hybrid, decided after recon)

Per your answer, we decide this from evidence in §2.3-C8/F20:

- **If** the search is an XHR returning structured data → register it as a **fast path**: the engine replays that call directly. Fewer page loads, far lower throttle risk, much faster.
- **Otherwise** → **UI path**: real clicks on real controls, parse the rendered DOM.
- The engine supports both behind one interface; the profile declares which each flow uses. If a fast path breaks, it falls back to the UI path automatically and logs the downgrade.

### 3.5 Cascading "All" — a tree walk, not a product

This is the subtle part and it will bite anyone who assumes a simple cartesian product.

If Ministry = **All** and Agency = **All**, Agency's option list *does not exist* until a Ministry is chosen. So the plan cannot be fully enumerated up front. Instead:

```
for each Ministry option M:
    select M  →  wait for Agency to repopulate
    for each Agency option A under M:
        select A  →  ... recurse to next dependent level ...
            execute combination, paginate, extract
            CHECKPOINT
```

Consequences designed for:
- The total combination count is an **estimate** until the walk completes. The UI shows `≈` and refines the number live as branches are discovered.
- The checkpoint stores the *path* through the tree (`[M_index, A_index, page]`), so resume re-enters the exact branch.
- A parent with zero children is recorded as a legitimate empty branch, not an error.

### 3.6 Sentinel — classifying what just happened

After every navigation or search, the page is classified into exactly one outcome. Everything downstream keys off this, and it is why the extension can tell "no data" apart from "we got blocked".

| Outcome | Detected by | Action |
|---|---|---|
| `OK` | page assertions pass, results container present | continue |
| `EMPTY` | assertions pass, zero rows, empty-state marker present | record empty, continue |
| `LOGIN_WALL` | login form signature / redirect to login URL | **pause**, notify, wait for user re-login, resume |
| `RATE_LIMITED` | 429/403, throttle text, or latency > adaptive threshold | recovery ladder |
| `SERVER_ERROR` | 5xx, maintenance page signature | recovery ladder |
| `TIMEOUT` | settle condition not met in budget | recovery ladder |
| `SHAPE_CHANGED` | assertions fail but page is clearly not an error | **halt run**, capture drift evidence, alert |

`SHAPE_CHANGED` is deliberately fail-loud. Silently extracting garbage because a column moved is the worst possible outcome for a data project — worse than stopping.

### 3.7 Recovery ladder

Escalates on repeated failure, resets on success:

| Level | Trigger | Response |
|---|---|---|
| 0 | first failure | immediate single retry |
| 1 | 2nd–3rd | exponential backoff with jitter: 5s → 15s → 45s |
| 2 | 4th | **hard reset** — close the working tab, open a fresh one, re-navigate, re-apply filters from checkpoint |
| 3 | 5th | **cool-down** — 5 min pause with visible countdown, then resume at reduced pace |
| 4 | persistent | **pause + desktop notification**; run state preserved indefinitely, resumable days later |

Crucially, **every level resumes from checkpoint**. There is no path in this design where a failure loses collected data — which is the specific failure of your previous tool.

### 3.8 Rate Governor (the alternative to IP rotation)

- Token-bucket pacing with randomised inter-request delay (never a robotic fixed interval).
- Rolling latency measurement: if median response time rises above baseline, the governor **slows down before** the server pushes back.
- Reduce total requests at the source: raise page size where the site allows it, prefer the fast path, reuse one tab rather than opening many.
- Per-run request budget with a visible counter.
- `proxy` permission is **not** requested in the manifest. A documented extension point exists should evidence later prove IP-based blocking — a deliberate, reviewed change, not a default.

### 3.9 Technology choices

| Concern | Choice | Rationale |
|---|---|---|
| Manifest | MV3 | Only option; MV2 is dead |
| UI | Vanilla JS + Web Components + CSS custom properties | No framework, no build step needed to debug, tiny bundle, nothing to go stale |
| Build | esbuild | Sub-second builds; only needed for bundling SheetJS |
| Storage | IndexedDB (via `idb`) | `chrome.storage` is too small and too slow for thousands of rows |
| Excel | SheetJS, **vendored locally** | CSP forbids CDN loading in an extension |
| Tests | Vitest (unit) + Playwright (integration vs local mock) | Test parsers against fixtures, never against live eGP |
| Types | JSDoc + `checkJs` | Type safety without a TS toolchain in the extension |

---

## 4. Delivery phases, tests & your manual checklists

Ten phases. Each has a gate: it is not done until both the automated tests pass **and** you have signed off the manual checklist.

---

### Phase 0 — Foundation
**Goal:** Repo, build, load-and-see-it-work.
**Deliverables:** repo skeleton, `manifest.json`, esbuild config, side panel that opens and says hello, `tools/launch-chrome.ps1`, CDP recon scripts, git initialised with a commit convention.

- *Automated:* build succeeds; manifest validates; lint clean.
- **Your checklist:**
  - [ ] `chrome://extensions` → Developer mode → Load unpacked → loads with **no errors**
  - [ ] Extension icon appears; clicking it opens the side panel
  - [ ] `tools/launch-chrome.ps1` opens a separate debug Chrome and I confirm attach

---

### Phase 1 — Discovery (§2 executed)
**Goal:** Complete, evidence-backed knowledge of all five flows.
**Deliverables:** 6 recon notes, complete Site Profile v1.0.0, HTML fixture library, **local mock eGP server** replaying the fixtures.

- *Automated:* profile validates against its JSON Schema; mock server serves every fixture.
- **Your checklist:**
  - [ ] Sessions R0–R6 completed together
  - [ ] You have read each recon note and confirmed it matches what you know of the portal
  - [ ] Any business rule I got wrong is corrected before we build

---

### Phase 2 — Core engine (flow-agnostic)
**Goal:** The brain, with no site knowledge in it.
**Deliverables:** job engine, state machine, IndexedDB store, checkpoint/resume, message bus, structured logger.

- *Automated:* unit tests on the planner tree walk; **kill-and-resume simulation** proving no lost/duplicate rows; ID determinism tests.
- **Your checklist:**
  - [ ] I demo a fake 3-level run, kill the service worker mid-way, and it resumes exactly
  - [ ] Log output is readable to you, not just to me

---

### Phase 3 — Flow 1 vertical slice
**Goal:** One flow working end-to-end against the **mock**, then live.
**Deliverables:** filter mirroring, cascading "All" expansion, filter application, table parsing, pagination, checkpointing, raw export.

- *Automated:* parser golden-file tests vs fixtures; pagination tests; cascade tests; empty-state test.
- **Your checklist:**
  - [ ] Panel shows the same dropdowns as the real page, with the same options
  - [ ] Selecting values in the panel visibly applies them to the real page
  - [ ] A small run (one ministry, one year) produces rows that **match what you see on screen**, spot-checked row by row
  - [ ] Row count matches the portal's own "of N" total

---

### Phase 4 — UI build-out
**Goal:** §5 realised.
**Deliverables:** full side panel — flow picker, filter card, plan preview, run controls, live progress, log stream, export, empty/error/loading states, light + dark.

- *Automated:* component tests; accessibility pass (keyboard, focus order, contrast ≥ 4.5:1).
- **Your checklist:**
  - [ ] Every state legible at a glance — you can tell what it's doing without asking me
  - [ ] Pause/Resume/Stop behave exactly as labelled
  - [ ] Nothing shifts or flickers during a run
  - [ ] Looks right in both light and dark

---

### Phase 5 — Flow 2
**Goal:** Prove the List Pattern generalises.
**Success criterion:** flow 2 is added by **writing profile JSON only** — zero new engine code. If engine changes are needed, the abstraction was wrong and we fix it here, not later.

- **Your checklist:** [ ] Small live run verified against the page, same as Phase 3.

---

### Phase 6 — Flows 3, 4, 5 (List + Detail)
**Goal:** The detail-tab pattern.
**Deliverables:** managed background tab lifecycle, detail parser, direct-URL fast path where the detail URL is deterministic, merge of list row + detail fields into one flat record, orphan-tab cleanup.

- *Automated:* tab lifecycle tests (incl. "tab crashed mid-extract"); merge tests; leak test — 200 details, zero tabs left open.
- **Your checklist:**
  - [ ] Detail tabs open and close cleanly; nothing piles up
  - [ ] The parent page keeps its place — pagination is not reset
  - [ ] A row's detail fields match the detail page, spot-checked on 5 rows
  - [ ] Interrupting mid-detail and resuming does not duplicate or skip that row

---

### Phase 7 — Resilience
**Goal:** Survive eGP pushing back.
**Deliverables:** Sentinel classifiers built from **real captured signatures**, recovery ladder, rate governor, login-wall pause/resume, desktop notifications.

- *Automated:* fault-injection suite against the mock — 429s, 500s, session drops, hangs, malformed HTML; assert correct classification and correct ladder level every time.
- **Your checklist:**
  - [ ] I force a logout mid-run; extension pauses, tells you to log in, and resumes cleanly after you do
  - [ ] I kill the network mid-run; it backs off and recovers, no data lost
  - [ ] You close the browser mid-run; on reopen it offers to resume and does so correctly

---

### Phase 8 — Export & data quality
**Goal:** The Excel file you actually wanted.
**Deliverables:** single-sheet flat export; provenance columns; type coercion (dates as dates, numbers as numbers); frozen header + autofilter; dedupe by `row_hash`; **reconciliation report** comparing collected vs portal-reported totals.

- *Automated:* export golden tests; type coercion tests; dedupe tests; large-file test.
- **Your checklist:**
  - [ ] File opens in Excel with no repair prompt
  - [ ] Sorting and filtering work natively; dates sort as dates
  - [ ] Filter context columns let you tell exactly where any row came from
  - [ ] Reconciliation report shows zero unexplained gaps

---

### Phase 9 — Guardian & Dev mode
**Goal:** §6 realised.
**Deliverables:** preflight health check, drift detection, secret-code gate, Developer panel offering **both** repair modes with you choosing, drift report export, override layer with rollback.

- *Automated:* deliberately break a selector in a fixture → preflight must catch it before the run starts; drift report schema validation; override apply/rollback tests.
- **Your checklist:**
  - [ ] Secret code opens Dev panel; wrong code does nothing and is not guessable from the UI
  - [ ] With a selector broken, preflight blocks the run and explains which one
  - [ ] Dev panel offers both paths and you can choose
  - [ ] Drift report exports and I can act on it
  - [ ] A bad override can be rolled back in one click

---

### Phase 10 — Hardening & handover
**Deliverables:** full-scale live runs of all five flows; performance profiling; `README`, `OPERATIONS.md` (day-to-day), `MAINTENANCE.md` (what to do when the site changes), `SITE-PROFILE.md`; final code review; v1.0.0 tag.

- **Your checklist:**
  - [ ] You ran a full sprint on every flow yourself, unaided by me
  - [ ] The docs answered your questions without asking me
  - [ ] You can load the extension on a fresh machine from the repo alone

---

## 5. UI/UX design

### 5.1 Principles

1. **One surface.** The side panel is the whole application. No popup, no options page, no separate windows.
2. **Always answer three questions:** What is it doing? How far along? What do I do next?
3. **Progressive disclosure.** Setup, run, and export are three states of one panel — never all at once.
4. **Quiet by default.** Colour is reserved for status. Grey is the resting state; colour means something.
5. **No dead ends.** Every error names the problem and offers the next action.
6. **Honest progress.** `≈` when the total is an estimate. Never a fake percentage.

### 5.2 Visual language

**Replaced by D44 where they differ; `src/panel/panel.css` holds the current tokens.**

- **Type:** system font (Segoe UI on Windows). 13px base (side panels are narrow), 11-12px meta, 20px flow name. Tabular numerals for all counters so digits don't jitter.
- **Density:** 8px spacing grid. Comfortable, not cramped — a 400px panel with air beats a dense one.
- **Radius:** 8px controls, 12px messages, pill-shaped buttons.
- **Colour:** near-neutral base; one blue for what can be acted on; other colours only for state.
  - `--primary #0b57d0` · `--ok #146c2e` · `--warn #8a5300` · `--error #b3261e` · `--muted #5f6368`
- **Dark mode:** full parity via CSS custom properties and `prefers-color-scheme`. Not an afterthought.
- **Motion:** 150ms ease-out on state change only. No spinners that spin forever — indeterminate work shows a live activity line instead.

### 5.3 Layout

```
┌────────────────────────────────────────┐
│  eGP Extractor            ● Ready      │  ← header: status pill, always visible
├────────────────────────────────────────┤
│  Flow                                  │
│  ┌──────────────────────────────────┐  │
│  │ Procurement Transaction Report ▾ │  │
│  └──────────────────────────────────┘  │
│  ✓ Page matches this flow              │  ← live page-match check
├────────────────────────────────────────┤
│  FILTERS                    ⟳ Reload   │
│                                        │
│  Ministry                    [✓] All   │  ← "All" checkbox disables the select
│  ┌──────────────────────────────────┐  │
│  │ (all 42 items)                ▾  │  │
│  └──────────────────────────────────┘  │
│                                        │
│  Agency                      [ ] All   │
│  ┌──────────────────────────────────┐  │
│  │ Roads & Highways Department   ▾  │  │
│  └──────────────────────────────────┘  │
│    ↳ depends on Ministry               │  ← dependency made visible
│                                        │
│  Fiscal Year                 [ ] All   │
│  ┌──────────────────────────────────┐  │
│  │ 2024-2025                     ▾  │  │
│  └──────────────────────────────────┘  │
├────────────────────────────────────────┤
│  PLAN                                  │
│  ≈ 42 combinations · ≈ 18 min          │  ← estimate, honestly marked
│  Est. 1,200–3,000 rows                 │
│                                        │
│         ┌──────────────────────┐       │
│         │    ▶  Start sprint   │       │  ← single primary action
│         └──────────────────────┘       │
└────────────────────────────────────────┘
```

**Running state** replaces PLAN and collapses FILTERS:

```
├────────────────────────────────────────┤
│  ● Running          ⏸ Pause   ⏹ Stop   │
│                                        │
│  ████████████░░░░░░░░░░░░  17/≈42      │
│                                        │
│  Ministry: Ministry of Communication   │  ← current branch, in plain words
│  Agency:   Roads & Highways Dept       │
│  Page 3 of 8                           │
│                                        │
│  1,847 rows   ·   6.2 rows/s   ·  4:12 │
│                                        │
│  ▸ Activity log                        │  ← collapsed by default
└────────────────────────────────────────┘
```

**Recovering state** — the moment that matters most, and where most tools go silent:

```
│  ⚠ Site not responding                 │
│  Backing off · retry in 0:38           │
│  Attempt 2 of 5 · progress is saved    │  ← the reassurance is the feature
│                     [ Retry now ]      │
```

**Login-wall state:**

```
│  ⚠ Your eGP session expired            │
│  Log in again in the eGP tab.          │
│  The sprint will resume automatically. │
│  1,847 rows collected so far — safe.   │
│                     [ Open eGP tab ]   │
```

**Done state:**

```
│  ✓ Sprint complete                     │
│  3,241 rows · 42 combinations · 21:04  │
│  ✓ Totals reconciled with portal       │
│                                        │
│    ┌────────────────────────────┐      │
│    │  ⬇ Download Excel          │      │
│    └────────────────────────────┘      │
│    View report · Start another         │
```

### 5.4 Interaction rules

- **"All" checkbox** disables its select and shows the option count (`all 42 items`) — you always know the size of what you asked for.
- Checking "All" on a **parent** automatically implies iteration of its children; the UI says so explicitly rather than leaving you to infer it.
- **Start is disabled** until the page matches the flow and the plan is computable, with the reason shown inline.
- **Pause** is instant and safe. **Stop** asks once, then exports whatever was collected — never discards it.
- Every error toast carries an action, never just an apology.
- Full keyboard operation; visible focus rings; ARIA live region announcing state changes.

### 5.5 Dev mode entry

Nothing in the UI hints it exists. Clicking the version number in the footer **7 times** reveals a single unlabelled input. The correct code opens the Developer panel. A wrong code does nothing at all — no error, no shake, no feedback that a code even exists.

---

## 6. Guardian — continuous review & self-healing

eGP will change its HTML. This section is how the project survives that, and it is the reason §3.2 exists.

### 6.1 Defence in depth

**Layer 1 — Resilient selectors.** Every selector ships with ordered fallbacks and a semantic strategy (find by *label text*, not by `#ctl00_ContentPlaceHolder1_ddl3`). ASP.NET-generated IDs are the most fragile thing on a page; we never depend on one alone.

**Layer 2 — Preflight health check.** Before every run, the extension silently asserts every selector the flow needs against the live page. Any failure blocks the run with a precise message: *"Filter 'Agency' not found — site may have changed. Run Dev → Drift Report."* **You never get corrupt data from a changed page; you get a stop.**

**Layer 3 — Runtime assertions.** Column count, header text and value types are checked per page. A silently shifted column is caught, not exported.

**Layer 4 — Structural fingerprint.** Each captured page has a stored fingerprint (normalised DOM skeleton hash + key landmarks). Drift is measured against it, so we can tell "cosmetic change" from "structural change".

### 6.2 The secret code

- The code is **never stored in plaintext**. The source contains only `SHA-256(code + salt)`.
- **Honest note:** an unpacked extension's source is readable by anyone with the folder. The code is a **safety interlock against accidental activation**, not a security boundary against an attacker who already has your disk. It is exactly as strong as it needs to be for its actual job.
- Rate-limited: 5 wrong attempts → 15-minute lockout, to stop idle guessing.
- Unlocks for the session only; re-locks on browser restart.
- Changeable from within Dev mode.

### 6.3 Dev panel — both paths, you choose

Per your instruction, the panel presents **both** options and the developer picks:

```
┌────────────────────────────────────────┐
│  DEVELOPER MODE            🔓 unlocked │
├────────────────────────────────────────┤
│  Health                                │
│  Flow 1  ✓ 24/24 selectors OK          │
│  Flow 2  ✓ 19/19                       │
│  Flow 3  ⚠ 2 fallbacks used            │  ← degraded, not broken: early warning
│  Flow 4  ✗ 3 selectors missing         │
│  Flow 5  ✓ 22/22                       │
│                                        │
│         [ Run full health scan ]       │
├────────────────────────────────────────┤
│  Site change detected in Flow 4.       │
│  How do you want to repair it?         │
│                                        │
│  ○ A · Export drift report             │
│      Capture evidence for the          │
│      developer to patch. Offline,      │
│      no API key, reviewed by a human.  │
│                                        │
│  ○ B · AI-assisted repair              │
│      Propose new selectors here and    │
│      now. Needs your API key, entered  │
│      at use time. Every change is      │
│      shown as a diff and requires      │
│      your approval before it saves.    │
│                                        │
│              [ Continue ]              │
├────────────────────────────────────────┤
│  Overrides: 2 active  [View] [Rollback]│
└────────────────────────────────────────┘
```

**Path A — Drift report.** Produces `drift-report-<flow>-<date>.zip`:
- failing selectors, with what was expected and what was found
- sanitised DOM snippets around each failure (credentials/tokens stripped)
- current vs baseline structural fingerprint, with a diff
- candidate replacement selectors, ranked, generated locally by heuristic
- screenshots of the affected regions
- environment: profile version, extension version, Chrome version, timestamp

That file is directly consumable by me. Hand it over and I patch the profile — **and if needed I re-drive the controlled Chrome exactly as in §2 to re-inspect from scratch and diff the site against the code.**

**Path B — AI-assisted repair.**
- API key is entered at the moment of use, held in memory, **never persisted, never bundled**.
- Only the sanitised DOM fragment is sent — never full pages, never session data.
- The proposal is shown as a **before/after diff with a live test result** ("proposed selector matches 1 element, extracts: 'Roads & Highways Department'").
- Nothing is written without your explicit approval.
- Approved changes land in the **override layer** with a full audit entry; one-click rollback.
- Overrides are marked provisional until they are folded into the shipped profile by a reviewed commit.

### 6.4 Versioning & audit

- Site Profile is semver'd: **patch** = selector fix, **minor** = new field/filter, **major** = restructure.
- `CHANGELOG-PROFILE.md` records every change, its cause, and the drift report that motivated it.
- Extracted data carries `profileVersion` — so you can always tell which extraction rules produced any given file.
- Every extraction run stores a manifest: profile version, extension version, timestamp, filter config, counts, warnings.

### 6.5 Standing maintenance rhythm

- **Every run:** preflight (automatic, invisible unless it fails).
- **Monthly:** you open Dev → Run full health scan. Two minutes. Catches drift before it interrupts real work.
- **On any anomaly** (odd counts, missing columns, unexplained stops): export drift report, send to me.
- **After each repair:** fixtures refreshed, golden tests updated, fingerprint baseline re-based.

---

## 7. Things you didn't ask for, but need

### 7.1 Legal & ethical posture

- Data is accessed **through your own authenticated account**, with the access rights you already hold. The extension automates your own clicks; it does not obtain anything you could not obtain manually.
- No authentication bypass, no CAPTCHA solving, no WAF evasion. If the portal genuinely blocks us, we slow down — we do not fight it.
- Public procurement data is published for transparency; this tooling serves that purpose.
- Politeness is designed in, not bolted on: the rate governor exists so this never becomes a load problem for a public service.
- **Recommended:** check the portal's terms of use for automation clauses. If any doubt exists, that is a conversation with BPPA, not a technical workaround.

### 7.2 On IP rotation (raised, and my recommendation)

Recorded for the decision log:

1. Throttling on an authenticated portal is almost certainly **per account**, not per IP. Rotating IPs would not lift a per-account limit.
2. A mid-session IP change is the classic **session-hijack signature**. The likely result is forced logout — more interruptions, not fewer.
3. It exposes **your real eGP identity** to a deliberate-circumvention finding. The technical risk is small; the account risk is not.
4. Your reported symptom — *"stops and does not start over"* — is a **resume** defect. Checkpointing (§3.3) plus the recovery ladder (§3.7) addresses it directly. Under ~5,000 rows, a well-paced run most likely never trips a limit at all.

**Recommendation:** ship without proxying. Instrument thoroughly. If Phase 7 produces hard evidence of IP-scoped blocking, we reopen this with data. The architecture leaves a clean extension point; the manifest deliberately does not request the permission.

### 7.3 Security & privacy

- Zero credential handling — ever.
- Minimum permissions: `sidePanel`, `storage`, `scripting`, `tabs`, `downloads`, `notifications`, and host permission scoped to `*://*.eprocure.gov.bd/*` only.
- No analytics, no telemetry, no outbound network calls — except Path B, only when you personally trigger it with your own key.
- All extracted data stays on your machine.
- Drift reports are sanitised before they leave the machine.
- Vendored dependencies pinned and hash-checked; no runtime CDN.

### 7.4 Data integrity (the part that decides whether this is trustworthy)

- **Reconciliation:** compare rows collected against the portal's own reported total per combination. Any mismatch is surfaced in the report, not hidden.
- **Dedupe** on a stable `row_hash` — necessary because tree-walked combinations can overlap.
- **Provenance:** every row carries `run_id`, `combination_id`, the filter values used, `source_url` and `extracted_at`. Any row can be traced back to the exact page it came from.
- **Type discipline:** dates parsed to real dates, currency to numbers, IDs kept as text (leading zeros survive).
- **Nothing invented:** a missing value is empty, never zero, never `"N/A"`.

### 7.5 Repo layout

```
egp_ext/
├─ PROJECT_PLAN.md          ← this document
├─ README.md
├─ manifest.json
├─ src/
│  ├─ background/           service worker: engine, sentinel, governor, store, exporter, guardian
│  ├─ content/              filter reader/applier, table & detail parsers, page classifier
│  ├─ panel/                side panel UI + components
│  └─ shared/               profile loader, schemas, message bus, types, utils
├─ profiles/
│  ├─ eprocure.gov.bd.json  shipped Site Profile
│  └─ schema.json
├─ vendor/                  SheetJS, idb (pinned)
├─ tests/
│  ├─ unit/  fixtures/  golden/  e2e/
│  └─ mock-server/          local replay of captured eGP pages
├─ tools/                   launch-chrome.ps1, recon scripts, profile validator
└─ docs/
   ├─ recon/                flow-1..5 + portal shell
   ├─ OPERATIONS.md  MAINTENANCE.md  SITE-PROFILE.md
   └─ CHANGELOG-PROFILE.md
```

### 7.6 Risk register

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | eGP changes HTML | High | Site Profile + fallbacks + preflight + Guardian (§6) |
| R2 | Blocking under load | High | Rate governor, recovery ladder, fast path, larger page size |
| R3 | Cascading dropdowns deeper/odder than expected | Medium | Recursive tree walk is depth-agnostic by design |
| R4 | MV3 service worker killed mid-run | Medium | Every mutation persisted before ack; resume proven in Phase 2 |
| R5 | Detail tabs leak / crash browser | Medium | Managed lifecycle, hard cap on concurrent tabs, leak test |
| R6 | Silent data corruption after a site change | **Critical** | Fail-loud `SHAPE_CHANGED`, runtime assertions, reconciliation |
| R7 | Combination count explodes | Medium | Live estimate before start, hard budget, pause/resume any time |
| R8 | Portal introduces CAPTCHA | High | Detect, pause, hand to user. No bypass. Escalate to policy question |
| R9 | Session expiry mid-long-run | Medium | Login-wall detection, pause, prompt, auto-resume |
| R10 | Excel row limit (1,048,576) | Low | Chunked export with row-count guard |

### 7.7 Working agreement

- I will always tell you **exactly** which page to open and which control to click during recon, and why.
- No phase is "done" until you tick its manual checklist.
- Anything I assume gets written into §8 as an assumption, not buried in code.
- Every live-site test uses the smallest filter selection that proves the point. We do not hammer eGP to test our own code — that is what the mock server is for.

---

## 8. Decision log

### Locked

| # | Decision | Rationale |
|---|---|---|
| D1 | Target = Bangladesh eGP, `eprocure.gov.bd` | Confirmed |
| D2 | Recon via CDP attach to a dedicated debug Chrome profile | Confirmed; keeps your normal profile untouched |
| D3 | Dev mode offers **both** drift report and AI-assisted repair; developer chooses | Confirmed; **replaced by D79** (Path A only) |
| D4 | Export = one `.xlsx` per sprint, one sheet, one flat DB-style table | Confirmed |
| D5 | Scale target ≈ under 5,000 rows/sprint (architecture tolerates 10×) | Confirmed |
| D6 | Attended runs that survive hiccups without losing progress | Confirmed |
| D7 | Extraction = hybrid; fast path where recon finds one, UI path otherwise | Confirmed — resolved by evidence in Phase 1 |
| D8 | No IP rotation in v1; documented extension point only | Recommended (§7.2), pending your final call |
| D9 | MV3 + Side Panel + vanilla JS + IndexedDB + SheetJS | Architect's call (§3.9) |
| D10 | All site knowledge externalised to a versioned Site Profile | Architect's call — prerequisite for §6 |
| D11 | Flows 2–5 run **logged out** (public Advanced Search, all departments); Flow 1 runs logged in (PWD-scoped report) | Owner, 2026-11-04 (recon R2). See docs/recon/flow-1.md . **Revised for Flow 2 by D23** |
| D12 | Flow 2: a filter on "All" is left blank and the result pages are swept once; filter values are not looped. Flow 1 still loops offices | Owner, 2026-11-05 (recon R3). See docs/recon/flow-2.md |
| D13 | Flow 2: Start requires a Department and a Publishing date window of at most **5 years**; each date box carries a "current date" checkbox, ticked by default, so an unset end of the window means today; Tender ID or Reference No. searches are exempt | Owner, 2026-11-05 (span raised from 3 to 5 years). See docs/recon/flow-2.md |
| D14 | Flow 2: one row per tender, because multi-lot tenders do not exist yet; more than one lot is flagged, never dropped | Owner, 2026-11-05. See docs/recon/flow-2.md |
| D15 | Flow 3: all 11 filters in the panel; **Department and Financial Year both mandatory** before a run starts; the notice/detail field palette starts empty | Owner, 2026-11-05 (recon R4). See docs/recon/flow-3.md |
| D16 | Flow 3: one row per package; e-GP has no multi-lot packages, so lot fields are plain columns. More than one lot is flagged, never dropped | Owner, 2026-11-05. Extends D14. See docs/recon/flow-3.md |
| D17 | Flow 3: the panel fetches the Procuring Entity list per department; the **detail** field of that name is a person's name and stays out of the palette unless the owner asks for it | Owner, 2026-11-05. See docs/recon/flow-3.md |
| D18 | Filters are live: on load the panel scans every filter and its items from the page; each change is applied to the real page, then all filters are rescanned. No option lists are stored anywhere. A thin Site Profile entry still names each filter (label, type, rule) for what a scan cannot see: tree popups, operator filters, mandatory rules, hidden filters, and the check that a filter has vanished | Owner's idea with Claude's thin-profile addition, accepted by the owner 2026-11-05. Changes M3 |
| D19 | Flow 4: all 16 filters in the panel; **Department and a Contract Sign Date window of at most 5 years mandatory**; palette starts empty; Beneficial Ownership stays out of it | Owner, 2026-11-05 (recon R5). See docs/recon/flow-4.md |
| D20 | Flow 5: all filters in the panel; **Department and a Contract Start Date window of at most 5 years mandatory**, unless D21 applies; Tender Type dropdown defaults to All; palette starts empty | Owner, 2026-11-05 (recon R6). See docs/recon/flow-5.md |
| D21 | **Contractor exemption, every flow:** anything entered in a filter that pinpoints a contractor lifts the Department and date requirements. Flow 4: Contract Award to. Flow 5: Contract Awarded To, Company Unique ID | Owner, 2026-11-05. Tested: holds for names and IDs, fails for broad words (`a` = 155,000 rows); limited by D22. See docs/recon/flow-5.md |
| D22 | The D21 exemption, and lookups by a unique number such as Experience Certificate No, hold only while the measured result is at most **5,000 rows**; above that, Department and date are required again, with a message saying why | Owner, 2026-11-05, on Claude's proposal after the test. See docs/recon/flow-5.md |
| D23 | **Flow 2 runs in whichever login state the user is in.** Logged out: all departments, no LTM. Logged in: own department, with LTM. **Before a logged-out Flow 2 run starts, the panel tells the user that LTM tenders are off limits and to log in to add them.** Every row and file records the login state. Flows 3–5 stay logged out; Flow 1 stays logged in. Revises D11 for Flow 2 | Owner, 2026-11-06, on Claude's recommendation. See docs/recon/r7-logged-in-audit.md |
| D24 | **Purpose of the output (owner's client):** (a) analyse tenders by a department's Procuring Entities; (b) analyse a contractor's whole journey in e-GP, whatever the department or PE. Users may do any other analysis, so the data stays flat and filterable | Owner, 2026-11-06. Shapes every column decision |
| D25 | **Notice/detail data is the main purpose of the tool, not an extra** (owner: "that is the reason the extension is going to be built"). Flows 2–5 collect list + detail into one row. Before Start, the panel asks whether to collect new-tab data and shows a **checkerboard** of its fields, with the time estimate. Nothing is ticked until the user chooses (D15, D19, D20) | Owner, 2026-11-06. See docs/samples |
| D26 | **Workbook = "About this grab" + "Data".** About holds what was done, filter conditions, fields chosen, dates, login state, completeness and general statistics, all filled in by the tool, asking the user nothing. Data is one flat table, starting with one **"Filter: …" column per filter**, so every row shows the search it came from. **Departs from the ToR's "single sheet"; the owner has accepted that (D28)**, and it replaces the separate reconciliation file planned in M10-T02 | Owner, 2026-11-06, owner's guidelines |
| D27 | **Time estimate before every flow, with warnings and sprints.** Tentative range from a real count; **over 6 hours warns**, over 24 hours is marked unrealistic and needs a tick to start; ranked ways to shorten the run; split into sprints of at most 6 hours, combined at the end. Never by going faster | Owner, 2026-11-06. See docs/TIME_ESTIMATE.md |
| D28 | **The owner holds ToR authority:** the client has delegated the decision, and what the owner says applies. **Claude warns the owner of every deviation from the ToR, Proposal or plan, when it happens;** the owner decides, and it is recorded here. No approval is sought elsewhere | Owner, 2026-11-06 |
| D29 | **LTM tenders are collected and exported** on Flow 2 when the user is logged in. They can only be reached that way, for the account's own department. Rows stay marked by method and login state | Owner, 2026-11-06, under D28. These tenders are not listed publicly |
| D30 | **Refines D23: a logged-out Flow 2 begins with a choice, at the very beginning of the flow, before any filter is set:** "This page won't capture LTM tenders. Logging in can give both LTM and OTM, for your own department. Proceed?" Proceed continues; otherwise the user logs in. The choice is the user's; the tool only informs | Owner, 2026-11-06 |
| D31 | **Template columns follow the portal's latest layout and wording.** Fields found only on older layouts become extra columns, or merge into an existing column where the meaning is the same. Anything that doesn't fit is raised with the owner | Owner, 2026-11-06 |
| D32 | **The checkerboard is 5–6 clusters per flow, one tick each,** because opening a page costs the time, not the number of fields read. Clusters and their fields are in docs/recon/r8-format-study.md | Owner, 2026-11-06. Refines D25 |
| D33 | **Warning wording, replacing D30's:** "This page won't list tenders by LTM and 8 other methods. Logging in may show more, for your own department. Proceed?" Shown at the very beginning of a logged-out Flow 2 | Owner, 2026-11-06 |
| D35 | **Flows 3, 4 and 5 run in either login state,** since R8 found no difference for PWD. Flow 1 needs a login; Flow 2 follows D23 and D33. Revises D11. **Not yet checked:** whether a logged-in user can pick another department on Flows 4 and 5 (Flow 3 allows it, Flow 2 doesn't); B3's live filter scan will show it. **Flow 4 checked 2026-11-12 (self-run 18): the department can be chosen logged in, and the result matched logged out (166 rows). The rule is D75.** | Owner, 2026-11-06, on Claude's recommendation. See docs/recon/r8-format-study.md |
| D37 | **Warning wording, replacing D33's:** "This page won't list LTM and some other methods. Logging in may show more, for your own department. Proceed?" Three of the nine methods (TSTM, DC, CSO) show no records anywhere and may be unused, so "8 other methods" could overstate it | Owner, 2026-11-06, on Claude's recommendation |
| D38 | **Flow 4 has 15 filters, not 16: Category is left out.** The page has it commented out, so no user can see it, though its code still sends `cpvCode`. Revises D19's count. **Departs from what the owner was told on 2026-11-05.** Whether the servlet would honour `cpvCode` is untested and shouldn't be relied on | Owner confirmed 2026-11-07: the eContract page shows no Category filter. E22 |
| D39 | **Tender ID is the unique ID** (owner: more IDs slow decisions, and one ID keeps each row separate). Flow 2: 1,789 saved rows, no repeats. Flow 4: 211, no repeats. Flow 5: 260, no repeats. Revises the `pkgLotId` and `Id` proposals. **Two exceptions, awaiting the owner:** Flow 3 has no Tender ID at all, so Package ID is proposed; 24 of 284 saved Flow 5 rows have no Tender ID, so they would use the record's own ID. Two rows sharing a Tender ID are both kept and flagged, never dropped (as D14). Samples are small, so B5 tests this on full sweeps | Owner, 2026-11-07. Exceptions settled by the owner, 2026-11-07: Flow 3 uses Package ID. Manually entered experience has no Tender ID, so that column says **Manual** and the user goes by the Ref No; the record's own ID keeps those rows apart inside a run |
| D40 | **Officials' details are collected:** name, designation, address and contact details of inviting and authorised officials, on Flows 2, 3, 4 and 5. They are public official documents (owner). **Reverses D17 and Claude's "personal" exclusions.** Beneficial Ownership stays out (D19). Test files in this public repo remain cleaned; that is about the repo, not the output | Owner, 2026-11-07 |
| D41 | **What a user can't see doesn't exist for this tool.** Content hidden on a page isn't read, listed or collected, and needs no question to the owner. Revises nothing already decided; it settles E23 | Owner, 2026-11-07 |
| D42 | **"All" is the first item of each dropdown,** not a separate checkbox beside it as M3-T04 says. Same meaning, fewer controls; it matches how the owner described Status and Tender Type. **Deviation from the plan, approved by the owner:** "more straight forward". A required filter shows "Choose…" instead | Owner, 2026-11-07 |
| D76 | **Finished runs are cleared 30 days after they finish** (M12-T05), rows and all, unless New search cleared them sooner. A running or paused run is never cleared, however old. The run screen says so under New search. Checked at each start of the background and once a minute. The number is a setting in PDMS (`KEEP_FINISHED_DAYS`), not in the site profile, since it isn't about the portal. | Owner, 2026-11-12, on Claude's recommendation |
| D79 | **Dev mode offers the drift report (Path A) only; no AI-assisted repair (Path B).** **Departs from D3** (both paths, developer chooses) and drops M11-T08. A broken flow is fixed by the owner sending Claude the drift report, and Claude pushing an update. | Owner, 2026-11-12, on Claude's recommendation |
| D84 | **How Lookup by Tender ID behaves (Claude's choices while building M15 Mode A; the owner can change any).** (1) A stage offers the search's result row as its first group, beside the detail page's groups, since rows like Contract Awarded To and Value are on the list. (2) A stage with no field ticked gives its result only, and a detail page is opened only when one of its fields is ticked or a later stage needs it (the notice, for APP), so unticked fields cost no time. (3) **Changes D62's "Several" flag:** Contract and Experience each have a "how many" column instead; several records share a cell, one per line, in the same order across the stage's columns. (4) Logged out, a Tender ID the eTender list doesn't show reads "Not listed when logged out", since an LTM tender and an unknown ID look the same then. (5) Ticked stages and fields are remembered for next time; pasted IDs are not. (6) Opens from any e-GP page in the panel's tab. | Claude, 2026-12-05; (1), (2) replaced by D85 |
| D85 | **Lookup by Tender ID runs stage by stage (the owner, 2026-12-05, after testing v0.14.0 on 12 live tenders).** Replaces D84 (1) and (2). (1) **Tender is mandatory and runs first, for every ID**, before any other stage starts; it searches the eTender page's All tab (View All) and keeps the whole search row, Status included. The notice is read only when the user ticks its fields, or when APP is ticked, since the notice gives the App ID. (2) **Then APP for every ID**, then **Contract**, then **Experience**. (3) **Contract and Experience are not checked for a tender whose Status is Live, Being processed, Cancelled or Re-Tendered**: no contract can exist yet. "Amendment/Corrigendum issued : N" counts as Live: 1382973, one of the owner's 12 live tenders, showed it. Any other Status, or none (the tender wasn't listed), is searched. The file says "Not checked: Live" and so on. (4) Experience is also not checked where Contract found none ("Not checked: no contract"). (5) **A ticked stage takes all its fields**; the user unticks what isn't wanted. Each stage's search row is always kept. The cause of the owner's "no result": v0.14.0 collected the Tender and APP of 9 IDs, but with no field ticked the file showed only the word Found. (6) A page answering under 1 s counts as quick: the slow-down no longer reads 0.05 s becoming 0.1 s as a slow portal (it had tripled the waits in the owner's run). The tool still answers from the panel's tab and visits no page: the APP, eContract and eExperience searches are sent from there (insight 64), as the owner wants done automatically. | Owner, 2026-12-05 |
| D86 | **Lookup by APP (Mode B) logged out leaves out LTM and RFQ packages (the owner, 2026-12-05).** Logged out, e-GP hides LTM and RFQU tenders and their notices (insight 47, run 16), so their packages aren't searched for. The APP list gives each package's method first, so they're known before any eTender search. Before Start the panel warns: logged out, LTM and RFQ packages will be left out; log in to include them. Those packages stay in the file with "Left out: LTM, needs login" (or the RFQ method), and the About sheet counts them. RFQ, RFQU and RFQL are all left out, as the owner asked; RFQU is proven hidden, RFQ and RFQL are to be checked with one logged-out search when built. Logged in, nothing is left out. Mode A (Tender IDs) can't do this: a Tender ID's method isn't known until it is found, so it keeps "Not listed when logged out". Mode B's search method: insight 112 | Owner, 2026-12-05 |
| D87 | **The package-to-tender search, as the owner set it (2026-12-06, after insight 113).** (1) The organisation is a mandatory filter, for any organisation, not PWD only: its ID comes from the portal's own department list, by the names on the package page; if it can't be found, the package isn't searched and says why. (2) The office (Procuring Entity) is filled for every organisation, from the portal's own office list; if the name can't be matched, the search runs with the organisation only and the log says so. (3) The method is always a filter (no try without it). (4) Dates: none before the planned advertisement date; four windows after it: the day itself, then days 1–7, 8–30 and 31–60. No search without dates. (5) Framework Agreement is wired from the package page (a filled PE Offices for Framework Contract table means Yes) but switched off while E1 stands. (6) Closing date, Reference No. and Category are not wired. (7) Project Name: no use for the tender search (no eTender filter, not in the eTender list); it serves Project > APP only. Also: stop reading pages once a same-title tender appears; show progress within each package. | PROJECT_PLAN §8 |
| D88 | **One date range, the planned day to today, replaces D87's four windows (the owner, 2026-12-06, after insight 115).** Every other D87 filter stays (organisation, office, nature, method, type, budget). One search per set of facts, shared by packages; candidates sorted same title first, then the earliest published after the plan; proved on the notice. Reason: tenders come up to three months late (GR_PS_3.0, 94 days), and one range is fewer requests. D87's windows are kept in the profile (`attemptsStored.windowsD87`) and in git tag `v0.17.0`, to switch back to. | PROJECT_PLAN §8 |
| D89 | **Lookup by Project is its own flow, beside Lookup by Tender ID and by APP ID (the owner, 2026-12-06).** The user chooses the first Financial Year (say 2024-25); the flow goes through every year from that one to the latest year the portal offers, finds the project's APPs in each, then each APP's packages, tender, contract and experience, as the APP ID flow does. The user does not have to set office or other filters the APP search page asks for. Replaces the M15-T16 "Trace each package to its tender" button as the way to start from a project. The owner's answers (2026-12-06): (a) budget type and office stay at all, one search a year; (b) a later year's project is found by its name in that year's list, and a year where the name differs is skipped and logged. The project is chosen from the first year's list, after the organisation. Built in v0.19.0 as the Project tab of Lookup by ID; the APP page's trace button stays as APP search > Tender. | PROJECT_PLAN §8 |
| D90 | **A project missing from e-GP's own project lists is found by the name typed (the owner, 2026-12-06).** The 151-Bed Upazila Health Complexes project has an APP in 2026-27 but is in none of e-GP's project lists. The APP search shows each package's Project Name, so the Project tab offers "Not in the list? Search by the name you type": each year is searched by organisation and year, and a package is kept when its Project Name contains the text. The owner's idea: Budget Type and Procurement Nature (optional, from the APP page's own lists) shrink PWD's year from about 185 pages of 100 to a few. Also the owner's idea (v0.21.0): "Find the projects in these packages" reads that narrowed table in every year and offers the Project Names it shows as a dropdown, with each name's package count and years; picking one fills the name. Limit 400 pages a year. Built in v0.20.0. | PROJECT_PLAN §8 |
| D91 | **The order of the Project tab's inputs (the owner, 2026-12-06):** Organisation, First financial year, Procurement Nature, Budget Type, then Project. Nature and Budget Type are fields of their own (optional) and narrow every year's APP search, whichever way the project is chosen. The Project field offers, in turn: e-GP's project dropdown; if not found, the projects found in these packages (the narrowed table's Project Names); or key words typed. Built in v0.21.1. | PROJECT_PLAN §8 |
| D92 | **The tender search runs from a week before the planned advertisement day to today (the owner, 2026-12-06): "1 week before the planned IFT to till date".** The owner's 151-Bed project has 12 tenders; the run found 5. The 7 missed weren't in any of the run's searches, and their Tender IDs sit among tenders published 26 to 29 Nov, while the packages were planned for 29 Nov to 7 Dec: so they most likely came out a few days before the planned day, which D88's range began on. "Today" is now Bangladesh's day (it was the UTC day, so a run at 05:29 on 6 Dec searched only to 5 Dec). A package planned within the coming week is searched too. Built in v0.22.0. | PROJECT_PLAN §8 |
| D93 | **Trace each tender (M15-T15), the owner's answers (2026-12-07):** (a) **no size cap**, as Lookup by ID: the time is shown before Start; over 6 hours the run goes in sprints; over 24 hours Start needs a tick. (b) From a search by contractor, **each tender keeps all its contracts**, whoever won each lot, as Lookup by ID does; the Several/how many columns show it. Built in v0.23.0: a **Trace each tender** button on the Before you start sheet of Tender Info, Contract Info and Experience Info. The search is read whole (read again at another size when the portal's sorting hides rows, insights 1 and 3), each Tender ID it shows is traced once through Tender, APP, Contract and Experience, one row per tender in the order listed. On Tender Info the Tender stage is the search's own row, so it isn't searched again. A row with no Tender ID (experience entered by hand) is counted, not traced. | PROJECT_PLAN §8 |
| D94 | **Tenderer ID ticked by default on a Contract Info trace (owner, 2026-12-07: "make the tender id ticked later, on the next run", answering whether Tenderer ID should come ticked).** A search by firm name can hold more than one firm (insight 121: 2 Tenderer IDs behind one name), so when Trace each tender starts from a Contract Info search, the Contract stage's Tenderer ID comes ticked, and one contractor's rows can be kept by that ID. It opens each contract's page: one more request, about 4 s, per contract. **Built in v0.23.1 (2026-12-09, profile 1.17.0):** the site rules' `lookup.traceFrom` gives Contract Info `ticks` (Tenderer ID) and a one-line reason shown under the Contract stage; it can be unticked for a run. Other pages' traces are unchanged. | PROJECT_PLAN §8 |
| D95 | **Budget Type left out of the package-to-tender search while E26 lasts (owner, 2026-12-10: "fix this, I need results, don't hamper other things").** Changes one filter of D87. e-GP's eTender search answers a blank page for any Budget Type, which paused the owner's project run. The other filters (organisation, office, nature, type, method, dates) still narrow it, and every tender is still confirmed on its notice by App ID and Package No. Switched off in the site rules (`off`, like E1's Framework), so it comes back with one line when e-GP is fixed. Nothing else changed: the Tender Info panel's own Budget Type filter is left as it is. v0.23.2, profile 1.17.1. | PROJECT_PLAN §8 |
| D83 | **Mode B finds an APP package's tender by the owner's route (D61):** Flow 2 with the package's office and a publishing window of ±120 days around its expected advertisement date; the tender's title must equal the package description; then the notice's App ID and Package No. confirm it. Chosen on evidence: 3 of 3 found, while Package No. searches and the quick search found 0–1 of 3 (insight 100). | Owner's route, confirmed by the study, 2026-12-04 |
| D82 | **M15 Lookup by ID is next, planned in detail (EXECUTION_PLAN §7 M15). The owner's answers to its four live questions:** (1) Flows 2 to 5 answer a search with only the ID filled in; (2) an LTM notice doesn't open logged out, so logged out an LTM tender's Tender and APP stages read "Hidden when logged out" and the panel warns; (3) Flow 5 by Tender ID is moderately slow; (4) logged in, Flows 4 and 5 search outside the user's department. Order: Mode A, then Mode B after a route study, then a Trace each tender tick on Flow 2–5 runs (covers D59 and D61's study types). Takes M15 out of D64's future work. | Owner, 2026-12-04 |
| D81 | **The owner is the ToR.** "Forget ToR … I am the ToR, what I will tell you to do, it is ToR." The ToR and Proposal no longer bind the work, and Claude stops flagging deviations from them. Changes to the owner's own earlier decisions are still said plainly and recorded. **Replaces D28's warnings.** | Owner, 2026-12-04 |
| D80 | **Flow 1 file: one sheet per budget and row type, replacing one sheet per budget (D65).** Sheets are named by budget and the report's own row label: `Dev_`, `Rev_`, `Own_` + the label, e.g. `Dev_OTM(Goods)`, `Rev_LTM(Works)`, `Own_RFQU(Works)`. A sheet exists only for a row type that appears in the grab, Development first, then Revenue, then Own Fund, each in the portal's row order. **Each budget ends with its own Total sheet, `Dev_Total`, `Rev_Total`, `Own_Total`, holding that budget's Total row from every report in the grab** (owner, 2026-11-23, after testing v0.13.0's single `Totals` sheet); the grand total stays out (D72). The old three budget sheets are dropped. **Departs from D65.** | Owner, for the client, 2026-11-23 |
| D78 | **Before the final stage (B11: full runs, guides, handover), the owner and Claude work out the future builds together:** M15 Lookup by ID, the Detailed report on Flow 3, presets and history, the study types (D57, D59–D64), and anything new. B11 waits for that plan. | Owner, 2026-11-12 |
| D77 | **PDMS leaves the portal's own menu as it is (E24).** The misplaced dropdown in a narrow window is the portal's fault; PDMS changes no portal page. The owner no longer sees it. Workaround if it returns: zoom the page to 90%. | Owner, 2026-11-12, on Claude's recommendation |
| D75 | **Department on a logged-in run: PDMS offers what the portal offers.** If the portal lets a logged-in user choose another department on a flow, the panel lets them too; if the portal locks it (Flow 2), the panel shows it locked. Settles D35's open question as a rule; the logged-in Flow 4 and 5 runs will show which case each flow is. | Owner, 2026-11-12 |
| D74 | **How sprints and slowing down work (Claude's choice of settings; the owner can change them in the profile).** Sprints (D27): the run pauses after 6 hours of collecting time, not clock time, and notifies; Resume starts the next sprint; it is one run, so one file. Slowing down (M8-T01): per kind of request, when the median of the last 5 answers is twice the run's first 5, the gap between requests grows to match, up to 4 times; back to normal at 1.5 times. It never goes faster than the set pace. **Departs from the plan:** M13-T10 asked for a sprint list; there is a sprint count on the plan and a sprint number on the run instead, since a sprint is just a pause in one run. M8-T06's per-flow timing store isn't built; the pace was set from live runs 15–17 | Claude, 2026-11-12; owner to confirm |
| D73 | **The system's name is "Procurement Data Management System (PDMS)"**: the extension's name in Chrome; PDMS on the panel, the toolbar's short name and the tab group. **Excel files are named `PDMS_{yyyy-mm-dd}_{hh-mm-ss}.xls`**, local date and time the file is made (colons aren't allowed in Windows file names, so the time uses hyphens). **Replaces `pdms_<flow>_<date>_<time>` and its `_partial` mark:** a partial file now says so on its About sheet only | Owner, 2026-11-11 |
| D71 | **The panel and the part that runs searches carry one build stamp; if they differ, the panel says "Reload needed", blocks Start, and opens Chrome's extensions page at the reload arrow.** Cause of the owner's "Development/Revenue/Own Fund not applying", proven: a build written to disk while Chrome runs gives a new panel (reads files fresh) and an old background (runs until reloaded); the old one dropped the table choice, and the file got all three sheets with correct figures. Reproduced exactly with v0.7.0 under a v0.8 panel; not a fault in the table code | Claude, 2026-11-11; owner confirmed fixed |
| D72 | **No grand total row in Flow 1 files** (owner: it confuses). Each budget's own Total row stays | Owner, 2026-11-11 |
| D70 | **The tab is marked by a Chrome tab group, not by changing the website.** While the panel is open on it, the e-GP tab sits in a blue group labelled "eGP Extractor"; closing the panel takes it out. A tab already in a group the user made stays there, with the toolbar's ON badge as the mark. **Replaces D46's swapped tab icon** (owner: it changed the website's natural look). **Adds the `tabGroups` permission** beyond the agreed list; it gives no access to any website | Owner, 2026-11-11 |
| D69 | **Every Flow 1 sheet always has the three search columns first: Financial Year, Office, Project;** Project says Not set when none was chosen, so every file has the same shape | Owner, 2026-11-11 |
| D68 | **Flow 1 rebuilt to the owner's 8 combinations.** Financial Year (default: every year up to the current one), office (default: all, looped) and project (default: Not set) are each chosen one or many; one report per year × office × project. **Found live (2026-11-10):** the report's Total cells arrive blank and the page's script fills them, so the tool had marked every live report empty and a project grab threw them all away; now a report is empty only with no rows or all-zero rows. A project shows only under its own office; office 0 with a project returns exactly the project's figures (checked), so projects with all offices take one report per year and project. Before Start: National, International or both; Development, Revenue, Own Fund, any of them (Budget Type on the page untouched); all rows or rows with a number only. File: About plus one sheet per table chosen | Owner, 2026-11-10 |
| D67 | **The Office hierarchy screen is a tree editor (owner: "not a toy").** Drag an office onto another to put it under it, or near its top or bottom edge to put it above or below; Alt and the arrow keys do the same; Undo, and Start over to the shipped tree. Each time it opens it checks e-GP's office list (the page in front, else the last seen): **new offices go to Not set; offices e-GP no longer lists are hidden,** with a switch to show them. Five levels at most. **Excel out and in, in the owner's own layout** (Level, Office, e-GP office ID, in tree order), with a How to fill sheet and an e-GP offices sheet listing every ID: the export is the template for new offices. Import checks it row by row, says what's wrong, and asks before replacing. The user's tree is kept in this browser; the Excel file carries it to the other PC. Replaces D66's Move screen | Owner, 2026-11-10 |
| D66 | **PWD's office list opens an office picker built on the owner's hierarchy** (Chief Engineer, Zone, Circle, Division, Sub-division; `profiles/pwd-offices.json`, made by `tools/make-office-tree.py` from the owner's file, office names and IDs only). 185 of e-GP's 224 offices placed by name; 39 go in "Not in the hierarchy", shown first (19 are named Invalid). Buttons choose every zone, circle or division office. **One, several or all offices, on every flow:** Flow 1 makes a report per office chosen; Flows 2 to 5 search each office in turn, as the page takes only one. All offices chosen is treated as All, one search. **An Office hierarchy screen** places new or misplaced offices; kept in the browser, with Export and Import for the other PC. Only lists that are mostly PWD's offices get the picker | Owner, 2026-11-10 |
| D65 | **Flow 1 has two grabs (owner).** Office grab: Financial Year required, office may be All. Project grab: a Project chosen from a searchable list; Financial Year and office may each be All, and every combination is looped. All years means up to the current fiscal year, July to June. **Output: About plus one sheet each for Development, Revenue and Own Fund** (departs from D26's two sheets), keeping the report's own rows and columns, Total rows included; the grand total stays at the end of the Own Fund sheet, as on the page. Financial Year, Office and Project are columns of their own. National, International or both are chosen before Start. **Reverses the earlier choice to hide Project,** which often returns nothing (E3, E5). A project grab with every year and office is about 3,800 reports, 6 to 8.5 hours; reports with nothing for the project are counted, not written as rows of zeros. **Not yet tried live:** whether the report gives a project's total with no office chosen, which would make it one report per year | Owner, 2026-11-09 |
| D64 | **Future work, by the owner (2026-11-09):** M15 Lookup by ID, the Detailed report, presets and history, and the study types (D57, D59–D63) wait until after the current plan, and need a recon session on the live portal first | Owner, 2026-11-09 |
| D61 | **Detailed study can start from:** APP IDs, Tender IDs, Project Name, Procuring Entity + Financial Year, Procuring Entity + Budget Type, or Contract Awarded To (Flows 4 and 5, all pages). **Finding a tender from an APP, as the owner designed it:** take the APP row's department, Procuring Entity, nature and method, apply them on Flow 2, and find the work's name in the table. Claude adds one step: open the notice and confirm its App ID and Package No., so a similar name can't give a wrong match. Near-future work; to be checked live | Owner, 2026-11-07 |
| D62 | **One lookup or detailed study file: one row per Tender ID, all in one sheet** (owner), so the user never has to relate sheets. Replaces the Journey and per-stage sheets proposed in M15, and keeps D26's About and Data. **One tender has one contractor;** a JVCA has at most 3 partners (owner). JVCA partners stay in that row. Should a tender ever show two contracts, both are kept in the cell and the row is flagged, never dropped | Owner, 2026-11-07 |
| D63 | **Presets and history are wanted:** named filter presets, and finished runs kept until the user deletes them. The ID limit of 100 goes: over 6 hours warns and suggests a batch size. Answers D60 | Owner, 2026-11-07 |
| D57 | **Owner's design for M15:** the user chooses any of the stages APP, Tender, Contract, Experience, in any combination; each stage opens to its groups, and each group to its fields; everything starts unticked; a time estimate shows, and a long job gets a suggested batch size. Replaces Claude's first design in `EXECUTION_PLAN.md` M15. **Blocked in part:** see the APP-to-tender gap there. Not built | Owner, 2026-11-07 |
| D58 | **New required filters, by the owner, not yet applied.** First degree: Department on Flows 2 and 3; on Flows 4 and 5, Department **or** the contractor's name, and on Flow 5 also Company ID, which settles the conflict with D21 and D24(b). Second degree, one of: Flow 2 publishing date (5-year span), Procuring Entity, closing date (5-year span). Flow 3 financial year, Procuring Entity, Project Name. Flow 4 sign date span, Procuring Entity, advertisement date, award date, Contract Award to. Flow 5 start date span, Procuring Entity, Contract Awarded To, Company ID. A contractor's name or ID meets both degrees; D22's limit of 5,000 rows stays, since a Contains search on a broad word found 155,000. **Replaces D13, D15, D19, D20.** **Applied 2026-11-09** (owner asked for it with the five flows). Also kept: a Tender ID or Reference No. on Flow 2 lifts the second degree (D13); Experience Certificate No. on Flow 5 still stands in for both, within 5,000 rows (D22), as the owner didn't name it. A contractor search with Department also named has no row limit | Owner, 2026-11-07 |
| D59 | **Detailed report on Flow 3:** a tick on the filter page leads to the stages and fields of D57, for every row found. Depends on the same APP-to-tender gap. Not built | Owner, 2026-11-07 |
| D60 | **A local store for results, settings and filter presets, proposed.** Chrome's own database on the user's PC (already holds a run's rows), with an export and import file as the backup, since Chrome's copy is lost if the extension is removed. Not built | Owner asked, 2026-11-07; Claude's proposal |
| D53 | **Start also presses the page's own Search on Flows 2 to 5,** so the page shows the same results the panel just counted, and the user can check them there. The tab stays where it is. **Flow 1 is left out:** its Generate reloads the whole page, which would lose the page the run works from. **Flow 5 with Tender Type All can be slow on the page (E12);** the run doesn't wait for it | Owner, 2026-11-07, after the first live run |
| D54 | **The file is a real `.xls`** (owner). The ToR says only "Excel workbook", so this doesn't break it. **What `.xls` costs, told to the owner:** at most 65,536 rows, so a bigger file comes out as `.xlsx` automatically; **filter arrows aren't set on** (one click: Data, Filter); statistics on the About sheet are plain values, not live formulas. Written by the tool's own writer. Read back by SheetJS and xlrd; not yet opened in Excel itself | Owner, 2026-11-07 |
| D55 | **Each checkerboard group opens to its fields, and the user ticks fields one by one.** Only what's ticked becomes a column. **Reverses D32's one tick per group.** The time doesn't change with the number of fields, and the panel says so. Fields shared with the list stay out of the choice | Owner, 2026-11-07 |
| D56 | **New module M15, Lookup by ID, is wanted after the current plan:** 1 to 100 Tender IDs traced from tender to experience, and 1 to 100 APP IDs with their details. **Outside the ToR and Proposal, by the owner's decision (D28).** Designed in `EXECUTION_PLAN.md` M15; not built | Owner, 2026-11-07 |
| D49 | **The whole tool is wanted tonight, for a client demonstration on 8 Nov (owner, "complete the building within tonight").** **Departs from D34 and D36, which put quality above dates, with gates at each stage.** B4 to B7 and B9 are built on the fake portal without their owner gates; B3's live gate is not finished. **Not built tonight:** sprint planner and combining sprints (D27, the estimate warns only), measured speed learning, Guardian and Dev mode (M11), log screen (M12), full live runs and handover (B11). Claude warned the owner at the time | Owner, 2026-11-07 |
| D50 | **Detail pages are read by requests from the user's own e-GP page, one at a time, not in background tabs.** Departs from M7's tab manager; simpler, and no tab appears or takes focus (D47). Same session and same requests as the portal's own forms. **To prove live:** that a logged-in session isn't harmed (insight 64) | Claude, 2026-11-07, under D49 |
| D51 | **The Excel file is written by the tool's own small writer, not SheetJS.** SheetJS's free edition can't write the colours in the agreed format (D26). Read back by SheetJS and openpyxl in tests. **Not yet opened in Excel itself** | Claude, 2026-11-07, under D49 |
| D52 | **The `alarms` permission is added,** beyond the agreed list, so a run carries on after Chrome puts the worker to sleep. Only for this; no new site access | Claude, 2026-11-07, under D49 |
| D47 | **A run works out of the user's way:** it never brings a tab to the front or takes focus, so the user keeps working in other tabs. It's owned by the service worker, not the panel, so closing the panel or moving tabs doesn't touch it. Progress shows on the toolbar icon. To build in B4 and B5 | Owner, 2026-11-07 |
| D48 | **Closing a running tab or window warns first,** with Chrome's own "Leave site?" box. **Limit to test in B4:** Chrome shows that box only if the user has clicked inside that page, and clicks in the side panel don't count. Whatever happens, progress is already saved, and the run can be resumed | Owner, 2026-11-07 |
| D46 | **The tab shows it has the panel:** the page's tab icon becomes the extension's icon, and the toolbar icon shows ON for that tab. It stays while the user is on another tab, and goes when the panel is closed. Only e-GP tabs can show it. The page title isn't changed, because page checks read it | Owner, 2026-11-07 |
| D45 | **The panel remembers its state per tab.** Chrome closes a tab's panel when the user moves to another tab, so choices, date ticks, the warning's answer, open lists and scroll position are saved and restored. A reloaded page is a clean page, so its filters start clean; the warning's answer stays | Owner, 2026-11-07 |
| D44 | **The panel follows Google and Microsoft practice** (owner: "world grade"). Replaces §5.2's indigo and Inter, and departs from §5.3's layout, **a deviation the owner asked for:** system font; blue for what can be acted on; one main group of required filters with the rest folded under More filters, showing how many are set; Start always in view at the bottom; lists over 12 items can be searched; Department and Category pickers fill the panel, with children on a tinted background; dates typed or picked from a calendar; Clear all | Owner, 2026-11-07 |
| D43 | **The side panel belongs to the tab where the icon was clicked.** It's off on every other tab, including new ones, and stays on that tab as the user moves between pages in it. A detail page opened in a new tab has no panel | Owner, 2026-11-07 |
| D36 | **`docs/BUILD_PLAN.md` governs the build:** stages with gates, not dates. Replaces the Proposal's 10-week milestones and payment dates, and the plan's build order | Owner, 2026-11-06, under D28 |
| D34 | **Order of work: finish the logged-in study, then write a full build plan, then build.** Departs from the plan's schedule: the **M1 demo of Thu 12 Nov is at risk** | Owner, 2026-11-06, under D28 |

### Open — to resolve during Phase 1

| # | Question | Resolved by |
|---|---|---|
| Q1 | Does the search use XHR or full postback per flow? | R2–R6 |
| Q2 | Are detail URLs deterministic (skip the click entirely)? | R4–R6 |
| Q3 | Can page size be raised beyond the default? | R2–R6 |
| Q4 | Real throttle signature | R1 + Phase 7 instrumentation |
| Q5 | Exact cascade depth per flow | R2–R6 |
| Q6 | Which columns form each flow's natural key (for dedupe) | R2–R6 + your domain input |
| Q7 | Secret code value | You choose privately; only its hash enters the repo |

### Assumptions until contradicted

- A1 — You have a valid eGP account with access to all five reports.
- A2 — The portal is reachable and stable enough for recon sessions.
- A3 — Reports are HTML pages, not a JS SPA. *(If any flow is an SPA, its recon takes longer; the architecture still holds.)*
- A4 — One user, one machine. No multi-user deployment.
- A5 — English UI. If Bangla labels appear, label-based selectors must be locale-aware — noted for Phase 1.

---

## 9. Immediate next steps

1. **You:** read this document, correct anything I have wrong about the portal or your intent.
2. **You:** answer Q7 (pick a secret code — tell me only when you want the hash generated) and confirm D8.
3. **Me:** Phase 0 — repo skeleton, manifest, hello-world side panel, `launch-chrome.ps1`, CDP recon harness.
4. **Together:** session R0 — launch debug Chrome, confirm the link.
5. **Together:** sessions R1–R6 — the discovery work. This is where the project is really won.
