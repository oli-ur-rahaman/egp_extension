# PDMS / eGP Extractor — Execution Plan

**Project:** Procurement Data Management System (PDMS) for Public Works Department (PWD)
**Codename:** `egp_ext`
**Artifact:** Private, unpacked Chrome MV3 extension for `https://www.eprocure.gov.bd`
**Document status:** v1.0 — Execution plan of record
**Prepared:** 2026-10-28
**Contractual duration:** 10 weeks build + 3 months warranty (per accepted Proposal §5)
**Visual companion:** [PDMS Build Map (flowcharts)](https://claude.ai/artifact/56gnXB3sre4BXwrZf1eA1q). It covers pre-start actions, how a data run works, build order and dates, the per-module loop, and recovery. It's private to you until you share it from the page's Share menu.

---

## 0. How to use this document

This is the **working plan** we follow week by week. It does not replace the other documents. It turns them into tasks, tests, checks and dates.

| Document | Role | Precedence if they conflict |
|---|---|---|
| `project_scope/[final] ToR_eGP_Chrome_Extension_Development.docx` | Contract obligations, acceptance criteria, payment milestones | **1 (highest)** |
| `project_scope/[final] Proposal_eGP_Chrome_Extension_Development.docx` | What we promised: deliverables, 10-week timeline, warranty terms | 2 |
| `docs/PROJECT_PLAN.md` (and `docs/plan.html`, an identical visual copy) | Technical design of record: architecture, recon method, UI, Guardian | 3 |
| `docs/EXECUTION_PLAN.md` (this file) | How and when we build it | 4 (derives from the above) |
| `docs/TOR-PROMPT*.md` | How the ToR was drafted. Historical, not binding | — |

**Conventions in this file**

- `M#` = module. `M#-T##` = task. `M#-AT#` = automated test that Claude writes and runs. `M#-MC#` = manual check that **you** perform and tick.
- `P-#.#` = a portal page or page state that we must inspect ("surf") during recon.
- `R#` = a recon session at the browser (from PROJECT_PLAN §2.2).
- `G#` = a gate. A phase does not close until its gate passes.
- Status markers: `[ ]` to do · `[~]` in progress · `[x]` done · `[!]` blocked.
- **"You"** means the project owner/developer. **"Claude"** means me, working in this repo. **"PWD officer"** means the officer PWD nominates to accept deliverables.

---

## 0a. What has changed since v1.0 (read this first)

Module sections below are the v1.0 plan. These decisions change them. Details are in `PROJECT_PLAN.md` §8.

| Decisions | Change | Modules |
|---|---|---|
| D11, D23 | Flow 1 logged in; Flows 3–5 logged out; Flow 2 runs in whichever state the user is in, and the panel warns that LTM tenders are off limits when logged out | M2, M3, M13 |
| D12 | Flow 2 "All" means blank, one sweep; only Flow 1 loops (offices) | M4 |
| D13, D15, D19, D20 | Mandatory filters per flow: Department + date window of at most 5 years, or + Financial Year on Flow 3 | M3, M13 |
| D21, D22 | A contractor filter lifts them, up to 5,000 rows | M3, M13 |
| D18 | **Live filters:** scan, apply to the real page, rescan; the profile names filters but never their items | M1, M3 |
| D14, D16 | One row per tender or package; more than one lot is flagged | M7, M9 |
| D24 | Output's purpose: PE analysis and contractor journey | M9, M10 |
| D25 | Detail data is the main purpose; checkerboard before Start | M7, M13 |
| D26 | Workbook = About + Data, with Filter columns. Departs from the ToR's "single sheet"; accepted by the owner (D28) | M9, M10 |
| D28 | The owner holds ToR authority. Claude warns of every deviation; the owner decides | all |
| D29 | LTM tenders are collected and exported on logged-in Flow 2 runs | M7, M10 |
| D27 | Time estimate, warnings, sprints (`docs/TIME_ESTIMATE.md`) | M8, M10, M13 |
| Recon | List size 100 by default; a full sweep **loses rows**, so distinct IDs must equal the computed total | M6, M9 |

## 1. Things to resolve before Week 1

I found these while cross-reading the documents. Items 1 and 2 are urgent. The rest change scope or schedule and need a decision from you.

| # | Finding | Why it matters | Recommended action | Owner |
|---|---|---|---|---|
| **X1** | `project_scope/id and pass.txt` is **not covered by `.gitignore`**, and `.gitignore` says the repo is public. Nothing is committed yet (no commits exist). | The first `git add .` would publish what looks like portal credentials. The extension's core principle is zero credential handling. | Move the file out of the repo and into a password manager. Then add `project_scope/id and pass.txt` (or `project_scope/*.txt`) to `.gitignore` section 4 **before the first commit**. | You, **today** |
| **X2** | `.gitignore` header says *"this repo is public"*. The Proposal (§10.1 Ownership, §10.2 Confidentiality) and ToR §13–14 give PWD full ownership and forbid disclosure without PWD's written permission. | A public repo could be read as a breach of the confidentiality clause. | Keep the repo **private** (GitHub private repo, or local only) until PWD gives written permission. Hand over to the repository PWD nominates (Proposal §3). | You |
| **X3** | **Tender Info changed pattern.** PROJECT_PLAN lists it as List-only (Pattern A). The approved ToR §3.2 puts it in **Pattern B (List + Detail)**. | The ToR governs. Four of the five flows now need detail-page harvesting, so the detail engine carries more weight in the schedule. | Plan uses ToR: **Pattern A = Flow 1 only; Pattern B = Flows 2–5.** Recon R3 confirms what the detail page holds. | Settled (ToR) |
| **X4** | **Timeline mismatch.** ToR §9 milestone table totals **8 weeks** (1+2+2+2+1). The accepted Proposal §5 commits to **10 weeks**. The Proposal's Gantt has only 6 week columns. | Acceptance dates must not be argued over later. | Work to the **Proposal's 10 weeks** (Section 3 below). Ask the PWD officer to confirm the milestone dates in writing at kick-off. | You + PWD officer |
| **X5** | **Portal access timing.** ToR M1 requires *"filter mirroring for all five pages"* at the end of Phase 1. The Proposal §5/§9 assumes PWD workstation and portal access only **"from Week 2 onward"**. ToR §15 says development may use **only PWD's own authorized account**. | Phase 1 can't happen without live access to all five report pages. | Ask PWD to provide the authorized account (or a supervised session) **from Day 1**. If that isn't possible, M1 moves to the end of Week 3 and every later date shifts by one week. | You → PWD |
| **X6** | **AI-assisted repair (Dev mode Path B)** sends sanitised DOM to an external AI API. The ToR (§3.1, §13 maintenance mode) asks only for diagnostics, a drift report, and apply/rollback. ToR §14 is a confidentiality clause. | Path B is beyond the contract and sends data off the machine. | Build Path A (drift report + apply/rollback) as the **contractual deliverable**. Build Path B last, off by default, and enable it only with PWD's written consent. D3 (both paths) stays locked. This only orders and gates the work. | You |
| **X7** | PROJECT_PLAN uses `D:\Laragon-root\www\egp_ext`. The real working tree is `C:\egp_extension`. | Scripts that hard-code the wrong path will fail. | All tools use repo-relative paths. `launch-chrome.ps1` takes the profile dir as a parameter. | Claude (M0) |
| **X8** | Open decisions Q7 (secret code) and D8 (no IP rotation) from PROJECT_PLAN §8. The ToR §3.3 now **excludes** IP rotation explicitly. | D8 is now settled by contract. | D8 is **closed: no proxying, ever, in this contract**. Q7 is still yours to choose before Week 9. Only its salted hash goes into the repo. | You |
| **X9** | Confidentiality (ToR §14): test files and recordings must be deleted or handed over at the end. | Fixtures captured from the live portal may contain names and account identifiers. | Every fixture passes the **sanitiser** (M1-T07) before it is committed. Raw captures live only in the git-ignored `recon/raw/` and are handed over or wiped at M5 (M14-T08). | Claude + You |

**Status as of 2026-11-04**

| # | Status | Resolution |
|---|---|---|
| X1 | [x] | `.gitignore` §4 now ignores `project_scope/*.txt` and `*pass*.txt`. Verified with `git check-ignore`. The file stays on this PC only; moving it to a password manager is still recommended. |
| X2 | [x] | Owner's decision (2026-11-04): the repo is **public**. ToR and Proposal are committed. Fixtures are committed only after sanitising (X9). |
| X3 | [x] | Settled by the ToR. |
| X4 | [x] | Owner's call. The 10-week plan stands. Work actually started Wed 4 Nov, 3 working days after the planned Sun 1 Nov; the slip is absorbed by the contingency unless it grows. |
| X5 | [x] | The owner is a PWD employee with an authorized account and permission to develop. No note to PWD is needed. |
| X6 | [x] | The owner has permission to decide. Path B is still built last and off by default. |
| X7 | [x] | All tools use repo-relative paths; `launch-chrome.ps1` takes `-ProfileDir`. |
| X8 | [~] | D8 closed. Q7 (secret code) still open, needed by Week 9. |
| X9 | [~] | Redaction in the recon harness is done (M0-T08). The sanitiser comes with M1-T07. |

---

## 2. Scope in one page

**The five flows (per approved ToR)**

| # | Flow ID | Report page | Pattern | Detail tab per row |
|---|---|---|---|---|
| 1 | `procurement_transaction_report` | Procurement Transaction Report | **A** — List | No |
| 2 | `tender_info` | Tender Info | **B** — List + Detail | Yes |
| 3 | `app_info` | APP Info | **B** — List + Detail | Yes |
| 4 | `contract_info` | Contract Info | **B** — List + Detail | Yes |
| 5 | `experience_info` | Experience Info | **B** — List + Detail | Yes |

**Non-negotiables (ToR §3.1, §3.3, §15):** the user logs in personally. The extension handles no credentials, has no server component, and does no CAPTCHA, WAF or rate-limit circumvention. No IP rotation. No Web Store. No attachment downloads.

**Acceptance (ToR §11), all five must be witnessed live:**

1. A real run on the actual portal produces a correct Excel report.
2. The run resumes after an interruption with no lost or repeated data.
3. The tool stops and warns, instead of exporting wrong data, when the portal looks different.
4. Source code and all files are handed over and work on a PWD computer.
5. The user guide is handed over and training is delivered satisfactorily.

---

## 3. Timeline at a glance

### 3.1 Tentative time frame

| Item | Duration | Tentative dates* |
|---|---|---|
| Pre-start actions (Section 1) | 3 working days | Wed 28 Oct – Sun 1 Nov 2026 |
| **Build: Phases 1–5** | **10 weeks** | **Sun 1 Nov 2026 – Thu 7 Jan 2027** |
| Contingency (not in contract; used only if needed) | up to 2 weeks | to Thu 21 Jan 2027 |
| **Warranty** (ToR §12, Proposal §4) | **3 months** from final acceptance | ~8 Jan 2027 – ~7 Apr 2027 |
| Final 10% payment | at warranty close | ~Apr 2027 |

\* Dates assume work starts on **Sunday 1 November 2026** with a Sunday–Thursday working week. If the contract is signed on a different date, shift every date by the same offset. Holidays inside the window: **Victory Day, Wed 16 Dec** (Week 7). 25 Dec falls on a Friday (the weekend). The plan already accounts for both.

**My honest estimate:** 10 weeks is achievable **if** portal access starts in Week 1 (X5) and the pages are server-rendered HTML (assumption A3). The most likely causes of slippage are:

- a JavaScript SPA on any flow (+3–5 days per flow)
- an unexpectedly deep or irregular cascade (+2–3 days)
- CAPTCHA appearing under load, which would force a policy discussion

Plan for 10 weeks and keep the 2-week contingency private.

### 3.2 Schedule (ASCII Gantt)

```
Week:                    1   2   3   4   5   6   7   8   9   10
                         ─────────────────────────────────────────
ToR Phase 1  Config+Mirror ███████                                   → M1 (end W2)
  M0 Foundation          ██
  M1 Recon + Profile     ███████
  M3 Filter mirroring        ████
ToR Phase 2  Plan+List           ███████████                         → M2 (end W5)
  M2 Sentinel (basic)            ██
  M4 Combination planner         ████
  M5 Engine + Store + Resume     ██████
  M6 List extraction                 ██████
  M13 Panel UI (core)                ██████
ToR Phase 3  Detail+Resume+Pace              ███████                 → M3 (end W7)  💰 40%
  M7 Detail extraction                       ██████
  M8 Recovery + pacing                           ████
ToR Phase 4  Validate+Export+Integrity               ███████         → M4 (end W9)
  M9 Data quality + Reconcile                        ████
  M10 Excel export                                   ████
  M11 Guardian + Maintenance                             ████
  M12 Logs + audit (finalise)                            ██
ToR Phase 5  Test+Docs+Handover                               ████   → M5 (end W10) 💰 50%
  M14 Docs, UAT, training, handover                           ████
Warranty                                                          ▶ 3 months      💰 10%
```

### 3.3 Milestones, gates and payments

| Milestone | Due (tentative) | What PWD witnesses | Gate | Payment |
|---|---|---|---|---|
| **M1** | Thu 12 Nov 2026 (end W2) | Filter mirroring live on all five report pages | G1 | — |
| **M2** | Thu 3 Dec 2026 (end W5) | List extraction with cascading discovery on live portal, all five list pages | G2 | — |
| **M3** | Thu 17 Dec 2026 (end W7) | Detail-tab extraction (Flows 2–5), kill-and-resume, pacing and recovery, login-wall pause/resume | G3 | **40% (BDT 40,000)** |
| **M4** | Thu 31 Dec 2026 (end W9) | Reconciled Excel export, preflight refusal, drift report, maintenance mode apply/rollback | G4 | — |
| **M5** | Thu 7 Jan 2027 (end W10) | UAT passed, all deliverables handed over, training delivered | G5 | **50% (BDT 50,000)** |
| Warranty close | ~Thu 8 Apr 2027 | No unresolved defect | — | **10% (BDT 10,000)** |

Proposal §9 says PWD feedback is due within **5 working days** of a phase demo. After that, the phase counts as accepted for the purpose of proceeding. Record every demo date and the date its feedback arrived in the [Section 12 log](#12-progress-log).

---

## 4. Ways of working

### 4.1 Roles

| Who | Does |
|---|---|
| **You** | Own login and portal navigation. Drive the debug Chrome during recon. Make domain decisions (natural keys, column meanings). Tick every `MC` check. Present demos to PWD. |
| **Claude** | Recon scripting and observation over CDP. All code, the Site Profile, fixtures, the mock server, and all automated tests. Docs drafting. Turns each recon session into a written note. Commits and pushes after each completed step (owner granted full control, 2026-11-04). |
| **PWD officer** | Witnesses milestone demos. Gives written feedback within 5 working days. Signs UAT. Provides the authorized account. |

### 4.2 Session rhythm (each working block)

1. **Open:** Claude states the task IDs for the block, the pages needed (if any), and what you'll be asked to click.
2. **Build:** Claude implements against fixtures and the mock server first. Claude never develops against the live portal.
3. **Verify:** Claude runs the automated tests (`npm test`, plus `npm run e2e` where relevant) and reports results verbatim, including failures.
4. **Check:** you run the listed `MC` items. Live checks use the **smallest filter selection that proves the point** (PROJECT_PLAN §7.7).
5. **Close:** update task status in this file, add a progress-log line, and commit with a conventional message (`feat(m6): …`, `test(m4): …`, `recon(flow-3): …`).

### 4.3 Live-portal rules (always on)

- Live-portal work happens only in the **dedicated debug Chrome profile**, logged in by you, inside PWD's authorized account.
- Claude's recon scripts **never read** password inputs, token-like fields, or cookies' values. They redact before writing anything to disk.
- No more than one live run at a time. During development, keep live runs to about **3 combinations and 2 pages** unless the task says otherwise.
- If the portal shows a CAPTCHA, a warning, or anything that looks like a block, **stop immediately** and record it. Don't retry.

### 4.4 Definition of Done (any task)

- Code merged on `main` with no lint errors and `checkJs` clean.
- Its automated tests (`AT`) exist and pass. Bug fixes come with a regression test.
- No selector, URL or column mapping outside `profiles/` (enforced by a lint rule, M0-T06).
- Its `MC` checks are ticked by you, where the task has them.
- Any affected docs are updated.

### 4.5 Repository layout (target)

```
C:\egp_extension\
├─ manifest.json
├─ src/
│  ├─ background/   engine/ planner/ store/ sentinel/ governor/ recovery/ exporter/ guardian/ log/ tabs/
│  ├─ content/      filter-reader, filter-applier, table-parser, detail-parser, page-classifier
│  ├─ panel/        index.html, components/, styles/
│  └─ shared/       profile-loader, schemas, bus, ids, hash, types
├─ profiles/        eprocure.gov.bd.json, schema.json
├─ vendor/          sheetjs, idb (pinned + hashed)
├─ tests/           unit/ golden/ fixtures/ e2e/ mock-server/
├─ tools/           launch-chrome.ps1, recon/, sanitise, validate-profile, hash-code
├─ recon/raw/       (git-ignored) unsanitised captures
└─ docs/            PROJECT_PLAN.md, EXECUTION_PLAN.md, recon/, OPERATIONS.md, MAINTENANCE.md, SITE-PROFILE.md, CHANGELOG-PROFILE.md, TEST-REPORT.md, USER-GUIDE.md
```

---

## 5. Module catalogue

Each row names the module, the ToR clause it satisfies, and when it gets built.

| ID | Module | ToR module (§4) / clause | Built in | Depends on |
|---|---|---|---|---|
| **M0** | Foundation & tooling | §5 platform, §8 | W1 | — |
| **M1** | Recon harness & Site Profile | §5 Configuration File; Spec 11 externalised site | W1–W2 (+ refresh later) | M0 |
| **M2** | Page Sentinel (page classification) | Self-Check; fail-loud | W3 (basic), W7 (full) | M1 |
| **M3** | Filter Setup (read, mirror, apply) | **Filter Setup** | W2 | M1 |
| **M4** | Auto-Combination Planner (cascade tree walk) | **Auto-Combination Search** | W3 | M3 |
| **M5** | Job Engine, Store & Save/Resume | **Save & resume** | W3–W4 | M0 |
| **M6** | List Data Collection | **List Data Collection** | W4–W5 | M4, M5, M2 |
| **M7** | Detail Data Collection | **Detail Data Collection** | W6–W7 | M6 |
| **M8** | Safe-Speed & Recovery | **Safe-Speed & Recovery** | W7 | M2, M5 |
| **M9** | Data Check & Reconciliation | **Data Check & Reconciliation** | W8 | M6, M7 |
| **M10** | Excel Export | **Excel Export** | W8 | M9 |
| **M11** | Self-Check & Maintenance (Guardian, Dev mode) | **Self-Check & Maintenance** | W9 | M1, M2 |
| **M12** | Activity Log & Audit | **Activity Log** | W3 (skeleton), W9 (final) | M5 |
| **M13** | Side Panel UI | §5 User Interface | W4–W5, polish W8–W9 | M3, M5 |
| **M14** | Testing, Documentation, Training & Handover | §6 Deliverables, §10, §11 | W10 (docs drafted throughout) | all |
| **M15** | Lookup by ID: tender journey and APP details (D56) | **Outside the ToR, by the owner's decision** | **Future work (D64)** | M5, M6, M7, M10 |

---

## 6. Page inventory — what we inspect ("surf")

Claude can't design against pages it hasn't seen, so every page and page state below gets inspected once, live, with you driving. Each one produces a **sanitised HTML fixture** (`tests/fixtures/<flow>/<state>.html`). The fixtures feed the mock server, the golden tests and the drift baseline.

### 6.1 Portal shell (R1 — Week 1)

| Page ID | Page / state | What Claude captures | Feeds |
|---|---|---|---|
| P-0.1 | Login page (logged out) | Login form signature and URL pattern. **Not** field values. | M2 `LOGIN_WALL` |
| P-0.2 | Post-login home / dashboard | Nav structure, menu path to each report, session cookie *name* only | M1, M0 |
| P-0.3 | Report menu / navigation tree | Route to each of the five flows; whether direct URLs work | M1 |
| P-0.4 | Session-expired page (you let it idle) | Expiry signature, redirect behaviour, idle timeout length | M2, M8 |
| P-0.5 | Error / maintenance page (if seen) | Signature text and markup | M2 `SERVER_ERROR` |
| P-0.6 | Logout result | Post-logout redirect | M2 |
| P-0.7 | Any CAPTCHA / warning page (if ever seen) | Signature only. Never interact. | M2 / risk R8 |

### 6.2 Per-flow pages (R2–R6)

The same state set is captured for every flow. Pattern B flows also capture the detail-page states.

| State | Page ID pattern | Description | Recon checklist (PROJECT_PLAN §2.3) |
|---|---|---|---|
| Initial | P-n.1 | Report page freshly loaded, filters at defaults | A1–A2, B3, B7 |
| Cascade | P-n.2 | After each parent filter changes (child populated). One capture per dependency level. | B4 |
| Validation | P-n.3 | Search pressed with a mandatory filter missing | B5 |
| Results p1 | P-n.4 | First result page, with total text ("1–20 of N") | C8–C10 |
| Results pN | P-n.5 | Middle and last result pages, plus page-size control if it exists | C11 |
| Empty | P-n.6 | Legit zero-results state | C12 |
| Search XHR | P-n.7 | Request/response shape of the search call (network capture, redacted) | F20 |
| Detail | P-n.8 | Detail page for a row (**Flows 2–5**), including any nested tables | D13–D15 |
| Detail-empty | P-n.9 | Detail page with missing optional sections (**Flows 2–5**) | D15 |
| Parent-after-close | P-n.10 | List page after the detail tab closes. Does pagination hold? (**Flows 2–5**) | D16 |

| Flow | Session | Week | Pages | Special focus |
|---|---|---|---|---|
| 1 · Procurement Transaction Report | R2 | W1 | P-1.1 … P-1.7 | Cascade depth; page size; is there a fast path? |
| 2 · Tender Info | R3 | W2 | P-2.1 … P-2.10 | **Confirm detail-page content (X3)**; detail URL determinism |
| 3 · APP Info | R4 | W2 | P-3.1 … P-3.10 | APP detail is often a multi-row package table, which means one-to-many fields |
| 4 · Contract Info | R5 | W2 | P-4.1 … P-4.10 | Currency and amount formats; date formats |
| 5 · Experience Info | R6 | W2 | P-5.1 … P-5.10 | Natural key for dedupe (Q6) |

**Your time at the browser:** about 1.5 h for R0+R1 and about 1.5–2 h per flow. In total, **about 10–12 hours across Weeks 1–2**, plus short live checks later.

---

## 7. Module plans

Every module below lists purpose, the pages it touches, tasks, Claude's automated tests, your manual checks, and exit criteria.

---

### M0 — Foundation & tooling (Week 1)

**Purpose:** a repo where the extension loads, builds and tests from day one.
**Pages:** none (P-0.x only to prove the CDP link).

| Status | Task | Description | Est. |
|---|---|---|---|
| [x] | M0-T01 | Resolve X1/X2 (credentials file out, `.gitignore` updated, private remote), then make the first commit | 0.5 h |
| [x] | M0-T02 | `package.json`, esbuild config, `npm run build / dev / test / e2e / lint` | 2 h |
| [x] | M0-T03 | `manifest.json` (MV3) with minimum permissions: `sidePanel, storage, scripting, tabs, downloads, notifications`, host `*://*.eprocure.gov.bd/*`. No `proxy`, no `<all_urls>` | 1 h |
| [x] | M0-T04 | Side panel "hello" that opens from the toolbar icon; service worker heartbeat | 2 h |
| [x] | M0-T05 | ESLint plus JSDoc `checkJs`; Vitest and Playwright scaffolding; vendored `idb` and SheetJS, pinned, with a SHA-256 manifest | 3 h |
| [x] | M0-T06 | Custom lint rule: forbid CSS selectors and portal URLs outside `profiles/` and `tests/` | 2 h |
| [x] | M0-T07 | `tools/launch-chrome.ps1 -ProfileDir <path> -Port 9222` (dedicated profile, git-ignored) | 1 h |
| [x] | M0-T08 | CDP recon harness (`tools/recon/`): attach, dump DOM, enumerate `<select>` options, capture network, **redact password and token fields**, write to `recon/raw/` | 5 h |

**Built in M0 (2026-11-04):** `tools/build.js` bundles `src/` into `dist/` (load `dist/` unpacked). `tools/vendor.js` writes `vendor/idb.js` (idb 8.0.4) and `vendor/xlsx.js` (SheetJS 0.20.3, from the official SheetJS CDN tarball, not the stale npm package) plus `vendor/SHA256SUMS`. The lint rule is `tools/eslint-rules/no-site-knowledge.js`; its literal-argument check on `querySelector()` and similar applies only to `src/content/`, so the panel can look up its own elements. Recon: `npm run recon -- ping | tabs | snapshot <label> | watch <label>`. `npm audit` reports 5 moderate issues in ESLint's `minimatch`; they are development-only and ship nothing to the extension.

- **Automated (Claude):** [x] M0-AT1 build succeeds · [x] M0-AT2 manifest validates (`tests/unit/manifest.test.js`: MV3, exact permissions, no proxy or broad hosts, CSP self-only) · [x] M0-AT3 lint and type-check clean · [x] M0-AT4 lint rule catches a planted selector in `src/` (`tests/unit/no-site-knowledge.test.js`) · [x] M0-AT5 redaction unit test (`tests/unit/redact.test.js`) · [x] extra: vendor hashes match (`tests/unit/vendor.test.js`) · [x] extra: E2E smoke, the built extension loads in Chromium and the panel reports Ready (`tests/e2e/extension.spec.js`).
- **Manual (You):**
  - [ ] M0-MC1 `chrome://extensions` → Load unpacked → **no errors**
  - [ ] M0-MC2 Clicking the icon opens the side panel
  - [x] M0-MC3 `launch-chrome.ps1` opens a separate Chrome. Claude confirms the attach (R0).
  - [ ] M0-MC4 `git status` shows no credentials file and no `.chrome-*` folder
- **Exit:** R0 done; CI-style `npm run verify` green.

---

### M1 — Recon harness & Site Profile (Weeks 1–2, refreshed as needed)

**Purpose:** capture complete, evidence-backed knowledge of the portal in one versioned JSON file. No site knowledge goes anywhere else.
**Pages:** all of Section 6.

| Task | Description | Est. |
|---|---|---|
| M1-T01 | [x] `profiles/schema.json`: flows, filters (`dependsOn`, `children`, `skipOptionPatterns`, fallbacks), search (`mode: xhr / postback`), results, pagination, detail, pageAssert, sentinel signatures | 4 h |
| M1-T02 | **R1** portal shell session → `docs/recon/00-portal-shell.md` | 2 h |
| M1-T03 | **R2** Flow 1 → `docs/recon/flow-1.md` + profile fragment + fixtures | 3 h |
| M1-T04 | **R3–R6** Flows 2–5 → `flow-2..5.md` + fragments + fixtures | 10 h |
| M1-T05 | [x] Merge the fragments into `profiles/eprocure.gov.bd.json` **v1.0.0** | 2 h |
| M1-T06 | [x] Profile loader with a 3-layer merge (shipped → override → session) and schema validation at load | 3 h |
| M1-T07 | [x] **Fixture sanitiser**: strips names, emails, phone numbers, tokens and hidden `__VIEWSTATE`-style blobs where they're not needed; leaves a structural copy | 3 h |
| M1-T08 | [x] **Mock eGP server** (`tests/mock-server/`): replays fixtures, simulates cascades, pagination, empty results, detail pages, and a configurable latency | 6 h |
| M1-T09 | Record answers to Q1–Q6 in `PROJECT_PLAN.md` §8; record the extraction-path decision (fast path vs UI path) per flow | 1 h |
| M1-T10 | [x] Structural fingerprint baseline per fixture (DOM-skeleton hash + landmarks) | 2 h |

- **Automated (Claude):** M1-AT1 profile validates against the schema · M1-AT2 the mock server serves every fixture and every cascade transition · M1-AT3 a sanitiser test proves no planted PII or token survives · M1-AT4 the loader merges layers in the correct priority · M1-AT5 every profile selector resolves on its fixture.
- **Manual (You):**
  - [ ] M1-MC1 R0–R6 completed together
  - [ ] M1-MC2 You read each recon note and confirm it matches the portal and the business meaning
  - [x] M1-MC3 You confirm the **natural key** columns per flow (Q6): Tender ID; Flow 3 Package ID; manual experience shows Manual (D39)
  - [ ] M1-MC4 You confirm Tender Info detail content (X3)
  - [x] M1-MC5 You spot-check two sanitised fixtures and see no personal data
- **Exit:** profile v1.0.0 committed; Q1–Q6 answered; mock server covers every P-n state.

---

### M2 — Page Sentinel (Week 3 basic, Week 7 complete)

**Purpose:** after every navigation or search, classify the page as exactly one of `OK / EMPTY / LOGIN_WALL / RATE_LIMITED / SERVER_ERROR / TIMEOUT / SHAPE_CHANGED`.
**Pages:** P-0.1, P-0.4, P-0.5, P-0.7, P-n.4, P-n.6, P-n.8.

| Task | Description | Est. |
|---|---|---|
| M2-T01 | [x] Page classifier content script, driven by the `pageAssert` and `sentinel` profile entries | 4 h |
| M2-T02 | [x] Settle detection (DOM-quiet + expected landmark) with a time budget → `TIMEOUT` | 3 h |
| M2-T03 | [x] `SHAPE_CHANGED` evidence capture: sanitised snippet, expected vs found | 3 h |
| M2-T04 | [x] Signatures for login wall, expiry and error, built from **real** R1 captures (W7) | 2 h |
| M2-T05 | Latency-based `RATE_LIMITED` heuristic hooked to the governor (W7) | 2 h |

- **Automated:** M2-AT1 every fixture classifies to its expected outcome (table-driven) · M2-AT2 a mutated fixture (column renamed or removed) → `SHAPE_CHANGED`, never `OK` · M2-AT3 an empty fixture → `EMPTY`, never `SHAPE_CHANGED`.
- **Manual:**
  - [ ] M2-MC1 On the live portal, Claude shows the classifier output for an `OK` page and an `EMPTY` page
- **Exit:** zero misclassifications across the fixture library.

---

### M3 — Filter Setup: read, mirror, apply (Week 2) → milestone M1

**Purpose:** read the page's filters, reproduce them in the panel with an **"All"** checkbox each, and apply the chosen values back to the real page.
**Pages:** P-n.1, P-n.2, P-n.3 for all five flows.

| Task | Description | Est. |
|---|---|---|
| M3-T01 | [~] Filter Reader: label, type, options (skipping placeholders) via the profile, with fallbacks | 4 h |
| M3-T02 | [~] Filter Applier: set a value, fire the correct events (change/input/postback), and **wait for the child to repopulate** | 5 h |
| M3-T03 | [~] Dependency awareness: refresh child lists in the panel when the parent changes in the panel | 3 h |
| M3-T04 | [~] (Changed by D42 and D44: All is a list item, not the checkbox first planned; child lists say what to choose first) Panel filter card: select with "All"; shows `N items`; "↳ depends on X" hint | 4 h |
| M3-T05 | [~] Page-match check: "✓ Page matches this flow" or a named reason | 2 h |
| M3-T06 | [~] Date-range and text filters (if recon finds them), with format and max-span validation | 3 h |

- **Automated:** M3-AT1 reader output equals the golden JSON for each P-n.1 fixture · M3-AT2 the applier on the mock triggers a child repopulation and waits for it · M3-AT3 placeholder options never appear as values · M3-AT4 a flow mismatch blocks with the right reason.
- **Manual:**
  - [ ] M3-MC1 On **each of the five live pages**, the panel shows the same dropdowns and options as the page
  - [ ] M3-MC2 Choosing a value in the panel visibly changes the real page; the child list updates
  - [ ] M3-MC3 "All" shows the correct item count
- **Gate G1 (end W2):** M0, M1, M3 exit criteria met → **demo M1 to the PWD officer.**

---

### M4 — Auto-Combination Planner: cascade tree walk (Week 3)

**Purpose:** iterate "All" filters as a **lazy, depth-first tree walk**. A child's options are discovered only after its parent is selected (ToR's most-misunderstood requirement). No pre-computed cartesian product.
**Pages:** P-n.2 (all cascade levels).

| Task | Description | Est. |
|---|---|---|
| M4-T01 | Planner: depth-agnostic recursive walk over the filter dependency graph | 5 h |
| M4-T02 | Deterministic combination ID = hash(flow, ordered filter values) | 1 h |
| M4-T03 | Path cursor `[i0, i1, …, page]` stored in the checkpoint; resume re-enters the exact branch | 3 h |
| M4-T04 | Live estimate `≈ N combinations`, refined as branches are discovered; hard budget cap | 2 h |
| M4-T05 | An empty-children parent is recorded as a legitimate empty branch | 1 h |
| M4-T06 | Mixed selection: some filters fixed, others "All" | 2 h |

- **Automated:** M4-AT1 a 3-level synthetic tree visits every leaf exactly once · M4-AT2 the walk never asks for child options before the parent is selected (spy test) · M4-AT3 IDs are stable across runs · M4-AT4 resume from any cursor gives the identical remaining sequence · M4-AT5 empty branches are recorded, not errored.
- **Manual:**
  - [ ] M4-MC1 Claude walks through the walk log for a small real cascade (1 Ministry × All Agencies). You confirm it matches the portal's agencies.
- **Exit:** all AT pass; the walk is depth-agnostic.

---

### M5 — Job Engine, Store & Save/Resume (Weeks 3–4)

**Purpose:** the service worker owns all state. Every mutation is persisted to IndexedDB before it's acknowledged, so a run survives a service-worker kill, a closed tab, or a closed browser.
**Pages:** none (works against the mock).

| Task | Description | Est. |
|---|---|---|
| M5-T01 | IndexedDB schema: `runs`, `sprints`, `combinations`, `pages`, `rows`, `details`, `checkpoints`, `logs` | 3 h |
| M5-T02 | Run state machine: `idle → planning → running ⇄ paused → recovering → completed / stopped / halted` | 4 h |
| M5-T03 | Typed message bus (panel ⇄ SW ⇄ content), request/response plus events | 3 h |
| M5-T04 | Checkpoint after each page and each combination; rows written as parsed | 3 h |
| M5-T05 | Resume on SW wake-up and browser start (offer to resume) | 3 h |
| M5-T06 | `row_hash` from the natural key (from M1-MC3) for idempotent writes | 2 h |
| M5-T07 | Keep-alive and alarm strategy for MV3 service-worker lifetime | 2 h |
| M5-T08 | Structured logger skeleton (feeds M12) | 2 h |

- **Automated:** M5-AT1 **kill-and-resume simulation**: kill the SW at random points over 50 runs, with zero lost and zero duplicate rows · M5-AT2 state-machine transition table, including illegal transitions · M5-AT3 resume after a full-browser-restart simulation (Playwright persistent context) · M5-AT4 writing the same rows twice yields one copy.
- **Manual:**
  - [ ] M5-MC1 Claude demos a fake 3-level run on the mock, kills the service worker (`chrome://serviceworker-internals` → Stop) mid-run, and it resumes exactly
  - [x] M5-MC2 You close Chrome entirely mid-run, reopen it, and the panel offers to resume *(Owner 2026-11-12, v0.10.0: resumed later, data ok.)*
  - [ ] M5-MC3 The log output is readable to you
- **Exit:** M5-AT1 is green 50/50.

---

### M6 — List Data Collection (Weeks 4–5) → milestone M2

**Purpose:** parse every result row on every page of every combination. Flow 1 goes end-to-end first, then the list part of Flows 2–5.
**Pages:** P-n.4, P-n.5, P-n.6, P-n.7 for all flows.

| Task | Description | Est. |
|---|---|---|
| M6-T01 | Table Parser: header verification, column mapping by **header text** (not only position), type hints | 4 h |
| M6-T02 | Pagination driver: numbered / next / page-size (raise it where allowed, Q3) | 4 h |
| M6-T03 | Total-text parser ("of N"). This is the correctness oracle stored per combination. | 2 h |
| M6-T04 | **Fast path** (if recon found a clean XHR): replay the search call; fall back to the UI path automatically and log the downgrade | 5 h (only if applicable) |
| M6-T05 | **Flow 1 vertical slice** on mock → live (small selection) | 4 h |
| M6-T06 | Flows 2–5 list profiles. **Success criterion: profile JSON only, zero engine changes.** If the engine needs changes, fix the abstraction here. | 4 h |
| M6-T07 | Runtime assertions per page: column count, header text, cell types → `SHAPE_CHANGED` on mismatch | 2 h |
| M6-T08 | Raw (interim) CSV/JSON dump for debugging only, not the deliverable | 1 h |

- **Automated:** M6-AT1 golden-file parser tests per flow (fixture → expected rows) · M6-AT2 pagination on the mock: 1, 2, N pages; last page short · M6-AT3 a shifted-column fixture fails loud · M6-AT4 an empty result → zero rows + `EMPTY` · M6-AT5 the fast path and UI path produce identical rows on the mock.
- **Manual:**
  - [ ] M6-MC1 Small live run of Flow 1 (one ministry, one year): rows **match the screen**, spot-checked row by row (10 rows)
  - [ ] M6-MC2 Collected row count equals the portal's "of N" total
  - [ ] M6-MC3 The same check for the list part of each of Flows 2–5 (3 rows each)
- **Gate G2 (end W5):** M2, M4, M5, M6 and the core of M13 pass → **demo M2.**

---

### M7 — Detail Data Collection (Weeks 6–7, Flows 2–5)

**Purpose:** for each list row, open its detail in a **managed background tab**, extract it, close the tab, and return without disturbing the list's pagination. Merge list and detail fields into one flat record.
**Pages:** P-n.8, P-n.9, P-n.10 for Flows 2–5.

| Task | Description | Est. |
|---|---|---|
| M7-T01 | Tab Manager: open (background), track, timeout, close, crash detection, orphan cleanup on start; hard cap on concurrent tabs (default 1) | 5 h |
| M7-T02 | **Direct-URL path** when the detail URL is deterministic (Q2): navigate directly, skip the click | 2 h |
| M7-T03 | Click path when it isn't: intercept `window.open` / `target=_blank` | 3 h |
| M7-T04 | Detail Parser: label→value pairs and nested tables (one-to-many) | 5 h |
| M7-T05 | Flattening rule for one-to-many fields (decided with you: one row per child, or joined text, per flow) | 2 h |
| M7-T06 | Detail-level checkpoint: a row is "done" only when its detail is stored | 2 h |
| M7-T07 | Parent-state guard: verify the list page/position after return; re-apply from the checkpoint if it was lost | 3 h |
| M7-T08 | Profiles for Flows 2, 3, 4, 5 detail pages | 6 h |

- **Automated:** M7-AT1 tab lifecycle including "tab crashed mid-extract" · M7-AT2 **leak test: 200 details, zero tabs left open** · M7-AT3 merge golden tests per flow · M7-AT4 a resume mid-detail neither duplicates nor skips that row · M7-AT5 the parent's pagination is preserved (mock asserts page index).
- **Manual:**
  - [ ] M7-MC1 Detail tabs open and close cleanly; nothing piles up (watch the tab strip)
  - [ ] M7-MC2 The list page keeps its place
  - [ ] M7-MC3 Detail fields match the detail page on **5 rows per flow** (20 rows total)
  - [ ] M7-MC4 Interrupting mid-detail and then resuming doesn't duplicate or skip that row
  - [ ] M7-MC5 You approve the one-to-many flattening rule per flow
- **Exit:** all four Pattern B flows pass on the mock and in a small live run.

---

### M8 — Safe-Speed & Recovery (Week 7) → milestone M3

**Purpose:** pace politely, slow down before the portal pushes back, recover in graded steps, and never lose collected data.
**Pages:** P-0.1, P-0.4, P-0.5 (signatures), live latency baseline.

| Task | Description | Est. |
|---|---|---|
| M8-T01 | [x] *(2026-11-12, D74: median of the last 5 answers against the run's first 5, per kind; the gap grows up to 4 times; panel says why)* Rate Governor: token bucket, randomised delay, rolling median latency vs baseline, auto slow-down; per-run request counter | 4 h |
| M8-T02 | Recovery Ladder L0–L4: retry → backoff 5/15/45 s with jitter → hard tab reset → 5-min cool-down → pause + desktop notification. Resets on success. | 5 h |
| M8-T03 | Login-wall flow: pause → notify "log in again" → poll for the restored session → re-apply filters from the checkpoint → resume | 4 h |
| M8-T04 | Panel states: Recovering (countdown, attempt n/5, "progress is saved", Retry now) and Login wall | 3 h |
| M8-T05 | [x] *(built in B4; stops at once, no retry)* CAPTCHA/block detection → immediate pause, with no retry (R8) | 1 h |
| M8-T06 | [~] *(live time left from the run's own speed: done; per-flow store across runs: not built; the profile's pace was set from live runs 15–17 instead)* Timing store: measured per-request times per flow; live time left (D27) | 3 h |

- **Automated (fault-injection suite on the mock):** M8-AT1 429, 5xx, hangs, malformed HTML, session drop. Each one is classified correctly and reaches the correct ladder level · M8-AT2 after any fault sequence, the final dataset equals the fault-free dataset · M8-AT3 the governor slows down when injected latency rises · M8-AT4 CAPTCHA signature → pause, zero retries.
- **Manual:**
  - [x] M8-MC1 Force a logout mid-run (log out in another tab). The extension pauses and tells you; after you log in, it resumes cleanly. *(Owner 2026-11-12, v0.10.0: paused, resumed after logging in, data ok.)*
  - [x] M8-MC2 Disconnect the network mid-run. It backs off, then recovers, with no data lost. *(Owner 2026-11-11, v0.9.0: paused after 45 s, data intact, but needed Resume. Fixed in v0.9.1. Owner's repeat on v0.9.1: file `PDMS_2026-11-11_04-12-17.xls`, right name, 101 rows, all detail read, Complete, 10 min; Owner 2026-11-12, v0.10.0: three checks 15 s apart, then paused for the network; 1 to 2 min after the network came back it **resumed by itself**, and the file is the same as an uninterrupted run.)*
  - [x] M8-MC3 Close the browser mid-run. On reopen it offers to resume and does it correctly. *(Owner 2026-11-12, v0.10.0: resumed later, data ok.)*
- **Gate G3 (end W7):** M7, M8, full M2 pass → **demo M3 → invoice 40%.**

---

### M9 — Data Check & Reconciliation (Week 8)

**Purpose:** typed, deduplicated, provenance-stamped records, plus an honest reconciliation against the portal's own totals.
**Pages:** none new (uses the stored totals from M6-T03).

| Task | Description | Est. |
|---|---|---|
| M9-T01 | Type coercion: dates (local formats → real dates), BDT amounts → numbers, IDs → text (leading zeros kept), missing → empty (never 0 or "N/A") | 4 h |
| M9-T02 | Dedupe by `row_hash` across overlapping combinations; record a duplicate count | 2 h |
| M9-T03 | Provenance columns: `run_id, combination_id, <filter values…>, source_url, page_no, extracted_at, profile_version, extension_version` | 2 h |
| M9-T04 | Reconciliation: collected vs portal-reported per combination; status `match / mismatch / no-total`; explanations | 4 h |
| M9-T05 | Halt policy: a run with any `SHAPE_CHANGED` exports **nothing** from the affected flow, only the evidence | 1 h |

- **Automated:** M9-AT1 coercion table tests (every format seen in recon) · M9-AT2 dedupe · M9-AT3 a reconciliation mismatch is surfaced, never hidden · M9-AT4 empties stay empty · M9-AT5 halted runs can't be exported.
- **Manual:**
  - [ ] M9-MC1 You review the reconciliation summary of a live small run: zero unexplained gaps
- **Exit:** all AT pass.

---

### M10 — Excel Export (Week 8)

**Purpose:** one `.xlsx` per run, with one sheet and one flat table, plus a reconciliation summary.

| Task | Description | Est. |
|---|---|---|
| M10-T01 | SheetJS writer with typed cells, a frozen header, autofilter, and column widths | 3 h |
| M10-T02 | **Decided, D26: the summary goes on the "About this grab" sheet;** see `docs/samples/`. Was: Reconciliation summary. Decision for you: a second file, or a second sheet? The ToR says "single sheet, single flat table" for the data, so a separate `*-reconciliation.xlsx` or `.html` is safest. | 2 h |
| M10-T03 | Run manifest (JSON) beside the export: profile version, filter config, counts, warnings | 1 h |
| M10-T04 | Row-limit guard (1,048,576) with chunked export | 1 h |
| M10-T05 | File naming `pdms_<flow>_<yyyy-mm-dd_hhmm>.xlsx` via `chrome.downloads` | 1 h |
| M10-T06 | Stop = export what was collected (marked partial); never discard | 1 h |
| M10-T07 | Combine sprints into one workbook: dedupe, whole-run About sheet, row-limit check (D27) | 3 h |

- **Automated:** M10-AT1 golden export test (parse it back, compare cell types and values) · M10-AT2 a 50,000-row file is generated under the time budget · M10-AT3 leading-zero IDs survive the round-trip.
- **Manual:**
  - [ ] M10-MC1 The file opens in Excel with **no repair prompt**
  - [ ] M10-MC2 Sort and filter work; dates sort as dates; amounts sum
  - [ ] M10-MC3 From the provenance columns alone, you can tell where any row came from
- **Exit:** all AT and MC pass.

---

### M11 — Self-Check & Maintenance: Guardian + Dev mode (Week 9) → milestone M4

**Purpose:** refuse to run against a changed page, produce a machine-readable drift report, and give the owner a hidden maintenance screen to apply and roll back configuration repairs.
**Pages:** all fixtures (baseline) plus live preflight on each flow.

| Task | Description | Est. |
|---|---|---|
| M11-T01 | [x] *(2026-11-12: the filter page's title and landmarks were already checked and a banner shown, but Start still worked; now Start is blocked and the reason names what is missing. List and detail pages are checked on their first answers, as before)* **Preflight**: assert every selector the flow needs on the live page before Start; block with a named reason | 3 h |
| M11-T02 | Fallback-usage tracking ("degraded" vs "broken") | 2 h |
| M11-T03 | Drift detection: current fingerprint vs baseline; cosmetic vs structural | 3 h |
| M11-T04 | **Drift report (Path A)**: zip with failing selectors, sanitised snippets, fingerprint diff, ranked candidate selectors, screenshots, environment info | 5 h |
| M11-T05 | Secret-code gate: 7 clicks on the version → unlabelled input; SHA-256(code+salt); 5 wrong → 15-min lockout; session-only unlock; change code | 3 h |
| M11-T06 | Dev panel: health per flow, full health scan, overrides list | 3 h |
| M11-T07 | **Override layer**: apply a repair (validated against the schema and the live page), audit entry, **one-click rollback** | 4 h |
| M11-T08 | [!] *(Dropped by the owner, D79: Path A only.)* *(Conditional on X6 consent)* Path B AI-assisted repair: key held in memory only; only sanitised fragments sent; diff + live test; explicit approval | 5 h |
| M11-T09 | `tools/hash-code` to generate the salted hash. You supply the code privately (Q7). | 0.5 h |

- **Automated:** M11-AT1 ✅ *(browser test, 2026-11-12)* **deliberately break a selector in a fixture → preflight blocks the run and names it** · M11-AT2 the drift report validates against its schema · M11-AT3 override apply/rollback round-trip · M11-AT4 a wrong code produces no UI change; lockout after 5 · M11-AT5 the drift report contains no token or PII (sanitiser test).
- **Manual:**
  - [ ] M11-MC1 The secret code opens the Dev panel; a wrong code does nothing visible
  - [ ] M11-MC2 With a selector broken in the override layer, preflight blocks the run and explains why
  - [ ] M11-MC3 The drift report exports, and Claude can act on it (round-trip test: Claude patches from the report alone)
  - [ ] M11-MC4 A bad override rolls back in one click
  - [ ] M11-MC5 The Dev panel offers both paths, and you can choose one (Path B only if X6 is cleared)
- **Gate G4 (end W9):** M9, M10, M11, M12 pass → **demo M4.**

---

### M12 — Activity Log & Audit (Week 3 skeleton, Week 9 final)

**Purpose:** a readable record of every run, plus an audit trail of configuration changes.

| Task | Description | Est. |
|---|---|---|
| M12-T01 | [x] Log levels and events: run start/end, combination start/end, page outcome, recovery steps, downgrades, warnings | 2 h |
| M12-T02 | [x] Activity log in the panel (collapsed by default), live tail | 2 h |
| M12-T03 | [x] Export a run log as `.json` and `.txt` | 1 h |
| M12-T04 | Audit log for override apply/rollback and code changes | 1 h |
| M12-T05 | [x] *(2026-11-12, D76: 30 days, finished and stopped runs only)* Retention: purge runs older than N days (configurable); never log credentials or cookie values | 1 h |

- **Automated:** M12-AT1 ✅ *(unit and browser tests, 2026-11-12)* every state transition emits a log event · M12-AT2 ✅ *(unit and browser tests, 2026-11-12)* the log contains no password, token or cookie value (scan test).
- **Manual:**
  - [ ] M12-MC1 From the log alone, you can explain what happened during the M8 fault demos
- **Exit:** AT pass.

---

### M13 — Side Panel UI (Weeks 4–5 core, Weeks 8–9 polish)

**Purpose:** PROJECT_PLAN §5 realised: one surface that always answers *what is it doing / how far / what next*.

| Task | Description | Est. |
|---|---|---|
| M13-T01 | [~] Design tokens (light and dark), Inter + system fallback, 8 px grid, tabular numerals | 2 h |
| M13-T02 | [~] Header status pill; flow picker; page-match line | 2 h |
| M13-T03 | [~] Filter card (from M3), Plan card (≈ estimate, Start with a disabled reason) | 3 h |
| M13-T04 | Running card: progress `17/≈42`, current branch in plain words, rows / rate / elapsed, Pause / Stop | 4 h |
| M13-T05 | Recovering, Login-wall, Halted (shape changed), and Done states | 4 h |
| M13-T06 | Accessibility: keyboard, focus rings, ARIA live region, contrast ≥ 4.5:1 | 3 h |
| M13-T07 | Resume-offer dialog after a restart | 1 h |
| M13-T08 | Estimate card: count request, time range, warning levels, Start confirmation (D27) | 4 h |
| M13-T09 | Ways to shorten a run, each with a computed time (D27) | 3 h |
| M13-T10 | [x] *(2026-11-12, D74: the plan says how many sprints; the run pauses after each 6 hours of collecting and notifies; Resume starts the next; one run, so one file. No separate sprint list)* Sprint planner and sprint list (D27) | 5 h |
| M13-T11 | Checkerboard of detail fields, shown before Start (D25) | 3 h |

- **Automated:** M13-AT1 component tests per state · M13-AT2 automated a11y check (axe) on every state · M13-AT3 no layout shift during a simulated run.
- **Manual:**
  - [ ] M13-MC1 You can read every state at a glance without asking Claude
  - [ ] M13-MC2 Pause, Resume and Stop do exactly what they say
  - [ ] M13-MC3 Nothing flickers during a run
  - [ ] M13-MC4 It looks right in light and in dark
  - [ ] M13-MC5 The whole flow works with the keyboard only
- **Exit:** AT and MC pass.

---

### M14 — Testing, Documentation, Training & Handover (Week 10, drafted throughout) → milestone M5

**Purpose:** close every contractual deliverable (ToR §6, Proposal §3).

| Task | Description | Est. |
|---|---|---|
| M14-T01 | **Full-scale live runs** of all five flows with realistic "All" selections, watched by you; performance notes | 8 h (mostly waiting) |
| M14-T02 | `docs/TEST-REPORT.md`: every ToR requirement → test evidence → pass/fail, **including the interruption test and the structural-change test** (Proposal §3) | 4 h |
| M14-T03 | `docs/USER-GUIDE.md` / installation guide (Windows, unpacked load, daily use) | 3 h |
| M14-T04 | `docs/SITE-PROFILE.md`: field-by-field configuration reference | 3 h |
| M14-T05 | `docs/MAINTENANCE.md`: Dev mode, drift report, apply/rollback, monthly health scan | 2 h |
| M14-T06 | `docs/OPERATIONS.md`, `README.md`, `CHANGELOG-PROFILE.md` | 2 h |
| M14-T07 | **Fresh-machine test**: clone → load unpacked on a **PWD workstation** → run | 2 h |
| M14-T08 | Confidentiality close-out: hand over or wipe `recon/raw/`, test exports and recordings; record it in writing | 1 h |
| M14-T09 | Training session for the PWD officer (normal run, resume, maintenance mode), with a printed one-page quick guide | 2 h |
| M14-T10 | UAT protocol execution and sign-off form (see §8.4); tag `v1.0.0`; hand over the repo to the PWD-nominated location | 2 h |

- **Manual:**
  - [ ] M14-MC1 You ran a full sprint on every flow yourself, without Claude
  - [ ] M14-MC2 The docs answered your questions without asking Claude
  - [ ] M14-MC3 The extension loads on a fresh PWD machine from the repo alone
  - [ ] M14-MC4 The PWD officer signs the UAT sheet
- **Gate G5 (end W10):** all ToR §11 criteria witnessed → **invoice 50%**, warranty starts.

---

### M15 — Lookup by ID (D56, D57): planned in detail 2026-12-04, not built

**Status: L1 Mode A done: v0.14.1 (D85) passed the owner's check M15-MC1 on 2026-12-05. L2 Mode B next (insight 112, D86).** The owner's design is D57 (modes and stages), D59 (Detailed report), D61 (APP-to-tender route, study types), D62 (output), D63 (no 100-ID limit). The owner is the ToR (D81).

**Purpose:** the other runs start from filters and find many rows. This starts from IDs the user already holds and follows each one through its life: APP, Tender, Contract, Experience.

#### What is already known (owner's answers, 2026-12-04, D82)

| # | Question | Owner's answer | What it does to the build |
|---|---|---|---|
| 1 | Do Flows 2 to 5 answer a search with only the ID filled in? | **Yes** | Each stage is one search with only the ID filled in, then its detail page |
| 2 | Does an LTM notice open logged out? | **No** | Logged out, an LTM tender's Tender and APP stages read "Hidden when logged out"; its Contract and Experience still work (insight 56). The panel warns before a logged-out lookup, as Flow 2 does (D33) |
| 3 | Is a Flow 5 search by Tender ID slow? | **Moderate** | The estimate uses a slower figure for the Experience stage; the slow-down rule (D74) covers the rest |
| 4 | Logged in, do Flows 4 and 5 search outside the user's department? | **Yes** | Logged in, no stage is limited to the user's department |

**From the code and saved pages (2026-12-04):**
- Requests already go out from the page as `fetch` to the portal's own address, with the flow passed in each message (`src/content/agent.js`). So one e-GP tab can search every flow; the tab need not be on that flow's page. No new tab is opened (D47, insight 64).
- On saved Flow 2 lists, the notice's hidden `id` equals the row's Tender ID (5 of 5 rows checked).
- The notice carries App ID (`app_id`), Package (`package`), status (`status_detail`) and the re-tendered ID (`retendered_id`). The Flow 3 package page carries `package_no_detail`; Flow 4's contract page `package_no` and `tender_id_detail`; Flow 5's record `tender_id_detail`.
- Flow 3 has an App ID filter (`appId`) and a Package No. filter (`pkgNo`). Flows 2, 4 and 5 have a Tender ID filter.

#### How one Tender ID is traced (Mode A)

| Stage | Request 1: search with only the ID | Request 2+: detail | Result recorded |
|---|---|---|---|
| **Tender** | Flow 2, Tender ID; the form's blanks send View All, so any status is found (insight 96) | The notice | Found, Not found, Hidden when logged out, Refused |
| **APP** | Flow 3, App ID from the notice, **Financial Year blank** (the page preselects a year, insight 70); **every page** (insight 98) | The package page whose Package No. begins the notice's Package; never by position (insight 97) | Found, Not found, Not reached (no notice) |
| **Contract** | Flow 4, Tender ID | Each contract page (usually 1) | Found (count), None yet, Refused |
| **Experience** | Flow 5, Tender ID, Tender Type All | Each record (often none, insight 71) | Found (count), None, Refused |

- Stages are chosen by the user, in any combination. APP needs the notice, so ticking APP also reads the notice even when Tender's fields are unticked.
- **Nothing found is an answer, not a failure.** A tender not yet awarded has no contract; the row says "None yet".
- **Several contracts for one tender** (lots): all are kept in the cell, separated by a line break, and the row is flagged (D62).
- **Requests per tender:** about 8 when all four stages are ticked (2 per stage). At today's pace (about 4.4 s a request) and Flow 5 moderately slow: **about 40 s a tender; 100 tenders about 1.1 hours**, up to 1.6 with slow-downs. Over 6 hours, sprints apply (D74) and the panel suggests a batch size (D63). There is no 100-ID limit (D63).

#### APP IDs (Mode B): the open route

Flow 3 by App ID (Financial Year blank) lists every package of the APP; each package page is one request. **The gap:** a package page has no Tender ID and no link to its tender. Routes tested in T03 (2026-12-04, self-runs 23–26) on 3 APPs whose tenders the owner gave. **Route d is chosen (D83).**

| Route | How | Cost per package | Found |
|---|---|---|---|
| a | The header quick search (`#txtKeyword`) by Package No., and its own list request by Package No. or by the exact title | 1 search | 0 of 3 |
| b | Flow 4's Keyword filter by Package No. (finds awarded work only) | 1 search | 0 of 3 |
| c | Flow 2's Reference No. filter, if the notice's reference holds the Package No. | 1 search | 1 of 3 |
| **d** | **The owner's route (D61): Flow 2 by the package's office, published within ±120 days of its expected advertisement date; the title must equal the package description (insight 99)** | 1–2 pages, shared by all packages of that office and window | **3 of 3, one same-title row each** |

Whichever route finds the tender, **the notice is then opened and its App ID and Package No. must match the package**, so a similar name can't give a wrong match. A package whose tender isn't found reads "No tender found" and is kept, identified by Package ID (D62). "Leave out cancelled and re-tendered" reads the tender's status from the Flow 2 row (the notice has no re-tendered ID, insight 101), so it applies only to packages whose tender was found. The office ID comes from the package's Procuring Entity name, through the office list for that department. A package not yet advertised, or advertised far from its planned date, reads "No tender found"; the window can be widened later if that proves common.

#### The panel

1. A **Lookup by ID** choice at the top of the panel, usable from any e-GP page.
2. **Input:** a paste box for Tender IDs or APP IDs (a switch between the two). Accepts commas, spaces, new lines and Excel columns; removes repeats; lists anything that isn't a number; shows the count.
3. **Stages:** four ticks (APP, Tender, Contract, Experience), all unticked (D57). Each opens to its groups (the flow's existing clusters), each group to its fields, all unticked. Mode B adds "All packages" or "Leave out cancelled and re-tendered".
4. **Login:** shows the state. Logged out, warns that LTM tenders' notices are hidden and suggests logging in (D82, answer 2).
5. **Estimate** before Start, from the count and stages ticked; over 6 hours, suggests a batch size.
6. **Run screen:** the existing one, with a count per stage (Found / None / Hidden / Refused), pause, resume, sprints and the Activity log.

#### The file (D62)

- **About:** IDs asked for, found and not found per stage; login state; stages and fields chosen; time taken; any ID that wasn't a number.
- **Data:** one row per Tender ID (Mode A) or per package (Mode B), in the order pasted. A column group per stage, each starting with its result column (Found, None yet, Hidden when logged out, Refused, Not reached), then the fields chosen, coloured by stage. Several contracts or experience records share their cell, and a **Several** column flags the row.
- File name as all runs: `PDMS_<date>_<time>.xls` (D73).

#### How it fits the code

| Part | Change |
|---|---|
| `profiles/eprocure.gov.bd.json` + `schema.json` | A `lookup` section: for each stage its flow, the ID filter, fields that must be sent blank or as All, and which notice field links to the next stage. No site knowledge in `src/` (hard rule) |
| `src/shared/lookup-plan.js` (new) | Pure: reading the pasted IDs; the next step for one ID from what is saved; the estimate |
| `src/content/page-filters.js` | Build a search from the profile alone (defaults, plus the one ID), without the page |
| `src/background/service-worker.js` | The transport names the flow per request, not only the run's flow |
| `src/background/engine.js` | A `lookup` phase: one ID's next step at a time, saved after every request, so stopping and resuming loses and repeats nothing; reuses pause, retry, slow-down, sprints and the log |
| `src/panel/` | The Lookup screen; the run screen's per-stage counts |
| `src/shared/export.js` | The lookup workbook |
| `tests/mock-server/` | Answers by ID for every stage and outcome |

#### Phases, tasks and checks

**L0 — Live study (logged in, smallest requests; self-runs logged in `docs/recon/self-run-log.md`)**

| Task | Description | Est. | Status |
|---|---|---|---|
| M15-T01 | The owner's answers to the four questions | — | [x] 2026-12-04 (D82) |
| M15-T02 | On 3 Tender IDs from the owner: record each stage's ID-only search; confirm Flow 2's Status and Flow 3's Financial Year go as All and blank; time each stage | 1 h | [x] 2026-12-04, runs 23–24: all stages work (insights 96–98, 102). No LTM ID given, so M15-MC3 checks the logged-out LTM case |
| M15-T03 | On 3 APP IDs from the owner, with known tenders: try routes a to d; record hit rate and requests | 2 h | [x] 2026-12-04, runs 23–26: route d 3 of 3, the rest 0–1 of 3 (insight 100, D83) |

**L1 — Mode A, Tender IDs**

| Task | Description | Est. | Status |
|---|---|---|---|
| M15-T04 | Profile `lookup` section, schema and profile tests | 2 h | [x] profile 1.8.0; a broken link between stages is refused at load |
| M15-T05 | `lookup-plan.js`: input reading, next step, estimate | 3 h | [x] as `src/shared/lookup.js` |
| M15-T06 | A search built from the profile alone; transport names the flow per request | 2 h | [x] `blankFields`; one e-GP tab serves every flow |
| M15-T07 | Engine `lookup` phase with per-stage results | 4 h | [x] saved after every request; pause, retry, slow-down, sprints, log reused |
| M15-T08 | Panel: Lookup screen, stage, group and field ticks, login warning, estimate, run counts | 4 h | [x] "Lookup by ID" on every panel screen of an e-GP tab |
| M15-T09 | Workbook: About and Data, one row per Tender ID | 4 h | [x] |
| M15-T10 | Fake portal by ID (notice only, awarded, with experience, several contracts, LTM logged out, refused, unknown ID); browser test end to end | 3 h | [x] 2 browser tests, logged out and in |

**L2 — Mode B, APP IDs** (after T03 has chosen the route)

| Task | Description | Est. | Status |
|---|---|---|---|
| M15-T11 | All packages of each APP, every page, and each package page | 2 h | [x] v0.15.0 |
| M15-T12 | Package to tender by route d (one Flow 2 search per office and window, shared by the APP's packages), title match, confirmed on the notice's App ID and Package No.; then Mode A's stages; leave out cancelled and re-tendered | 4 h | [x] v0.15.0, by insight 112's filters (not route d); D86 logged out |
| M15-T13 | Workbook: one row per package; "No tender found" kept | 2 h | [x] v0.15.0, with "Tender: how found" |
| M15-T14 | Fake portal for APPs; tests | 2 h | [x] 17 unit tests, 1 browser test |

**L3 — Trace from a search (D59 Detailed report, D61 study types)**

| Task | Description | Est. | Status |
|---|---|---|---|
| M15-T15 | A **Trace each tender** tick on Flow 2, 4 and 5 runs: when the list is done, its Tender IDs go through Mode A, into the same file. This covers the study types Project Name, Procuring Entity + Financial Year, Procuring Entity + Budget Type (Flow 2) and Contract Awarded To (Flow 4 or 5) without new inputs | 3 h | [x] v0.23.0 (D93): the Trace each tender button on the Before you start sheet; one row per tender. Owner's live check: M15-MC4 |
| M15-T16 | The same tick on Flow 3 (D59, Mode C), through Mode B | 2 h | [x] v0.16.0: "Trace each package to its tender" on the APP page's Before you start sheet |
| M15-T17 | D89: Lookup by Project, its own flow: organisation, first financial year, project; every year from it to the latest searched; each later year's project number found by its name | 3 h | [x] v0.19.0: the Project tab in Lookup by ID. Not yet run live |
| M15-T18 | D90: a project in no e-GP list, found by the name typed, matched on each package's Project Name; narrowed by Budget Type and Procurement Nature | 2 h | [x] v0.20.0; the names dropdown from the narrowed table, v0.21.0. Not yet run live |
| M15-T19 | D92: tender search from a week before the planned day to today, today in Bangladesh time | 1 h | [x] v0.22.0; the owner's rerun of the 151-Bed project matched their count (2026-12-06) |
| M15-T20 | D94: on Trace each tender from a Contract Info search, the Contract stage's Tenderer ID comes ticked (insight 121) | 0.5 h | [x] v0.23.1 (2026-12-09); owner's check: one Contract Info trace by a firm |

**Total:** L0 3 h with the owner; L1 about 22 h (3 working days); L2 about 10 h; L3 about 5 h.

- **Automated status (2026-12-05):** AT1–AT6 built and passing in `tests/unit/lookup.test.js`; the whole journey in `tests/e2e/lookup.spec.js`. v0.14.1 adds stage order, the Status skip and its "no contract" rule, and the slow-down floor (D85).
- **Automated:** M15-AT1 input reading: mixed separators, repeats, non-numbers, 1,000 IDs · M15-AT2 a tender at every stage of life (notice only, contract, experience, cancelled, several contracts) gives the right result per stage · M15-AT3 stopping and resuming mid-journey loses and repeats nothing · M15-AT4 a package is matched by Package No., never by position · M15-AT5 logged out, an LTM tender reads "Hidden when logged out" for Tender and APP and still has its Contract · M15-AT6 the estimate for 100 and 1,000 IDs, and the batch-size suggestion over 6 hours.
- **Manual:**
  - [x] M15-MC1 The owner gives 5 Tender IDs at different stages and checks each column group against the portal. First try on v0.14.0 (12 live tenders): data collected but the file showed only results; rebuilt as D85 (v0.14.1). **Passed on v0.14.1 (2026-12-05): "works fine"**, 9 IDs
  - [ ] M15-MC2 The owner gives 3 APP IDs, including a large one, and checks the package count and the tenders found
  - [ ] M15-MC3 A logged-out and a logged-in lookup of the same LTM tender are compared
  - [x] M15-MC4 A Flow 4 run by contractor with Trace each tender ticked gives that contractor's whole journey (D24). Done 2026-12-07 at the owner's request: Claude checked the owner's run (one contractor, 30 tenders) against e-GP and ran two small traces logged out, from Experience Info and Tender Info (self-run log 31–34, insights 119–121, E25)
- **Exit:** the above pass.

**Separate from M15, still future (D60, D63):** named filter presets, and finished runs kept until the user deletes them. Planned after M15.

---


## 8. Test strategy

### 8.1 Layers

| Layer | Tool | What it covers | Runs | Owner |
|---|---|---|---|---|
| Static | ESLint, `checkJs`, custom selector-ban rule | Code hygiene, no hard-coded site knowledge | every commit | Claude |
| Unit | Vitest | Planner, IDs, hashing, coercion, state machine, governor, ladder | every commit | Claude |
| Golden | Vitest + fixtures | Parsers (filters, tables, details), merge, export round-trip | every commit | Claude |
| Integration / E2E | Playwright + mock eGP server + real unpacked extension | Full sprints, kill-and-resume, tab leaks, fault injection, preflight | daily / before every demo | Claude |
| Live smoke | You + Claude over CDP | Small-selection runs on the real portal | at the end of each module | You |
| UAT | PWD officer | ToR §11 acceptance, witnessed | M5 | PWD |

### 8.2 The mock eGP server is the main test bed

- It replays the sanitised fixtures and emulates cascades, pagination, empty results, detail pages, latency, 429/5xx, hangs, session drops and changed markup.
- **Rule:** no feature reaches the live portal before it passes on the mock.

### 8.3 Signature tests (run before every milestone demo)

| Test | Proves | ToR link |
|---|---|---|
| **Kill-and-resume ×50** (M5-AT1, M7-AT4) | No loss or duplication under interruption | §11.2, Spec 5 |
| **Cascade spy** (M4-AT2) | Progressive discovery, not a pre-computed list | Spec 3, §2.2 |
| **Broken-selector preflight** (M11-AT1) | Refuses to run, names what's missing | §11.3, Spec 12 |
| **Shape-changed halt** (M2-AT2, M6-AT3, M9-AT5) | Fails loud and doesn't export | Spec 9 |
| **Fault-injection parity** (M8-AT2) | Recovery yields the same data as a clean run | Spec 6–8 |
| **Leak test** (M7-AT2) | 200 details, zero tabs left open | Pattern B |

### 8.4 UAT protocol (Week 10, witnessed by the PWD officer)

| # | Scenario | Pass condition |
|---|---|---|
| U1 | Install from the repo on a PWD workstation | Loads with no errors |
| U2 | Flow 1: real run with one filter on "All" | Excel opens cleanly; reconciliation shows a match |
| U3 | One Pattern B flow: real run | Detail fields are present; 5-row spot check matches |
| U4 | **Interruption:** close Chrome mid-run, reopen, resume | Final row count equals a clean run's; zero duplicates |
| U5 | **Session expiry:** log out mid-run | Pause → re-login → auto-resume |
| U6 | **Structural change:** a broken selector is applied via override | Preflight refuses and names it; no export |
| U7 | Maintenance mode: code → drift report → rollback | All three work |
| U8 | User guide + training | The officer runs U2 alone |

Each UAT result goes into `TEST-REPORT.md` with date, witness and evidence (screenshot or file hash).

---

## 9. Requirements traceability

| ToR requirement | Module(s) | Automated evidence | Manual / UAT evidence |
|---|---|---|---|
| §3.1 No credentials, no bypass, no server | M0, M12 | M0-AT5, M12-AT2, manifest review | M0-MC4 |
| §3.2 Five flows, Pattern A/B | M1, M6, M7 | M6-AT1, M7-AT3 | M6-MC1–3, M7-MC3 |
| §4 Filter Setup | M3, M13 | M3-AT1–4 | M3-MC1–3 (G1) |
| §4 Auto-Combination (cascade) | M4 | M4-AT1–5 | M4-MC1 |
| §4 List Data Collection | M6 | M6-AT1–5 | M6-MC1–2 |
| §4 Detail Data Collection | M7 | M7-AT1–5 | M7-MC1–4 |
| §4 Save & resume | M5, M7 | M5-AT1, M5-AT3, M7-AT4 | M5-MC1–2, M8-MC3, U4 |
| §4 Safe-Speed & Recovery, login | M8, M2 | M8-AT1–4 | M8-MC1–2, U5 |
| §4 Data Check & Reconciliation | M9 | M9-AT1–5 | M9-MC1, U2 |
| §4 Excel Export | M10 | M10-AT1–3 | M10-MC1–3 |
| §4 Self-Check & Maintenance | M11, M2 | M11-AT1–5, M2-AT2 | M11-MC1–5, U6–U7 |
| §4 Activity Log | M12 | M12-AT1–2 | M12-MC1 |
| §5 Configuration file external | M1, M0-T06 | M0-AT4, M1-AT1, M1-AT5 | Code review |
| §6 Deliverables | M14 | — | M14-MC1–4 |
| §10 Testing incl. stop/restart | M5, M14 | §8.3 suite | U4 |
| §11 Acceptance 1–5 | all | §8.3 suite | U1–U8 |
| §14 Confidentiality | M1-T07, M14-T08 | M1-AT3, M11-AT5 | M1-MC5, M14-T08 record |

---

## 10. Execution risk register

These risks are about schedule and delivery. Product risks are in PROJECT_PLAN §7.6.

| # | Risk | Likelihood | Impact | Mitigation | Trigger → response |
|---|---|---|---|---|---|
| E1 | Portal access isn't ready in Week 1 (X5) | Med | High | Ask PWD now. Do M0 and the schema in the meantime. | No access by W1 Day 3 → shift all milestones one week, in writing |
| E2 | A flow is a JS SPA or uses unusual postbacks | Med | Med | The recon checklist identifies it early; the UI path still works | +3–5 days per flow, taken from contingency |
| E3 | Tender Info detail is heavier than assumed (X3) | Med | Med | Recon R3 in W2; the detail engine is shared | Re-estimate M7 at the end of W2 |
| E4 | Throttling or CAPTCHA under full-scale runs | Low–Med | High | Governor; small-scale testing; full runs only in W10 | Pause; escalate as a policy question with PWD. No bypass. |
| E5 | The portal changes mid-project | Low | Med | Fixtures + Guardian; re-recon the affected flow | Refresh fixtures; minor profile bump |
| E6 | PWD feedback is slow | Med | Med | Proposal §9: 5-working-day deemed acceptance | Log the dates; continue to the next phase |
| E7 | Scope creep (extra fields, attachments, new reports) | Med | Med | ToR §19 change control | Written quotation before any work |
| E8 | Natural keys are ambiguous, so dedupe is wrong | Med | High | Decide with you at M1-MC3; reconciliation catches it | Re-key and re-run the golden tests |
| E9 | MV3 service-worker lifetime quirks | Med | Med | Persist-before-ack; alarms; kill tests | M5-AT1 must be 50/50 before G2 |
| E10 | Single-person bandwidth (you) | Med | Med | Recon front-loaded; Claude carries the build | Use contingency weeks; don't compress testing |

---

## 11. Handover & warranty

**At M5 (Proposal §3 deliverables checklist)**

- [ ] Working extension, demonstrated on a PWD workstation against the live portal
- [ ] Source code with full Git history, in the PWD-nominated repository
- [ ] Site configuration file `profiles/eprocure.gov.bd.json` (versioned) + `schema.json`
- [ ] Test fixtures (sanitised) + mock server
- [ ] Sample output: at least one complete live workbook + its reconciliation summary
- [ ] `TEST-REPORT.md` with every ToR requirement marked, including the interruption and structural-change tests
- [ ] Installation / user guide
- [ ] Configuration reference (`SITE-PROFILE.md`)
- [ ] Maintenance guide (`MAINTENANCE.md`)
- [ ] Training delivered; attendance noted
- [ ] Confidentiality close-out note (raw captures wiped or handed over)
- [ ] Secret code handed to the PWD officer **in person or sealed**, never in the repo

**During the warranty (~8 Jan – ~7 Apr 2027)**

| Activity | Cadence |
|---|---|
| Monthly health scan (Dev → Run full health scan) with the PWD officer | Monthly: early Feb, early Mar, early Apr |
| Drift report → profile patch → fixture refresh → golden tests → `CHANGELOG-PROFILE.md` | On demand |
| Response targets: won't run = same day; defect = acknowledged in 1 working day, fixed in 3; query = 2 working days | Per Proposal §4.3 |
| Warranty-close note; final 10% invoice | ~Apr 2027 |

Anything beyond configuration-level repair, or any new flow or field, is chargeable under Proposal §4.2 and ToR §19 and needs a written quotation first.

---

## 12. Progress log

Append one line per working block. Demo and feedback dates matter contractually (Proposal §9).

| Date | Week | Tasks touched | Result | Notes |
|---|---|---|---|---|
| 2026-10-28 | 0 | Planning | Execution plan v1.0 written | Pending: X1, X2, X4, X5, X6 |
| 2026-11-04 | 1 | X1, X4–X7 | Pre-start items resolved; see §1 status table | Owner is a PWD employee with permission: no note to PWD. X2 open: the GitHub repo is public. |
| 2026-11-04 | 1 | M0-T02…T08 | M0 built. `npm run verify` green: lint, type-check, 34/34 unit tests, build. E2E smoke 1/1 passes. | Added README (two-PC setup and daily routine), CLAUDE.md, `.gitattributes` (LF everywhere), `.nvmrc`. Next: you tick M0-MC1–MC4, then R0. |
| 2026-11-04 | 1 | X2, M0-T01 | Repo made private. First commit `01fb551` made locally. The owner pushes it (Claude's push was blocked by permissions). | `npm run chrome` failed: PowerShell execution policy blocks `npm.ps1`. Fix added to the README: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or use `npm.cmd`. |
| 2026-11-04 | 1 | M0-T01, R0, M1-T02 | Both commits pushed; repo public by the owner's choice; Claude now commits and pushes. **R0 done:** CDP link to Chrome 156. **R1 started:** JSP site; post-login mobile/NID interstitial found; global nav mapped. | Notes in `docs/recon/00-portal-shell.md`. |
| 2026-11-04 | 1 | M1-T02 | R1: dashboard (Message Box) captured; Reports menu mapped; **Flow 1 = `/report/ProcTransReport.jsp`** | Two APP candidates; waiting for the owner to map each flow to a page. |
| 2026-11-04 | 1 | M1-T03 | **R2 Flow 1 mostly mapped:** 6 filters, dependency graph (FY→Quarter client-side; Office+Budget→Project and Programme→Project by XHR), Generate = plain form POST (fast path possible), aggregate 18-column table with no paging; Total row is the reconciliation check. **D11: Flows 2–5 run logged out, Flow 1 logged in.** Recorder now saves continuously. | Notes in `docs/recon/flow-1.md`. Needs a non-empty result, and the owner's answer on which filters to iterate. |
| 2026-11-04 | 1 | M1-T03, M3, M4 | **Flow 1 scope narrowed by the client:** pick a Financial Year, plus one PE Office or All (loop every office). Quarter is fixed to All Four; Programme, Project and Budget Type are not used. | Pending: verify that Budget Type unselected returns all budgets; one non-empty capture. |
| 2026-11-04 | 1 | M1-T03 | **R2 Flow 1 done.** Panel = Financial Year + PE Office only; other page filters never touched. Budget Type unselected returns 3 tables (Development, Revenue, Own Fund) + GRAND TOTAL; hand-reconciled. Cols 15–18 are filled by in-page JS, so the parser computes them. | Fixture commit waits for the sanitiser (M1-T07). Next: logout + login capture, then R3–R6 logged out. |
| 2026-11-04 | 1 | — | End of day on the home PC. Handover written in §13 "Resume here". | Continue on the office PC with R3 (Flow 2, logged out). |
| 2026-11-04 | 1 | — | Next-session plan (steps 0–9) written into §13; valid on either PC. | Target: R3–R6 done by ~Tue 10 Nov; M3 Wed–Thu; demo M1 Thu 12 Nov. |
| 2026-11-04 | 1 | Step 0, M0-T07 | **Second PC set up:** `npm ci` + `npm run verify` green (lint, type-check, 34/34, build). Added `start-dev-chrome.bat` (double-click: rebuild `dist/`, then launch the controlled Chrome) and a `-WithExtension` switch on `launch-chrome.ps1`, so one window serves both recon and extension testing. | `.gitattributes`: `*.bat`/`*.cmd` are CRLF. Next: re-walk Flow 1 with the owner (verification pass + the logged-in non-empty capture, step 7), then R3. |
| 2026-11-05 | 1 | Steps 1–2, M1-T02 | Link-up on the home PC, logged out. **P-0.1 captured:** the login form lives on the homepage (`#txtEmailId`, `#txtPassword`, `#btnLogin`). Flow 1 re-walk skipped; its raw captures are on this PC. | Next: R3 Flow 2. |
| 2026-11-05 | 1 | M1-T04 | **R3 Flow 2 started (logged out). Client: all filters kept.** 13 filters read; Department tree → Procuring Entity is the only cascade; list = POST `/TenderDetailsServlet` returning an HTML fragment; detail = POST `/resources/common/ViewTender.jsp` with the tender ID. | Notes in `docs/recon/flow-2.md`. Recorder missed the department calls; to check on the next Search. |
| 2026-11-05 | 1 | M1-T04, M0-T08 | Filtered search captured (PWD + Mymensingh division, 2 pages). **D12: "All" = blank, one sweep through pages; no looping of filter values in Flow 2.** Recorder fault found: capture stopped after first page load; `watch` now reports `LINK LOST`. | Cause still unknown. Next: last page, detail page, empty result. |
| 2026-11-05 | 1 | M1-T04, M7, M13 | **Notice page read:** ~45 fields + lots table, located by label text. **Owner adds:** Status dropdown default All; a **field palette** choosing which notice fields to collect, looping every notice page. Last page confirmed (19 tenders over 2 pages). | Scope addition for M7 and M13. Next: list after the detail closes, All-tab volume, empty result, multi-lot sample. |
| 2026-11-05 | 1 | M1-T04 | List stays on its page after the notice tab closes. **Volume measured: All tab, no filters = 63,889 pages (≈639,000 tenders)**, ~130× the contract scale. Tender ID `1` is a real 2011 tender with status "Contract Awarded". | Waiting for the owner's decision on a volume guard. Next: empty result, Service notice, multi-lot notice. |
| 2026-11-05 | 1 | M1-T04, M3 | **D13:** mandatory date window of at most 3 years (owner's idea). **D14:** one row per tender; no multi-lot tenders exist yet. | Next: measure a 3-year window; empty result; Service notice. |
| 2026-11-05 | 1 | M1-T04, M3 | **D13 extended: Department mandatory too.** PWD + 3-year window = 2,274 pages ≈ 22,700 tenders (≈19 h with notices). Empty result captured. REOI notice captured: labels and lots table differ by event type, so the palette maps one field from several labels. | End of day on the home PC. D13 details await confirmation. Resume: finish R3, then R4. |
| 2026-11-05 | 1 | — | Handover notes for the office PC added to `CLAUDE.md`: working style and recon traps. | Resume at §13 "Start next session here". |
| 2026-11-05 | 1 | M1-T04, M3, M13 | **D13 confirmed and revised by the owner:** span **5 years** (was 3), window on Publishing dates, each date box gets a **"current date" checkbox ticked by default** so an unset end means today. Department stays mandatory, ID/Reference searches exempt from the window. | Second PC up to date (`npm run verify` green). Next: Category tree (`loadCPVTree`) closes R3, then R4 Flow 3 APP Info. |
| 2026-11-05 | 1 | M1-T04 | **R3 Flow 2 done.** Category tree captured: popup `CPVTree.jsp`, 61 root categories in the initial HTML, children from `/GetCpvTree?id=…`, ticked nodes expanded by `/GetCpvTree?action=getChildData&cpvdesc=…`. The filter value is a `;`-separated list of category **names**, not codes: one root ("Construction work") = 27 names, 1,085 characters. Names can contain `;`, so the value must never be re-split. | The panel builds its own picker from the same endpoints. Next: R4 Flow 3 APP Info, logged out. |
| 2026-11-05 | 1 | M1-T04 | **R4 Flow 3 started.** `AdvAPPSearch.jsp` read from its own code in one snapshot: 11 filters including the project's first **numeric comparison** filter (operator + value/value2), two cascades (`/ComboServlet` for office; `/APPServlet getAppProjectAdv` for project, repeating the Flow 1 budget-vocabulary trap), `POST /SearchServlet action=Search` returning an HTML fragment with the same body for page 1 and page N, and a **directly buildable** detail URL `ViewPackageDetail.jsp?appId=&pkgId=`. | **No filter is mandatory** (`chkMinistry`'s checks are commented out), so unfiltered = 17,391 pages ≈ 174,000 rows: the guard must be ours, and this page has no date filter. Four result columns pack two fields into one cell. List is already package-level, so the natural key is (appId, pkgId). Notes in `docs/recon/flow-3.md`. |
| 2026-11-05 | 1 | M1-T04, M7, M13 | **R4 Flow 3 done.** Package detail read: ~35 fields in four sections, eight `dd-MMM-yyyy` dates, a Lot Details table. Both cascades confirmed on the wire (`/ComboServlet`, `/APPServlet`) plus `/SearchServlet`; **`totalPages` arrives inside the response fragment**. Measured PWD + FY 2024-2025 = **1,841 pages ≈ 18,400 packages** (≈1.5 h list, ≈15 h with details). Empty result captured. **Owner's scope: D15, D16, D17.** | Two cautions: the detail's `Procuring Entity` is a *person's* name (out of the palette by default, sanitiser must strip it), and on an empty result `totalPages` is left **stale**, so emptiness is detected by `#noRecordFound` only. Flow 2's recorder gap is closed: the recorder is sound, the earlier miss was a stale attachment. |
| 2026-11-05 | 1 | — | Owner moves to the home PC. Handover prompt and next-session plan written into §13. | Remaining: `size` experiment, R5 Flow 4, R6 Flow 5, the logged-in Flow 1 fixture, then step 8 build work. |
| 2026-11-05 | 1 | M3 | Back on the home PC at `628b676`. **Owner's idea for filters, proposed as D18:** scan live, apply each change to the real page, rescan all; a thin profile only names each filter. | Awaiting the owner's answer. Page-size test on Flow 3 in progress. |
| 2026-11-05 | 1 | M1-T04, M3, M6-T02 | **D18 accepted by the owner.** **Page size: `/SearchServlet` honours `size=50`** (50 rows, 412 pages for PWD FY 2025-2026). APP ID is not unique: 16 distinct in 50 rows. | Next: largest allowed size and a completeness check. Flow 2's servlet still untested. |
| 2026-11-05 | 1 | M1-T04, M6-T02, M8 | **Page size verified on `/SearchServlet`:** sizes 50 and 100 give the same 173,904 packages and identical leading rows. Size 100 is the default. Deep pages take ~2.3 s against ~0.2 s, which M8 must not read as throttling. Corrected: 17,391 pages is the preselected year, not "no filter". | Next: same test on Flow 2's `/TenderDetailsServlet`. |
| 2026-11-05 | 1 | M1-T04, M6, M9 | **`/TenderDetailsServlet` honours size 100:** totals match at both sizes (Service 639, Goods 192,186, Works 444,303; the owner's idea to test the big ones). **Finding: row order is unstable among equal timestamps**, so a sweep could lose rows. Safeguard: distinct IDs must equal the computed total. | Next: full sweep of Service at size 100 to test for loss. |
| 2026-11-05 | 1 | M1-T04, M6, M9 | **Proven: a list sweep loses rows.** Service, 639 tenders: size 10 lost 7, size 100 lost 1; the union of both is exactly 639. Cause: the sort has no tie-break on equal timestamps. Not uploads: the total held for 430 s. | Fix options in `flow-2.md`; settle in M6. Next: R5 Flow 4. |
| 2026-11-05 | 1 | M1-T04 | **`docs/INSIGHTS.md` created** at the owner's request: 40 findings and ideas across flows. **R5 Flow 4 started:** 16 filters, list POST `/AdvSearchNOAServlet`, 89,586 pages (≈896,000 contracts), detail buildable from the row; all from one snapshot. | Notes in `docs/recon/flow-4.md`. Next: owner's scope; see Search, size and detail on the wire. |
| 2026-11-05 | 1 | M1-T04 | **D19:** Flow 4 keeps all 16 filters; Department + 5-year Contract Sign Date window mandatory; palette starts empty. PWD + window = 7,119 pages ≈ 71,200 contracts. Contract detail read: ~25 fields + ownership table. | Next: size 100, window exclusions, empty result. |
| 2026-11-05 | 1 | M1-T04 | Flow 4: **size 100 verified**, 71,190 contracts at both sizes. Empty result captured. | Not measured: PWD with no window; the request went out with Department cleared. Retest pending. |
| 2026-11-05 | 1 | M1-T04 | **R5 Flow 4 done.** Sign-date window hides almost nothing: 13,335 pages with no window or a very wide one (PWD). Beneficial Ownership stays out of the palette. | Next: R6 Flow 5. Full-sweep test on Flows 3 and 4 during M6. |
| 2026-11-05 | 1 | M1-T04, M3 | **R6 Flow 5 started:** 13 filters, 15,931 pages (eTenders only). **D20:** Department + 5-year Contract Start Date window. **D21:** a contractor filter lifts both requirements on Flows 4 and 5. Search forces size to 10 on this page. | Notes in `docs/recon/flow-5.md`. Testing broad entries against D21. |
| 2026-11-05 | 1 | M1-T04, M3 | **D21 tested on Flow 5:** a name gives 1–39 pages; `Construction` 1,922; `a` 15,491 of 18,735. Proposed: the exemption holds only up to 5,000 rows. Owner: Tender Type dropdown default All; palette empty; Experience Certificate No is not a contractor filter. | Awaiting the owner on the limit. Next: PWD volume, window check, size 100, detail, empty. |
| 2026-11-05 | 1 | M1-T04 | **R6 Flow 5 done, so all five flows are mapped logged out.** Size 100 verified: 8,377 at both sizes. Window hides nothing visible. **D22:** the exemption holds up to 5,000 rows. | **New, owner's request: R7 audit of Flows 2–5 logged in**, for anything extra compared with logged out. |
| 2026-11-05 | 1 | R7, D11 | **R7 audit, Flow 2: same request, logged in returns 5,733 pages against 2,274 logged out**, including "Being processed" tenders. Public notice identical; filters same; Department locked. | D11 needs the owner's review. Notes in `docs/recon/r7-logged-in-audit.md`. |
| 2026-11-05 | 1 | R7 | A "Being processed" notice opens fully when logged in: same fields, but no status row and no Documents link. | To check logged out. Next: Flow 3 logged in. |
| 2026-11-05 | 1 | R7 | **Flow 3 logged in: nothing extra.** 1,841 pages both ways, Department not locked, same detail labels. | Next: Flow 4 logged in. |
| 2026-11-06 | 1 | R7, M0-T08 | **Claude's fault, fixed:** stopped recorders kept running through a login. No credentials captured; two account pages stored and wiped. New `recon stop`; private pages never recorded; email, mobile and NID redacted; 2 new tests. **Correction to R7:** the requests differ in `office` (`""` against `" "`) and "Being processed" appears both ways, so the cause of 5,733 against 2,274 is open. eContracts doesn't log out; session ended at midnight. | Next: test the space. Owner: repeat the search Sunday morning and night. |
| 2026-11-06 | 1 | R7 | **Space test: logged in with the space still gives 5,733, so the space is not the cause.** Test plan T1–T9 written in `r7-logged-in-audit.md`. | Next: T2, full sweep of one small office both ways. |
| 2026-11-06 | 1 | R7 | **Likely reason for the gap: logged-out Flow 2 hides LTM tenders.** Mymensingh: logged in OTM 473 + LTM 277 = 750; logged out exactly 473. On the sampled page, all 8 hidden are LTM and both shared are OTM; none of 961 logged-out rows is LTM. | §13 rewritten: confirm, finish the audit, owner decides, then stop recon and build. |
| 2026-11-06 | 1 | R7 | **LTM confirmed logged out:** Method = LTM gives no records, against 277 logged in for the same office. | Next: logged in, OTM should give 2,274; Flows 4 and 5 same search. |
| 2026-11-06 | 1 | R7 | **Audit answered.** Logged in OTM = 2,272 pages against 2,274 public, so the gap is LTM. Flow 4 7,119 and Flow 5 1,578 are the same both ways. **Only Flow 2 differs.** | Owner's LTM decision next, then build. |
| 2026-11-06 | 1 | R7, M10 | **D23:** Flow 2 runs in whichever login state the user is in; the panel warns before a logged-out run that LTM is off limits and to log in to add it. **Demo output** `docs/samples/PDMS_output_demo.xlsx`: all five flows and a run report, made-up data. | Awaiting the owner's review of the demo. Next: build. |
| 2026-11-06 | 1 | M7, M10, M13 | **Owner's output guidelines: D24 purpose, D25 detail data is the main purpose with a checkerboard before Start, D26 About + Data sheets with Filter columns.** Demo rebuilt: five files in `docs/samples/`, made-up data. | Departs from the ToR's single sheet; accepted by the owner (D28). Owner reviews tomorrow. Next: one pre-build check, then build. |
| 2026-11-06 | 1 | M8, M10, M13 | Owner reviewed the five demo workbooks: **"better now"**. **D27: time estimate before every flow; over 6 hours warns; over 24 hours unrealistic; ways to shorten; sprints of at most 6 hours.** Design in `docs/TIME_ESTIMATE.md`, 5 new tasks added. All documents brought up to date, including §0a. | End of day on the home PC. Next: §13 step 3a, then build. |
| 2026-11-06 | 1 | All | **D28: the owner holds ToR authority; Claude warns of every deviation.** ToR "single sheet" change accepted. | Standing rule, in `CLAUDE.md`. |
| 2026-11-06 | 1 | M7, M10 | **D29: LTM tenders are collected and exported** (logged in, own department only). | Next: §13 step 3a. |
| 2026-11-06 | 1 | M13 | **D30:** logged-out Flow 2 begins, before any filter, with a Proceed choice: no LTM here; logging in can give both LTM and OTM. | Timing confirmed by the owner. |
| 2026-11-06 | 1 | M0-T08, §13 3a | `snapshot` writes page text first; its screenshot is optional after 8 s, following one 2-minute hang; `stop` also ends a stuck snapshot. ID check: a Tenderer ID from a contract awarded this week gave no Flow 5 rows, which proves nothing, since a new contract may have no experience record yet. | Retrying the other way: from a Flow 5 row to its contract. |
| 2026-11-06 | 1 | §13 3a, M7 | **Flow 4 detail has two layouts:** older contracts lack Tenderer ID and have other fields. Completed Flow 5 work is on Flow 4 (tender 907857, same value). Completed Flow 5 detail: same 28 labels. | Still to answer: Tenderer ID = Company Unique ID, on a newer contract; ongoing work on Flow 4. |
| 2026-11-06 | 1 | §13 3a, M10 | **D31:** columns follow the latest layout; older-only fields are extra columns. A third contract layout found, so date doesn't predict it. Flow 5 logged out lists an LTM record. | Still to answer: Tenderer ID = Company Unique ID; ongoing work on Flow 4. |
| 2026-11-06 | 1 | §13 3a, M10 | **Pre-build check finished.** Tenderer ID = Company Unique ID. Ongoing and LTM contracts are on Flow 4. Flow 4 demo rebuilt under D31: latest layout + 10 `Older:` columns. | **Recon stops. Next: §13 step 4, build.** |
| 2026-11-06 | 1 | R8 | **R8 format study started, on the owner's request, run by Claude alone:** which factors change the detail-page layout on Flows 2-5. Read-only, logged out, about 3 s apart, at most 900 requests, stops itself on any block. | Plan in `docs/recon/r8-format-study.md`. Tool: `tools/recon/study.js`. |
| 2026-11-06 | 1 | R8 | Owner asked for a self-run test log, to compare logged in with logged out later. **`docs/recon/self-run-log.md` and `tools/recon/study-compare.js` added;** `study.js` now takes `--state` and refuses a mismatch. | Current run continues on the earlier code; its results move to `recon/raw/study/logged-out/` when done. |
| 2026-11-06 | 1 | R8 | Run 3 stopped on a 54 s Flow 5 response, as designed. Flows 2 and 4 complete. Flows 3 and 5 opened nothing, because of a quote bug in the tool; fixed. | Run 4 redoes them after a 15-minute rest. |
| 2026-11-06 | 1 | R8, M7, M13 | **R8 format study done, logged out:** 675 pages, 1,029 requests. Flow 2 Nature and notice kind; Flow 3 Nature and RFQ method; Flow 4 contract date; Flow 5 uniform, Work Status no effect. **Logged-out Flow 2 hides 9 of 16 methods, not just LTM;** Flows 4 and 5 show them. | Results in `docs/recon/r8-format-study.md`. Awaiting the owner: checkerboard by meaning; warning wording; logged-in repeat. |
| 2026-11-06 | 1 | R8, M13 | **D32:** checkerboard of 5–6 clusters per flow. **D33:** Flow 2 warning wording. **D34:** logged-in study, then a build plan, then build; M1 demo at risk. `study.js` now re-checks a logged-in session every 30 requests. | Owner logs in; Claude runs the study. |
| 2026-11-06 | 1 | R8, M2, M7 | Logged-in run refused at the start. **Opening a portal page directly in a new tab appears to have ended the owner's session.** Tool now uses the owner's own tab. | Owner logs in again and opens eTenders Advanced Search. |
| 2026-11-06 | 1 | R8, all | **R8 logged in done:** login changes which records you reach, not a page's fields; new RFQ and framework notice layouts; Budget Type filter does nothing on logged-in Flow 2. **`docs/BUILD_PLAN.md` written**, stages B1–B11, gates not dates. | Awaiting the owner's approval of the plan, then B1. |
| 2026-11-06 | 1 | R8 | **Owner asked for the logged-out PWD re-run after all,** at a gentler pace; running. **`docs/EGP_LIMITATIONS.md` started,** a list of portal faults to re-audit. | Build plan approval and the Flows 3–5 login question still open. |
| 2026-11-06 | 1 | R8 | **PWD like-for-like done:** Flows 3, 4, 5 identical both ways, on all 106 filter values and 358 same-record pairs. Flow 2's gap (5,536 pages) equals the hidden methods. Budget Type on logged-in Flow 2 confirmed broken. | **Recon complete.** Awaiting the owner: build plan approval, D35. |
| 2026-11-06 | 1 | R8, docs | **Owner approved `BUILD_PLAN.md` (D36) and either login state on Flows 3–5 (D35).** Owner asked for a visual summary of the recon before building: private artifact "e-GP Portal Atlas". Re-reading the data for it corrected one finding (Flow 4 shows 11 of 16 methods, Flow 5 shows 7, not all) and added insights 69–72. | **B1 waits for the owner's word after reading the atlas.** D33 wording flagged: TSTM, DC and CSO may be unused. |
| 2026-11-06 | 1 | B1: M1-T01, T05, T06 | **Stage B1 built:** `profiles/schema.json`, `profiles/eprocure.gov.bd.json` v1.0.0 (5 flows, 54 panel filters, 24 clusters, 173 detail fields, every label from 1,767 study pages accounted for), `src/shared/profile.js` (3-layer merge, own schema check, consistency check), `tools/recon/label-census.js`, 46 new tests. **D37** warning wording. **D38: Flow 4 has 15 filters; Category is commented out of the page (E22).** Selectors checked once against saved pages; full proof is M1-AT5 in B2. | **B1's gate waits for the owner:** cluster and column lists in the atlas, sheet 11. Three questions there. Then B2. |
| 2026-11-07 | 1 | B1, M1-MC3 | **D39: Tender ID is the unique ID** (owner). Checked on saved rows: no repeats on Flows 2, 4, 5. Flow 3 has none, and 24 of 284 Flow 5 rows have none: exceptions proposed. **D38 confirmed by the owner.** Query table: real title read, 4 public examples all empty. Atlas now carries a progress log (owner's request). | B1's gate still waits for 4 answers. Then B2. |
| 2026-11-07 | 1 | B1, M1-MC3 | **Owner settled B1's questions.** Flow 3 uses Package ID; manual experience shows Manual in the Tender ID column (D39). **D40: officials' details are collected**, reversing my exclusions. **E23: the Queries and Replies table is hidden on the page**; I had described it as visible content, from labels the study didn't check for hiding. | M1-MC3 done. B1 waits only for the owner's word to start B2. |
| 2026-11-07 | 1 | B2: M1-T07, T08, T10; M2-T01–T04 | **Stage B2 built.** Cleaner (default deny); 41 cleaned pages plus 2 JSON lookups, covering every layout reachable logged out; fake portal with faults (lost rows, block, 500, dropped connection, session end, latency); page-state classifier; fingerprints; visible-only reading (D41). **Tests caught a real leak before any commit:** account links kept their user ID. Fixed. Corrected: both trees answer in JSON. 27 public requests. | **Gaps:** RFQ and framework notices on Flow 2 need a login; Flow 1's empty report is derived, not captured; M2-T05 is in B8. **B2's gate waits for the owner:** spot-check two cleaned pages. |
| 2026-11-07 | 1 | B3: M3, M13-T01–T03 | **Stage B3 built, on the fake portal.** Side panel; flow detected from the page's address; filters read live from the page; changes written to the real page, then re-read; Department and Category pickers; login state; Flow 2 warning (D37); required rules with named reasons; a vanished filter is named. M1-MC5 passed by the owner. 258 unit and 10 browser tests. **D42: All as the first dropdown item, not a checkbox.** Start stays off: collection is B5. | **Not yet proven live:** page-script cascades. **B3's gate: the owner's live demo on all five pages,** then RFQ and framework captures while logged in. |
| 2026-11-07 | 1 | B3 | Owner loaded the extension in the controlled Chrome. **D43: the panel now belongs to the tab where the icon was clicked** (owner's request). | Owner confirms on the real browser, then the live demo. |
| 2026-11-07 | 1 | — | End of day on the home PC. All work pushed. | Resume at §13: B3's live demo, Step 2. |
| 2026-11-07 | 1 | B3, D43 | **Demo Step 2 passed on the real browser (owner):** the panel opens on its tab, disappears on a new tab, returns on going back, and lists the five report pages on the homepage. | Next: Step 3, live logged out. |
| 2026-11-07 | 1 | B3, M3-T02, M2, M13-T01–T03 | **Owner's Step 3 found two bugs of Claude's, both fixed.** (1) False "block or CAPTCHA" message: the check read the page's hidden scripts. (2) **Procuring Entity silently chose its last office on the real page, which would have filtered a run;** the test bed never checked the selected entry. **Panel rebuilt to the owner's standard (D44), remembers its state per tab (D45), marks its tab (D46).** Also fixed: list jumped to the top on +; panel now stays bound to its own tab. D47 and D48 recorded for the run stages. 263 unit and 13 browser tests pass. **Dates corrected: an earlier entry said 8 Nov; it was 7 Nov, so the Sunday check is tomorrow.** | Not yet tested in real Chrome: tab mark, and restore after a real tab switch. Owner repeats Step 3 on the new panel. |
| 2026-11-07 | 1 | B3, M3-T04 | **Owner's check on real Chrome, Flow 2 logged out, passed:** warning first with no red message, department kept after a tab switch, Procuring Entity on All with 224 items, tab icon shown and kept. **Owner then found that clicking or choosing moved the panel; fixed.** Opening a long list pushed the filters down and scrolled the whole panel, and a choice reopened the list. Long lists now float over the filters and scroll only themselves, and a redraw keeps the filter in use where it was. New browser test measures positions: it failed by 44 pixels before the fix and passes now. 263 unit and 13 browser tests pass; verify green. | Owner to confirm the fix in real Chrome, then Flows 3, 4, 5. |
| 2026-11-07 | 1 | B3, M3-T04 | **D42 decided by the owner:** "All" is an item in each filter's list, not a separate checkbox. The panel already works this way, so no code changed. | Owner's check of the steady panel is still awaited. |
| 2026-11-07 | 1 | B4–B7, B9 (M5, M6, M7, M9, M10, M13) | **Owner asked for the whole tool tonight, for a client demo on 8 Nov (D49, a deviation Claude warned about).** Built and tested on the fake portal: Start, size check, checkerboard, estimate, list collection with a second search for lost rows, detail pages, Flow 1 reports, save and resume, block and session stops, Excel in the agreed two-sheet format. Decisions D49–D52. All pass on the fake portal. | **Nothing here has run on the real portal yet.** Next: small live run with the owner. Excel not yet opened in Excel itself. Not built: see D49. |
| 2026-11-07 | 1 | M5 | **Correction:** the commit above went out with one browser test failing, because `verify` doesn't run the browser tests. The test found a real bug: reloading the e-GP page mid-run paused the run as if the tab had gone. Fixed: it asks again. | From here, browser tests run before each commit that touches a run. |
| 2026-11-07 | 1 | B5, B6, B9 live; M3, M10, M13; M15 | **First real run passed (owner):** Flow 2 logged out, 4 rows, no warnings, the file opened in Excel, one tender checked and matched. Owner's requests done: Start presses the page's Search (D53), files are real `.xls` (D54), groups open to single fields (D55). **M15 Lookup by ID designed, not built (D56).** All tests pass on the fake portal. | `.xls` not yet opened in Excel. Live next: the new build, Flows 3, 4, 5, then logged in. Owner to answer M15's questions. |
| 2026-11-07 | 1 | M13 | **Owner: Start collecting stayed unclickable after ticking fields.** Reproduced on the fake portal with a large search: ticking pushed the estimate past 24 hours, and D27's "I understand" tick locked the button with nothing saying why. Start now stays pressable and asks for the tick. A small search never had this. Also fixed: the word "false" printed in the estimate box. | **Owner's search size not yet confirmed, so this is the likely cause, not a proven one.** M15's questions wait for the owner, who will write them in detail. |
| 2026-11-07 | 1 | M15, D57–D60 | **Owner's next design recorded:** M15 redesigned with stages and fields, a Detailed report on Flow 3, new required filters, and a local store. **Nothing built or applied yet.** Found: no link from an APP package to its tender on saved pages, which blocks part of the design; a conflict between the new Department rule and the contractor search. Owner confirmed the last Flow 2 test was good. | Awaiting the owner's answers. Live checks of Flows 3, 4, 5 and logged in are still not done. |
| 2026-11-07 | 1 | M15, D58, D61–D63 | **Owner answered:** contractor filters count as first degree on Flows 4 and 5; one row per Tender ID, all in one sheet; presets and history wanted; no fixed ID limit. Owner gave six study types and a route from APP to tender. All recorded, none built. | Live checks of Flows 3, 4, 5 and logged in are next, then the demo. Not everything is finished; D49 lists what isn't built. |
| 2026-11-09 | 1 | M3, M6, D58, D64 | **Owner: Flow 3 passed live; asked for all five flows and the new required filters, with M15 as future work.** D58 applied: first and second degree per flow, contractor filters count on Flows 4 and 5. Checked offline against 6,900 real list rows saved on this PC (Flows 2–5): all read. Fixed two faults that check found: Flow 5 rows with no ID line put the title in Ref No. (40 rows); and a list on its "no selection" entry with value `0` counted as chosen (Flow 4 Procuring Entity). 340 unit and 29 browser tests pass. | **Flow 1's only saved real answer was cut short by the recorder at 200,000 characters, so Flow 1 is proven only on the test page.** Live checks of Flows 1, 4, 5 and logged-in Flow 2 still to do. |
| 2026-11-09 | 1 | M5, M8 | **Owner's first Flow 1 run showed "The portal didn't answer… attempt 1 of 3".** Likely cause, Claude's own: a logged-in run checked the session before its first request, by fetching the Flow 2 page, and that request failed. Flow 1 doesn't need it (each report shows a login wall), and insight 64 warns such page loads may end a session. Now skipped on Flow 1 and before any first request; retries name their cause. | **Cause not proven:** the owner's final message wasn't seen. Owner to rerun Flow 1 on 0.4.1. |
| 2026-11-09 | 1 | M3, M6, M10 (Flow 1), D65 | **Owner: Flow 1 ran well on 0.4.1** (the session-check fix). Built the owner's Flow 1 redesign (D65): office grab and project grab, years looped up to the current fiscal year with each year's quarter range, About plus three budget sheets with the report's own rows and Total rows, National, International or both. 348 unit and 30 browser tests pass on the fake portal. | Not yet run live: the project grab and the three-sheet file. |
| 2026-11-10 | 1 | Flow 1, D65 | **Owner: Flow 1 is not working at all on 0.5.0** (it ran on 0.4.1). Symptom not yet described. Owner asked for a summary of where the build stands first. | Next: find what breaks Flow 1 on 0.5.0, with the owner. |
| 2026-11-10 | 1 | M3, M6, M13, D66 | **Office picker built (owner's request):** PWD hierarchy from the owner's file, 185 of 224 e-GP offices matched (the two lists hold the same 224 IDs on every flow); several offices loop on all five flows; Office hierarchy screen to place new ones. 358 unit and 32 browser tests pass on the fake portal. | Not yet tried live. Flow 1's 0.5.0 fault still not described by the owner. |
| 2026-11-10 | 1 | M6, D66 | **Owner: several offices on Flow 2 "grabbing all offices".** The fake portal ignored the office filter, so the test couldn't see a fault: fixed, it now answers per office as the real one does (saved real requests confirm the portal filters by office). With that, the tool collects exactly the chosen offices' rows. **Cause on the owner's PC not found:** likely the e-GP page itself still showing the earlier all-office search, since Start can't press Search for several offices. The panel now lists each office with its rows before Start, and the office under way during the run. | Owner to repeat on 0.6.1 and read the office list in the panel. |
| 2026-11-10 | 1 | M13, D67 | **Office hierarchy editor rebuilt to the owner's design:** drag and drop, keyboard moves, Undo, Not set for new offices, hidden vanished offices, Excel export as template and import with row-by-row checks. Tested by driving it in the browser: real drags, keyboard, Undo, a vanished office, export read back, import of a typed sheet, the picker using the result. Screens checked at the panel's size and tightened. 368 unit and 33 browser tests pass on the fake portal. | Owner to try it on the real e-GP page. |
| 2026-11-10 | 1 | Flow 1 (M3, M6, M10, M13), D68 | **Owner: office hierarchy editor passed (drag, Excel, run). Flow 1 rebuilt to the owner's 8 combinations.** Claude ran small live requests itself in the controlled Chrome (owner's permission, read-only report page): found the cause of the failing project combinations (blank Total cells read as empty) and that office 0 gives a project's figures. Also found and fixed on the way: Flow 1 filters printing as text when none is required; Stop or Pause could be lost if pressed mid-save; the panel could show a stale "Collecting" when answers arrived out of order. All 8 combinations pass on the fake portal five times in a row; 369 unit and 33 browser tests pass. | Next: the 8 combinations live, small. |
| 2026-11-10 | 1 | Flow 1, D68 | **All 8 Flow 1 combinations ran live through the panel (Claude, in the controlled Chrome, owner logged in):** every combination sent what it should (office 0 only for projects with all offices; projects only when chosen), finished or stopped as designed, and the downloaded file read back right. Self-run log runs 13–14. Noted: projects with all offices (office 0) found figures in 6 of 34 year-reports, against 2 under the two offices chosen, so a project's history can sit under other offices too. | Owner to try Flow 1 on v0.8.1. Live checks of Flows 4 and 5 still to do. |
| 2026-11-10 | 1 | — | **End of day, home PC; handover to the office PC.** A fresh clone of GitHub installed, passed 369 unit and 33 browser tests and built v0.8.1. Live Flow 1 script moved into the repo (`tools/recon/live-flow1.js`, `live-reload.js`). Resume-here and README say what doesn't travel (hierarchy edits: carry by Excel). | Owner starts at the office: pull, `npm ci`, build, reload the extension. |
| 2026-11-11 | 1 | Flow 1, D69 | **Owner reported: (a) the Development/Revenue/Own Fund choice not applying; (b) wants the three search columns on every sheet.** (b) done. (a) **not reproduced:** on v0.8.1 and v0.8.2 the choice reaches the run and the file in three tried ways (only Own Fund; no Development; only Development). The run screen now states what the file will hold, so the owner can see whether the choice was taken. | Owner to say the version shown in the panel and which sheets the file had. |
| 2026-11-11 | 1 | M13, D70 | **Owner: the swapped tab icon changed e-GP's natural look.** Now the tab goes into a blue "eGP Extractor" tab group while the panel is open; the website is untouched, and pages marked by the old version get their own icon back. Checked in Chromium: the built extension groups, labels and ungroups a tab. 370 unit and 33 browser tests pass. | Owner to check in real Chrome on v0.8.3. |
| 2026-11-11 | 1 | M13, M10, D71, D72 | **Table choice fault found and proven, then fixed:** a rebuild without reloading the extension leaves an old background under a new panel, which ignored the choice (reproduced exactly with v0.7.0). The panel now detects it and blocks Start (D71). Grand total row removed (D72). 370 unit and 34 browser tests pass; owner: "works fine now, test ok". | — |
| 2026-11-11 | 1 | M13, M10, D73 | **Renamed to Procurement Data Management System (PDMS);** tab group and panel say PDMS; Excel files are `PDMS_<date>_<hh-mm-ss>.xls`. 370 unit and 34 browser tests pass. | Owner reloads the extension: it now appears as PDMS in chrome://extensions. |
| 2026-11-11 | 1 | D70–D73 | **Owner tested v0.9.0: all ok** (name, tab group, file names, tables, no grand total). | Next: live checks of Flows 4 and 5, then logged-in Flow 2. |
| 2026-11-11 | 1 | B5, B6 live; Flows 4, 5 | **Flows 4 and 5 passed live (Claude, debug Chrome, logged out, through the panel):** Flow 4, PWD office 1552, sign dates Jul 2023–Jun 2024: 166 rows, matching the page's 17 pages; every detail page read; no empty column; Complete. Flow 5, same office and window: 1 row, as the page showed; Complete. Self-run log run 15; script `tools/recon/live-flows45.js`. Found: a cached old background after a Chrome restart (insight 91), caught by D71. | Next: logged-in Flow 2, small run, with the owner logging in. |
| 2026-11-11 | 1 | B5, B6 live; Flow 2 logged in | **Logged-in Flow 2 passed live:** 126 rows (116 LTM, 10 RFQU, none reachable logged out), every detail page read, Complete; **the session held through the run** (checked with the portal before and after). Self-run log run 16. **Every flow has now run live.** | Next: one longer run (about an hour), then the owner's stage checks (close Chrome, cut network, log out mid-run). |
| 2026-11-11 | 1 | B6 long run; D27 estimate | **One-hour live run passed:** Flow 4, logged out, PWD, all offices, sign dates Sep–Oct 2025: 1,191 rows, every detail page read, 0 retries, 0 interruptions, no block, Complete, 72 min (3.6 s per request). Self-run log run 17. **The time estimate was too high** (said 1.5 to 2 hours): a detail page was costed at 0.5 s, measured 0.1–0.25 s over runs 15–17. Profile 1.5.1 sets 0.2 s; the panel now says "About 1 hour to 2 hours". Also fixed "1 hours" to "1 hour". Unit test pins the estimate to this run. | Next: the owner's stage checks (close Chrome, cut network, log out mid-run). |
| 2026-11-11 | 1 | M8-MC2, D73; M8-T, M10 | **Owner cut the network mid-run (Flow 4, v0.9.0):** paused after 45 s with the right message, nothing lost, file data ok; but **it waited for Resume**, and **the file was named by a random ID**, not `PDMS_<date>_<time>.xls`. **Both found with evidence, both fixed in v0.9.1.** (1) Name: three extensions on the owner's Chrome (IDM Integration Module, Seedr, Video DownloadHelper) hook Chrome's naming of downloads; Chrome then drops the name passed to `chrome.downloads.download` when such an extension was installed after PDMS. Reproduced with a stand-in hook in both install orders; the debug Chrome, without them, always gave the right name. Now saved through a link that carries the name: right in both orders. (2) Resume: it hung on the browser's `online` signal, which reaches the background only while it's awake and only if Windows saw the network go; the minute check never looked at network pauses, and re-made its alarm at every background start, which can put it off for ever. Now each minute's check asks the portal once (no cookies) and carries on when it answers; the alarm is made once. New browser tests: file name with a download manager installed before and after PDMS; automatic resume with no click (fails on the old code, passes now). 372 unit, 37 browser tests pass. | Owner: reload PDMS (v0.9.1), repeat the network check; check the file name. Then close Chrome mid-run, log out mid-run. |
| 2026-11-11 | 1 | M8-MC2, D73 | **Owner repeated the network check on v0.9.1:** the file is named `PDMS_2026-11-11_04-12-17.xls` (name fixed); read back: 101 rows, 101 distinct IDs, all detail pages read, Complete, 10 min, file says 0.9.1 / rules 1.5.1. Owner to confirm it resumed without a click. | Next (office PC): stage checks M8-MC3/M5-MC2 (close Chrome mid-run) and M8-MC1 (log out mid-run). |
| 2026-11-12 | 1 | M0, two PCs | **Owner: getting the office PC working took too long, and the client left.** Checked: GitHub and the home PC match; a fresh clone installs and builds in 14 s here, so the repo is complete; the cost was the PC steps. **Added `setup.cmd`** (double-click): checks Git and Node, pulls (never over unsaved work), installs only when the lockfile changed, builds, prints the version, opens `chrome://extensions`, and stops with a plain reason on any failure. Tested on a fresh clone, twice. README, CLAUDE.md and §13 now say one double-click. Also noted: Claude's memory stays on its own PC; everything needed is in the repo. | Owner: on the office PC, `git clone` once if needed, then double-click `setup.cmd`. |
| 2026-11-12 | 1 | B7 M13-T10; B8 M8-T01 | **Sprints and slowing down built (v0.10.0, profile 1.6.0), D74.** Sprints: a run pauses after 6 hours of collecting (profile `sprintHours`), says "Sprint 1 is done", notifies; Resume starts sprint 2; the plan sheet says how many sprints to expect; one file at the end. Slowing down: per kind of request (list, detail, report), the median of the last 5 answers is compared with the run's first 5; at twice as slow the gap between requests grows to match, up to 4 times; back to normal at 1.5 times; the run screen says why. Never faster than the set pace. Tests: 4 engine tests (sprints to one complete result; none when unset; slower and back; the note's numbers), sprint count from the estimate; browser tests: sprints through the panel to a complete 30-row file, the slow-down note appears and goes. 376 unit, 39 browser tests pass. | Owner, when convenient: nothing to check yet live; the stage checks (close Chrome, log out mid-run) still wait. Next build: M11 pre-run check, M12 log screen. |
| 2026-11-12 | 1 | B10 M11-T01, M11-AT1; tests | **A changed page now blocks Start** (v0.10.0): the panel already showed a red banner when the filter page's title or landmarks differed, but Start still worked; now it is disabled and the reason names what is missing (e.g. `missing #viewType`). Browser test removes a landmark from the fake page, sees Start blocked and named, and recovered after a reload. Also checked: several downloads in a row with no fresh click all arrive, with their names. Two browser tests were tight on time under a full run (a 5 s wait for a download; a 27–32 s test under a 30 s limit): measured, then given room; no code change behind either. 376 unit, 40 browser tests pass. | Next build: M12 log screen; rest of M11 (Dev mode, repair layer). |
| 2026-11-12 | 1 | M8-MC1, M8-MC2, M8-MC3, M5-MC2 | **Owner checked v0.10.0, all passed.** Network cut mid-run: three checks 15 s apart, paused with the network message; 1 to 2 min after the network returned it resumed by itself; the file is the same as an uninterrupted run. Chrome closed mid-run: resumed later, data ok. Logged out mid-run: same. | Owner asked: next? Flows 4 and 5 have run through PDMS only logged out (runs 15, 17); logged in only in the recon study (runs 7 to 9). Next live check: a small logged-in Flow 4 and Flow 5 run, through the owner's own tab (insight 64). |
| 2026-11-12 | 1 | E24, D75 | **Owner reported My Account's menu opening under Content with the PDMS panel open.** Proven the portal's own fault, not PDMS: reproduced from a saved logged-in page with no extension; 1,366 px wide the list sits under My Account, 580 px wide it moves under Content. The portal sets up its menu script without saying it is a top bar, so a list that won't fit is moved too far left. PDMS adds nothing to portal pages. Workaround: page zoom 90% or a narrower panel. **Owner on D35's open question:** if the portal allows choosing the department logged in, PDMS offers it too (D75); the panel already reads this from each page. | Recommend not changing the portal's menu from PDMS (owner to decide). Next: logged-in Flow 4 run in the debug Chrome. |
| 2026-11-12 | 1 | D35, D75; self-run 18 | **Flow 4 ran logged in through PDMS** (v0.10.0), on the owner's own Contract Information tab: PWD, office 1552, sign dates 01/07/2023–30/06/2024, every detail field. **166 rows, the same as the logged-out run 15**; 166 distinct Tender IDs; 166 detail pages read; 41 columns, none empty; Complete; 10 min. Logged in before and after. The department tree icon is visible and clickable logged in, so Flow 4 lets a logged-in user choose the department (D75); the panel offers it. | Flow 5 logged in next, with a wider window than run 15's 1 row. |
| 2026-11-12 | 1 | B9 M12-T01–T03, M12-AT1, M12-AT2 | **Activity log built (v0.11.0).** The engine writes one line per event, not per page: start (rows, pages, login state), list done, each office searched, the second search for hidden rows, a page that disappeared, a detail page refused or unreadable, a field the tool doesn't know, each retry, each pause with its reason, who resumed (the user, or the run itself after the network), slowing down and back to normal, sprints, and the finish with its totals and collecting time. Kept to 2,000 lines (first 20 and the latest). The run screen has an **Activity** section, folded by default, newest first, warnings in amber, that stays open across redraws; **Save log** gives `PDMS_log_<date>_<time>.txt`, **Save as JSON** the same as JSON. Retry text fixed: no doubled full stop, "1 second". 383 unit tests, 41 browser tests. | M12-T04 (audit of overrides) waits for M11's override layer; M12-T05 (retention) next. |
| 2026-11-12 | 1 | D35; self-run 19–22 | **Flow 5 ran logged in through PDMS** on the owner's own eExperience tab, all complete and logged in before and after: office 1552 over 5 years, 1 row (its only record); all PWD offices, January 2025, 13 rows; **all PWD offices, January–August 2025, 72 rows = plan, 72 detail pages read, 38 columns none empty, 4 min.** Five earlier attempts failed in the test script before any search (finished run on the panel, a restored open tree, Playwright's instant fill appending a date); no PDMS fault found, script fixed. **Every flow has now run through PDMS logged in.** | Owner to decide: M12-T05 retention rule; whether PDMS should correct the portal's menu (E24). |
| 2026-11-12 | 1 | B9 M12-T05; D76, D77 | **Owner decided:** finished runs are cleared after 30 days (D76); PDMS leaves the portal's menu alone, and the owner no longer sees the fault (D77). **Built (v0.12.0):** finished and stopped runs more than 30 days past their finish are deleted with their rows, at each start of the background and each minute's check; running and paused runs never. The run screen says "If left, it is cleared 30 days after it finished." Unit tests for the rule; a browser test puts four runs in the store and confirms only the two old finished ones go. 386 unit tests. | Next: M11 drift report (T02–T04), then the secret-code Dev panel (needs the owner's code, Q7) and the override layer with its audit (M11-T07, M12-T04). |
| 2026-11-12 | 1 | D79; handover | **Owner: Dev mode offers the drift report only (D79), departing from D3; M11-T08 dropped.** **Shareable zip for the client:** new `npm run package` builds, leaves out source maps, adds `HOW TO INSTALL.txt` (install, use, update, notes) and writes `release/PDMS_v<version>.zip` (git-ignored). `release/PDMS_v0.12.0.zip`, 278 KB, checked: unzipped into a clean folder and loaded into a fresh browser, it starts as PDMS 0.12.0 and the panel shows v0.12.0. Change detection (M11-T02–T04) not started in code yet. | Next session: M11-T02–T04. |
| 2026-11-23 | — | Health check; §13 | **Back after 11 days, home PC.** `npm run verify` green: 386 unit tests. §13 "Resume here" rewritten: its old lines said nothing was built. **Owner's order:** health check, then the new Flow 1 work (one sheet per budget and row type, e.g. `Dev_OTM(Goods)`; no grand total row), then planning the future builds (D78), then M11 and the rest. Atlas still "not found" from this PC's claude.ai account. | Owner to settle the Flow 1 details (D80). |
| 2026-11-23 | — | Flow 1 export (M10), D80 | **Flow 1 file by row type built (v0.13.0, profile 1.7.0).** Owner's choices: only the new sheets; budget Total rows on one `Totals` sheet; prefixes `Dev_`, `Rev_`, `Own_` (in the profile, next to each table). A sheet exists only for a row type that appears; names Excel would refuse are cleaned, cut to 31 characters and kept unique. The About sheet counts each sheet's rows. Checked on the saved real report: `Dev_OTM(Goods)`, `Dev_OTM(Works)`, `Rev_LTM(Works)`, `Rev_OTM(Works)`, `Rev_RFQU(Works)`, `Totals`. 387 unit tests, 42 browser tests pass. | Not yet run live. Owner: reload PDMS (0.13.0), run a small Flow 1 grab, open the file. |
| 2026-11-23 | — | Flow 1 export (M10), D80 | **Owner tested v0.13.0 live: "seems ok".** Asked for the totals split by budget: **v0.13.1** replaces the single `Totals` sheet with `Dev_Total`, `Rev_Total`, `Own_Total`, each right after its budget's row-type sheets (one Total row per report). 387 unit tests; both Flow 1 browser tests pass. | Owner checks again on 0.13.1. Next: plan the future builds (D78). |
| 2026-11-23 | — | D80, release | **Owner checked v0.13.1: "seems ok".** Release made: `npm run package` → `release/PDMS_v0.13.1.zip` (278 KB, git-ignored, home PC). | Next: plan the future builds with the owner (D78), starting from M15's open gap. |
| 2026-12-04 | — | D81, D82; M15-T01 | **Owner: "I am the ToR" (D81)**; ToR-deviation warnings stop. **Owner answered M15's four live questions (D82):** ID-only searches work; an LTM notice doesn't open logged out; Flow 5 by Tender ID is moderately slow; logged in, Flows 4 and 5 search outside the department. **M15 planned in detail** (§7 M15): Mode A (Tender IDs) first, Mode B (APP IDs) after a route study, then a Trace each tender tick on Flow 2–5 runs for D59 and the D61 study types. Found in the code: one e-GP tab can already search every flow; the notice's hidden id equals the Tender ID. | Owner: give 3 Tender IDs (awarded with experience, LTM, not yet awarded) for M15-T02, and 2–3 APP IDs for M15-T03. |
| 2026-12-04 | — | M15-T02, M15-T03; D83 | **M15 live study, logged in, through PDMS's own agent on the owner's tab** (`tools/recon/live-lookup.js`, self-runs 23–26, 144 requests, no block, logged in throughout). **Mode A works end to end:** 6 of 6 tenders found by Tender ID alone, any status; notices read with 0 unknown labels; App ID and Package link to the APP package in 6 of 6 once every page of a 154-package APP is read; contracts and experience found where they exist. **Mode B route: the owner's (D61) found 3 of 3**, one same-title row each; Package No. routes and the quick search found 0–1 of 3. Insights 96–102. | Build L1 Mode A (M15-T04 to T10). |
| 2026-12-05 | — | M15-T04 to T10, AT1–AT6; D84 | **Lookup by Tender ID built (v0.14.0, profile 1.8.0).** "Lookup by ID" opens from any e-GP page in the panel's tab: paste IDs (commas, spaces, lines or an Excel column; repeats and non-IDs listed), tick stages APP, Tender, Contract, Experience, open a stage to its groups (the search's result row, then the detail page's clusters) and fields; login state asked of the portal, with a warning logged out; estimate and batch size over 6 hours. The run saves after every request; Pause, Resume, sprints, slow-down and the Activity log work as on other runs, one log line per ID. File: About, then Data with one row per ID in pasted order, a coloured column group per stage starting with its result, and a "how many" count for Contract and Experience. Fake portal gained linked tenders. 406 unit tests (19 new), 44 browser tests (2 new) pass. Not yet run live. | Owner: M15-MC1, 5 real Tender IDs at different stages. Then L2 Mode B (APP IDs). |
| 2026-12-05 | — | M15-MC1 (first try), D85 | **Owner tested v0.14.0 on 12 live tenders: "no result".** Read from the run the extension saved: logged out, 9 IDs traced before the owner stopped it; Tender and APP found for all 9, Contract and Experience none; but no field was ticked, so the file had only the result words. Also: the slow-down read 0.05 s becoming 0.1 s as slow and waited up to 3.4 times as long (8 min for 9 IDs). **Rebuilt as the owner described (D85), v0.14.1, profile 1.9.0:** stage by stage, Tender (mandatory, All tab, whole search row) for every ID, then APP, Contract, Experience; Contract and Experience not checked for Live (Amendment/Corrigendum included), Being processed, Cancelled, Re-Tendered; Experience not checked where Contract found none; a ticked stage takes all its fields; the run screen shows the stage under way; slow only above 1 s a page; the estimate no longer says "About under 2 minutes to 2 minutes". From the owner's saved data, the new file has 82 columns, 66 filled for every tender. 416 unit tests (10 new), 44 browser tests pass. | Owner: M15-MC1 again on v0.14.1, logged in, with a few awarded tenders among them. |
| 2026-12-05 | — | M15-T12 (study) | **Owner asked for a real APP-to-tender link (project > APP IDs > Tender IDs).** Swept every capture (insight 106): Project to APP is direct (the APP search's Project filter); tender to APP is exact (the notice); APP to tender has no field or link in anything captured. Leads not yet opened: four logged-in reports (Annual Procurement Plan for officers, Procurement Statistics, PROMIS, DLI1). | Owner: one look at the officer Annual Procurement Plan report, logged in, with the recorder on. |
| 2026-12-05 | — | M15-T12 (study) | **All four logged-in reports opened with the owner** (Annual Procurement Plan for officers, DLI1, PROMIS, Procurement Statistics): none has a Tender ID per package (insights 107–111). Conclusion: no visible page links a package to its tender; the notice's App ID and Package No. are the exact link, read from the tender's side. Mode B will find candidates by office and date window and confirm each on its notice. | Owner: agree the Mode B method (insight 111), then L2. |
| 2026-12-05 | — | M15-T12 (design), D86 | **Mode B search method measured (insight 112):** every exact package fact (office, nature, method, type, budget, framework) as an eTender filter; method cut the office searches from 43, 117, 27 to 1, 4, 3, keeping the right tender. Title and dates rank, the notice proves. **D86:** logged out, LTM and RFQ packages are left out with a warning and a "Left out" line in the file. | Owner: finish the v0.14.1 Lookup test; then L2 Mode B. |
| 2026-12-05 | — | M15-MC1 | **Owner checked v0.14.1: "works fine".** Read from the run the extension saved (everyday Chrome): logged out, 9 Tender IDs (3 live, 6 Contract Awarded), stage by stage; Tender 9 found, APP 9 found, Contract 6 found and 3 "Not checked: Live", Experience 3 found, 3 none, 3 not checked; 44 requests in 2.7 min (3.7 s each, no false slow-down); 0 failed. Only the notices were opened: the stages came ticked from the last run's remembered choice, which had no detail field. | Next: L2 Mode B (M15-T11 to T14). |
| 2026-12-05 | — | M15-T11 to T14, D86 | **Lookup by APP ID built (v0.15.0, profile 1.10.0).** The Lookup sheet has a Tender IDs / APP IDs switch (remembered). APP mode reads each APP's package list (every page), then for each package: its package page, then an eTender search with every fact as a filter (PWD department and office, nature, method, type, budget, published 120 days before to 240 after the planned date); none found: any date, then without the method. Candidates ranked by title, then date; a tender counts only when its notice names the same App ID and Package No. A search or notice is asked once and shared by packages. The wider searches open only resembling titles, so a package not yet tendered costs little. Then Contract and Experience by the tender found, with D85's skips. Logged out: LTM, RFQ, RFQU, RFQL packages left out, with a warning and "Left out: LTM, needs login" in the file (D86). File: one row per package, APP ID first, "Tender: how found"; an APP with no packages has one row. Estimate per 10 packages. 433 unit tests (17 new), 45 browser tests (1 new) pass. Not yet run live. | Owner: M15-MC2, 3 real APP IDs, one large, logged in; check the package count and tenders found. Also confirm RFQ hidden logged out (D86 note). |
| 2026-12-06 | — | M15-T16 | **Project > APP > Tender in one run (v0.16.0).** Owner asked for the whole chain. On the APP page, set Financial Year, Budget Type and Project (or any filters), press Start: the Before you start sheet has **Trace each package to its tender**. It opens the trace sheet (stages as Lookup by APP ID, the search's filters shown, the package count and time known before Start); every package of that search goes through the APP page, the tender search proved on the notice, then Contract and Experience. Several offices are searched one at a time. One file: one row per package, each with its own APP ID; About says the search. 434 unit tests (1 new), 46 browser tests (1 new) pass. Not yet run live. | Owner: M15-MC2 from a real project: APP page, logged in, one project, Trace each package; check packages and tenders found. |
| 2026-12-06 | — | M15-MC2 (first try) | **Owner tested Lookup by APP ID on APP 229360 (20 packages): slow, no sign of progress.** Read from the saved run (insight 113): a BPDB APP, not PWD, so no department or office filter; each search was country-wide (97–1,900 pages), and each attempt read 30 pages before opening a notice: 13.9 min, 175 requests, 2 of 20 packages (1 found, 1 missed). The log was silent 6 minutes at a time. The run started logged out; it records no logout during the run. It paused when Chrome closed (02:07), all saved. | Fix: department and office IDs for any organisation from the portal's own lists; stop reading pages once a same-title tender appears; progress within a package. |
| 2026-12-06 | — | M15-T12 (rework), D87 | **The package search rebuilt to the owner's rules (v0.17.0, profile 1.11.0).** Organisation is a must for any organisation: its ID is found by walking e-GP's own department list by the package page's Ministry, Division and Organization names (PWD known as 21); not found: the package says "Left out: organisation not found in e-GP's list". Office for any organisation from e-GP's office list for that department (PWD from the shipped list first); not matched: searched by organisation only, with one warning per office. Method always a filter. Dates: four windows after the planned day (the day, days 1–7, 8–30, 31–60), none before, none without dates. Framework wired from the package page, off while E1 stands. Reading stops once a same-title tender is on the page. Each list is asked once per run. Run screen: a Now line (package, search n of 4, page, notice); the log has a line per package. 438 unit tests (4 new), 46 browser tests pass. Not yet run live. | Owner: M15-MC2 again, APP 229360 (BPDB) logged in; check the Now line moves and packages are found. |
| 2026-12-06 | — | M15-T16, M15-T12 (check) | **Owner asked to check both APP flows after D87.** Browser tests now prove the whole chain on the fake portal: Project > APP > Tender (an APP page search of 3 packages: one found through the chain and proved on the notice, with its contract; the LTM one left out logged out; one not tendered) and Lookup by APP ID; in both, every eTender search carried the organisation, the method (never All) and a date window. Screenshots checked: the Now line moves mid-run. 438 unit, 46 browser tests pass. Live check still the owner's (M15-MC2). | Owner: M15-MC2 on v0.17.0. |
| 2026-12-06 | — | M15-MC2 (second try) | **Owner ran Lookup by APP ID on v0.17.0, APP 229360: quick.** Read from the saved run (insight 114): finished, 20 of 20 packages in 5.1 min, 68 requests; organisation and office filled in every search; tender found 8, none 11, left out 1 (RFQ, logged out); contracts 5 found, 3 not checked (Being processed). All 8 found in the 31–60-day window. Logged out again. | Owner: test Project > APP > Tender; decide a fifth window (61 days to today). |
| 2026-12-06 | — | M15-T12, D88 | **One date range, planned day to today (v0.18.0, profile 1.12.0).** Owner chose B: one eTender search per set of facts from the planned advertisement day to today, sorted by title then date, proved on the notice. D87's four windows kept in the profile (`attemptsStored.windowsD87`, a test proves they still work) and as git tag `v0.17.0`. | Owner: run APP 229360 again; compare the three runs. |
| 2026-12-06 | — | fix (service worker) | **Owner saw "Errors" on the PDMS card in chrome://extensions:** "[sw] setPanelBehavior failed Error: No SW" and "[sw] setOptions failed Error: No SW". Chrome refuses side-panel settings while the worker is still being registered, straight after a reload or update. The two settings are now tried again each second (up to 5 tries) and also on install; only a last failure is reported, as a warning. v0.18.1. Verify green. | Old error entries stay on the card until the owner clears them (bin icon). setup.cmd also fixed today: step times shown, window closes by itself (947da0d). |
| 2026-12-06 | — | M15-MC2 (third try), D88 | **Owner reran APP 229360 on v0.18.1 (logged out); three runs compared (insight 116).** 3.4 min, 53 requests; found 11, none 8, left out 1, against run 2's 8 found in 5.1 min. The 3 new are the tenders published 3 Dec, three months after the plan. Every tender in the office's lists since the planned day is now matched to a package, so the 8 left are not yet published. Owner confirmed: the "No SW" errors did not come back after clearing and reloading 0.18.1. | Next: the Project > APP > Tender flow, live (M15-MC2 part 2). |
| 2026-12-06 | — | M15-T17, D89 | **Lookup by Project, its own flow (v0.19.0, profile 1.13.0).** Owner: the user picks the project and presses Start; the tool finds its APPs whatever the office or year. Lookup by ID has a third tab, **Project**: Organisation (e-GP's department tree), First financial year (the years read from e-GP's APP search page), Project (that year's project list, every organisation's, typed to narrow). Start searches the APP page once per year, from the first to the latest e-GP offers (now 2027-2028), by organisation, year and project only; for each later year the project's number is found in that year's list by its name (owner's answer b), and a year without it is skipped and logged. Budget type and office left at all (owner's answer a). Every APP found goes on as in Lookup by APP ID. One file: one row per package; About lists each year and what it gave. The APP page's "Trace each package to its tender" stays, renamed APP search > Tender. 439 unit tests (1 new), 48 browser tests (1 new) pass; screenshots checked. | Owner: M15-MC2 on v0.19.0: Lookup by ID, Project tab, a real PWD project. |
| 2026-12-06 | — | M15-T17 (fix) | **Owner couldn't find a project in the Project tab's list (the 151-Bed Upazila Health Complexes project, APP in 2026-27).** Cause: the list was the first year's only, and a project starting later isn't in an earlier year's list (insight 117). Fixed in v0.19.1: the list joins every year's list from the first chosen to the latest (one request a year, progress shown), by name; each year's number goes into its search, so the run asks no list again except for years without the project. Fake portal has a later-starting project; browser test checks it's offered. | Owner: try again on v0.19.1. |
| 2026-12-06 | — | M15-T18, D90 | **Project by the name typed (v0.20.0, profile 1.14.0).** The owner's 151-Bed project isn't even in e-GP's own project dropdown. The APP search shows each package's Project Name (148 of 268 captured rows have one), so the Project tab now has "Not in the list? Search by the name you type": each year is read by organisation and year (no project), every page, and a package is kept when its Project Name contains the text (case, spacing and punctuation aside). The owner's idea added: optional Budget Type and Procurement Nature, read from the APP page with its years in one request, cut PWD's year from about 185 pages of 100 to a few. Run screen shows the page under way; About gives each year's packages kept of read. Limit 400 pages a year, warned if reached. 440 unit (1 new), 49 browser tests (1 new) pass. | Owner: try the 151-Bed project by name, with Development and Works. Next: the owner's idea of a dropdown of the project names read from the narrowed table. |
| 2026-12-06 | — | M15-T18 (names) | **The owner's idea: pick the project from the names the narrowed table shows (v0.21.0).** With organisation, first year, Budget Type and Procurement Nature set, "Find the projects in these packages" reads those APP search pages in every year (at the run's pace, refused while a run goes; stops and says so on a block or any page that isn't the list) and offers each Project Name with its package count and years. Picking one fills the name; typing still works. 440 unit, 49 browser tests pass (the name test now also picks from the found names); screenshots checked. | Owner: on v0.21.0, Project tab, Not in the list?, PWD, 2026-2027, Development, Works, Find the projects; pick the 151-Bed project; Start. |
| 2026-12-06 | — | M15-T18, D91 | **The Project tab in the owner's order (v0.21.1, profile 1.14.0).** Organisation, First financial year, Procurement Nature, Budget Type, Project. Nature and Budget Type moved out of the name search into fields of their own, and now narrow every year's search, a project picked from e-GP's list included. Project: e-GP's dropdown; "Not in e-GP's list? See the projects in these packages, or type key words" opens the found-names list (button, then dropdown) and below it the key words box. 440 unit, 49 browser tests pass; screenshots checked. | Owner: try it on v0.21.1. |
| 2026-12-06 | — | M15-T19, D92 | **Tender search from a week before the planned day (v0.22.0, profile 1.15.0).** The owner's 151-Bed run found 5 of the project's 12 tenders (31 packages). The 7 missed weren't in any of the 16 searches; their IDs sit among tenders published 26–29 Nov, before the packages' planned days (29 Nov–7 Dec): insight 118. The owner set the range: a week before the planned day to today. Today is now Bangladesh's day (was UTC: a 05:29 run on 6 Dec searched only to 5 Dec). A package planned in the coming week is searched too. 441 unit tests pass. | Owner: rerun the 151-Bed project on v0.22.0, same inputs; compare with the 12 IDs. |
| 2026-12-06 | — | M15-T19, D89–D92 | **Owner's rerun of the 151-Bed project on v0.22.0 "now matches my expectations".** Project > APP > Tender accepted. Released as `PDMS_v0.22.0.zip`. Claude didn't read the run's saved data this time; the check is the owner's. | Next: M15-T15, the Trace each tender tick on Flow 2, 4 and 5. |
| 2026-12-07 | — | M15-T15, D93 | **Trace each tender (v0.23.0, profile 1.16.0).** The owner chose no size cap and all of a tender's contracts (D93). On Tender Info, Contract Info and Experience Info, the Before you start sheet offers Trace each tender: the search is read whole, read again at another size if the portal's sorting hid rows, and each Tender ID it shows goes through the stages ticked, one row per tender in the order listed. Tender Info's rows stand in for the Tender stage (no second search). Rows with no Tender ID are counted, not traced. Profile `lookup.traceFrom`; checks at load. 451 unit tests (10 new), 2 new browser tests (Tender Info; Contract Info by contractor, a tender with two lots traced once); all 50 browser tests pass; screenshots and the file checked. | Owner: M15-MC4 live, a Contract Info search by one contractor, traced. |
| 2026-12-07 | — | M15-MC4 | **Trace each tender checked live** (owner: "you conduct the study"). The owner's run, a Contract Info search by one contractor, logged in: 30 tenders, 156 requests, 10 min. Read from a copy of the saved run and the file: every stage found; the stages agree (office, method, nature 30 of 30; package by Package No. 30 of 30). e-GP itself, logged out: the same 30 tenders in the same order, and no experience record for the firm, so Experience none 30 is right. Claude's logged-out traces through the panel: Experience Info, 1 record (experience and contract found; the tender hidden logged out, as designed); Tender Info, PWD one day, 11 tenders, 81 requests, 4.9 min (no tender searched twice; a Re-Tendered one not checked). Found: E25, e-GP's Contract Info list cell breaks when the reference holds commas (title cut, date missing), and a firm-name search can hold two firms (insight 121). No code change. | Self-run log 31–34; insights 119–121; E25 |
| 2026-12-07 | — | release, D94 | **Released `PDMS_v0.23.0.zip` for the owner's client** (v0.23.0, rules 1.16.0; 16 files, no source maps, install guide inside). D94 recorded: Tenderer ID ticked by default on a Contract Info trace, to build next session (M15-T20). Day's end: verify green, pushed. | Next: M15-T20, then the M11 change report. |
| 2026-12-09 | — | M15-T20, D94 | **Tenderer ID ticked by default on a Contract Info trace (v0.23.1, profile 1.17.0).** The site rules give each traced page its own default ticks (`lookup.traceFrom.*.ticks`, checked at load: a stage and one of its detail fields), with a reason shown under the stage. Contract Info: the Contract stage comes ticked with Tenderer ID; it can be unticked. Tender and Experience Info traces unchanged. 451 unit tests (2 new checks); all 50 browser tests pass (the Contract Info trace now also checks the tick, its reason, and a Tenderer ID per contract in the file); the sheet's screenshot checked. | Owner: one Contract Info trace by a firm; the file's Contract: Tenderer ID column. |
| 2026-12-10 | — | D95, E26 | **Owner's project run paused** ("the website changed"): e-GP's eTender search now answers 0 bytes whenever Budget Type is set (self-run log 35). **Fixed in v0.23.2:** Budget Type switched off in the package-to-tender search only (site rules `off`, profile 1.17.1). 451 unit tests (one updated), all 50 browser tests pass; the first package's search checked on e-GP without it: a normal answer. A paused run keeps its old settings, so the owner starts the project again. | Owner: New search, the same project, Start. |

**Milestone record**

| Milestone | Demo date | Witness | Feedback received | Accepted | Invoice |
|---|---|---|---|---|---|
| M1 | | | | | — |
| M2 | | | | | — |
| M3 | | | | | 40% |
| M4 | | | | | — |
| M5 | | | | | 50% |
| Warranty close | | | | | 10% |

---

## 13. Immediate next steps (this week)

### ▶ Resume here (updated 2026-12-10)

**Where we are.** Build **v0.23.0** (D93, M15-T15: Trace each tender on Tender, Contract and Experience Info) (D92: tender search from a week before the planned day to today, in Bangladesh time) (D91: the Project tab in the owner's order) (D90: a project found by the name typed, or picked from the names its packages show; D89: Lookup by Project, its own flow; D88: one range, planned day to today): Lookup by Tender ID (M15 Mode A, checked by the owner), Lookup by APP ID (Mode B, insight 112, D86) Lookup by APP ID checked live (three runs compared, insight 116), and Project > APP > Tender (D89, the Project tab; the APP page's trace button is now APP search > Tender) not yet run live. Project > APP > Tender checked by the owner on v0.22.0 (the 151-Bed project matched; released as `PDMS_v0.22.0.zip`). M15-MC4 done 2026-12-07: Claude checked the owner's trace against e-GP and ran two small traces logged out (insights 119–121, E25). Released as `PDMS_v0.23.0.zip` (2026-12-07). v0.23.1 (2026-12-09, D94, M15-T20): Tenderer ID comes ticked on a Contract Info trace. v0.23.2 (2026-12-10, D95): Budget Type left out of the package-to-tender search, as e-GP now blanks the search on it (E26). Next: the owner reruns the project; the owner's check of v0.23.1 (one Contract Info trace by a firm); then the M11 change report (M11-T02–T04). Every flow has run live through PDMS, logged out and logged in; a one-hour run (1,191 detail pages) finished clean; the owner's recovery checks passed (network cut, Chrome closed, logged out mid-run). Built: side panel, live filters, office picker and hierarchy editor, size check and estimate, checkerboard, list and detail collection, Flow 1's 8 combinations, save and resume, sprints and slowing down, activity log, 30-day clean-up, Excel files, and `npm run package` (a zip with an install guide for the client).

**Next, in the owner's order (2026-11-23):**
1. **Health check** after 11 days away: `npm run verify`, `npm run e2e`, then one small live search through PDMS on the owner's own tab.
2. **New work: Flow 1 sheets by row type (D80).** [x] Built in v0.13.0; owner's live check "seems ok". [x] v0.13.1: one Total sheet per budget (`Dev_Total`, `Rev_Total`, `Own_Total`). [x] Owner checked 0.13.1; released as `PDMS_v0.13.1.zip`.
3. **Plan the future builds with the owner (D78):** [x] M15 Lookup by ID planned in detail (§7 M15, D82), owner's choice to work on next. [x] M15-T02, T03 live study done (D83). [x] L1 Mode A built, v0.14.0 (2026-12-05). [x] Owner's first test: rebuilt stage by stage as D85, v0.14.1. [x] M15-MC1 passed on v0.14.1. [x] L2 Mode B built, v0.15.0 (M15-T11 to T14). [x] Project > APP > Tender, v0.16.0 (M15-T16). [x] D87 package search rebuilt, v0.17.0. [x] D88, v0.18.x; APP 229360 checked over three runs. [x] D89 Lookup by Project, v0.19.0. [x] Project tab checked by the owner on v0.22.0. [x] M15-T15 Trace each tender, v0.23.0, checked live (M15-MC4, 2026-12-07); released as `PDMS_v0.23.0.zip`. [x] M15-T20 (D94), v0.23.1: Tenderer ID ticked by default on a Contract Info trace. **Next: the owner's check of v0.23.1, then item 4.** Presets and history come after M15.
4. **M11-T02–T04 change report.** Agreed in principle with the owner: report each selector as found or missing. The profile has one selector per item and no backups, so "degraded" doesn't arise yet. Copy the page fingerprints from `tests/fixtures/manifest.json` into `profiles/`, so the installed PDMS has a "before" to compare with. A changed fingerprint means "look closer"; a missing selector means stop.
5. **M11-T09, T05, T06 hidden Dev screen.** The owner runs the hash tool and gives only the hash (Q7).
6. **M11-T07** repairs with one-click undo, and their audit log (M12-T04).
7. **B11** full runs, guides, handover.

**Owner checks still open:** M0-MC1, MC2 (load `dist/`, the panel says Ready), MC4 (`git status` clean); M15-MC2 (3 APP IDs, one of them large: check the packages and tenders found); M15-MC3 (one LTM tender looked up logged out and logged in, compared); the secret code's hash (Q7) for the Dev screen. **Owner's hands:** share `release/PDMS_v0.23.0.zip` with the client.

**Atlas:** on 2026-11-23 the artifact tool on the home PC answered "not found" for the atlas URL: it is signed in to a different claude.ai account from the one that owns the atlas. Progress since about 11 Nov is in §12 only.

**Starting on either PC:** double-click `setup.cmd` (pulls, installs if needed, builds, opens `chrome://extensions`), then reload the PDMS card; it must show the version in `package.json`. **Doesn't travel between PCs:** office hierarchy edits (carry them with Office hierarchy → Export Excel, then Import Excel), finished runs, the panel's remembered choices, and the git-ignored `recon/raw/` and `project_scope/*.xlsx` (home PC only; needed only to rebuild fixtures or the shipped office tree).

**Live scripts:** `tools/recon/live-flow1.js`, `live-flows45.js`, `live-flow2-in.js`, `live-long.js`. Log each run in `docs/recon/self-run-log.md`.

**Optional checks, never blocking:** whether the midnight logout is a reset or chance; session idle timeout and logout page (R1); the hidden cell in the Flow 2 lots table.

**Recorder note:** run `tabs` before `watch`; check the request count straight after the clicks; `snapshot` is the reliable fallback; `npm run recon -- stop` before any login.

### Checklist

1. [x] Pre-start items (X1, X2, X4–X7), M0, recon R0–R8: done.
2. [x] Stages B1–B9 built and checked live on every flow.
3. [ ] **Owner:** the secret code's hash (Q7), for the Dev screen.
4. [ ] **Owner:** M0-MC1, MC2, MC4.

---

## Appendix A — Glossary

| Term | Meaning |
|---|---|
| Flow | One of the five report pages |
| Sprint / Run | One full execution of a flow with one filter configuration; produces one `.xlsx` |
| Combination | One concrete set of filter values inside a sprint |
| Site Profile | The versioned JSON holding every URL, selector, column mapping and page rule |
| Fixture | A sanitised saved HTML snapshot of a page state, used for offline tests and the drift baseline |
| Mock server | Local server that replays fixtures to imitate eGP |
| Sentinel | Classifier that labels every page outcome |
| Recovery ladder | Escalating responses L0–L4 to repeated failures |
| Preflight | Pre-run check that every needed element exists |
| Drift report | Machine-readable evidence of what changed on the portal |
| Override layer | Repairs applied from Dev mode on top of the shipped profile; one-click rollback |
| Natural key | Columns that uniquely identify a record, used for `row_hash` dedupe |
| CDP | Chrome DevTools Protocol, used only during recon, with you driving |
