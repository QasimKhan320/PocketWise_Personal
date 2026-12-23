# PocketWise Personal | Product requirements v1.0

**Approved scope • Owner Qasim • Implementation started**  
This is the product baseline. It supersedes conflicting scope, priorities and prerequisites in [the initial engineering plan](V1-Product-and-Engineering-Plan.md). That plan remains useful for engineering targets and the worked ledger example. Interviews, monetization and bank partnerships are outside the critical path.

## Purpose and audience

Give an individual a clear picture of financial health, a way to control spending and a repeatable savings habit. The primary release outcome is a working, explainable portfolio project and a way to test financial management features. Personal supports people tracking PKR income, salary or allowances across bank accounts, wallets and cash. A recruiter can explore the complete example without registering or touching personal records. Repeat manual use and willingness to pay remain unproven.

Personal records what a person reports. Show last activity and last reconciliation dates separately. A virtual allocation cannot move funds or block a card. Live aggregation belongs to Connected. Bank infrastructure, lending services and enforced controls belong to for Banks. Also exclude invoicing, card issuance and shared household access.

## Required V1 behavior

V1.0 requires P01–P05, P11–P13, P16 and P17. V1.1 adds P06–P10 and P14 after V1.0 passes. P15 is retired. Preserve existing V1.1 records during the freeze. See README for actual implementation status. Defaults for unspecified behavior are engineering decisions that can be revised.

| ID | Journey | Acceptance criterion |
|---|---|---|
| P01 | Identity and onboarding | Register, sign in, recover access, sign out and create a first account. Another user cannot access the owner's data by changing IDs, including imports, exports and alerts. |
| P02 | Accounts | Name PKR bank, wallet and cash accounts and set opening balances. Opening money counts toward assets exactly once and stays out of income. Preserve history when archiving a zero-balance account. |
| P03 | Ledger | Record, categorize, filter and correct dated income, expenses, refunds and own transfers. Record both confirmed transfer legs atomically using each account’s effective date. Own transfers contribute zero income and spending. Corrections remain traceable. |
| P04 | Financial health | Show settled assets, transfers in transit, total owned, unassigned liquid funds, monthly net cash flow and savings rate. Add budget overruns, goal progress and debts with V1.1. Explain the inputs, show missing data and suppress rates with zero income. Drill down to source records. |
| P05 | Shared Smart Pockets | Pool all accounts. Allocate, release or move money between pockets. A purchase from any account may consume the same pocket. Reject excess allocations, record actual overspending and show uncovered amounts. Carry balances forward. Exclude in-transit funds from new allocations and explain uncovered commitments. |
| P06 | Monthly budgets | Set category limits for each calendar month, compare net spending with limits and flag excess. A limit does not reserve money a second time. Show remaining pocket funds separately. |
| P07 | Savings goals | Attach a target amount and optional deadline to a dedicated pocket. Contributions and withdrawals update progress. A goal never adds assets. |
| P08 | Automatic allocations | Apply user-defined percentages to eligible income once. Reject totals above 100%. Round down to paisas and leave the remainder unassigned. Show the preview and allow adjustment. Exclude transfers, opening money and loan proceeds. |
| P09 | Recurring payments | Create, edit, pause or end recurring expenses and subscriptions. Show the next due date. Require confirmation or a match to actual activity before recording a payment. Never duplicate a paid occurrence. |
| P10 | Udhaar | Track money lent and borrowed, a contact alias, due dates and partial repayments. Separate receivables and liabilities from liquid assets. Principal and repayments do not inflate earned income or consumption. |
| P11 | Imports | Support mapped CSV/XLSX and Meezan and HBL text PDF layouts. Infer dates automatically and ask only on unresolved ambiguity. Require explicit review and confirmation for every receipt expense. Show supported layouts and explain unsupported, scanned or locked files. Parse locally where feasible. Preview mapped rows, correct errors and detect duplicates, including prior manual records. Preserve distinct identical purchases. Cancel without writes. Confirm atomically. |
| P12 | Reconciliation | Match both sides of own transfers. Compare the statement closing amount with the ledger at the closing date. Show any difference. Reopen affected reviews after backdated changes. Never manufacture a balancing entry. Match and reconcile by account-side effective date. Keep unresolved transfer evidence pending and reopen affected closes after corrections. |
| P13 | Analysis and export | Choose one bank account, one wallet or all accounts and an inclusive range. Show opening and closing totals, income, expense breakdown, net change and transfers separately. Export the same filtered report as CSV and printable PDF. Include scope, period and PKR. Never leak another account's rows into a scoped report. Use identical effective-date rules on screen and in CSV and printable PDF. Show settled, in-transit and total-owned opening and closing figures for All accounts. |
| P14 | Alerts | Provide dismissible in-app budget, debt, goal and recurring reminders. Allow preferences. Deduplicate repeated events. Hide amounts on shared surfaces. |
| P16 | UX and data control | Responsive English web app, light and dark themes, installable PWA, PKR now with explicit currency fields. Support data export and verify the erasure design with synthetic fixtures in V1.0. Require operational deletion and restore verification before any real-data pilot. Exclude private API responses and reports from offline caches. |
| P17 | Banking simulator | Independent demo origin and build using fictional activity only. No shared database, credentials, accounts, authentication cookies, API access, storage, analytics or imports. Generate salary, purchases and transfers. Clearly label simulated data. Reset without affecting any other session. |

## Reference scenario

Start with zero. Receive PKR 100,000 in Bank A. Allocate 30,000 to rent, 15,000 to food and 20,000 to savings. Spend 1,500 from Food and transfer 5,000 to Wallet B. Expect bank 93,500, wallet 5,000, combined 98,500, Food 13,500 and unassigned 35,000. The bank export shows the outgoing transfer separately. The wallet export shows an incoming transfer and zero earned income. Overall net spending is 1,500. Re-importing and matching these rows changes none of the totals.

## Engineering and release gates

Use mobile-first Next.js, React, TypeScript, Tailwind and shadcn/ui with a Java 21, Spring Boot 4.2.x and Spring Security modular monolith, JDBC, PostgreSQL and Flyway. Keep the Personal REST contract reusable by a later Android client. Use integer paisas, PKR currency tags, Asia/Karachi business dates, balanced journals and append-only corrections. The server controls authorization, atomicity and retries. Use Docker, GitHub Actions, JUnit, PostgreSQL Testcontainers and Playwright. Start with free local tooling. No paid services without a separate decision.

Before accepting real data, verify owner isolation, CSRF defenses, session termination, backup restoration, redacted logs and privacy settings. Reject untrusted uploads outside declared limits. Test exported text against formula injection. Require zero duplicate or unbalanced writes under concurrent retries and zero cross-environment reads or writes. Test mobile at 360px and keyboard-only use. Target dashboard p95 below 500ms with 10 concurrent users and 10,000 transactions each. Test 1,000 CSV rows within 3 seconds on a documented device. These are targets.

## Delivery order

1. Finalize PRD, set up independent runtimes, exercise the reference example with synthetic data and build the first personal ledger and reporting slice.
2. Complete identity, transaction lifecycle and pooled pocket management. Verify ownership and concurrency with a real database.
3. Add import review, reconciliation and export parity across all scopes.
4. Verify V1.0 accessibility, PWA, reports, security, erasure design and simulator isolation. Target a synthetic Week-12 walkthrough at USD 0/month recurring hosting.
5. After V1.0 passes, verify V1.1 planning, Udhaar and alerts.

V1 completion requires both milestone suites. A real-data pilot and Android delivery each require a separate decision.
