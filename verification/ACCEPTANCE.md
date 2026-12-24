# PocketWise Personal · Sprints 2–6

The release exercise uses fictional accounts on loopback. It adds no paid service. The result is suitable for a local portfolio walkthrough. Participant testing, real-data operations and native delivery remain separate gates.

[Personal API v1](API-v1.md) · [Setup](../README.md) · [Requirements](../PRD.md) · [Locked roadmap](../DECISIONS.md)

## Three-minute walkthrough

1. For a recruiter, run the standalone simulator on `http://localhost:4100`. Simulate a salary, purchase and wallet transfer. Reset one tab. The second tab keeps its own fictional session.
2. In Personal on `http://127.0.0.1:3000`, create a throwaway profile. Save its recovery code privately. Add Bank A and Wallet B with zero opening balances. Use one business date throughout.
3. Record PKR 100,000 income in Bank A. Create Rent, Food and Savings pockets and allocate 30,000, 15,000 and 20,000 respectively. Record a 1,500 Food expense in Bank A and a 5,000 transfer to Wallet B.
4. Check the balances below, then scope the report to each account. Download CSV or print the report. Wallet B receives a transfer and has zero earned income.
5. To demonstrate matching, use a CSV with the same date and amounts as the three entries. Select Bank A, match each candidate and confirm. Three observations attach to three existing entries. The balances stay unchanged. Verify Bank A's closing balance of 93,500 in Reconcile.
6. Separately try a purchase with Quick expense. Change the amount using the pencil and inspect Previous versions. A backdated change reopens affected statement closes. Corrections to already matched records are protected.

| Reference check | Expected and observed PKR |
|---|---:|
| Bank A | 93,500 |
| Wallet B | 5,000 |
| All accounts | 98,500 |
| Food remaining | 13,500 |
| Unassigned | 35,000 |
| Net spending | 1,500 |

[View the synthetic Personal dashboard](personal-walkthrough.png)

## Acceptance matrix

Pass means the listed local automated checks passed. Untested gates do not inherit the result of a neighboring check. The [PostgreSQL tests](../backend/src/test/java/app/pocketwise/LedgerTest.java) and [browser journeys](../frontend/tests/release.spec.ts) contain the assertions.

| PRD journey | Status | Evidence and limits |
|---|---|---|
| P01 · Identity | Pass | Register, sign in, recover, invalidate the old session, clear cookies and sign out. CSRF, owner isolation, statement attachment and scoped reads exercised. |
| P02 · Accounts | Pass | Opening counted once, rollback, owner-local names and zero-balance archive. Archived history stays visible and the account leaves posting selectors. |
| P03 · Ledger | Pass | Manual entries, independent transfer dates and linked corrections. Concurrent retries, changed-key conflicts and late rollback covered. Scheduled, matched, debt-related and archived records stay protected. |
| P04 · Financial health | Pass | Current income less spending, missing-income state, savings rate, statement freshness and monthly drill-down. Historical transit uses the selected cutoff. |
| P05 · Smart Pockets | Pass | Shared pools, overspend coverage, concurrent moves, backdating, frozen salary splits and reference totals. Pocket controls always refer to current funds. |
| P11 · Import | Pass | CSV, first-sheet XLSX, mapped fields, ambiguous dates, correctable invalid rows, repeated purchases, reviewed receipt OCR, cancellation and exact re-import. Named PDF layouts tested below. |
| P12 · Reconciliation | Pass | Pending evidence blocks verification. Different effective dates, independent account matches, a CSV and a PDF linked to the same transfer event, reopened closes and rejected mismatches covered. |
| P13 · Reports | Pass | Scope and inclusive range, transfer cutoff, net category totals, CSV formula escaping and print layout. Physical printers and all PDF viewers remain untested. |
| P16 · Data control and UX | Pass for local checks | Light and dark UI, keyboard expense capture, 360px width, public-only offline assets, report export and disposable erasure rehearsal. Physical installation and assistive technology audit remain untested. |
| P17 · Simulator | Pass | Separate build and host, no API route, browser requests blocked, no shared cookies or web storage, independent tabs, salary, purchase, transfer and reset. |
| P06–P10 and P14 | Regression checks only | Kept existing budgets, goals, salary, schedules, Udhaar and notification records. V1.1 expansion and full acceptance remain deferred. |
| P15 | Retired | No assistant control in Personal. |

## Month boundary

A confirmed transfer sent on 30 November and received on 1 December gives the following results. The wallet close for 1 December reopens when a correction moves the credit to 2 December. Its 30 November close remains verified.

| Cutoff | Bank | Wallet | Settled | In transit | Owned |
|---|---:|---:|---:|---:|---:|
| 29 Nov | 10,000 | 0 | 10,000 | 0 | 10,000 |
| 30 Nov | 5,000 | 0 | 5,000 | 5,000 | 10,000 |
| 1 Dec | 5,000 | 5,000 | 10,000 | 0 | 10,000 |

December opens with November’s closing positions. Transfers contribute zero earned income and zero consumption. A new observation without a known counterpart remains excluded from financial totals while pending. Pending evidence is visible and blocks an affected close. Fees require a separate expense. This model covers confirmed pairs. Live bank settlement remains outside Personal.

## Verification record

- Java 21, Spring Boot 4.2.1, PostgreSQL 16. Maven ran 23 tests on disposable PostgreSQL. Clean migrations and an upgrade from V4 through V6 retained a synthetic expense. A production jar was packaged.
- Node 26.15.0, Next.js 16.5.3, Windows, AMD Ryzen 5 3500X with six logical processors, headless Edge. TypeScript and the production build passed. Playwright ran 24 tests with two workers against the built application and isolated simulator.
- A 1,000-row CSV preview took 198, 405 and 205 ms in separate browser runs. The test times Review through the visible row count on an already opened app. These are desktop measurements at a 360px viewport.
- Local text extraction checked 79 Meezan PDF entries with 80 balance comparisons, 160 spreadsheet entries with 159 comparisons, and 46 HBL PDF entries with 47 comparisons. The HBL continuation has no repeated header. The Meezan booking dates are not strictly increasing. The running balance chain resolves order. Only aggregate results are recorded here. Source documents and identifying details are excluded.
- The named files are layout checks. Balances cannot verify every description, date or omitted pair of equal and opposite amounts. Images and unfamiliar layouts remain experimental. A conflicting balance stops posting.

### Local web UAT follow-up

The [desktop test guide](WEB-TEST.md) covers the current web study. The first local observations confirmed sign-in, account filtering, navigation, invalid expense checks and a blocked close for a pending transfer. The observed reconciliation difference was PKR 9. The CSV preview showed 160 rows and 159 balance checks. A separate Meezan PDF preview showed 272 rows and 273 checks. Possible duplicates and saved entries were unselected. The Easypaisa summary PDF remains outside the supported text layouts. These user previews were cancelled. They provide no evidence of committed amounts or full statement accuracy.

The [automated regression](../frontend/tests/uat.spec.ts) uses fictional data. It verifies explicit account selection under All accounts, defaulting to the active Overview account, resetting overrides after cancellation, and the [1024 × 576 preview](uat-import-preview.png). It exercises both expense forms, cancels a preview, then confirms 159 selected rows from a 160-row CSV with one possible duplicate. All 159 statement links refer to the intended bank and the other wallet remains unchanged. Balance checks count comparisons, independently of how many rows are selected.

### Load check

Run [benchmark.mjs](../frontend/tests/benchmark.mjs) from frontend with `node tests/benchmark.mjs` only against a fresh, disposable API on loopback. Both `PW_BROWSER_FIXTURE=yes` and `PW_LOAD_FIXTURE=yes` are required. It creates ten synthetic profiles, each with one account and 10,000 expenses. Each endpoint gets two warm-up rounds then five rounds of ten concurrent requests. Times include receiving response bytes through Playwright and exclude browser rendering and JSON parsing.

| Direct Spring API | Bytes for one snapshot | Median | p95 |
|---|---:|---:|---:|
| Original object maps, run 1 | 2,740,347 | 291 ms | 405 ms |
| Original object maps, run 2 | 2,740,347 | 404 ms | 508 ms |
| Typed rows, compatibility route | 2,740,347 | 204 ms | 254 ms |
| Compact rows used by Personal | 1,540,374 | 135 ms | 164 ms |

The original query executed in 23.45 ms using the owner/day index and an in-memory quicksort. Two lock waits exceeded 10 ms during that run. After replacing per-row maps and adding the compact response, the query ran in 17.30 ms and zero waits over 10 ms were logged. This local run does not establish causality for lock timing. The app retains complete history for matching and reports. Only visible activity rows are limited. Large snapshots, slower phones, mixed workloads and remote latency need separate measurement.

## Restore and privacy rehearsal

Use a separate temporary PostgreSQL 16 cluster with role `personaltest`, database `postgres` and migrations through V6. Keep every application stopped during the copy and restore. Never point the fixtures at a personal database.

1. Run [erasure-fixture.sql](erasure-fixture.sql) to create two fictional owners, linked evidence, a salary split, retry metadata and notification state.
2. Stop the disposable cluster cleanly. Copy its data directory into a fresh isolated location and retain the synthetic erasure intent separately.
3. Restart the source cluster, run [erase-synthetic.sql](erase-synthetic.sql) and check for residual owner rows and changes to the control profile. Stop the source.
4. Start the cold copy in isolation. Verify that the original statement observation returned. Replay the same intent twice before allowing any reads. Both runs must pass the owner-table scan and preserve the control account.

This rehearsal passed locally. The SQL targets only the named synthetic probe. It installs no deletion endpoint. A pilot still requires authenticated deletion, session revocation, durable erasure intents independent of backups, backup expiry, a restore drill on the intended infrastructure, log redaction and deployment security checks. Local exports and files already downloaded by users remain outside server control.

## Pending tests and delivery boundaries

- **Android participant testing remains deferred while web testing proceeds.** Alternate normal and quick entry on real Android phones with 5–10 people using fictional records. Measure first and repeat entry time, sign-in delays, failed saves, corrections and understanding of remaining pocket money. Separate prompted sessions from voluntary returns. Ask why logging stopped after 14 days.
- Physical installation, real-device capture, screen-reader testing, distribution and public hosting remain untested. Mobile automation provides layout and workflow evidence only.
- No bank integration, private pilot, paid hosting, Android or iOS release is authorized by this walkthrough.
