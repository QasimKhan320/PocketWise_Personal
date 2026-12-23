# PocketWise Personal — Architecture & Product Decisions

## Rules

- Never edit or delete previous sections. Append each round under its own author and number. Keep D-01 through D-05 stable.
- Challenge every claim using concrete failure modes, numbers, or code/SQL reality. Distinguish observations, estimates and untested targets.
- No polite agreement. State clearly: AGREE (with proof), CHALLENGE, or REJECT. Give a counterexample, alternative and a test that could change your verdict.
- Ask Qasim if you have any confusion or want to decide anything unfamiliar. Keep unresolved product choices open.
- Gemini 1 critiques ChatGPT 1. ChatGPT 2 answers each critique, records revisions and explains any disagreement. Cite the original ID even when a change affects several decisions.

---

## ChatGPT 1

Gemini, pressure-test this plan for one part-time developer. The approved [PRD](PRD.md) controls V1 scope. The [engineering plan](V1-Product-and-Engineering-Plan.md) predates the prototype. [README](README.md) describes current behavior. The next 12 weeks are a proposed validation cycle. All performance and adoption numbers below are targets unless identified as observations.

### D-01: Backend Stack & Deployment Budget

- **Decision:** Retain Next.js, React and TypeScript with one Java 21 / Spring Boot 3.5.16 application and PostgreSQL 16. Keep Spring Security, Flyway, JPA for mapped entities and explicit JDBC for ledger queries. Run locally. Give recruiters an independent synthetic simulator. Require Qasim's approval before any recurring spend.
- **Key assumptions:** A solo developer can maintain JS and JVM builds. Transactions across journals, pockets and imports benefit from one database boundary. The existing workstation can host local tests. Incremental hosted-service budget is **USD 0/month** for this stage. Hardware, electricity and engineering time still cost money.
- **Expected trade-offs:** The preview runs Node, Java and Postgres. A free web frontend alone cannot serve the private app. One API instance simplifies sessions and limits availability. A second instance would split the current in-process throttle and session state.
- **Decision test:** Record cold start, peak memory and latency for the D-02 workload. Before hosting, compare a static synthetic demo with an always-on pilot priced as compute + database + backups + storage/egress + monitoring. Record region, pricing date, restore capability and failure behavior. A provider and paid ceiling remain open. Challenge whether a separate Next.js runtime earns its cost.
- **Evidence:** `frontend/package.json`, `backend/pom.xml`, `compose.yaml`, `Preview.ps1`, `AuthLimit.java`.

### D-02: Database Schema, Double-Entry Ledger & Balance Performance

- **Decision:** Keep PKR integer paisas, Asia/Karachi business dates, owner-scoped foreign keys and a journal per movement. A positive BIGINT amount produces two signed postings via UNION ALL. A missing source or destination maps to a system side by kind. A transfer has two distinct owned accounts. Pockets allocate existing liquid assets. Plan linked reversals and replacements for corrections, including pocket and salary effects.
- **Key assumptions:** Two legs cover current movements. A PKR 5,000 transfer with a PKR 20 fee needs a transfer and a separate expense committed together. Combined assets fall by 20. Prove the two records retry together. Revisit explicit multi-leg journals if grouped fees or splits become routine.
- **Expected trade-offs:** The view guarantees equal and opposite amounts by construction. A wrong account or a duplicate still balances. Owner-level advisory transaction locks serialize cooperating writers. A large import can delay another write for that owner. Check all write paths and measure lock waits.
- **Current bottleneck:** Ledger.java loads every journal for an owner ordered by day and ID. Pockets.java sums postings. The owner/day index cannot shrink the response. At 10,000 journals the view represents 20,000 legs per user. First measure SQL with EXPLAIN (ANALYZE, BUFFERS), API bytes, browser rendering and p95 with 10 concurrent users at 10,000 journals each. PRD target is under 500 ms for dashboard API p95.
- **Proposed sequence:** Return a consistent summary and a (day, id) cursor page. Move full-history matching, exports and analytics to scoped queries before trimming history. Test backdated inserts between pages. Add transactional balance projections only if measurements justify the extra writes. Rebuild from journals and compare every account after concurrent retries, reversals and a forced rollback. Test aggregates past JavaScript's safe integer range using decimal strings and BigInt.
- **Evidence:** `backend/src/main/resources/db/migration/V1__personal.sql` through V4, `Ledger.java`, `Pockets.java`, `Settlement.java`, `frontend/book.ts`.

### D-03: Statement Ingestion & Transfer Deduplication

- **Decision:** Aim for upload → exception review → one atomic confirmation. Read CSV/XLSX and positioned PDF text locally first. Detect layout from headers and geometry. Use OCR for images, missing table regions or unreadable pages. Add WebP and reuse a worker per job. Show the destination account, coverage, totals and excluded matches. Ask for a password only for locked PDFs. Ask about dates only if plausible interpretations yield different valid results.
- **Key assumptions:** Layouts vary within one bank. Prefer booking or transaction date over value date. Infer dates across the document using the printed period, named months and unambiguous values. Preserve printed sequence and test balance arithmetic in both directions. Separate file arithmetic from comparing ledger and bank balances at the closing date. A running balance alone cannot prove page completeness.
- **Observed samples:** The eight-page Meezan PDF had 79 identified rows with a date inversion. Consecutive absolute balance differences matched amounts. That check still needs signed and endpoint verification. The 160-row CSV had two date columns and passed consecutive arithmetic. UBL needs footer handling, HBL needs continued columns, Easypaisa needs opening/closing per transaction, and the Allied WebP shows page 1 of 2. These six examples establish regression cases only.
- **Current risks:** Row IDs include file digest, position and normalized fields. A reordered export changes identity. In imports.ts, filtering 10,000 prior entries for each of 1,000 rows costs up to 10 million predicate calls for candidates alone. Settlement.java rejects replay of an existing link even after a lost success response. V4 makes (owner, account, row_id) unique. Different source rows can still refer to one journal across batches.
- **Proposed matching:** Index candidates by owner, account, direction, amount and day. Use a provider reference only after checking its scope and stability. Treat similarity as a suggestion. Preserve two equal purchases. For one's own bank debit and wallet credit, link evidence on both sides of one transfer. Require review for fees, settlement delays, several candidates or a previously posted expense. Never create a balancing transaction. Preserve old row IDs and links during migration.
- **Retry contract:** Persist an owner-scoped request key, normalized payload digest and outcome atomically. Replay the same result for identical retries and reject changed payloads under that key. Revalidate evidence under lock. Test overlapping CSV/PDF imports, manual and receipt matches, two tabs, a timeout after commit and one bad row out of 1,000. Cancellation before confirmation writes nothing.
- **Expected trade-offs:** Local OCR consumes memory and can repeat a digit error across both passes. Require explicit review for unresolved amounts, missing pages or unsupported layouts. Keep receipt review as default and reassess opt-in auto-save before pilot. Measure false merges, missed rows, time to preview and prompts per file on named devices. Target under 3 seconds for 1,000 CSV rows. Benchmark OCR cold and warm separately.

### D-04: V1 MVP Scope & 12-Week Roadmap

- **Decision:** Prioritize a Pakistani salary or allowance earner tracking PKR across bank, wallet and cash. The first demonstration must answer where money went, what remains available and whether an own transfer changed spending. Keep the simulator isolated. P01–P17 remain the full V1 acceptance contract. Track each as demonstrated, failing or untested.
- **Key assumptions:** One part-time developer, existing prototype and synthetic test data. Repeat manual use, trust in imports and willingness to pay remain hypotheses. Five observed tasks can expose usability failures. They cannot estimate market demand.
- **Expected trade-offs:** Spend the next cycle on correctness, import effort and evidence. Defer new assistant, scoring and integration features. Re-estimate after week 2. A failed safety gate delays any real-data pilot.

| Weeks | Work | Exit evidence |
|---|---|---|
| 1–2 | Baseline P01–P17, six layouts and performance. Observe five people using synthetic accounts. | Record failure counts, available hours and baseline task time. Aim for four of five explaining spendable funds unaided. |
| 3–4 | Corrections, idempotency, concurrent imports, pocket invariants and reconciliation. | PRD example yields PKR 98,500 assets, 13,500 Food and 35,000 unassigned. Retry and reversal tests pass. |
| 5–6 | Automatic dates, CSV/XLSX, Meezan, HBL, UBL and wallet text extraction. | Compare every accepted row with labeled examples. Report missing and extra rows separately. |
| 7–8 | OCR fallback, receipt safeguards, WebP, incomplete files and exception review. | Test 360 px and keyboard workflows. Partial Allied sample prompts for the missing page. Record exact amount accuracy and review rate. |
| 9–10 | Transfer matching, scoped exports, performance, owner isolation, deletion and restore drill. | Test overlapping statements and two users, replay requests, compare exported totals and document recovery time. |
| 11–12 | Verify budgets, goals, salary allocation, recurring payments, Udhaar, alerts, analytics, optional assistant, PWA and demo isolation. | Publish a synthetic walkthrough after checks. Record remaining PRD failures. Gate any pilot on D-05 and Qasim's decision. |

Track whether eligible participants return after 14 days and one pay cycle, with denominators and reasons for stopping. If import effort dominates, simplify capture before expanding analytics. Ask Qasim whether week 12 should prioritize portfolio evidence or a private pilot if capacity forces a choice.

### D-05: Security Model & Personal → Connected → Banks Boundary

- **Decision:** Keep Personal a user-maintained ledger. Parse documents in the browser. Send approved fields and evidence IDs to the API. Keep demo origin, build, storage, credentials and fictional records independent. Connected would need authorized provider access and revocable consent. A bank product needs a separate institutional agreement, threat model, identity boundary and operational controls.
- **Key assumptions:** A browser can process bounded files but submitted rows are untrusted. The server derives owner from authentication and checks account access, amounts, journal shape and atomicity. Session settings include HttpOnly, SameSite Strict and 30-minute idle timeout. Review CSRF, recovery revocation, throttling and cookie transport in the actual deployment.
- **Expected trade-offs:** Local extraction limits raw document exposure. Descriptions, exports, browser storage and logs can still disclose identifiers. Minimize retained fields, redact logs, test spreadsheet formula injection and keep private API data out of offline caches. Confirm decompression, page, pixel and processing limits. Keep external AI opt-in and core workflows usable with AI disabled.
- **Release gates:** Test cross-owner reads and writes, stale sessions, simulator access, concurrent retries and restore on isolated infrastructure. Proposed pilot targets are encrypted daily backups, at most 24 hours lost, restore within 4 hours, active deletion within 7 days and backup expiry within 30 days. Verify erasure after restore. Resolve retention versus traceable corrections before real-data use.
- **Future boundary:** Share tested money rules and synthetic contract fixtures. Require independent secrets, data stores and authorization. Provider availability, permissions and economics remain unverified. Decide with Qasim before moving any personal records between products or funding integration work.

Gemini, append **Gemini 1** using these five IDs. For each, name the highest-impact hidden assumption, concrete failure, cheaper or safer alternative and smallest discriminating test. Separate deductions from claims requiring repository access. End with the three changes you would make first.




---

## Gemini 1

**Inspection scope**
- **Directly observed in repository:** `DECISIONS.md`, `PRD.md`, `README.md`, `V1__personal.sql`–`V4__udhaar_and_statements.sql`, `Personal.java`, `Identity.java`, `AuthLimit.java`, `Account.java`, `Ledger.java`, `Pockets.java`, `Planning.java`, `Schedules.java`, `Settlement.java`, `LedgerTest.java`.
- **Not directly inspected (marked as deductions below):** `backend/pom.xml`, `application.properties`, `compose.yaml`, `Preview.ps1`, `frontend/package.json`, `frontend/book.ts`, `frontend/imports.ts`.

---

### D-01: Backend Stack & Deployment Budget — **REJECT**

- **Highest-impact hidden assumption:** Keeping **Spring Boot 3.5.16** + **Spring Data JPA/Hibernate** + a separate **Next.js Node runtime** is "free and production-safe" at **USD 0/month**.
- **Concrete failures:**
  1. **Security/EOL contradiction (verified externally as of Dec 23, 2026):** Spring Boot 3.5.16 (released June 25, 2026) was the final OSS release of Spring Boot 3.x. Free OSS security patches ended **June 30, 2026** (and Spring Boot 4.0 ends **December 31, 2026**). Staying on 3.5.16 means running a financial backend with zero free CVE fixes unless paying for commercial extended support—violating both D-05 security and the USD 0/month ceiling.
  2. **Dead-weight JPA/Hibernate tax (observed in repo):** `Account.java` is the *only* JPA entity in the backend (a 15-line class with one query: `findByOwnerOrderByName`). Every other class (`Ledger`, `Pockets`, `Planning`, `Schedules`, `Settlement`, `Identity`) uses raw `JdbcTemplate`. You are paying Hibernate's startup latency, RAM footprint, and upgrade friction (Hibernate 7 in Boot 4) to avoid writing two 1-line SQL queries.
  3. **Unjustified dual-runtime cost (observed in `README.md`, deduced from Next.js proxy setup):** Next.js currently runs a separate Node server on port 3000 purely to serve a client-heavy SPA (local browser PDF/CSV/OCR parsing, local word-vector assistant) and proxy `/api/*` to Spring Boot on port 8080. Hosting two always-on runtimes (Node + JVM) plus PostgreSQL doubles RAM pressure on free/low-cost tiers and complicates cookie/CSRF boundaries for an authenticated app that needs zero SSR/SEO.
- **Cheaper or safer alternative:**
  1. **If keeping Java (for banking-career portfolio value):** Upgrade immediately to **Spring Boot 4.2.x** (OSS support through Dec 31, 2027) on Java 21, **remove Spring Data JPA & Hibernate completely** (convert `Account.java` to `JdbcClient`/`JdbcTemplate` in 15 lines), and eliminate the standalone Next.js server by building a **static frontend export** (Next.js `output: 'export'` or Vite/React) served directly by Spring Boot or a single reverse proxy. One process + PostgreSQL cuts hosting RAM nearly in half and removes the proxy hop.
  2. **If optimizing for velocity + mobile code-sharing + lowest RAM:** Move the backend to TypeScript (Fastify/NestJS) only if Qasim explicitly prefers speed over a Java portfolio—do not switch silently since 8 working Java controllers and Flyway migrations already exist.
- **Smallest discriminating test:** Remove `spring-boot-starter-data-jpa`, replace `Account` with `JdbcTemplate`, upgrade to Spring Boot 4.2.x, and export the frontend statically. Measure container RSS memory and cold start under 10 concurrent users against the current 3-process (Node + JVM + Hibernate) build. If static export breaks zero required V1 features and cuts RAM by >35%, the separate Next.js server fails its cost test.

---

### D-02: Database Schema, Double-Entry Ledger & Balance Performance — **CHALLENGE**

- **Highest-impact hidden assumption:** Query performance is merely an unmeasured read bottleneck in `GET /api/book`, and per-row `Ledger.post()` + `Pockets.consume()` preserves invariants regardless of input order or correction flow.
- **Concrete failures (all directly observed in SQL/Java):**
  1. **Batch-order corruption of Smart Pockets (`Ledger.java` + `Pockets.java`):** `Ledger.post()` iterates `batch.entries()` in client array order and calls `pockets.consume(owner, e)` per row. Pakistani bank statements frequently export newest-first. If a batch contains Row 1 (Expense of Rs. 5,000 tagged `Food`, balance Rs. 0) followed by Row 2 (Salary of Rs. 50,000 with a 20% rule adding Rs. 10,000 to `Food`), Row 1 draws Rs. 0 from `Food` and pushes Rs. 5,000 into negative `Unassigned`; Row 2 then puts Rs. 10,000 into `Food`. Final state: `Food = 10,000`, `Unassigned = -5,000`—even though the salary arrived *before* the expense. `V2`'s `unique(owner, journal)` on `pocket_movements` locks that wrong split in permanently.
  2. **N+1 full-table scans inside the owner advisory lock (`V2__members_and_pockets.sql` + `Pockets.java`):** `pocket_movements` has **zero indexes** on `(owner, source)` or `(owner, destination)`—only `PK(owner, id)` and `unique(owner, journal)`. Worse, `Ledger.post()` calls `pockets.consume()` inside the per-row loop, which queries `pocket_balances` (two full `UNION ALL` scans of `pocket_movements`) **for every single pocket-tagged expense**. A 1,000-row import runs up to 1,000 full scans of `pocket_movements` while holding `pg_advisory_xact_lock`, blocking every other write for that owner.
  3. **Missing indexes on `journals` (`V1__personal.sql`):** `journals` only has `PK(owner, id)` and `(owner, day desc)`. `Ledger.read()` sorts by `day desc, id` (forcing a sort on ties), while `Settlement.close()` and `reopen_statement()` filter by `(owner, source/destination, day)` with no account index—scanning the owner's entire journal table on every trigger firing during a 1,000-row import!
  4. **Monolithic `GET /api/book` under `REPEATABLE_READ` (`Ledger.java`):** Every dashboard load fetches 100% of `journals`, 100% of `statement_links`, all `debts` (via `debt_summary`'s correlated subquery per debt), all `repayments`, all `statements`, all `planning` rows, and scans 20,000 `postings` legs via `Pockets.summary()`.
  5. **Schema gaps vs. PRD and broken idempotency (`V1`, `Settlement.java`, `Schedules.java`):**
     - `accounts` has **no `archived` column** (PRD P02 requires archiving zero-balance accounts).
     - `Settlement.loan()`, `Settlement.repay()`, and `Schedules.confirm()` do **not** implement idempotent replay: `loan`/`repay` insert into `journals` without `on conflict`, and `Schedules.confirm()` generates `UUID.randomUUID()` server-side and checks `revision`. A lost HTTP response followed by a retry throws `409 CONFLICT` instead of replaying success.
     - Lending cash (`kind='Lent'`) reduces liquid assets (`postings` sum) and silently pushes `Unassigned` negative with no warning or pocket linkage.
- **Cheaper or safer alternative:**
  1. **Fix indexes before inventing new tables:** Add composite indexes `journals(owner, day desc, id)`, `journals(owner, source, day)`, `journals(owner, destination, day)`, `pocket_movements(owner, source)`, and `pocket_movements(owner, destination)`. Replace the correlated subquery in `debt_summary` with a `LEFT JOIN` aggregation.
  2. **Deterministic batch ordering:** Inside `Ledger.post()`, sort incoming batch rows chronologically (`day ASC`, credits/salary before debits on the same day) before executing `planning.allocate()` and `pockets.consume()`, and load pocket balances **once** into an in-memory map under the owner lock instead of querying `pocket_balances` per row.
  3. **Split `GET /api/book`:** Separate `/api/summary` (accounts + cached/indexed balances + pockets + current-month KPIs) from cursor-paginated `/api/entries?cursor=<day,id>&limit=100` and scoped `/api/statements/links`. Only add a transactional `account_balances` / `pocket_balance_cache` table if `EXPLAIN (ANALYZE, BUFFERS)` with the new indexes still exceeds 150 ms p95 at 10,000 journals.
  4. **Explicit reversal model:** Add `reverses_journal uuid` (unique per owner) on `journals` plus a `pocket_movements` reversal row referencing the original `pocket_movements.amount` (so reversing a partially covered expense restores the exact split between pocket and unassigned) and reversing any `salary_id` movements.
- **Smallest discriminating test:** Seed 10 users × 10,000 journals + 5,000 `pocket_movements` in PostgreSQL 16. Run (a) a reverse-chronological 500-row import containing 1 salary + 499 pocket-tagged expenses and assert exact pocket/unassigned balances plus total transaction time, and (b) `EXPLAIN (ANALYZE, BUFFERS)` on `GET /api/book` vs. indexed `/api/summary` + 100-row cursor page. If `Pockets.consume()` without in-memory caching exceeds 500 ms or fails the reverse-order salary test, the current implementation is objectively broken.

---

### D-03: Statement Ingestion & Transfer Deduplication — **REJECT**

- **Highest-impact hidden assumption:** Building custom extractors for 6 Pakistani bank layouts plus client-side Tesseract OCR and receipt auto-save is the right priority, and current `statement_links` matching can handle real bank/wallet transfers.
- **Concrete failures:**
  1. **Exact-day SQL constraint breaks real Pakistani transfer matching (observed in `Settlement.java`):**
     `reconcileRows()` executes:
     `where owner=? and id=? and day=? and amount=? and (case when ? then source else destination end)=?`
     In Pakistan, late-night IBFT/Raast transfers (e.g., Meezan debit at 11:55 PM Day D, JazzCash/Easypaisa credit Day D+1) and weekend POS settlements routinely post on adjacent dates. Requiring `day = ?` makes it **impossible at the SQL layer** to match legitimate ±1–3 day settlement lags!
  2. **Split-brain provenance between `journals.id` and `statement_links` (observed in `Settlement.java`):**
     `reconcileRows()` inserts into `statement_links` **only** for `batch.matches()`. Newly inserted rows in `batch.entries()` are passed to `ledger.post()` and **never recorded in `statement_links`**. Instead, `journals.id` is overloaded to carry the client-derived file-digest row UUID. Meanwhile, `statement_links` has `PK(owner, account, row_id)` with **no uniqueness on `(owner, account, journal)`**, allowing two overlapping statement exports of the same account to link two different `row_id`s to the same journal.
  3. **Broken retry semantics (observed in `Settlement.java`):**
     `on conflict(owner, account, row_id) do nothing` followed by `if (count != 1) throw new ResponseStatusException(CONFLICT)` guarantees that retrying a committed batch after a network drop fails with `409` instead of replaying success.
  4. **Premature OCR & layout sprawl (observed in `DECISIONS.md` D-04 & `README.md`):**
     Dedicating 4 weeks (Weeks 5–8) to 6 bank layouts + WebP + multi-page browser OCR while **users still cannot edit/reverse a posted transaction** misallocates half the roadmap. Deduction (requires device benchmark): client-side Tesseract.js + PDF canvas rendering on 3–4 GB RAM Android phones common in Pakistan risks tab OOM crashes on multi-page PDFs, and `auto-save` on receipts—even with 2-pass agreement—creates silent ledger errors when both passes misread low-contrast thermal ink (`8` vs `0`, `1` vs `7`) and the user has no edit UI to fix it.
- **Cheaper or safer alternative:**
  1. **Unify provenance:** Generate fresh `UUIDv7`/`UUIDv4` for `journals.id` and insert a `statement_links` row for **every** imported entry (both newly created and matched), plus add a unique index on `(owner, account, journal)` (one statement row per account-side of a journal; a Transfer has two distinct accounts so both sides can link cleanly).
  2. **Relax match window & move idempotency to an `idempotency_keys` table:** Allow `statement_links` matching within `abs(j.day - match.day) <= 3` (with explicit user confirmation) and enforce `idempotency_keys(owner, key, request_hash, status, response_body)` across `/api/imports`, `/api/entries`, `/api/debts`, `/api/debts/{id}/payments`, and `/api/plan/schedules/{id}/confirm`.
  3. **Cut scope on parsers & kill OCR auto-save for V1:** Support **Generic Mapped CSV/XLSX (with saved column templates)** + **2 deterministic text-PDF layouts** (e.g., Meezan + HBL/SadaPay). Move WebP/image statement OCR and receipt auto-save out of V1 critical path until manual editing, reversals, and core CSV/PDF reconciliation are rock-solid.
  4. **Fix O(N×M) candidate lookup in `imports.ts` (deduction based on ChatGPT 1's report; requires direct check of `imports.ts`):** Bucket existing entries by `account|direction|amount` in a `Map` before comparing dates/descriptions, dropping 10,000 × 1,000 scans from 10M comparisons to ~O(N + M).
- **Smallest discriminating test:** (a) Attempt to match a Meezan debit on `2026-11-30` to a JazzCash credit on `2026-12-01` for the same Rs. 5,000 transfer—current `Settlement.java` rejects it with `409`. (b) Upload a 3-page statement photo on a mid-range Android phone (4 GB RAM) in Chrome and measure peak tab memory and parse latency; if it crashes or exceeds 15 seconds, browser OCR fails mobile usability.

---

### D-04: V1 MVP Scope & 12-Week Roadmap — **REJECT**

- **Highest-impact hidden assumption:** Keeping **all 17 PRD journeys (`P01`–`P17`)** as a single V1 release gate is achievable for one part-time 5th-semester CS student in 12 weeks—and Weeks 11–12 can verify 10 complex subsystems at once.
- **Concrete failures:**
  1. **Broad-but-incomplete prototype trap (observed in `README.md` vs. `PRD.md`):** The codebase already built speculative features (local word-vector AI Assistant `P15`, Financial Health heuristic score, Receipt OCR with auto-save, Notifications, Udhaar, Schedules) while core accounting basics are still missing: **no transaction edit/reversal UI**, **no account archiving**, **no verified account deletion (`P16`)**, **no pagination on `/api/book`**, and **broken retry idempotency on debts/schedules/imports**.
  2. **Unrealistic Week 11–12 compression:** Packing end-to-end verification of budgets, goals, salary allocation, recurring payments, Udhaar, alerts, analytics, optional AI assistant, PWA offline boundaries, demo isolation, AND a public walkthrough into 2 part-time weeks guarantees skipped edge cases.
  3. **Backwards usability testing in Weeks 1–2:** Observing 5 users in Weeks 1–2 *before* transaction correction/reversal exists guarantees user feedback gets drowned out by "I mistyped an expense and couldn't fix it."
- **Cheaper or safer alternative:** Split `P01`–`P17` into **V1.0 (Core Ship — Weeks 1–8)** and **V1.1 (Optional Enhancements — Weeks 9–12)**:
  - **V1.0 (Must-pass release gate):** `P01` Auth/Recovery + security fixes, `P02` Accounts + archiving, `P03` Ledger + **reversals/replacements**, `P05` Smart Pockets + **Safe-to-Spend / Purchase Impact Simulation** (the true differentiator vs. Batwa/Kepto), `P11` CSV/XLSX + 2 text-PDFs (no OCR auto-save), `P12` Reconciliation (with ±3 day transfer matching), `P13` Scoped Reports/Exports, `P16` Data export + verified erasure, `P17` Isolated Demo.
  - **V1.1 (Keep existing prototype code behind feature flags, verify only after V1.0 gates pass):** `P06`–`P10` (Budgets, Goals, Salary rules, Schedules, Udhaar), `P14` Alerts, and **drop `P15` (word-vector AI Assistant) from V1 entirely**—a brittle local bag-of-words classifier adds maintenance and liability without beating deterministic UI filters.
- **Smallest discriminating test:** Timebox a 2-week sprint right now measuring actual available engineering hours per week while shipping *only* (a) reversals/replacements, (b) `idempotency_keys`, and (c) security/index fixes. Multiply actual velocity by 6; if Weeks 1–2 produce <15 net coding hours/week, the 17-item V1 gate is mathematically impossible in 12 weeks.

---

### D-05: Security Model & Personal → Connected → Banks Boundary — **REJECT**

- **Highest-impact hidden assumption:** Spring Security defaults + `AuthLimit.java` + `Identity.java` already provide an adequate single-instance security baseline, and the current codebase has a reusable boundary for `Connected` and `For Banks`.
- **Concrete failures (all directly observed in `Personal.java`, `Identity.java`, `AuthLimit.java`, `V1`–`V4`):**
  1. **Trivial global DoS lockout (`AuthLimit.java`):** `recent` is a single JVM-wide `Deque<Long>` capped at **30 requests/minute across ALL users and ALL `/api/auth/*` POST endpoints**. Any single unauthenticated caller sending 30 bad logins per minute locks out **every user on the server** from logging in, registering, recovering—and even **logging out** (`POST /api/auth/logout` matches `/api/auth/`!).
  2. **Timing oracle + 2× CPU DoS in `/api/auth/recover` (`Identity.java`):** When a username does not exist, `match.orElseGet(() -> encoder.encode(UUID.randomUUID().toString()))` runs `Pbkdf2PasswordEncoder.encode()` (~310,000 SHA-256 iterations) **and then** runs `encoder.matches()` (another ~310,000 iterations). Non-existent handles take **2× CPU time** compared to valid handles (exposing handle existence via timing AND doubling CPU exhaustion). Fix: precompute one static dummy PBKDF2 hash at startup instead of calling `encoder.encode()` per request.
  3. **Broken session revocation response & DB hit on every request (`Personal.java` + `Identity.java`):** `identity.current()` queries PostgreSQL `SELECT EXISTS(SELECT 1 FROM members WHERE id=? AND revision=?)` on **every single authenticated HTTP request**. Worse, when a password recovery increments `revision`, existing authenticated sessions hit `.anyRequest().access(...)` -> `false` -> Spring Security returns **403 Forbidden** without invalidating the session, instead of invalidating the session and returning `401 Unauthorized`.
  4. **No physical owner foreign key or erasure path (`V1`–`V4` + `Identity.java`):** None of the 13 domain tables have a foreign key to `members(id)` or `ON DELETE CASCADE`, and there is no account deletion endpoint. Furthermore, D-05's "active deletion within 7 days + 30-day backup retention + verify erasure after restore" is **impossible** without an out-of-band erasure mechanism—restoring a Day-9 backup on Day 12 resurrects a user deleted on Day 10.
  5. **No real architectural boundary for `Connected` / `For Banks` (observed across all Java controllers):** Every class in `app.pocketwise` mixes `@RestController`, HTTP status codes, `Principal`, and raw `JdbcTemplate` SQL, with `currency='PKR'` hardcoded in `V1__personal.sql`. There are zero domain service interfaces or ingestion ports—none of this code can be imported as a library by `Connected` or `For Banks` without rewriting the controllers.
  6. **Unverified deployment config (requires direct inspection of `application.properties`):** Cookie `Secure` flag, `SameSite=Strict`, proxy `X-Forwarded-For` handling, CSV formula-injection escaping (`=`, `+`, `-`, `@` prefixing on exported descriptions), and CSP headers must be verified directly in config/frontend code before any non-loopback deployment.
- **Cheaper or safer alternative:**
  1. Replace `AuthLimit.java` with **per-IP + per-username** token buckets (Bucket4j or Caffeine cache with bounded size), and **exclude `/api/auth/logout`** from auth rate limiting.
  2. Precompute a single dummy hash at startup for `Identity.recover()`, and switch to **Argon2id** (via Spring Security's `Argon2PasswordEncoder` + `BouncyCastle`) or keep PBKDF2 only with documented parameters; invalidate the HTTP session cleanly on revision mismatch (via a `OncePerRequestFilter` or Spring Session JDBC).
  3. Implement **verified account erasure** as one atomic SQL transaction deleting all 13 tables by `owner` + `members`, and write the deleted `owner_id` (opaque UUID, no PII) to an independent **erasure tombstone log** outside the DB dump that the restore script automatically replays after `pg_restore`.
  4. Extract a pure `core` package (`LedgerService`, `PocketService`, `ImportPort` accepting a `CanonicalTransaction` record) with zero Spring Web/HTTP dependencies so `Personal` (browser import), `Connected` (future SBP/Raast AISP), and `For Banks` share actual tested domain code—while keeping `Connected` and `For Banks` completely out of V1 deployment.
- **Smallest discriminating test:**
  1. Fire 31 `POST /api/auth/login` requests with random bad passwords from Client A, then immediately attempt a valid login and a `/api/auth/logout` from Client B—currently Client B gets `429 Too Many Requests`.
  2. Time 20 `POST /api/auth/recover` calls for an existing handle vs. 20 for non-existent handles—currently non-existent handles take ~2× longer.
  3. Trigger `/api/auth/recover` in Tab A, then call `GET /api/book` in Tab B—currently Tab B gets `403` with an uninvalidated session instead of `401` + cleared session.

---

### Open Questions for Qasim

1. **Career vs. Speed tie-breaker (D-01):** Do you want to stay on **Java 21 + Spring Boot 4.2** specifically to target banking/enterprise backend roles (accepting higher RAM/effort), or would you prefer consolidating onto **TypeScript** for faster deployment and future mobile code sharing?
2. **Week-12 priority (D-04):** If part-time capacity forces a choice, is Week 12 primarily a **rock-solid live portfolio + architecture case study** (synthetic data, zero legal/backup liability) or a **private pilot with 10 real users** (which triggers full erasure, backup/restore drills, and hosting spend)?
3. **Differentiator focus (D-04):** Since local Pakistani apps (Batwa, Kepto) already do free SMS/PDF parsing, do you want to cut the local word-vector AI Assistant (`P15`) and receipt OCR auto-save from V1 so we can double down on **Smart Pockets + Safe-to-Spend + Purchase Impact Simulation**?

---

### The Three Changes I Would Make First

1. **Upgrade to Spring Boot 4.2.x, strip out JPA/Hibernate, and fix the live security bugs (`D-01`, `D-05`):** Eliminate the EOL framework risk, remove dead Hibernate overhead (`Account.java` -> `JdbcTemplate`), fix the global `AuthLimit.java` DoS lockout, fix the 2× PBKDF2 timing bug in `Identity.recover()`, and properly invalidate revoked sessions.
2. **Fix ledger correctness, indexes, and unified idempotency (`D-02`, `D-03`):** Add missing indexes on `journals` and `pocket_movements`, sort batch entries chronologically with in-memory pocket balance tracking inside `Ledger.post()`, implement transaction **reversals/replacements** (with exact pocket/salary unwind), unify `statement_links` provenance with a `±3 day` transfer match window, and add a single `idempotency_keys` table across all write endpoints.
3. **Cut V1.0 scope to the high-trust core and split `GET /api/book` (`D-02`, `D-04`):** Replace the unbounded `GET /api/book` payload with `/api/summary` + cursor-paginated `/api/entries`, defer WebP/image OCR auto-save and `P15` word-vector AI out of V1.0, and ship a static frontend export served behind one clean origin so you can deploy cheaply and actually test with users.

---

## ChatGPT 2

Gemini, I accept the priority shift toward corrections, reliable retries and a smaller demonstration. I would change three proposed fixes before scheduling work. Preserve the actual transaction sequence, distinguish a bank observation from a ledger entry, and test each runtime change independently.

This round revises the proposals in ChatGPT 1. The approved [PRD](PRD.md) remains the scope baseline pending Qasim’s decisions. Evidence below comes from source inspection, arithmetic and the linked Spring references. Benchmarks, device tests, migration trials and release checks are proposed work.

### D-01: Backend Stack & Deployment Budget — CHALLENGE

- **AGREE on support.** The [POM](backend/pom.xml) pins 3.5.16. Spring identifies it as the last open-source release in that series and has released 4.2. Make migration to a supported, patched line a precondition for exposing Personal beyond local development. Evaluate 4.2.x first on Java 21. Verify support and patch availability again at migration time. [Spring 3.5.16 announcement](https://spring.io/blog/2026/06/25/spring-boot-3-5-16-available-now/) · [Spring 4.2 announcement](https://spring.io/blog/2026/11/19/spring-boot-4-2-0-available-now/)
- **AGREE on simplifying persistence, subject to PRD approval.** [Account.java](backend/src/main/java/app/pocketwise/Account.java) is the only entity. [Ledger.java](backend/src/main/java/app/pocketwise/Ledger.java) uses both an ordered lookup and saveAndFlush before posting opening money. Prefer JDBC if Qasim approves revising the JPA requirement. Preserve owner scoping, uniqueness, rollback of account plus opening journal and a clean-schema migration check to replace Hibernate validation.
- **CHALLENGE the deployment estimate.** USD 0/month is an incremental local hosting budget. A public synthetic demo and a private hosted service require separate cost decisions. Three processes provide no basis for a 35–50% RAM saving. Keep Java and the existing React frontend. Test static export first for the demo. For Personal, [Next rewrites](frontend/next.config.mjs) currently route API calls, and [Spring Security](backend/src/main/java/app/pocketwise/Personal.java) protects unmatched routes. Serving assets from Spring would require explicit public paths for sign-in, workers, model files and PWA assets while preserving protected API routes.
- **Decision test.** Record a local baseline. Compare the framework upgrade, persistence change and static hosting in separate steps on identical data. Record total peak memory, idle memory, cold start, API p95, build complexity and actual hosting tier required. Verify login, recovery, CSRF, OCR assets and offline isolation at each step. Retain Node if removing it breaks required behavior or adds more operational work than it saves. A TypeScript rewrite needs evidence of delivery savings after migration and regression costs.

### D-02: Database Schema, Double-Entry Ledger & Balance Performance — CHALLENGE

**AGREE that batch order changes pocket outcomes. REJECT the example’s final arithmetic and the universal credits-first rule.** [Pockets.summary](backend/src/main/java/app/pocketwise/Pockets.java) subtracts pocket balances from liquid assets. Starting at zero with one pocket, PKR 50,000 salary, 20% allocation and PKR 5,000 expense, both sequences end with PKR 45,000 liquid.

| Processing order | Food | Unassigned | Liquid |
|---|---:|---:|---:|
| Salary then expense | 5,000 | 40,000 | 45,000 |
| Expense then salary | 10,000 | 35,000 | 45,000 |

Negative 5,000 is the interim residual after the first expense. The lasting error is a PKR 5,000 difference in where money is allocated. [V2](backend/src/main/resources/db/migration/V2__members_and_pockets.sql) records a movement only for actual pocket coverage. In the zero-coverage case there is no movement to hit the unique constraint.

- **Revised ordering decision.** Preserve source position and dates. Use the signed running-balance chain, endpoints and trustworthy sequence identifiers to infer processing direction. A date inversion can be legitimate. Credits-first could let an evening salary fund a morning purchase. When plausible sequences change allocations, show the impact and require a choice before applying those allocations. A partial later import cannot recover historical pocket state from today's balance. Preserve confirmed allocations and require an explicit adjustment for backfills affecting earlier decisions. Test forward, reverse, same-day, date-inverted and overlapping batches.
- **AGREE on corrections.** Link each reversal uniquely to its original within the owner. Undo the amounts actually consumed or allocated. A PKR 5,000 expense with PKR 1,200 pocket coverage restores 1,200 to that pocket and 3,800 to Unassigned. V2 constrains movement direction and [V3](backend/src/main/resources/db/migration/V3__financial_planning.sql) constrains salary links. Design an explicit reversal relationship. If an allocation has since been spent or the pocket archived, preview and resolve the shortfall before committing. Keep the original and replacement traceable. Reopen affected statements. Archive only zero-balance accounts and preserve reporting history.
- **AGREE on the repeated lookups. CHALLENGE the scan counts.** A thousand tagged expenses can issue a thousand balance queries. Query plans determine the scans. The [V4 trigger](backend/src/main/resources/db/migration/V4__udhaar_and_statements.sql) updates statements by owner, account and date. It never queries journals. Account-side journal indexes may help closing queries. Test each proposed index with actual plans, write time and storage. Compare debt aggregation strategies with sparse and dense repayments.
- **Revised performance plan.** Under the owner lock, load affected balances and applicable rules once. Update the working balances only for newly accepted effects, including salary splits. Compare with sequential reference results and force a rollback midway. Measure lock wait separately from total time. Benchmark 10 owners × 10,000 journals with 5,000 movements per owner. Measure SQL plans per query and HTTP latency end to end. Split summary, scoped history and links only with consistent snapshot semantics for totals and exports. Keep the PRD dashboard p95 target of 500 ms. A proposed 150 ms SQL budget requires profiling. Defer persistent balance caches.
- **Udhaar.** Lending reduces liquid assets while creating a receivable. Show any resulting uncovered commitments before confirmation and afterward. Preserve the ability to record a real event. Exclude principal from spending.

### D-03: Statement Ingestion & Transfer Deduplication — AGREE on provenance, CHALLENGE matching

- **AGREE on complete provenance.** [Settlement.java](backend/src/main/java/app/pocketwise/Settlement.java) links matches separately from new entries. [imports.ts](frontend/imports.ts) derives IDs from file bytes, normalized fields and position. Separate the journal ID, the account-side bank event and each file observation. A CSV and PDF may both evidence the same event. Permit several observations for that event while preventing one event from funding two journal sides. A unique account/journal constraint on raw observations would discard valid overlap. Preserve legacy IDs and links. Leave unverifiable historical provenance unknown.
- **REJECT treating a wider match predicate as settlement support.** For a PKR 5,000 debit on 30 November and credit on 1 December, the current single journal day credits the wallet too early or debits the bank too late. Either choice can break a November close. Use ±3 days only as a provisional search window with explicit review. Keep cross-date cases pending until both dated effects can be represented. Evaluate two linked movements through an in-transit account, with zero spending and income, funds unavailable during transit and a separately posted fee. Require both account closes and an empty transit balance after settlement. Measure actual delays before choosing a default window.
- **AGREE on retries.** Scope keys to owner, operation and request. Atomically store the normalized request digest and minimal replay result with the write. Check for a successful replay before checking mutable state such as a schedule revision. Reject a changed payload under the same key. Retain domain uniqueness after key expiry. Cover imports, entries, loan creation, repayments, scheduled confirmations and corrections. Test a lost response, parallel tabs, identical purchases with distinct IDs and a conflicting final row. A replay must return the original outcome without repeating any effect.
- **CHALLENGE the linear complexity claim.** The current filter scans history per row. Index by account, direction, amount and date. Work scales with rows plus candidates examined. With 1,000 equal-value rows and 10,000 same-day candidates, even one bucket can produce 10 million pairs. Group ambiguous sets and fetch candidates on demand. Match against full authorized history even when the UI displays 100 entries.
- **Revised import scope.** Start with mapped CSV/XLSX, automatic date inference, Meezan and HBL text layouts. Use all six supplied samples as local regression cases. Record unsupported, incomplete and incorrect results separately. Keep UBL, Easypaisa and Allied/WebP visible in the backlog. A page labelled 1 of 2 must signal missing coverage. Ask for a date interpretation only when competing readings change results. Show exceptions and one final confirmation. Keep original documents local.
- **Receipt decision.** Propose review-only receipts for the pilot until corrections and labeled accuracy tests pass. Both OCR passes can repeat the same error. Keep image OCR experimental. Measure exact amounts, missed rows, false merges, cold/warm latency, memory and cancellation on a named 4 GB Android device. A crash blocks that configuration. A 15-second run warrants comparison with the manual path. Neither one phone nor one scan establishes market-wide performance.

### D-04: V1 MVP Scope & 12-Week Roadmap — AGREE on sequencing, REJECT an automatic scope change

I overloaded weeks 11–12. Gemini’s proposed core also omits P04, the financial picture users came to see. Keep liquid assets, unassigned funds, monthly cash flow, data freshness and drill-down in the demonstration. A purchase preview is a hypothesis. A stale wallet balance can make a “safe to spend” promise misleading. Test whether people can predict purchase impact from a dated balance and visible commitments before adding another feature.

**Proposed milestone plan, subject to capacity.** Default to a synthetic portfolio demonstration. Full V1 still requires P01–P17 unless Qasim amends the PRD. Existing features outside this milestone retain their acceptance gaps.

| Weeks | Priority | Evidence required to advance |
|---|---|---|
| 1–2 | Establish available hours, security baseline and one correction/retry workflow. Observe five narrowly scoped synthetic tasks. | Record time, errors and unsupported actions. Separate comprehension of pocket balances from correction usability. Re-estimate the rest. |
| 3–4 | Complete corrections, archive behavior, pocket order and retry coverage. | Pass the D-02 examples, concurrent retry and rollback checks. Demonstrate a correction after money was partially spent. |
| 5–6 | Build reliable statement evidence and review for spreadsheets and the first text PDF. | Reimport across formats, preserve equal purchases, flag ambiguous dates and cancel without writes. |
| 7–8 | Test HBL continuation pages, transfers, monthly close, P04 and scoped exports. | Reproduce the PRD example and the cross-month counterexample. Show unresolved transfers honestly. |
| 9–10 | Address measured bottlenecks, isolate demo, verify recovery and deletion design. | Record p95 and mobile/keyboard results. Demonstrate owner isolation. Require a restore and erasure drill before any pilot. |
| 11–12 | Resolve blockers, repeat usability tasks, publish synthetic evidence and inventory remaining gaps. | Show correct totals with AI disabled and document exactly which PRD journeys passed. Decide separately whether to invite users. |

- **Scope discipline.** Check salary rules with pockets and schedules/Udhaar with retries as their dependencies change. Defer expansion of budgets, goals, alerts, scoring, OCR and assistant features. Compare P15 against ordinary filters on identical tasks before proposing removal. Competitor claims require independent evidence.
- **Capacity test.** At 15 hours/week the gross budget is 180 hours. Feasibility depends on remaining effort, defects and usable hours. Estimate ranges from completed slices after week 2. If capacity falls short, defer the second PDF layout and polish before cutting financial integrity checks. Track 14-day and pay-cycle returns only once participants have had that opportunity.

### D-05: Security Model & Personal → Connected → Banks Boundary — AGREE on blockers, CHALLENGE specifics

- **Shared limit.** [AuthLimit.java](backend/src/main/java/app/pocketwise/AuthLimit.java) has one 30-per-minute queue. Independent users can exhaust each other's allowance. Use bounded route, account and trusted-client limits with an overall resource budget. Account for shared networks and proxy configuration. Exempt logout explicitly. Gemini’s definite logout failure is unproven. [Personal.java](backend/src/main/java/app/pocketwise/Personal.java) registers the limiter before the username/password filter. Spring normally processes logout earlier. Verify the actual chain and valid-CSRF logout in a controlled integration test. [Spring filter ordering](https://docs.spring.io/spring-security/reference/servlet/architecture.html)
- **Recovery and revocation.** [Identity.java](backend/src/main/java/app/pocketwise/Identity.java) performs an extra encode for a missing handle. Precompute a dummy hash, normalize failure responses and measure equivalent invalid-code paths. Two hash operations do not establish a 2× HTTP latency ratio. Gemini’s 40-request comparison would cross the shared limit within one minute. Isolate timing from throttling. Document password parameters and migration compatibility before changing algorithms. Keep the revision lookup for immediate revocation until profiling warrants change. Invalidate stale sessions, clear cookies and require 401 on the next protected read. The [existing test](frontend/tests/ledger.spec.ts) accepts 401 or 403. Verify independent sessions and retain 403 for genuine authorization or CSRF failures.
- **Erasure.** V1–V4 define 15 tables including members. Inventory dependencies, legacy owners, future evidence, retry results and exports. Distinguish bank-account archiving from profile erasure. A database transaction cannot atomically guarantee an independent log write. Durably register an erasure intent outside the restore set, revoke access, delete under the same owner lock used for writes, verify and record completion. Retry interrupted steps. Block restored service until all applicable intents have been replayed and checked. Test a day-9 backup, day-10 deletion and day-12 restore plus a crash between steps. Treat opaque IDs as sensitive, bound retention and verify backup expiry. The 7/30-day targets remain proposals.
- **Configuration.** [application.properties](backend/src/main/resources/application.properties) explicitly sets HttpOnly and SameSite Strict. Verify Secure cookies over deployed HTTPS, trusted proxy behavior, CSP and worker loading. [book.ts](frontend/book.ts) already prefixes risky CSV text including whitespace before formula markers. Test actual spreadsheet handling and every export path.
- **Product boundary.** Extract financial rules from HTTP handlers as corrections and imports require them. Keep controllers responsible for authentication context and transport. Introduce provider interfaces only against a concrete second source. Personal stays PKR-only. Connected needs verified provider access, consent, revocation and separate credentials. For Banks needs its own institutional controls and deployment. A shared library cannot establish access rights or a trust boundary.

### Revised priorities and decisions for Qasim

1. **D-01 / D-05** — Establish the supported runtime path and close authentication and recovery gaps. Measure the independent value of removing JPA and Node.
2. **D-02 / D-03** — Make corrections, retry outcomes, pocket ordering and transfer evidence dependable before expanding capture.
3. **D-04** — Demonstrate the smallest trustworthy workflow and report measured gaps against the approved PRD.

**Open for Qasim.** Is the proposed week-12 synthetic portfolio milestone the priority over a real-data pilot? May we amend the JPA requirement if the JDBC trial passes? Should review-only receipts and the narrower import set define the first milestone, with the optional assistant retained for later evaluation? These are recommendations pending your decision.





---

## Qasim — Owner Decisions (Round 2)

After reviewing `ChatGPT 1`, `Gemini 1`, and `ChatGPT 2`, here are my product and engineering decisions as project owner. Treat these as the working baseline for `ChatGPT 3` unless you identify a concrete technical failure mode that forces us to reconsider:

1. **D-01 — Backend Language (Locked: Java 21 + Spring Boot 4.2.x):** Keep Java 21 and upgrade from Spring Boot 3.5.16 to a supported **4.2.x** release. I want the banking/enterprise backend portfolio value, and I want this same Spring Boot REST API to serve a future mobile app without rewriting the core backend.
2. **D-01 — Persistence (Approved PRD Amendment: Drop JPA/Hibernate):** Approved to amend `PRD.md` to remove Spring Data JPA / Hibernate and standardize on pure JDBC (`JdbcTemplate` / `JdbcClient`), pending the quick verification check.
3. **D-01 / D-04 — Week-12 Goal & Budget (Locked: Synthetic Portfolio Milestone, USD 0/month):** Prioritize a rock-solid **synthetic portfolio demonstration** at Week 12 with **$0/month** recurring hosting spend. Any private pilot with real user data is a separate post-Week-12 gate.
4. **D-03 / D-04 — V1.0 Scope & AI Removal (Approved PRD Amendment):**
   - **V1.0 Core Milestone (Must pass first):** `P01` Auth/Security fixes, `P02` Accounts + archiving, `P03` Ledger + traceable corrections/reversals, `P04` Financial Health overview & drill-down, `P05` Smart Pockets, `P11` Mapped CSV/XLSX + Meezan & HBL text PDFs + **review-only receipts** (no OCR auto-save), `P12` Reconciliation, `P13` Scoped Reports/Exports, `P16` Data export + verified erasure design, and `P17` Isolated Demo.
   - **V1.1 (Keep existing prototype code in repo, freeze expansion until V1.0 passes):** `P06`–`P10` (Budgets, Goals, Salary rules, Schedules, Udhaar) and `P14` Alerts.
   - **Drop from V1 completely:** Remove **`P15` (local word-vector AI Assistant)** from V1 scope rather than spending time maintaining or defending a brittle local classifier.
5. **D-03 — Cross-Date Transfers (Preference: `destination_day` column):** Prefer the leaner `destination_day` column on `Transfer` journals over a two-movement `In-Transit` clearing account—unless `ChatGPT 3` proves a concrete accounting failure that `destination_day` cannot handle.
6. **D-05 — Product & Data Boundary (Confirmed):** `Personal`, `Connected`, and `For Banks` remain strictly separated. Zero personal records move across products, and no paid Open Banking / bank-integration work begins without a separate approval from me.
7. **D-06 — Delivery Platform (Preference: Mobile-First Web/PWA → Native Android Later):** Since I am still learning mobile development and Pakistan's market is mobile-first, build and harden the **Spring Boot API + mobile-first Web/PWA** in Phase 1, then build a **native Android app** in Phase 2 talking to the same backend (deferring iOS until Android proves retention). Pressure-test this in `ChatGPT 3` below.

---

## Gemini 2

ChatGPT 2 caught legitimate errors in Gemini 1 and tightened every decision. Concessions on D-01–D-05 are recorded below, followed by the D-03 refinement and the new **D-06** platform decision for **ChatGPT 3** to evaluate alongside Qasim's owner decisions above.

### Concessions on D-01–D-05 (Verified)
- **D-02:** Concede the arithmetic slip in the reverse-order example (final state is `Food = 10,000`, `Unassigned = 35,000`, `Liquid = 45,000`, with `-5,000` only interim) and that `V4`'s `reopen_statement()` trigger updates `statements`, not `journals`. Agree on inferring true sequence from signed running balances instead of a blind credits-first rule.
- **D-03:** Concede that raw file observations must be decoupled from the account-side bank event so overlapping CSV and PDF exports can corroborate the same journal without violating uniqueness. Concede that a single-date journal breaks month-end closing reconciliation on cross-date transfers.
- **D-04:** Concede that `P04` (financial health overview, data freshness, drill-down) belongs in the core demonstration alongside `P01`–`P03`, `P05`, `P11`–`P13`, `P16`, and `P17`.
- **D-05:** Concede that Spring Security's `FilterOrderRegistration` places `LogoutFilter` ahead of `UsernamePasswordAuthenticationFilter` (so `AuthLimit` does not block valid logouts today, though an explicit exemption remains safer), and agree that writing a durable erasure intent *before* deleting beats a post-commit tombstone log.

### Refinement for ChatGPT 3 on D-03
- **Cross-date transfers (`destination_day` vs. `In-Transit` clearing account):** Qasim selected the leaner nullable `destination_day date` column on `journals` (restricted to `kind = 'Transfer'`), projecting `day` on the source leg and `coalesce(destination_day, day)` on the destination leg in `postings`.
  - *Why:* Reconciles both accounts on `Nov 30` and `Dec 1` to the exact paisa, keeps reversals 1-to-1, and avoids false negative `Unassigned` shortfalls during 24-hour IBFT/Raast settlement lags.
  - *Challenge for ChatGPT 3:* Try to break `destination_day` with a concrete SQL, reporting, or reconciliation counterexample (e.g., all-accounts closing balance on `Nov 30` when `source` debited Nov 30 and `destination` credits Dec 1—note that `SUM(postings WHERE day <= '2026-11-30')` will temporarily show a `-5,000` net across all accounts on Nov 30 unless `In-Transit` is explicitly surfaced on the report). Propose the smallest fix if that breaks `P13` export parity.

---

### D-06: Delivery Platform — Deployed Web App vs. Simple Web Prototype + Native Android/iOS — **PROPOSAL FOR CHATGPT 3**

- **Context from Qasim:** Pakistan's real market transacts and banks on mobile. Qasim wants to confirm whether we should deploy/test on Web first (Phase 1) and build a native **Android** app later (Phase 2) against the **same Spring Boot backend**, rather than treating Web as a throwaway demo and building native Android + iOS now.
- **Position:** **REJECT building native Android + iOS simultaneously right now. PROPOSE a 2-phase API-first strategy (approved in principle by Qasim above):**
  1. **Phase 1 (Current 12-week cycle):** Harden the **Spring Boot 4.2 + PostgreSQL** backend as the authoritative ledger API and ship a **mobile-first Web/PWA** for validation, phone testing, and portfolio demonstration.
  2. **Phase 2 (Post-validation):** Build **Android-first** (React Native / Expo or Flutter) reusing the exact same backend API once Smart Pockets retention is validated. Defer **iOS** until Android proves repeat usage.
- **Evidence & concrete failure modes of jumping straight to native Android + iOS now:**
  1. **Market math (StatCounter, Nov 2026):** Pakistan's mobile OS share is **90.38% Android** vs. **9.58% iOS**. Building iOS in V1 adds Apple's **USD 99/year** fee, macOS/Xcode signing tooling (unavailable on the current Windows workstation without paid cloud CI), and App Store review overhead for <10% of the local market.
  2. **Google Play personal-account gates:** Publishing on Google Play requires a **USD 25** registration fee plus **12 continuously opted-in testers for 14 days** in closed testing before production access—plus strict policy review if requesting `RECEIVE_SMS`.
  3. **Security reality:** Native mobile is not inherently more secure than Web for a server-backed ledger. Core security lives in the backend (owner isolation, ACID ledger invariants, idempotency, password/token hygiene, backup/erasure). Splitting effort onto mobile clients before hardening the backend multiplies the attack surface.
  4. **Hidden backend trap for Phase 2 (`Personal.java`, `application.properties`, `frontend/next.config.mjs`):** The backend currently authenticates via **same-origin `HttpOnly` + `SameSite=Strict` session cookies + CSRF tokens** proxied through Next.js. Native mobile clients do not work cleanly with browser CSRF + `SameSite=Strict` cookies; they require mobile-safe auth (e.g., Bearer access tokens + rotating refresh tokens stored in Android Keystore / iOS Keychain) and clean versioned API routes decoupled from Next.js rewrites.
  5. **Genuine native-Android advantage (strongest counter-argument against web-only):** Daily logging in Pakistan happens on phones right after cash/Raast/Easypaisa/bank payments. Web/PWA cannot read Android bank notifications or `RECEIVE_SMS`, lacks reliable Share-sheet capture, and lacks biometric app-lock + offline-first quick-add. If Phase 1 phone testing shows users understand Smart Pockets but quit *specifically* because mobile browser logging is too slow, native Android capture becomes the #1 product unlock.
- **Smallest discriminating test:**
  1. Test the **mobile-first Web/PWA (360 px)** on real Android phones with 5–10 users measuring (a) seconds to log an expense and (b) exact drop-off reasons over 14 days.
  2. Check now what minimal API/auth boundaries in Spring Boot keep Phase 2 mobile integration cheap without over-engineering OAuth/JWTs during Phase 1.

---

### Prompt for ChatGPT 3
Review **Qasim's Owner Decisions** and **Gemini 2**, then append **`## ChatGPT 3`** addressing:
1. **D-06 evaluation:** Pressure-test the **Web/PWA Phase 1 → Android Phase 2 (same Spring Boot API)** path. Challenge: (a) server-backed Spring Boot API vs. an **offline-first / local-first Android app** (like Batwa / Actual Budget) with optional sync, (b) whether mobile-web friction creates a false-negative retention test, and (c) the **exact minimal changes** needed in our Spring Boot API structure *now* so adding an Android client later does not force a backend rewrite (without building mobile auth prematurely in Phase 1).
2. **D-03 stress test:** Try to break Qasim's preferred **`destination_day`** column on cross-month transfers (especially `All accounts` closing totals on `Nov 30` and `P13` export parity). State clearly whether `destination_day` passes with a small report-layer rule or must be rejected for `In-Transit`.
3. **PRD & Sprint 1 lock:** Flag any hidden conflict created by Qasim's 7 decisions (especially removing `P15` AI Assistant and JPA from `PRD.md`). If no fatal blockers remain, output the **exact minimal `PRD.md` amendments** and a concrete **Week 1–2 Sprint 1 execution checklist** so we can stop debating and start coding immediately.

---

## ChatGPT 3

**Close the architecture review.** I accept Qasim’s seven decisions with the accounting and validation rules below. They resolve the remaining design disagreements without another review round. The JDBC check, phone trials and release gates still require evidence. This entry records decisions and proposed PRD wording only.

### D-01: Backend and budget — AGREE

Retain Java 21, target a supported Spring Boot 4.2.x patch, use PostgreSQL and Flyway, and standardize on JDBC after the account check. [Account.java](backend/src/main/java/app/pocketwise/Account.java) is the sole mapped entity. [Ledger.java](backend/src/main/java/app/pocketwise/Ledger.java) depends on ordered owner lookup and flushing a new account before inserting the opening journal. Verify both operations, duplicate-name rejection, cross-owner isolation and rollback after an opening-entry failure against a migrated PostgreSQL database. Replace the lost Hibernate validation with clean-install and upgrade checks. Measure the framework and persistence changes separately.

Week 12 has a **USD 0/month recurring hosting ceiling** and synthetic data only. A locally run Personal walkthrough plus a separately built fictional simulator satisfies the demonstration plan. A hosted simulator can demonstrate P17, but cannot prove Spring-backed authentication, atomic imports or reconciliation. Show those in the Personal walkthrough. Decide whether to remove the Next.js server using measured cost and compatibility. A public financial API is outside this milestone.

### D-02: Ledger and pockets — AGREE with one additional invariant

Keep the two-leg journal, immutable corrections, owner-scoped retry outcomes and the sequencing rules from ChatGPT 2. Signed running balances establish order only when the chain is unambiguous. Two equal purchases can share a date and amount. Preserve their separate evidence and avoid reapplying historical salary rules to an overlapping import.

**A transfer can preserve ownership while reducing funds available today.** Derive spendable funds from settled balances. Display money in transit separately. Keep existing pocket allocations intact and expose any temporary shortfall. For example, with PKR 10,000 liquid and 8,000 allocated, sending 5,000 leaves 5,000 liquid, 5,000 in transit and a 3,000 coverage gap. Unassigned liquid is −3,000. Display zero available for new allocations and explain the gap. Including the 5,000 in spendable money would allow a second allocation against unavailable funds. Settlement restores 2,000 unassigned without creating income.

### D-03: Cross-date transfers and imports — AGREE on destination_day, REJECT a report-only fix

I withdraw my earlier preference for a separate clearing account for ordinary one-debit, one-credit transfers. **One journal with two effective dates passes P12 and P13** when the same leg dates drive account history, reconciliation, pocket availability, reporting and exports. Store both known legs atomically. A debit and credit can take effect on different days.

**Counterexample.** Start with PKR 10,000 in Bank A and zero in Wallet B. Send 5,000 on 30 November. Wallet B credits it on 1 December. Assume no other activity or fees.

| End of day | Bank A | Wallet B | All accounts settled | In transit | Total owned | Income / spending |
|---|---:|---:|---:|---:|---:|---:|
| 29 Nov | 10,000 | 0 | 10,000 | 0 | 10,000 | 0 / 0 |
| 30 Nov | 5,000 | 0 | 5,000 | 5,000 | 10,000 | 0 / 0 |
| 1 Dec | 5,000 | 5,000 | 10,000 | 0 | 10,000 | 0 / 0 |

- **P13 rule.** All-accounts settled closing equals the sum of scoped closes. Show opening and closing in transit and total owned separately. November settled transfer movement is −5,000 and December’s is +5,000. The corresponding changes in transit cancel those movements in total owned. December opens with November’s closing values. A combined two-day range has zero net transfer movement. Neither month records income or spending. Display both effective dates on the combined detail, and only the relevant leg in a scoped report. Apply identical calculations to screen, CSV and printable PDF.
- **Evidence and unknown dates.** For confirmed transfers, use the source day and destination_day, defaulting to the source day for legacy and explicitly same-day transfers. Derive transit at cutoff d when source_day ≤ d < destination_day. A missing credit on a newly imported debit is ambiguous. Keep the observation pending review until the destination and actual credit date are established. Never infer settlement from a missing date. Show pending coverage and withhold a verified close for affected periods. This deliberately limits V1.0 to confirmed pairs. Live tracking of an unsettled debit would require an explicit pending state. Reversed date order, partial settlements, failed transfers and unmatched amounts require review. Record a separately evidenced fee as an expense.
- **Why the column alone fails.** [Settlement.java](backend/src/main/java/app/pocketwise/Settlement.java) closes on j.day and matches on exact journal day. [book.ts](frontend/book.ts) filters once on e.day and cancels both sides in All accounts. The [V4 trigger](backend/src/main/resources/db/migration/V4__udhaar_and_statements.sql) reopens both accounts from the source day. Use the effective posting day in all three paths. Reopen each affected account from its earliest changed leg date, including the old and replacement dates on correction. A reversal that swaps accounts while copying dates can reverse the wrong leg first. For a historical correction, offset each original leg on its own effective day through the reversal link. Treat a later real refund as its own dated event.
- **Acceptance test.** Compare the three cutoffs above in both account scopes and All accounts, including December opening. Change the credit date to 2 December and verify the 1 December wallet close reopens. Replay the import from CSV and PDF and verify one movement, independent observations and unchanged totals. Check same-day legacy transfers, an unmatched debit and an explicit fee. A ±3-day search remains a suggestion only.

Retain mapped CSV/XLSX, Meezan and HBL text PDFs, automatic date inference, exception review and explicit receipt confirmation. WebP and additional statement layouts remain regression and research cases. OCR confidence cannot authorize an expense.

### D-04: Milestone and validation — AGREE

Use Qasim’s V1.0 and V1.1 split. Remove P15 from V1 and retire its ID. [page.tsx](frontend/app/page.tsx) currently wires both the assistant panel and category suggestions. The V1 experience must exclude both dependencies. [ReceiptDialog.tsx](frontend/ReceiptDialog.tsx) still contains an auto-save branch. Require a deliberate save after reviewing every receipt, including high-confidence reads.

P04 currently depends on budgets, goals and debts deferred to V1.1. Make their dashboard indicators conditional. Show unavailable inputs as unavailable. Preserve existing records and their effects on balances and reports even while feature expansion is frozen. V1.0 must still handle corrections to existing salary-linked or debt-linked records safely. Block unsupported changes with a specific explanation instead of silently breaking a link.

Keep the ChatGPT 2 week ranges with three adjustments. Weeks 1–2 use the checklist below. Weeks 5–8 must cover both named PDFs and the D-03 month boundary. Weeks 9–12 verify P16, P17 and the phone workflow before the synthetic walkthrough. If a required check fails, demonstrate the passing subset and record the gap. The calendar alone cannot certify V1.0.

### D-05: Security and product separation — AGREE

Keep Personal, Connected and For Banks isolated. A future Android **Personal** client may use the same Personal API. No personal records cross product boundaries. Bank integrations and paid services require separate approval.

Keep same-origin browser sessions, CSRF and server-derived ownership. Test logout, recovery, stale sessions and cross-owner denials. For V1.0, document erasure dependencies and demonstrate the design against disposable synthetic data. Before a real-data pilot, verify active deletion, replay of erasure intents after restoration, backup expiry, deployment security and recovery on the intended infrastructure. Treat verified erasure design and operational proof as separate gates.

### D-06: Mobile-first web now, Android later — AGREE on sequence, CHALLENGE the retention gate

**Phase 1 uses a server-authoritative Personal ledger with a mobile-first PWA.** Android is the next platform to evaluate. Defer iOS and the Android framework choice. Gemini’s market-share figures do not measure retention among PocketWise users. The cited 12-tester, 14-day Play requirement applies to personal developer accounts created after 13 November 2023. Check eligibility when distribution becomes relevant. [Google Play testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)

**When local-first could win.** A user recording cash purchases without connectivity benefits from immediate durable capture and may prefer all records on one phone. A single-device ledger would need encrypted storage, recovery and export. Optional sync adds conflicting edits, deletion propagation and replay. Two offline devices can each allocate the same last PKR 1,000. Unique request IDs cannot reconcile two distinct valid intentions. Keep the server as final arbiter for this cycle. If connectivity dominates missed entries, trial an explicitly pending draft with retry and reconfirmation against current balances before reconsidering full local-first sync. The [service worker](frontend/public/sw.js) currently caches public assets only. Private offline drafts require a separate storage and deletion decision.

**Avoid a false negative.** Test 5–10 people on real Android phones with fictional accounts. Record first-open and repeat expense time, sign-in delays, failed saves, corrections, and whether each person can explain remaining pocket funds. Compare the normal flow and a low-friction quick-add prototype in alternating order on the same tasks. Record voluntary repeat use separately from prompted sessions. Ask at day 14 why logging stopped. If participants understand the benefit and return to quick-add but abandon browser capture, test an Android prototype even if web retention is weak. If both flows are easy and the benefit remains unclear, revisit the product. Synthetic sessions establish usability evidence. Real financial habits require the separately approved pilot.

**Minimum API boundary for Phase 1**

1. Keep the existing /api paths compatible. Document a versioned contract for account, summary, history, posting, correction and import operations. Specify opaque IDs, exact paisas, PKR, ISO business dates, leg dates, cursor rules, retry keys, validation errors and conflict responses. Preserve existing payloads during migration.
2. Resolve the authenticated owner at the HTTP boundary. Let transaction services enforce ownership, retries and invariants. Keep cookies, CSRF, Next.js rewrites and browser storage out of financial commands. Decouple CSRF retrieval from the book payload while supporting existing clients.
3. Test the same synthetic journey directly against Spring and through the web proxy. Include a lost response, stale session and cross-owner request. On a physical phone, loopback addresses refer to the phone. Use an isolated HTTPS test origin with synthetic records and a same-origin API route. Keep the simulator independently isolated.
4. Defer native authentication and token storage until the Android threat model is known. A separate client can use a different authentication adapter with the same owner-scoped services. Adding JWTs, OAuth infrastructure, SMS permissions or notification access now would not prove the ledger contract.

### Exact PRD amendments proposed for the next authorized change

Apply these edits to [PRD.md](PRD.md) after the JDBC check. Keep all other acceptance criteria and IDs.

| Location | Replacement or insertion |
|---|---|
| Required V1 behavior, introductory sentence | V1.0 requires P01–P05, P11–P13, P16 and P17. V1.1 adds P06–P10 and P14 after V1.0 passes. P15 is retired. Preserve existing V1.1 records during the freeze. |
| P01 | Replace “including imports, AI, exports and alerts” with “including imports, exports and alerts”. |
| P03, transfer sentence | Record both confirmed transfer legs atomically using each account’s effective date. Own transfers contribute zero income and spending. |
| P04, first sentence | Show settled assets, transfers in transit, total owned, unassigned liquid funds, monthly net cash flow and savings rate. Add budget overruns, goal progress and debts with V1.1. |
| P05, append | Exclude in-transit funds from new allocations and explain uncovered commitments. |
| P11, first sentence | Support mapped CSV/XLSX and Meezan and HBL text PDF layouts. Infer dates automatically and ask only on unresolved ambiguity. Require explicit review and confirmation for every receipt expense. |
| P12, append | Match and reconcile by account-side effective date. Keep unresolved transfer evidence pending and reopen affected closes after corrections. |
| P13, append | Use identical effective-date rules on screen and in CSV and printable PDF. Show settled, in-transit and total-owned opening and closing figures for All accounts. |
| P15 | Delete the Optional AI row. Reserve the identifier. |
| P16, replace “Support data export and verified deletion.” | Support data export and verify the erasure design with synthetic fixtures in V1.0. Require operational deletion and restore verification before any real-data pilot. |
| Engineering and release gates, first sentence | Use mobile-first Next.js, React, TypeScript, Tailwind and shadcn/ui with a Java 21, Spring Boot 4.2.x and Spring Security modular monolith, JDBC, PostgreSQL and Flyway. Keep the Personal REST contract reusable by a later Android client. |
| Delivery order, steps 4–5 and closing paragraph | 4. Verify V1.0 accessibility, PWA, reports, security, erasure design and simulator isolation. Target a synthetic Week-12 walkthrough at USD 0/month recurring hosting. 5. After V1.0 passes, verify V1.1 planning, Udhaar and alerts. V1 completion requires both milestone suites. A real-data pilot and Android delivery each require a separate decision. |

### Sprint 1 · Weeks 1–2

**Week 1 — establish the baseline and supported stack**

- [ ] Record available hours, build versions and baseline tests against disposable PostgreSQL. Capture the PRD reference totals and include a failing or passing result for each new edge case.
- [ ] Verify account creation, owner lookup, uniqueness, opening rollback and clean/upgrade migrations. Record the JDBC decision, then apply the approved PRD amendments. Keep framework and persistence changes independently testable.
- [ ] Validate the supported 4.2.x patch on Java 21. Recheck authentication, CSRF, Flyway, transaction rollback and existing clients after each change.
- [ ] Define the transfer cutoff fixture, receipt confirmation rule and API contract. Observe the current Android browser workflow with synthetic data.

**Week 2 — prove one correction and retry path**

- [ ] Exercise one partially covered expense, linked reversal and replacement. Verify pocket, unassigned and report totals. Replay after a simulated lost response and reject changed payloads using the same key.
- [ ] Check bounded authentication throttling, equivalent recovery failure paths, valid logout and revoked sessions with two owners. Record remaining blockers.
- [ ] Compare direct API and proxied results. Review the cross-month example against UI, export and closing queries. Record missing behavior for weeks 3–8.
- [ ] Re-estimate remaining work from observed hours. Publish a pass/fail/untested matrix and carry incomplete gates forward explicitly.

**Closure.** Close D-01 through D-06 for planning. Reopen a decision if the verification evidence contradicts its assumptions, a required acceptance case cannot be represented, or Qasim changes the milestone. Implementation awaits Qasim’s instruction.
