# PocketWise Personal | V1 product and engineering plan

Planning baseline 1.0 · Owner Qasim · Pre-development · Standalone web application

## 1. Product decision

Help someone answer “How much of my recorded money is still unassigned after I set aside rent, bills and savings?” Show the amount, the date it reflects and every transaction behind it. Give the user a reason to return each payday and during a weekly review.

Start with people in Pakistan paid monthly in PKR who use one salary account plus cash or a second account. They currently check a balance, mentally subtract commitments or maintain a spreadsheet. This audience and behavior are hypotheses. Freelancers with PKR income can use the same workflow. Client invoicing, exchange rates and business bookkeeping can wait.

The product combines a statement review with virtual spending envelopes called Pockets. Accounts answer “Where is the money?” Pockets answer “What have I set aside?” A pocket allocation never moves bank funds or restricts a card. Every balance is an estimate from recorded activity. Display the last reconciled date separately from the latest recorded transaction. Never label unassigned money as a guarantee of what someone can afford.

### Walkthrough and acceptance example

| Action | Recorded account total | Rent | Food | Savings | Unassigned |
|---|---:|---:|---:|---:|---:|
| Salary arrives in an empty account | 100,000 | 0 | 0 | 0 | 100,000 |
| Assign three pockets | 100,000 | 30,000 | 15,000 | 20,000 | 35,000 |
| Record groceries from Food | 98,500 | 30,000 | 13,500 | 20,000 | 35,000 |
| Move 5,000 from bank to tracked cash | 98,500 | 30,000 | 13,500 | 20,000 | 35,000 |

All amounts are PKR. The final balances are 93,500 at the bank and 5,000 in cash. The spending report shows 1,500. Importing the same groceries later should invite a match with the manual entry. Confirming that match leaves every total unchanged.

## 2. Startup validation

The critical uncertainty is whether people will repeat an import or manual update often enough to trust the dashboard. Start with a free, invite-only pilot. Test willingness to pay for repeat convenience only after users return. Defer billing. Keep export and deletion accessible.

1. Interview five salaried people. Ask them to reconstruct their last payday, how they know what is committed, and the last time their estimate was wrong. Ask which file formats they can download. Never ask for credentials or unredacted statements.
2. Proceed with this audience if at least three describe a recurring problem and can explain their current workaround. Otherwise revisit the audience or problem before investing in features.
3. Prototype the walkthrough with synthetic figures. Ask participants to find the remaining food budget, explain the unassigned amount and predict the effect of a cash withdrawal. Aim for four of five completing unaided.
4. Pick the first import format from actual availability. Default to mapped CSV. If most participants have only PDFs, test one bank's text-based layout with synthetic fixtures before committing to CSV. Keep manual entry available. Do not promise universal bank compatibility.
5. Invite ten pilot participants for one pay cycle. Define activation as recording or importing an account, assigning two pockets and correctly identifying unassigned money. Target seven activations in ten minutes each and five participants returning to update or reconcile within 14 days. Ask what caused each return or abandonment. Count participants directly. These small samples guide iteration, with no claim of market validation.

## 3. Release contract

| ID | Required behavior | Acceptance check |
|---|---|---|
| F1 | Sign in, sign out, recover access through an identity provider, create one private workspace | A second user cannot read, modify or export the first user's records, even with known identifiers |
| F2 | Create bank, cash and wallet records with a nickname, opening date and opening balance | Opening money enters unassigned once and stays out of income. Archive only zero-balance accounts and preserve history |
| F3 | Enter dated income, expense, refund and transfers between owned accounts. Categorize, filter and correct transactions | A transfer changes both account balances in one operation. Corrections reverse the original and post a replacement. Refunds reduce net spending |
| F4 | Create, rename and archive pockets. Allocate from unassigned, release and move money between pockets | Reject new allocations exceeding available money. Preserve remaining amounts across months. Only empty pockets can be archived |
| F5 | Preview one supported format, map columns, flag errors and possible duplicates, confirm or discard | No financial changes before confirmation. Replaying a confirmed batch creates zero new entries. Report all rejected rows with reasons |
| F6 | Reconcile each account to a user-supplied closing date and balance | Show the exact difference. Record reconciliation only when zero. Backdated changes flag affected reconciliations for review |
| F7 | Show recorded total, unassigned, pocket balances, monthly income and net spending by category | Drill down to source entries. Transfers and pocket moves never increase spending. Show account freshness and incomplete reviews |
| F8 | Export personal records as CSV and request deletion after reauthentication | Export includes accounts, transactions, categories and pocket history. Verify deletion across active storage and document backup expiry |

### Workflow and edge cases

- Navigation consists of Overview, Accounts, Transactions, Pockets, Import & Review, and Settings. Monthly reports live on Overview. Start mobile layouts with the user's next action and the date behind each balance.
- Use English and PKR only. Interpret reporting dates in Asia/Karachi. Start with one owner and no sharing. Support current and past activity. Exclude credit lines, future projections and automated salary splits.
- Every inflow initially increases unassigned unless it is a linked refund restoring the original pocket. Each expense consumes one chosen pocket or unassigned. Record actual spending even if the pocket is short. Apply the shortfall to unassigned, allow a negative residual and display the amount that needs reallocation. Block further allocations until covered. Keep pockets nonnegative.
- Categories explain spending. Pockets fund it. For example, a pharmacy expense can use the Family pocket and the Health category. Use editable categories and a visible Uncategorized fallback.
- The first import requires an opening balance immediately before the covered activity. Exclude rows already included in that opening figure. Compare the closing balance before marking the account reconciled. Never silently insert a balancing transaction.
- Parse the file locally, show date, description, signed amount and optional reference. Require explicit date and debit/credit conventions. Keep pending rows in the browser until confirmation. Send reviewed fields only. Validate them again on the server.
- Detect exact batch retries by account and content fingerprint. Prefer reliable source identifiers for individual rows. Similar dates, descriptions and amounts only suggest matches. Preserve legitimate identical purchases. Link both sides of transfers to one transaction after user confirmation. Match a later imported counterpart to the existing transfer. Show unresolved rows before posting and allow explicit exclusions.
- Defer native apps, sharing, AI, arbitrary PDF support, receipt scanning, invoicing and multicurrency. PocketWise Connected owns future live synchronization. PocketWise for Banks owns institutional integrations. Personal has no bank login, live payment, custody, card issuance or bank administration.

## 4. Technology and architecture

| Decision | V1 choice and rationale |
|---|---|
| Client | Next.js, React, TypeScript, Tailwind CSS, shadcn/ui. Responsive web UI with TanStack Query for server state and Zod for form feedback. Keep financial logic in the API |
| API | Java with Spring Boot, Spring Security and Spring Data JPA. Use explicit SQL for aggregate reports. Document REST endpoints with OpenAPI |
| Identity | Managed OpenID Connect provider with recovery and MFA support. Spring manages the browser session. Choose a provider and review its data handling before a pilot |
| Storage | PostgreSQL with Flyway migrations. Relational constraints protect ownership and references. One database transaction can commit a complete financial operation |
| Delivery | Single repository with frontend, backend, docs and infrastructure directories. Docker Compose locally, GitHub Actions for checks, a managed PostgreSQL instance and two application containers under one HTTPS origin for the pilot |
| Testing | JUnit and Testcontainers using PostgreSQL, plus Playwright for browser workflows. Pin supported releases at project setup |

Choose a modular monolith for the backend. One deployment and one transaction boundary keep the write path understandable for a solo developer. The cost of Java plus TypeScript is maintaining two ecosystems. The project prioritizes learning transactional backend design. Exclude queues, caches, microservices and separate analytics stores until measurement justifies them.

The browser sends page requests to Next.js and /api requests to Spring under the same origin. Spring owns identity, permissions and all writes. Only Spring accesses PostgreSQL. Personal financial responses must stay out of shared caches.

| Backend module | Responsibility |
|---|---|
| Identity | Resolve verified identity to owner and enforce access |
| Accounts and ledger | Own account records, balanced postings, reversals and transfer rules |
| Budgeting | Own pockets, allocation movements and coverage checks |
| Imports and reconciliation | Normalize reviewed rows, match existing entries, compare closing balances |
| Reporting | Read committed entries and movements, group by local date and category |
| Privacy | Export, retention, deletion and redacted operational events |

Manual entry and reviewed imports call the same posting service. A future connector could submit the same normalized records. Keep live bank integrations outside this repository for V1.

## 5. Logical database design

One private book per user. Use UUID identifiers, owner-scoped composite foreign keys and uniqueness constraints. The authenticated server session supplies the owner. Store PKR amounts as integer paisas in BIGINT. Serialize monetary integers as strings over JSON. Use business dates for statement activity and UTC timestamps for system events.

| Relation | Main fields and rules |
|---|---|
| users | id, identity issuer, subject, created time. Unique issuer and subject pair |
| ledger_accounts | id, owner, name, class, subtype, archived time. Classes include asset, opening equity, income and expense. Only asset accounts appear as money held |
| categories | id, owner, label, income or expense kind, archive time |
| journals | id, owner, effective date, description, kind, request key, payload fingerprint, reversal reference, creation time. Unique owner and request key. At most one reversal per original |
| postings | id, owner, journal, ledger account, signed paisas, optional category. Debit positive and credit negative. No zero entries |
| pockets | id, owner, name, archived time. Reserve one system pocket for unassigned per owner |
| pocket_movements | id, owner, operation key, pocket, signed paisas, effective date, optional journal. A pure allocation has equal and opposite movements and no journal |
| import_batches | id, owner, asset account, content fingerprint, row counts, confirmed time. Unique account and fingerprint |
| import_rows | batch, row number, owner, optional reliable external ID, match fingerprint, decision, linked posting. Unique batch and row number. A match can link to an existing posting |
| reconciliations | id, owner, asset account, closing date, stated balance, recorded time, review status |
| audit_events | owner, action, result, time and opaque reference. Exclude transaction descriptions, file contents, tokens and credentials |

### Accounting controls

1. Every journal has at least two postings whose signed amounts sum to zero. Salary debits bank and credits income. Opening balances credit opening equity for positive assets. A withdrawal debits cash and credits bank. A purchase debits expense and credits the paying asset.
2. Total tracked assets equal the sum of all pockets including unassigned. For each journal the pocket movement total equals its net asset change. A pure allocation changes neither assets nor income. Derive balances from committed records in V1.
3. Use one database transaction for a command, including postings, movements, source links and audit metadata. Serialize writes per owner by locking the owner row, then recompute availability. A repeated request key with identical input returns the previous result. Reject conflicting reuse. Roll back the whole confirmed batch on any failure.
4. Enforce cross-row balance checks at commit with deferred constraint triggers and test them directly. Restrict posted records to append-only corrections during normal use. Account erasure uses a separate controlled deletion path. Recheck historical coverage during corrections and flag any deficit.
5. Index journals by owner, effective date and ID, postings by owner and account and by journal, movements by owner and pocket and date, and import rows by owner and match fingerprint. Validate representative monthly reports with execution plans before adding more indexes.

## 6. Non-functional release targets

These are engineering targets to test, not measured results or certifications.

| Area | Pilot gate |
|---|---|
| Integrity | No unbalanced commits, duplicate postings from retries, or partial imports under concurrent and injected-failure tests |
| Privacy | No bank credentials or raw statements collected. No third-party trackers on financial screens. Keep only approved fields. Publish what is stored, how to export and when it is deleted |
| Security | HTTPS, secure HttpOnly SameSite session cookies, CSRF protection, rate limits, server validation and owner checks on every resource. Run cross-user tests and review dependencies and secrets before inviting users |
| Performance | On a documented staging setup with 10 active users and 10,000 transactions per user, target p95 dashboard API latency under 500 ms. Preview 1,000 CSV rows in under 3 seconds on a named test device. Cap the first CSV format at 2 MB and 1,000 rows |
| Accessibility | Target WCAG 2.2 AA on core flows. Test keyboard navigation, visible focus, labels, non-color warnings, tabular chart equivalents and 360 px width |
| Recovery | Encrypted daily backups. Pilot recovery targets of at most 24 hours of data loss and 4 hours to restore. Test restoration on isolated infrastructure before accepting personal records |
| Retention | Proposed deletion from active storage within 7 days and backup expiry within 30 days. Verify provider settings and replay erasures after restore. Confirm privacy obligations before inviting real users |
| Operations | Separate development, staging and pilot data. Capture redacted error counts, latency, request IDs and failed imports. Use fictional records in demos, fixtures and public screenshots |

Use the [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) as a security review checklist and the [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) when reviewing input limits. Review [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) when translating this logical model into migrations.

## 7. Delivery plan

Estimated 12 weeks of part-time work for one developer. Re-estimate after discovery and the first complete workflow.

| Weeks | Milestone | Evidence needed to proceed |
|---|---|---|
| 1 | Interviews, statement format check and low-fidelity prototype | Document user problem, input format decision and observed comprehension |
| 2 | Repository setup, identity, migrations and CI | Two isolated users can create private accounts. Clean installations pass automated tests |
| 3–4 | Ledger and transaction history | Opening balance, salary, expense, refund, transfer, reversal and simultaneous submission tests pass |
| 5–6 | Pockets and dashboard | Demonstrate the complete worked example on mobile and desktop, including overspending |
| 7–8 | One statement format and reconciliation | Overlapping files, identical legitimate purchases, reimports, prior manual entries and transfers reconcile correctly |
| 9 | Monthly reporting, CSV export and deletion | Report totals trace to journals. Test exported text for spreadsheet formula injection. Verify erasure |
| 10 | Pilot readiness | Restore a backup, run load and access tests, review privacy and fix launch blockers |
| 11–12 | Invite-only pilot and portfolio demo | Observe activation, record issues, publish only synthetic demo data and verified claims. Evaluate 14-day returns once participants qualify |

Start with the five interviews. Ask “When you last got paid, how did you decide what you could spend?” Then ask them to explain a recent cash withdrawal and how they update their records. Show the PocketWise example only after hearing their existing process.

Release decision after one pay cycle: if people trust the totals and repeat the workflow, improve the most frequent inconvenience. If they stop because importing is difficult, investigate formats and frequency before investing in more dashboard features. Keep Connected and for Banks as separate future projects.
