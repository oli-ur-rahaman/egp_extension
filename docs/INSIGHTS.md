# Insights and ideas

What we've learned about e-GP that should shape the build, in one place. Each entry links to its evidence. Add to it as soon as something is learned; the flow notes in `docs/recon/` hold the detail, and decisions are in `PROJECT_PLAN.md` §8.

**Status marks:** ✅ measured on the live portal · 📖 read from the page's code, not yet seen on the wire · 💡 idea, not yet proven.

## Getting complete data

| # | Insight | Status | What the build must do |
|---|---|---|---|
| 1 | **A list sweep silently loses rows.** The portal sorts by timestamp with no tie-break, so tied rows land differently per request. Service, 639 tenders: size 10 lost 7, size 100 lost 1, and both together gave exactly 639 | ✅ Flow 2 | Never trust a single sweep. Assume every paged list does this until tested. [flow-2](recon/flow-2.md) |
| 2 | **The exact total is computable:** (pages − 1) × size + rows on the last page. It holds across page sizes (Works 444,303 at sizes 10 and 100) | ✅ Flows 2, 3 | This is the completeness check: distinct IDs must equal it, or the run reports how many are missing. Never a silent shortfall |
| 3 | Repeating a sweep at a different size and combining the results recovers lost rows | ✅ Flow 2, one case | Fallback for any flow. Costs a full list sweep each time |
| 4 | Date windows that each fit on one page have no page boundary, so can't lose rows this way | 💡 | Test when building M6. Flow 2 has a mandatory date window already. Flow 3 has no date filter |
| 5 | **New uploads shift rows during a run** (owner). Live grew from 358 to 359 pages in one session. A sweep lasting hours will see this. Uploads push rows down, which causes repeats, not losses | ✅ | Dedupe by the natural key; don't assume a fixed page count. Read `totalPages` from each response |
| 6 | Tender IDs are unique in e-GP (owner). **APP ID is not:** 50 rows held 16 APP IDs, since one APP has many packages | ✅ | Natural key per flow: Tender ID on Flow 2; package ID on Flow 3 |
| 7 | e-GP has no multi-lot tenders or packages yet (owner) | owner | One row each. If more than one lot ever appears, flag it; never drop it (D14, D16) |

## What the output is for (owner, D24)

| # | Insight | Status | What the build must do |
|---|---|---|---|
| 49 | Two main uses: tenders by a department's PEs, and one contractor's whole journey in e-GP | decided | PE and contractor must be clean, consistent columns in every flow |
| 50 | The contractor journey depends on one ID across flows. Flow 5 calls it Company Unique ID; Flow 4's detail calls it Tenderer ID, **only on newer contracts**: older ones have no such field. **They are the same number** (one exact match, 2026-11-06). Tender ID also links the same contract across Flows 4 and 5: same company, Contract No and value on one sample | ✅ | Join on Company Unique ID where present; for contracts with no Tenderer ID, go through Tender ID into Flow 5 |
| 56 | LTM work is public elsewhere: a logged-out LTM record on Flow 5, and the same tender's contract on Flow 4, though Flow 2 hides LTM tenders. Confirmed widely by R8 | ✅ | Don't generalise "LTM is hidden" beyond Flow 2 |
| 55 | **A detail page can have several layouts** at the same URL (three seen): Flow 4 older contracts have Contract No, tender counts and supplier location; newer ones have Tenderer ID and Beneficial Ownership | ✅ | One palette field maps from several labels; a missing label is empty, never a failure. Fail-loud must not fire on a known layout |
| 51 | Detail data is the point of the tool (D25), and it's slow: PWD Flow 4 ≈ 59 h for every detail page at 3 s each | ✅ estimate | Show the estimate beside the checkerboard. Resume must be solid for runs lasting days |

## What changes a detail page's format (R8, `recon/r8-format-study.md`)

| # | Insight | Status | What the build must do |
|---|---|---|---|
| 57 | Flow 2: Nature, and for Services the notice kind (REOI, RFP, RFA), PPS for Physical Services; Status removes a little; amendments add a block | ✅ 223 pages | One tick per meaning; the profile maps label variants |
| 58 | Flow 3: Nature, and Method for the RFQ family. Not year, budget or type | ✅ 69 pages, Services thin | Same |
| 59 | Flow 4: contract date, with a mixed period Oct–Dec 2025. Not method | ✅ 280 pages | Read labels; never assume by date |
| 60 | Flow 5: uniform, 28 labels. **Work Status doesn't change it.** Only a late-2025 ownership table | ✅ 103 pages | Simplest parser |
| 61 | **Logged-out Flow 2 lists only 7 of 16 methods;** RFQ, LTM, TSTM, DC, SSS, CSO, DPM, RFQU, RFQL return nothing | ✅ | The D30 warning should cover more than LTM |
| 62 | **Flows 4 and 5 list most of those methods logged out:** LTM 19,677 pages on Flow 4 (size 20). Flow 4 shows 11 of 16 methods, Flow 5 shows 7. **TSTM, DC and CSO have no records on Flows 2, 4 or 5,** so they may be unused rather than hidden. An empty search reports 1 page on Flows 4 and 5, so never read 1 as one page of records | ✅ corrected | For a contractor's journey, Flows 4 and 5 are fuller than Flow 2 |
| 63 | Flow 2's Framework Agreement filter returns nothing for Yes or No; on Flow 4 it works | ✅ | Warn in the panel, or hide it there |

| 65 | **Login changes which records you reach, not a page's fields.** PWD, same record both ways: 407 of 409 had identical labels; the 2 others gained an Action column. **Flows 3, 4, 5: same page counts on all 106 filter values.** Flow 2's gap equals the hidden methods | ✅ | One parser for both states. Flows 3–5 work in either state |
| 66 | More layouts, seen logged in: RFQ notices; framework notices with a PE offices table; Flow 5 JVCA records | ✅ | Add to the profile and test bed |
| 67 | On logged-in Flow 2, the Budget Type filter appears to do nothing: all values give the unfiltered 8,913 pages | ✅ | Warn in the panel when logged in |
| 68 | A notice can refuse with "not exists or un-authorized" | ✅ once | A recorded per-row outcome, never a stop |
| 69 | **The public share of PWD's tenders is falling:** 51% of 2023's list is public, 25% of 2025's, 21% of 2026's. Cause not measured; more LTM use is likely | ✅ share · 💡 cause | The logged-out warning matters more each year. Check against Flow 1 when real data flows |
| 70 | **Flow 3 across all years is about 1.26 million packages,** the largest list once the preselected year is removed | ✅ | Financial Year stays mandatory (D15) |
| 71 | **Flow 5 is thin for recent contracts:** eTenders, start year 2023 817 pages, 2024 153, 2026 7 (size 20) | ✅ | For recent work, the contractor journey leans on Flow 4 |
| 72 | **Page counts depend on the size they were taken at.** R8 used 20, the flow notes 10 | ✅ | Always record the size beside a page count |
| 73 | **A control can exist only inside an HTML comment.** Flow 4 Category looked real from reading the page's source. The check that found it: test each selector against the saved page | ✅ | Prove selectors on saved pages (M1-AT5), not by reading source |
| 74 | **"PE Name" means different things.** On Flows 2 and 4, Procuring Entity Name is the office (on Flow 2 it matches the list's office 3 of 3 times, and no sample shows a personal title). On Flow 3, Procuring Entity, and on Flow 5, PE Name, hold a person's name | ✅ small sample | Fields on 2 and 4; left out on 3 and 5 |
| 75 | Flows 4 and 5 keep a header row inside the results table body | ✅ | Find rows by their key, never by position |
| 76 | **Tender ID didn't repeat in saved rows:** Flow 2 1,789, Flow 4 211, Flow 5 260. **Flow 3 has no Tender ID, and 24 of 284 Flow 5 rows have none:** their cell starts with `-` or has no ID | ✅ small samples | Tender ID as the key (D39), with those exceptions. Test on full sweeps in B5 |
| 77 | **The Queries and Replies table is hidden on the page (E23):** it sits inside `display: none`, found from the owner's copy of tender 1235555. Users never see it. **The study's labels included table headers without checking whether they were hidden,** so a label on the census isn't proof that it's visible. All 4 opened said "No Record Found." | ✅ | Parser skips hidden cells, table headers too. Stays out |
| 78 | **The inviting official's block sits at the end of the notice,** under "Procuring Entity Details": Name, Designation, Address (Address, City, Thana, District, Country), Contact details (Phone No, Fax No). On 474 of 573 samples with the Tender/Proposal wording | ✅ | Collected (D40). Address and contact values are small inner tables |
| 79 | The Action column on file tables is the **download button** (owner's copy) | ✅ | Nothing to collect |
| 80 | **The department and category trees answer in JSON.** Earlier notes described how the page draws them, not the data | ✅ | The panel reads the JSON. Read the wire, not the drawn page |
| 81 | The search dropdown (`#cmbSearchTab`) is absent from the logged-in Flow 2 page, so it can't be a landmark | ✅ | Removed from page identity |
| 83 | **Flow 5's Tender Type has no change handler,** so changing it fires no search; the page reads it only at its own Search. Flow 5's Search and tabs are what load the slow query | ✅ code | Safe to apply on load |
| 95 | **The portal's top menu misplaces dropdowns in a narrow window (E24),** and the PDMS side panel makes the window narrow. The cause is the portal's own menu set-up, proven by reproducing it with no extension. PDMS injects nothing into portal pages except on report pages it reads, and even there adds no styles or elements | ✅ reproduced | Before blaming the extension for a page glitch, reproduce it without the extension at the same window width |
| 94 | **An MV3 background can't rely on the `online` signal or on re-making its alarms.** It is stopped after 30 s idle and restarted (here every ~30 s while the panel holds a connection); a restart misses a network change that happened while it was down, and `chrome.alarms.create` with an existing name restarts the countdown. Owner's network test, 2026-11-11: the run waited for Resume | ✅ fixed | Check a paused-for-network run each minute by asking the portal; make an alarm only if it's missing |
| 93 | **A download manager on the user's Chrome can rename the tool's files.** Extensions that hook `chrome.downloads.onDeterminingFilename` (IDM Integration Module, Seedr, Video DownloadHelper on the owner's Chrome) make Chrome drop the name given to `chrome.downloads.download` when they were installed after the tool; the file is saved as its blob link's random ID. Owner's test, 2026-11-11; reproduced with a stand-in hook | ✅ fixed | Save through a link that carries the name (`src/panel/save-file.js`); a browser test runs with a stand-in hook in both install orders |
| 92 | **The portal takes an hour of the tool's pace without complaint, and a detail page costs about 0.1–0.25 s beyond the pause.** Live 2026-11-11, logged out: 1,204 requests in 72 min (Flow 4, 1,191 detail pages), no retry, no slow answer, no block. Runs 15 and 16 measured 3.6 and 3.75 s per request. The estimate had costed a detail page at 0.5 s and said 1.5 to 2 hours; now 0.2 s (profile 1.5.1). Self-run log run 17 | ✅ live | Estimate from measured pace; check it against each long run |
| 91 | **After a Chrome restart, an unpacked extension can run a cached old background script while showing the new manifest version.** Seen live 2026-11-11: version 0.9.0 shown, reply without the build stamp added in 0.8.4. Only the reload arrow cleared it | ✅ live | Trust the build stamp, never the version number (D71) |
| 90 | **Flow 1's live report leaves its Total and percentage cells blank;** the page's script fills them. A saved page has them filled, which hid this. Office lists of projects come from `/APPReportServlet` (`funName=getProject`); a project shows only under its own office, and office `0` with a project gives that project's figures, identical to its own office's | ✅ live, 2026-11-10 | Judge a report by its rows; use office 0 for projects with all offices |
| 89 | **Some Flow 5 list rows carry only the link, with no ID and reference line and no date** (40 of 1,036 saved rows), and some lists start on a "no selection" entry whose value is `0`. Both were found by running the parsers over saved real answers, which the cleaned test pages didn't show | ✅ | Run new parsing against saved real answers, not only the test pages |
| 88 | **The first live run worked as designed:** Flow 2, logged out, one Procuring Entity, 4 rows. Detail pages read by requests from the user's page, with no tab opening. The file opened in Excel, and one tender checked by the owner matched the portal. Small sample, logged out only | ✅ small |
| 85 | **Every real page's scripts mention "captcha",** in the login box's code (6 times on Flow 2's page). 39 saved real pages show none of the block words in visible text. So a block check must read only visible text. Our test pages have no scripts, which hid this. Still open: a real notice could show "forbidden" in its text; test this before long runs | ✅ |
| 86 | **Moving options one at a time into a Chrome dropdown leaves the last one selected,** so a refilled list silently chose its last office and filtered the real page. Replace the whole list at once, then select "no selection" | ✅ |
| 87 | **Chrome destroys a tab-specific side panel when the user moves to another tab,** so anything the panel alone holds must be saved | ✅ |
| 84 | The portal's own popups refill Procuring Entity by a page function. The panel's own picker can't call that, so it asks `/ComboServlet` and fills the list itself, as the page does | ✅ code | Other cascades (Financial Year to Project, Nature to Method) run from the page's own change handlers |
| 82 | Every notice ends with two standing sentences styled as labels | ✅ | Listed as not fields, so they aren't reported as unknown |

## Time and sprints (owner, D27)

| # | Insight | Status | What the build must do |
|---|---|---|---|
| 52 | The number of ticked fields doesn't change the time: one detail page holds them all. The choice is detail pages or none | 📖 | Say so on the checkerboard. See `TIME_ESTIMATE.md` |
| 53 | One request gives the real size of a search, so the estimate rests on facts | ✅ | Count first, then estimate |
| 54 | Long runs split naturally by date window into sprints of at most 6 hours | 💡 | Test in M6 that windows don't overlap or leave gaps |

## Speed and load

| # | Insight | Status | What the build must do |
|---|---|---|---|
| 8 | **The servlets honour a larger `size`** though the page offers no control. Size 100 means 10× fewer list requests, with matching totals | ✅ Flows 2, 3, 4 | Default list size 100. Larger not tried: the gain shrinks and a failed page costs more |
| 9 | **Detail pages don't get faster.** Each row is its own request, so the palette is the expensive part | ✅ | Palette starts empty (D15). With no detail field ticked, skip detail pages entirely |
| 10 | Response time varies by query, not just load. Flow 3: page 1 ≈ 0.2 s, last page ≈ 2.3 s. Flow 2: status All ≈ 1–1.7 s, Live ≈ 30–70 ms | ✅ | M8's "site is slowing down" check needs a baseline per query, or normal slowness reads as throttling |
| 11 | Size of unfiltered data: Flow 2 ≈ 637,000 tenders; Flow 3 173,904 packages in one year; Flow 4 ≈ 896,000 contracts | ✅ | Far beyond the contract's "few thousand". Every flow needs a mandatory-filter guard and a time estimate before Start |
| 12 | The size is known before Start: `totalPages` arrives with page 1 | ✅ | Panel shows the estimate from one request |

## Filters

| # | Insight | Status | What the build must do |
|---|---|---|---|
| 13 | **Live filters (owner's idea, D18).** Scan filters on load, apply each change to the real page, rescan all. No stored option lists | decided | The Site Profile names each filter (label, type, rule), never its items |
| 14 | A scan alone can't see tree popups, operator-plus-value filters, mandatory rules, hidden filters, or a filter that vanished | ✅ | That's why the thin profile exists. A vanished filter must stop the run (ToR fail-loud) |
| 15 | Both tree popups are avoidable: their data comes from an endpoint. Flow 2's list view can read Department without the popup | 📖 | Panel shows its own picker |
| 16 | A filter's guard differs per flow: Flow 1 year + office; Flow 2 Department + publishing window ≤ 5 years (D13); Flow 3 Department + year (D15); Flow 4 Department + sign-date window ≤ 5 years (D19); Flow 5 Department + start-date window ≤ 5 years (D20). A contractor filter lifts the requirement on Flows 4 and 5 (D21, owner's idea) | decided | Mandatory rules live in the profile, per flow |
| 17 | The panel may need a different filter set than the page: Flow 1 shows two of six; Flow 2 turns Status tabs into a dropdown, default All | decided | Panel definition is per flow, not a copy of the page |
| 18 | "All" can be a blank value, with no looping, except where the page has no such option (Flow 1 PE Office) | ✅ | D12 |
| 19 | Dropdown placeholders aren't uniform: blank, `0`, a space, or text | ✅ | Per-filter "no selection" value in the profile; never assume |
| 20 | The same concept has different vocabulary: Budget Development is sent as `1`, as `Development`, or as `Aid or Grant`, depending on the page and call | ✅ | Don't share value mappings between flows |
| 21 | Date formats differ by filter and flow: `dd/mm/yyyy` on filters; `dd-MMM-yyyy` in results; Flow 4 converts two of its dates to `yyyy-mm-dd` before sending and sends two as typed | ✅ 📖 | Format per field in the profile. The parser never guesses |
| 22 | Some portal code is broken or misleading: a Quarter option with a typo; validation commented out on Flow 3 | ✅ | Believe the wire, not the code alone |

## Reading pages

| # | Insight | Status | What the build must do |
|---|---|---|---|
| 23 | **Lists return HTML fragments** from a plain form POST, so no clicking is needed | ✅ | Fast path by default, UI path as fallback |
| 24 | **Empty isn't "no rows", and page counts lie.** Empty = `#noRecordFound`. Flow 3 leaves `totalPages` stale on empty. Flow 1 empty = a Total row of zeros | ✅ | Detect empty by its marker, per flow |
| 25 | A title can contain its own table (110 `<tr>` for 100 tenders) | ✅ | Count by ID or `cntTenBrief`, never by `<tr>`; select direct rows only |
| 26 | One cell often holds several fields, split by `<br>`. Organisation levels vary in number by department | ✅ | Splitting is part of each parser, per column |
| 27 | **Detail labels change with notice type.** REOI says "EOI Closing", tenders say "Tender/Proposal Closing", and the lots table differs | ✅ | One palette field maps from several labels. Sample PQ, RFP and PPS |
| 28 | Lots table: 6 headers but 7 cells per row on a Flow 2 notice | ✅ | Map by header, not position; inspect the hidden cell |
| 29 | The same label can mean different things: Flow 3's detail "Procuring Entity" holds a person's name; the list column holds the office | ✅ | Out of the palette by default (D17); the sanitiser strips it |
| 30 | Values aren't always final in raw HTML: Flow 1's percentages are computed by inline script | ✅ | On the fast path, compute them from the documented formula |
| 31 | Units differ: Flow 1 and Flow 4 values are in **Crore BDT**, Flow 3 in plain BDT | ✅ 📖 | Unit per column in the profile, and say it in the Excel header |
| 32 | `N.A.` and `Not applicable` appear as values | ✅ | Export `N.A.` as empty. Decide per field for `Not applicable` |
| 41 | Units can differ inside one flow: Flow 4's list is Crore BDT, its detail is full BDT with the currency in brackets | ✅ | Split amount from currency. Label units in Excel |
| 42 | Detail pages have no login form, so its absence proves nothing about login state | ✅ | Check login state on list pages only |
| 46 | The page's calendar may skip weekends: dates asked for as 01/01/2000 and 01/01/2021 went out as 02/01/2000 and 03/01/2021. Both moved past a Friday or Saturday, on Flows 4 and 5. Cause unconfirmed | 💡 | A window's edge may silently move on the page. The extension sends its own dates and must show the ones actually sent |
| 45 | **A Contains filter makes "one contractor has few results" true only for real names.** Full name 1–3 pages, `jamal` 39, `Construction` 1,922, `a` 15,491 of 18,735 | ✅ Flow 5 | Limit by the measured result size, not by what the user typed |
| 44 | A page's own Search can overwrite a field before sending: Flow 5 forces `size` back to 10 | ✅ 📖 | When testing, read the request actually sent. The extension sends its own |
| 43 | A mandatory window could hide rows with no such date, so measure it: no window against a very wide window. On Flow 4, PWD, both give 13,335 pages, so the sign-date window hides fewer than 10 of about 133,000 contracts | ✅ Flows 4, 5, PWD | Run this check for any new date guard |

## Portal and session

| # | Insight | Status | What the build must do |
|---|---|---|---|
| 33 | **Logged in, public pages show only your department; logged out, any department** (owner) | ✅ | Flows 2–5 logged out, Flow 1 logged in (D11). A wrong login state must stop the run with a clear message |
| 47 | **The same search can return very different results.** Flow 2, PWD, 2023–2025: 2,274 pages logged out, 5,733 logged in (owner's audit). Not the `office` value (tested). **The hidden ones appear to be LTM tenders:** Mymensingh logged in OTM 473 + LTM 277; logged out exactly 473; no LTM in 961 logged-out rows | ✅ gap · ✅ logged-out LTM search returns nothing, though the dropdown offers it; logged-in OTM 2,272 against 2,274. **Only Flow 2 differs:** Flows 3, 4, 5 give the same counts | Compare requests field by field before crediting a cause. See `recon/r7-logged-in-audit.md` |
| 64 | **Logged in, opening a portal page directly in a new tab may end the session:** a new tab on AllTenders went to SessionTimedOut.jsp, and the session was gone. Menu navigation and links opened from a page didn't do this. A page can still display Logout after the session has ended, so test with a request | ✅ once | The extension mustn't open pages by direct URL when logged in; work through the page the user reached. Check the session by a request, never by what the page shows |
| 48 | A session ended at midnight with no user action (owner: a nightly reset). Seen once | ✅ once | Flow 1 runs crossing midnight must expect a login wall |
| 34 | The login form is on the homepage, and a post-login page asks for mobile/NID | ✅ | Both are recognisable page states, never mistaken for a site change. Never fill them |
| 35 | Closing a detail tab doesn't disturb the list's page | ✅ Flow 2 | No need to re-apply filters after a detail |
| 36 | About 20 quick requests at a time drew no throttling or errors | ✅ small sample | Not evidence for a long run. Keep the pacing |

## Lookup by ID (M15 study, 2026-12-04, self-runs 23–26)

| # | Insight | Status | What the build must do |
|---|---|---|---|
| 96 | **A search with only the ID filled in works on every flow** (logged in): Flow 2 by Tender ID found 6 of 6, whatever their status (Live, Contract Awarded, Re-Tendered), because a fresh form sends View All. Flow 3 by App ID with Financial Year blank lists every package. Flows 4 and 5 by Tender ID found the contract and the record where one exists, and answered "no records" otherwise | ✅ 6 tenders, 3 APPs | Each stage is one search built from the profile's blanks plus the ID |
| 97 | **The notice links to the APP:** it carries App ID (6 of 6 equal to the APP's) and a Package value that begins with the Package No. Matching that against Flow 3's rows gave exactly one package in 6 of 6 | ✅ | Match by Package No., never by position (M15-AT4) |
| 98 | **A large APP runs to several pages:** 154 packages in 2 pages of 100. The package may sit on any page | ✅ | Read every page of the APP before matching |
| 99 | **The tender's title equals the APP package's description, word for word** (3 of 3) | ✅ 3 APPs | Mode B matches on it, then confirms on the notice |
| 100 | **From an APP package to its tender, only the owner's route (D61) works:** Flow 2 with the package's office and publishing date ±120 days around its expected advertisement date found exactly one same-title row, the right tender, in 3 of 3 (26–117 rows, 1–2 pages). Flow 4 Keyword by Package No. found 0 of 3; Flow 2 Reference No. 1 of 3; the header quick search's request 0 of 3, even by the exact title | ✅ 3 APPs | Mode B uses route d (D83). One office search serves all of an APP's packages in that office and window |
| 101 | **A re-tendered tender's notice shows no re-tendered ID:** 1117955 is "Re-Tendered" in the list, and its notice has no such field filled | ✅ 1 tender | "Leave out re-tendered" reads the list's status, not a field on the notice |
| 103 | **A live tender with an amendment shows "Amendment/Corrigendum issued : 1" as its Status, not "Live":** 1382973, one of 12 tenders the owner gave as live. The other 11 read "Live" | ✅ 12 tenders, 2026-12-05 | Lookup counts it as Live, so Contract and Experience aren't checked for it (D85) |
| 104 | **Most list and detail answers come back in about 0.05 s**, so "twice as slow as the start" was 0.1 s and tripled the waits for nothing. A slow portal is now judged only above 1 s a page | ✅ owner's run, 2026-12-05 | `slowDown.floorMs` 1000 in the profile (D85) |
| 105 | **Logged out, 10 of the owner's 10 live PWD tenders were found by Tender ID**, with notice and APP: these weren't LTM | ✅ owner's run, 2026-12-05 | "Not listed when logged out" stays for LTM only |
| 106 | **Project to APP is direct; APP to tender has no link in anything captured so far** (sweep of all 45 MB of recon captures, 2026-12-05). The APP search takes Project (`project`, its options listed by `APPServlet getAppProjectAdv` per year and budget), App ID, App Code and Package No. The tender notice names its App ID and Package, so tender to APP is exact. The other way: the APP package page links only to its PDF (`id` = App ID_Package ID, not a tender) and a watch-list button; the eTender search (`TenderDetailsServlet`) takes no APP, package or project field, logged in or out; no captured page or request pairs a package ID with a Tender ID. **Not yet opened:** the logged-in Reports menu's "Annual Procurement Plan" (`/officer/SearchPackageReport.jsp`), "Procurement Statistics" (`/report/AppMIS.jsp`), "PROMIS Report" and "DLI1 Report" (`AllTenders.jsp?h=f`) | ✅ captures; reports unseen | Route d (D83) stays until one of those reports shows the link |
| 107 | **The officers' "Annual Procurement Plan" report (Reports menu, `/officer/SearchPackageReport.jsp`, titled Consolidated Annual Procurement Plan) has no Tender ID and no link per package.** Filters: Financial Year, PE Office (required), Budget Type, Project Name, Procurement Nature. Per package: Package No., description with lots, method and type, approving authority, source of funds, estimated cost, then Planned Dates, Planned Days and Actual Dates for advertise, opening, evaluation, approval, award, signing, completion. No App ID. The only links are the menu's. Actual Dates were "-" for both packages seen, though their planned advertise date had passed | ✅ 1 office, 2 packages, logged in | Not the APP-to-tender link. Whether Actual Dates are ever filled is unknown from 2 packages |
| 108 | **The Reports menu's "DLI1 Report" is the eTender page itself** (`AllTenders.jsp?h=f`): same filters, same columns, same `TenderDetailsServlet` request with `h=f` instead of `h=t`. No APP, package or project field | ✅ logged in, 2026-12-05 | Not the APP-to-tender link |
| 109 | **The "PROMIS Report" (`/admin/PromiseIndicator.jsp`) is counts per department or office, not per tender:** 22 indicators (newspaper advertisement, preparation time, evaluation time, re-tendering, cancellation...), each a table of totals and percentages from `PromiseReportServlet`. Filters: Performance Indicator, Financial Year, Procurement Type, Procuring Entity, District, Quarter, Project (a project narrows the offices, `ComboServlet officeComboforproject`). No Tender ID, no package | ✅ logged in, 2026-12-05 | Not the APP-to-tender link |
| 110 | **"Procurement Statistics" (`/report/AppMIS.jsp`) is totals per office:** APPs prepared and approved, packages prepared and approved, tenders invited, re-tendered, contracts awarded, with counts and amounts by Goods, Works, Services and Physical Services. No row per tender | ✅ logged in, 2026-12-05 | Not the APP-to-tender link |
| 111 | **No page a user can see links an APP package to its Tender ID** (insights 106–110: every capture, the APP package page, the eTender search in both modes, and all four logged-in reports). The only exact link is the other way: the tender notice names its App ID and its Package, which begins with the Package No. So the way from a package to its tender is to find candidate tenders (route d: the PE office and a date window) and **confirm each on its notice**: same App ID and same Package No. The title only picks which notices to open | ✅ 2026-12-05 | Mode B (M15-T12): title match first, confirmed on the notice; where no title matches, open every notice of that office's window |
| 112 | **An APP package's own facts are eTender filters, and they narrow hard.** The eTender search takes Budget Type (Development, Revenue, Own Fund), Nature (1 Goods, 2 Works, 3 Service, 4 Physical Services), Type (NCT, ICT), Method (17 codes: 1 RFQ, 2 OTM, 3 LTM, 15 OSTETM, 16 RFQU, 17 RFQL and others) and Framework (1 Yes, 2 No), besides office and dates. The APP list gives the method as the same short code (OTM, LTM, OSTETM); the package page gives budget, type and the expected advertisement and submission dates. Measured on the 3 route d searches of 2026-12-04 (office, ±120 days): 43, 117 and 27 tenders; + nature 40, 107, 26; + method (OSTETM) **1, 4, 3**; + published ±30 days of expected advertisement 1, 4, 3; the right tender kept every time, published 0–7 days before the plan. For an OTM or LTM package the same office windows would leave up to 8 (±30 days), before Budget Type (not in the list, so not measured). The CPV category isn't useful: a package lists dozens of categories. Reference No. found 1 of 3 (route c) | ✅ 3 packages, 2026-12-05 | Mode B searches with every exact fact as a filter, ranks by title and dates, confirms on the notice (owner, 2026-12-05) |
| 113 | **Without department and office, the package search is country-wide and fails.** Owner's first Mode B run (v0.15.0, logged out, APP 229360, 20 packages, 2026-12-06) was a Bangladesh Power Development Board APP; PDMS knew only PWD's department ID and offices, so the eTender searches carried nature, method, type, budget and dates only: 97 to 1,900 pages of 100. Each attempt read 30 pages (the cap) before opening a notice: about 6 minutes a package, 2 of 20 done in 13 minutes, one found (by title, on attempt 1), one missed. The log was silent for 6 minutes at a time | ✅ the run's own saved data | Mode B needs the department and office IDs of any organisation (from the portal's own department tree and office list), early stop when a same-title tender appears, and progress within a package |
| 114 | **With D87's filters a package search is tiny and quick.** Owner's second Mode B run (v0.17.0, logged out, APP 229360, BPDB, 20 packages, 2026-12-06): organisation and office found from e-GP's own lists for a non-PWD APP; every search 0–6 rows on one page; 20 of 20 packages in 5.1 minutes, 68 requests. Tender found 8 (all by title, proved on the notice), none 11, left out 1 (RFQ, logged out). Every found tender came in the last window, 31–60 days after the planned day (plan 31 Aug, published October): plans slip. A tender published more than 60 days after the plan isn't searched, so some of the 11 may be later than the windows | ✅ the run's own saved data | Offer the owner a fifth window, 61 days to today |
| 115 | **Some packages are tendered three months after the plan.** Cross-check of the second run's 11 "no tender found" against the first run's saved country-wide rows (6,005 tenders, published 29 Oct–3 Dec 2026, Revenue, NCT, OTM, Goods and Works): GR_PS_3.0 (plan 31 Aug) has a same-title tender published 3 Dec, 94 days later; WR-OnM-4.0 (plan 3 Sep) a similar-title one published 3 Dec, 91 days later; GR_L_1.0, planned as RFQ, a similar-title OTM one on 1 Dec (the method may have changed). None opened, so none proved. The other 8 have nothing in those rows (3 are Physical Services, which that search didn't cover) | ✅ two saved runs, cross-checked offline | A window from 61 days to today would have reached the two; owner to decide |
| 116 | **One range from the planned day to today finds every tender the office published (D88).** Third run of APP 229360, v0.18.1, logged out: 20 of 20 packages in 3.4 min, 53 requests (run 2, D87 windows: 5.1 min, 68). Found 11 (run 2: 8), none 8, left out 1 (RFQ). The 3 new ones are GR_PS_3.0, WR-OnM-4.0, PS-WL-1, all published 3 Dec 2026, about 3 months after the plan, each proved on its notice. The same 8 found in both runs, same tender IDs. The 8 still "none" are not missed: the office's whole lists from the planned day to today held 7 Works, 2 Goods and 2 Physical Services tenders (one page each), and every one is matched to another package of this APP. So those 8 were not published (seen logged out) by 5 Dec, unless e-GP lists them under another budget or procurement type | ✅ three saved runs compared offline | D88 kept as the default |
| 102 | **Lookup answers are quick:** most searches and pages answered in under 1.5 s; Flow 5 searches 0.2–0.5 s (the owner calls it moderate); one Flow 2 search took 15 s. At PDMS's pace of 3–4 s a request, the pace sets the time | ✅ about 140 requests | About 8 requests and 35 s per tender with all four stages |

## Recon method

| # | Insight | Status |
|---|---|---|
| 37 | Snapshot first and read the page's own JavaScript before asking for clicks. It gives filters, cascades, the request and the detail URL, with clicks only to confirm and measure | ✅ |
| 38 | Test with the largest sets, not the smallest. Goods and Works exposed what Service hid (owner's call) | ✅ |
| 39 | When a number surprises you, read the request. "412 pages" was Department still set; "no filter" was a preselected year | ✅ |
| 40 | Start a recording right before the clicks, check its tab isn't DevTools, and remember it dies with its popup | ✅ |
