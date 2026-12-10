# e-GP portal limitations

**Asked by the owner, 2026-11-06.** A register of what doesn't work, or works strangely, on the portal itself. The owner will ask Claude to re-audit these periodically. **When one is fixed, the extension gets the improvement in its "If fixed" column.**

**To audit:** ask Claude to "audit EGP_LIMITATIONS". For each row, run its check with the smallest request that proves it, at a polite pace; update "Last checked" and its status; and list what changed. Anything newly fixed is proposed to the owner before it changes the extension. New faults get new rows.

**Status:** 🔴 still there · 🟢 fixed · ❓ not confirmed. **"Deliberate?"** is Claude's guess: some of these may be policy, not faults, which only the portal's owners can settle.

## Filters that don't work

| ID | Where | What's wrong | Evidence | Deliberate? | How to check | What the extension does | If fixed | Status · last checked |
|---|---|---|---|---|---|---|---|---|
| **E1** | Flow 2 Framework Agreement | Yes and No both return nothing, in both login states, though framework tenders exist | 0 pages each way; same filter on Flow 4: Yes 161, No 44,642 | No | Flow 2 search with Framework = Yes | Warns beside the filter | Remove the warning; the filter becomes usable | 🔴 2026-11-06 |
| **E2** | Flow 2 Budget Type, **logged in** | Every value returns the unfiltered total | PWD logged in: all three 8,913 pages. PWD logged out: 780, 2,562, 36 | No | Logged in, PWD, Budget = Own Fund: is it fewer than the total? | Warns when logged in | Remove the warning | 🔴 2026-11-06 |
| **E3** | Flow 1 Programme, Project | Choosing one often returns nothing | Owner's report; all-zero result in R2 | No | Flow 1, one office, one Programme with known work | Hides both filters (owner's decision) | Consider showing them | 🔴 2026-11-04 |
| **E4** | Flow 1 Quarter | The option "Q2 and Q3 and Q4" has a typo in its code, so it sends its text and not a date range | Page code, R2 | No | Read the option's value | Quarter is hidden and left as the page has it | Could offer Quarter | 🔴 2026-11-04 |
| **E5** | Flow 1 PE Office | Changing it doesn't refresh the Project list, which depends on it | Page code, R2 | No | Change office; does a request fire? | Project is hidden | Could offer Project | 🔴 2026-11-04 |
| **E22** | Flow 4 Category | The filter is commented out of the page, so nobody can use it, though the page's code still sends its value | Saved pages, logged out and logged in | Possibly | Is `txtaCPV` inside a comment on the page? | Left out of the panel (D38) | Add Category to Flow 4's panel | 🔴 2026-11-06 |

## Records you can't reach

| ID | Where | What's wrong | Evidence | Deliberate? | How to check | What the extension does | If fixed | Status · last checked |
|---|---|---|---|---|---|---|---|---|
| **E6** | Flow 2, logged out | **Lists only 7 of 16 methods.** RFQ, LTM, TSTM, DC, SSS, CSO, DPM, RFQU, RFQL return nothing, though the Method dropdown offers them, with no message | R8, like for like: PWD 3,377 pages logged out, 8,913 logged in. The gap is LTM 5,022, RFQU 465, RFQ 43, RFQL 8, DPM 2 | **Hiding: possibly. Offering them with no message: no** | Logged out, Method = LTM | Warns at the start of the flow (D37) | Remove or narrow the warning; logged-out runs become complete | 🔴 2026-11-06 |
| **E23** | Flow 2 notice | The "Pre – Tender/Proposal Meeting all Queries and Replies" section is in the page's code but hidden (`display: none`), though the page's heading can say "Meeting Doc. Available". The code cites "Defect Id : 2385". Example: tender 1235555 | Page code (owner's copy, 2026-11-07) | Probably | Open a notice with "Meeting Doc. Available"; is the section visible? | Skips hidden tables | Could offer the replies and meeting file list | 🔴 2026-11-07 |
| **E24** | Top menu, logged in | **In a narrow window a dropdown opens under the wrong button:** My Account's list appears under Content. The portal starts its menu script (`ddlevelsmenu.js`) without saying it is a top bar, so when a list won't fit before the window's right edge, the script moves it left by the list's width plus the button's, instead of lining it up under the button. It happens when the window is under about 610 px wide, as it is with the PDMS side panel open on a laptop screen. The page also needs 979 px, so it scrolls sideways | Owner's screenshot 2026-11-12; reproduced from a saved logged-in page with no extension: 1,366 px wide, list under My Account (428–600); 580 px, list at 162–334, under Content | No | Open the menu in a window narrower than 610 px | Nothing: PDMS doesn't change portal pages. Workaround: zoom the page to 90% (Ctrl and minus), or drag the panel narrower | Menus open in place in any window | 🔴 2026-11-12 · owner: leave it (D77) |
| **E7** | Flow 2 notice | A cancelled tender's notice can refuse with "This tender is not exists or You are un-authorized" | 1 of 14 cancelled sampled | Possibly | Reopen a cancelled notice | Records it on that row; continues | Fields fill normally | 🔴 2026-11-06 |

## Lists and paging

| ID | Where | What's wrong | Evidence | Deliberate? | How to check | What the extension does | If fixed | Status · last checked |
|---|---|---|---|---|---|---|---|---|
| **E8** | Flow 2, and probably 3–5 | **Paging can lose rows.** The sort has no tie-break, so tied timestamps can repeat a tender on two pages and drop another | Service, 639 tenders: size 10 lost 7, size 100 lost 1 | No | Full sweep of a small search; distinct IDs against the total | Counts them against the total; recovers (B5); never exports a silent shortfall | Drop the recovery step; runs get quicker | 🔴 2026-11-05 |
| **E9** | Flow 3 | On an empty result, the page count isn't updated | Stays at 17,391, R4 | No | Search with no matches | Detects empty by its marker | None needed | 🔴 2026-11-05 |
| **E10** | Flow 5 | The Search button forces the page size back to 10 | Page code, R6 | Possibly | Read `btnSearchClick()` | Sends its own request | None needed | 🔴 2026-11-05 |
| **E11** | Flow 2 logged in | The page-size box is captioned "Total Records", which it isn't. There's no record count anywhere | R7 | No | Read the caption | Computes the exact total itself | Could read the portal's count | 🔴 2026-11-05 |

## Speed and sessions

| ID | Where | What's wrong | Evidence | Deliberate? | How to check | What the extension does | If fixed | Status · last checked |
|---|---|---|---|---|---|---|---|---|
| **E12** | Flow 5 | Search with Tender Type All can be very slow | One took 54 s; text matches 2–6 s | No | Time one such search | Tolerates slowness; estimates allow for it | Estimates shorten | 🔴 2026-11-06 |
| **E13** | Session, logged in | Opening a page directly in a new tab appears to end the session (SessionTimedOut.jsp). **Seen once;** it may have another cause | R8 run 5 | Possibly security | Needs a login: open a page directly, then test the session | Works through the page the user reached | Fewer restrictions | ❓ 2026-11-06 |
| **E14** | Session, logged in | A session ended at midnight with no user action. **Seen once.** The owner's view: a system reset | R7 | Possibly | Stay logged in across 12:00 | A lost session pauses and resumes | Long Flow 1 runs need no re-login | ❓ 2026-11-06 |
| **E15** | Session | A page keeps displaying Logout after the session has ended | R8 run 5 | No | After a session ends, read the page, then send a request | Checks by a real request | None needed | 🔴 2026-11-06 |

## Pages and data

| ID | Where | What's wrong | Evidence | Deliberate? | How to check | What the extension does | If fixed | Status · last checked |
|---|---|---|---|---|---|---|---|---|
| **E16** | Flow 4 detail | **Several layouts at one address**, with a mixed period Oct–Dec 2025. Older contracts have **no Tenderer ID** | R8, 280 pages | A portal update, probably | Open one old and one new contract | Reads whichever labels exist; `Older:` columns (D31) | If old records gain Tenderer ID, the contractor journey no longer needs the Tender ID link | 🔴 2026-11-06 |
| **E17** | Flow 2 notice | "Being processed" notices often omit their status row (15 of 25) | R8 | Unknown | Sample such notices | Status comes from the list | None needed | 🔴 2026-11-06 |
| **E18** | Flow 2 notice | Lots table has 6 headers and 7 cells per row | R3, one sample; cause not read yet | No | Read the markup | Maps by header (B6) | Simpler parser | ❓ 2026-11-04 |
| **E19** | Flow 3 detail | The field "Procuring Entity" holds a person's name, while the list column of the same name holds the office | R4 | No | Compare both | Leaves it out (D17) | Could collect it | 🔴 2026-11-05 |
| **E20** | Flows 4, 5 calendar | Dates may move past Fridays and Saturdays: asked 01/01/2021, sent 03/01/2021. Could be how they were picked | R5, R6 | Unknown | Pick a Friday in the calendar | Sends its own dates | None needed | ❓ 2026-11-05 |
| **E21** | Flow 1 | An empty result is a table of zeros, not "no records" | R2 | Possibly | Search one with nothing | Treats all zeros as empty | None needed | 🔴 2026-11-04 |
| **E25** | Flow 4 list | **The ID, Ref No., Title and date cell goes wrong when the tender's reference holds commas.** The Title is cut at its own first comma and followed by a piece of the reference; the Advertisement Date is missing; the Ref No. can be cut too. Example: Tender ID 1347354 shows "1347354, No: 363" and "…under CHOUDDAGRAM Upazila Dt: 24-09-26", with no date; its notice gives "No: 363, Dt: 24-09-26, (IFT No. 25/2026-27)" and a title that goes on ", District: Cumilla" | e-GP's own answer, logged out, 2026-12-07. One contractor's search: all 44 of 72 rows with a comma in the reference had no date, all 28 without had one, and every contract page had it | No | Search Contract Info by Tender ID 1347354 and read the row | Copies the row as the page shows it (D41). The right values: the contract page's Date of Advertisement and Package Name; in a trace, the Tender stage's | The list's Title and Advertisement Date would be right in every row | 🔴 2026-12-07 |
| **E26** | Flow 2 search | **Any Budget Type makes the eTender search answer with a blank page** (0 bytes: no rows and no "no records"). Development and Revenue both; a 2024 day that lists 11 tenders without it lists nothing with it. Worked on 2026-12-06 (insight 114) | Self-run log 35, 2026-12-10, logged out | No | Search the eTender page with Budget Type Development and nothing else changed | Paused the owner's run (an answer that isn't a list or an empty list reads as a changed page). Since v0.23.2 (D95) the package search leaves Budget Type out (`off` in the site rules) | Switch it back on: Budget Type narrows the package search again | 🔴 2026-12-10 |

## Audit log

| Date | Audited by | Rows checked | Fixed | New | Notes |
|---|---|---|---|---|---|
| 2026-11-06 | Claude | register created, from R2–R8 | — | E1–E21 | Baseline |
| 2026-11-06 | Claude | saved pages, while building the Site Profile | — | E22 | Flow 4 Category |
| 2026-11-12 | Claude | the logged-in top menu, from the owner's screenshot | — | E24 | Reproduced without the extension |
| 2026-12-07 | Claude | the owner's Trace each tender and Contract Info grabs, and e-GP's own answer | — | E25 | Found while checking Trace each tender (M15-MC4) |
| 2026-12-10 | Claude | the owner's paused project run, its first tender search | — | E26 | Budget Type now blanks the eTender search |
