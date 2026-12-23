# PocketWise Personal — Final Locked Decisions (D-01 to D-06)

Owner: Qasim · Sprint 1–6 · 12 weeks

The [PRD](PRD.md) defines acceptance criteria. The [decision archive](DECISIONS-ARCHIVE.md) preserves all review rounds. These decisions describe the target product. See [README](README.md) for current behavior.

## D-01 — Backend, persistence and budget

Use Java 21, a supported Spring Boot 4.2.x patch, Spring Security, PostgreSQL and Flyway in one modular backend. Standardize on JDBC after verifying ordered account lookup, owner isolation, duplicate rejection and opening-balance rollback. Measure any change to Next.js hosting separately. Week 12 delivers a synthetic portfolio walkthrough at USD 0/month recurring hosting cost. Paid services and a real-data pilot require separate approval.

## D-02 — Ledger and Smart Pockets

Record PKR as integer paisas using Asia/Karachi business dates. Keep balanced journals, owner-scoped transactions, traceable reversals and replacements, and replay-safe commands. Reverse the actual pocket and salary effects. Preserve historical allocations when backfilling. Resolve ambiguous ordering before applying allocations. Exclude funds in transit from spendable money and display shortfalls.

Measure query plans, response sizes and lock waits before introducing projections. Target dashboard API p95 below 500 ms at 10 concurrent owners with 10,000 journals each. Preserve complete scoped reports and matching when paginating history.

## D-03 — Imports, transfers and reconciliation

Read mapped CSV/XLSX and Meezan and HBL text PDFs locally. Infer dates and ask only on ambiguity. Review exceptions, then confirm atomically. Every receipt requires explicit confirmation. Additional image layouts remain experimental. Target a 1,000-row CSV preview under three seconds on a documented device.

Distinguish file observations, bank events and journal legs. Preserve legitimate identical purchases. Confirm both sides of own transfers using one journal with source day and optional destination_day. Legacy and confirmed same-day transfers default to source day. Unmatched new evidence stays pending. Reconcile each account on its effective posting day. Show settled, in-transit and total-owned amounts consistently across All accounts, CSV and printable PDF. Reopen affected closes after corrections.

## D-04 — Release scope

V1.0 requires P01–P05, P11–P13, P16 and P17. Preserve V1.1 records and freeze expansion of P06–P10 and P14 until V1.0 passes. P15 is retired. Record pass, fail or untested for each journey. A calendar milestone alone cannot establish acceptance.

## D-05 — Security and product boundaries

Derive owners from authenticated sessions. Require CSRF protection, bounded authentication limits, reliable recovery and session revocation. Keep private records out of offline caches. Verify the erasure design on synthetic fixtures. Require operational deletion, backup restoration, erasure replay and security checks before a private pilot.

Keep the fictional simulator on an independent origin and build with isolated storage and credentials. Personal, Connected and For Banks have independent trust boundaries. No personal records cross products. Integrations require separate approval.

## D-06 — Delivery platform

Validate the mobile-first Next.js/React PWA with a server-authoritative ledger. Keep the REST contract usable by a future Android client. Separate HTTP authentication from financial commands. Test phone capture friction separately from interest in Smart Pockets. Reassess Android after validation and iOS after Android retention evidence.

## Sprint 1–6 roadmap

| Sprint | Weeks | Deliverable and exit evidence |
|---|---|---|
| 1 | 1–2 | Lock docs and scope, retire assistant and receipt auto-save, verify the supported stack and JDBC. After approval, address authentication blockers and prove one correction with replay-safe retries. Capture baseline and remaining gaps. |
| 2 | 3–4 | Complete corrections, archiving, deterministic pocket handling and retry coverage. Verify concurrency, rollback and the PRD reference totals. |
| 3 | 5–6 | Deliver statement provenance, date inference, spreadsheets and Meezan text PDF. Test overlaps, equal purchases and cancellation. |
| 4 | 7–8 | Add HBL continuation pages, cross-date reconciliation, P04 and scoped exports. Verify the month boundary and report parity. |
| 5 | 9–10 | Address measured bottlenecks, demo isolation, erasure design and restore checks. Record performance, accessibility and owner-isolation results. |
| 6 | 11–12 | Verify P16/P17, repeat phone tasks and demonstrate the passing synthetic workflows. Publish acceptance gaps and defer pilot and native delivery to separate decisions. |
