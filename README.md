# PocketWise Personal

[Product requirements](PRD.md) · [Locked decisions and roadmap](DECISIONS.md) · [Decision archive](DECISIONS-ARCHIVE.md) · [Earlier planning notes](V1-Product-and-Engineering-Plan.md)

[Walkthrough and acceptance results](verification/ACCEPTANCE.md) · [Personal API v1](verification/API-v1.md)

## Profiles, onboarding and Smart Pockets

Use fictional data only. Personal is a local prototype. Keep the application on loopback and never supply bank credentials.

### Windows preview on this workstation

From the Personal folder, run `.\Preview.ps1` to launch the prebuilt app. Visit http://127.0.0.1:3000. Run `.\Preview.ps1 -Stop` before rebuilding. This script needs the portable JDK and PostgreSQL already in .tools and the built Java and Next.js apps. It uses ports 3000, 8080 and 55490. The database persists under .tools/personal-db with a Windows account protected database credential in .tools/personal-db.xml. Preserve both. Unlike a build cache, deleting .tools will remove your local data. The simulator runs separately.

1. Select Create a profile. Use a username with 3–32 letters, digits or underscores and a unique password of 15–128 characters. Save the one-time recovery code before signing in. Resetting the password replaces the code and invalidates prior sessions. There is no email reset. Losing both the password and code prevents recovery through the application.
2. Add a first account with a starting date and PKR amount. An opening balance adds funds without counting as earned income. The onboarding prompt stays until an account exists.
3. Select New pocket. Use Allocate to move unassigned funds to the pocket. Move money can release funds or move them between pockets. Use the pencil to rename or archive an empty pocket.
4. Use **Quick expense** for today’s purchases or **+ Transaction** for category and date controls. Quick expense, + Transaction and Import open with the active account selected on Overview. With multiple active accounts under All accounts, choose one explicitly. Choose a pocket when recording an expense or reviewing an imported debit. Expenses use that pocket first, then unassigned funds. A negative unassigned balance signals a shortfall. A confirmed transfer preserves pocket allocations. Historical reports separate funds still in transit. Current pockets always use settled funds through today.

Pockets always show current pooled amounts across the entire profile, independent of the activity report filters. Unassigned equals recorded assets minus all active pocket balances. Allocation is virtual. Changes apply when recorded, including for backdated activity. There is no monthly reset. The database serializes balance writes per profile inside transactions. Request IDs protect transaction, account creation, import and pocket movement retries. For an unknown save outcome, keep the dialog open and retry the same details.

The development login from the first build has been retired. Legacy rows remain under their original owner with no automatic claim by a newly registered profile. Passwords and recovery codes are hashed. Spring sessions use HTTP-only cookies and CSRF checks. Sessions expire after 30 idle minutes. Recovery rotates the code and revokes previous sessions. The next request from a revoked session clears its cookie and returns HTTP 401. Recovery checks use a precomputed dummy hash for an unknown handle.

The single-instance API keeps up to 4,096 in-memory counters with one-minute sliding windows. Each browser session gets 12 login attempts and six attempts each for registration and recovery. Each normalized handle has a separate limit of ten per route. A peer address can make up to 60 attempts per route, including browsers using the same local proxy. Logout is exempt. Counter eviction or a process restart resets the affected limits. Review deployment security, recovery, backup and privacy requirements before any public use.

### Other implemented workflows
- Add bank, cash and wallet records with opening balances. Enter income, expenses, refunds and own-account transfers. Select an empty account and choose Archive empty account to retire it. Resolve pending transfers and end linked schedules first. Its history stays available. Reports use signed integer paisas and show internal transfers separately.
- Select an account or All accounts and a date range. Download CSV or choose Print / PDF and save to PDF from the browser. Opening is the balance before the range. New account balances are openings within the range.
- Preview CSV, first-sheet XLSX, PDF or a statement image. Confirm only the rows you intend to post. Exact replays of an identical file on the same account are detected by file digest and row position. Possible matches by account, effective date, direction and amount start unchecked. Check a separate identical purchase if it is genuinely new. Review edited exports manually.
- The ledger represents each two-sided journal as one database row. The postings view projects equal opposite legs. A missing asset leg denotes opening equity, expense or income. Choose a category manually when recording an expense. See Reconcile below for statement matching. Use the pencil beside a supported transaction to review or correct it.
- Still to implement: production identity and privacy controls, including verified account erasure. The simulator currently covers account activity and reports. See PRD for full acceptance criteria.

### Correct a transaction

In **Activity**, choose the pencil next to an income, expense, refund or transfer. Edit its date, amount, description or category and review the balance change. **Save correction** creates a linked reversal and replacement on the original account and pocket, with the reviewed dates. Reopen the pencil to see previous versions. Reports, budgets and exports use the latest version. Affected statement closes reopen for review.

The correction restores exactly what the pocket originally covered. A replacement uses at most that much from the original pocket. Any increase above the original coverage comes from Unassigned, preserving later top-ups. For example, correcting a PKR 500 expense with PKR 120 covered to PKR 90 returns PKR 30 to the pocket and PKR 380 to Unassigned.

Salary changes use the original rule snapshot. For salaries from before migration V6, only the actual amounts are known, so replacements use those proportions rounded down. Corrections that would make any pocket negative are blocked. Opening balances, debt records, scheduled payments, statement-linked entries, archived accounts and archived pockets are protected. The API accepts POST /api/entries/{id}/correct with a UUID Idempotency-Key header and amount in paisas, description and category. An identical retry by the same owner returns the original result. Reusing the key for a different correction or trying to replace an already corrected entry with a new key returns HTTP 409. On a connection error, retry the same details in the open dialog or refresh and check history.

## Financial planning

Choose **Planning** after signing in. Plans are private to the profile, cover all its accounts and use PKR. The month selector affects category limits only. The dashboard and statement report filters stay independent.

- **Monthly budgets.** Set a category and limit for the selected month. Use the same category on manual or imported expenses. A Refund is an inflow to the selected account and returns money to Unassigned. It reduces net spending in its category on its posting date. The banner includes only categories with a limit. Limits reset by calendar month, reserve no money and do not roll forward. Older entries default to Uncategorized.
- **Savings goals.** Create a pocket on Overview, then attach a goal and optional deadline. Each pocket can carry one goal. Move money in or out on Overview to update progress. Removing the target leaves the balance untouched.
- **Salary allocation.** Set a percentage per pocket with up to two decimals. Zero removes a rule. Review the example and save the split before entering pay. Tick Salary when logging income or reviewing an imported credit. The backend applies the saved split on the first successful insertion, rounding each share down to a whole paisa. Other income and opening balances remain unassigned. Changes affect future postings only.
- **Bills and subscriptions.** Pick Weekly, Monthly or Yearly, an account and optionally a pocket. The date is a reminder, never an instruction to move funds. Select Review payment to confirm an expense you already paid or match an existing expense with the same account and amount. Matching preserves its existing category and pocket. Check possible matches before recording a new expense. Confirmation advances one occurrence. For an anchor of January 31, the next dates are February 28 or 29 and March 31. Edit to pause, resume, change the next due date or end a schedule. Resuming preserves the date unless you change it.
- **Notifications.** While signed in, check Notifications for the current month's 80%, 100% and exceeded budget thresholds, goal completion and approaching deadlines, and due or overdue payments. The lookahead is seven days. Dismissal is per event and stage. Turning a group off hides its reminders. These are in-app notices, with no email, operating system push or background payments. Refresh to pick up changes made in another tab.

Remove a goal, clear the salary percentage and unlink or end any active or paused schedule before archiving its pocket. As before, only empty pockets can be archived.

**Example.** Allocate 20% of a PKR 50,000 salary to a Travel pocket with a PKR 10,000 goal. Set a Subscriptions budget of PKR 1,500. Confirm a PKR 1,350 renewal from Unassigned. Expect PKR 48,650 in assets, PKR 10,000 in Travel and PKR 150 remaining in the budget.

## Milestone 4

**Udhaar.** Record a loan only when the money actually changes hands. Select the paying or receiving account, principal, contact alias and optional due date. Record a collection on a loan you made or a repayment on a loan you received. Each payment has a date and an account. The outstanding principal cannot go below zero. History remains visible for settled loans. Due reminders appear within seven days. There is no interest accrual, automatic collection or transfer to a bank.

**Analytics.** The current position combines recorded liquid assets with outstanding receivables less outstanding liabilities. Net principal movements change liquid balances separately from income, refunds, expenses and internal transfers. The six-month chart and category drill-down use the selected account and month. The current month is partial and the comparison is with the full prior calendar month. The health panel always uses the current month and all accounts.

**Score interpretation.** A local product heuristic describes recorded habits. It is unsuitable for lending decisions. Monthly savings earn up to 40 points, scaled from 0% to an illustrative 20% savings rate. The fraction of recorded limits respected earns up to 25. Nonnegative unassigned money earns 15 when pockets exist. Having no overdue active bills or outstanding dated borrowings earns 20 when tracked. Missing dimensions are excluded and available points are normalized to 100. At least one applicable factor beyond savings, income and an expense are needed. Missing transactions and incomplete months can inflate or depress the reading.

**Reconcile.** Review imports first. For a transfer between your accounts, choose the other account on the first row. On the other statement choose the existing transfer as a match. Match suggestions use account, direction, day and amount. Check the descriptions yourself. A match links the statement row without an extra journal. For a transfer across dates, enter the other account’s actual posting date. Unmatched wording such as Raast, IBFT, transfer or top-up defaults to pending for review. Set an external transfer to income or expense as appropriate. If unsure, choose Pending transfer and resolve it in Reconcile when you have evidence. Pending observations never move money and block verification on that account from their date forward. The same transfer can be matched independently on both statements. Each bank event can have multiple file observations. A transfer crossing the report boundary changes settled funds and transit in opposite directions. It leaves income and net spending unchanged. Enter the actual closing balance on Reconcile. Verification succeeds only if the server independently calculates the same value. Backdated postings reopen affected closing dates.

**Install.** Use a supported browser on the production build at loopback or HTTPS. Use the Install button when available or the browser’s install menu. Only the offline notice, manifest and icons are cached by the service worker. Signing in, viewing fresh financial data and posting changes require a connection to the Personal service.

## Independent simulator

Use Node 22.13+ or a newer supported LTS. From frontend run `npm ci` and `npm run demo`. Open http://localhost:4100. No Java, database or private configuration is needed. Use a separate terminal without personal secrets. This build has its own entry point. It shares presentation and pure reporting logic only. The server serves three assets from memory and has no API routes. The browser policy blocks fetch connections. Data lasts for the current page only.

Expect PKR 93,500 in the bank and 5,000 in the wallet. Try Simulate salary, Simulate transfer, Simulate purchase, Reset demo and a wallet-only export. Bind Personal to 127.0.0.1, never localhost, so the two origins also have separate cookie hosts. Use separate hosts and isolated credentials for any future deployment.

## Private local development

Use Java 21, Maven 3.9, PostgreSQL 16 and Node. The Spring Boot 4.2.1 backend uses Spring JDBC for account and ledger persistence and Flyway for schema migrations. Docker Compose can supply PostgreSQL. On this workstation portable tools are also available under the ignored .tools folder. This folder is local and not part of a clean checkout.

1. In a private terminal set DB_PASSWORD to a unique local password. Keep secrets out of source control. Run `docker compose up -d database` from the project root or supply your own dedicated PostgreSQL database with DB_URL, DB_USER and DB_PASSWORD. Defaults are jdbc:postgresql://127.0.0.1:5432/personal and user personal.
2. Run `mvn -f backend/pom.xml spring-boot:run`. Flyway applies migrations at startup. Spring listens on 127.0.0.1:8080.
3. In a clean terminal under frontend run `npm ci` then `npm run dev`. Visit http://127.0.0.1:3000 and create a profile. Close the browser session when done. The API is proxied through Next.js.
4. For a local production build run `npm run build` and `npm start -- --hostname 127.0.0.1`. This is a development preview only.

## Statement format

Use trusted test files up to 2 MB for spreadsheets or 12 MB for PDFs and photos. The limits are 30 PDF pages and 1,000 transactions. Review reads the file in the browser. The PDF password, original pages and metadata stay local. Descriptions may contain a name or reference from a transaction. Shorten or redact them before confirmation. Only selected transactions, pending observations or explicit matches are sent to the Personal service.

- **Meezan-style text PDFs.** The importer uses the positions of Booking Date, Description, Credit, Debit and Available Balance. It handles page headers, wrapped descriptions, currency labels and date/time footers. It checks the running balance across pages and verifies opening and closing values when recognized. Other statement editions may differ.
- **HBL internet banking text PDFs.** Transaction Date takes precedence over Value Date. A continuation page can reuse the first page’s column positions. Running balances establish direction when the chain has a unique solution. A non-monotonic booking date alone does not invalidate a balanced chain.
- **Other text PDFs.** Tables need consistent transaction rows and headings on each page. If the parser finds an unfamiliar header above dated transactions, map the columns in the review dialog. The earlier simple format still works with one space-separated date, description and signed amount per line.
- **Scans.** Import reads PNG and JPEG images and automatically applies English OCR on pages without selectable text. For incomplete selectable text, export the statement as a spreadsheet. Include the column headings, keep the page upright and retain sharp digits. OCR uses the same column and running-balance checks as text imports. Check every amount, date and row count against the original before confirming. An omitted row or an incorrect first balance can escape these checks. If a layout fails, try a better scan or a spreadsheet.
- **CSV or XLSX.** Use the first worksheet. Common column names and orders are detected. For unfamiliar headers start the sheet with the column names and map date, description, and either a signed amount or separate debit and credit columns. Optional running balances provide additional checks. Exclude opening and summary rows. Dates are inferred across the column. You’ll be asked about day or month order only if the column is ambiguous. Fix invalid cells locally and review again. Keep the file order when reviewing. If pocket effects depend on an ambiguous order, select which end came first. Negative amounts indicate expenses.
- **Review.** Check the account in the review heading and the selected count before confirming. Expand Statement totals and review tips to compare full totals with the original. Show all rows reveals transactions outside the exceptions view. A balance conflict stops import. Opening and closing balances are not posted as transactions. For an account with no earlier history, set its starting balance immediately before the imported period. Resolve possible duplicates and transfers before confirming. Verify the final account balance in Reconcile. A selected subset may differ from the statement total. New statement postings and matches are protected from later manual corrections. Review imported fields carefully. Search filters the activity list only. The account and inclusive date range determine CSV and print/PDF results.

Example normalized CSV

```csv
Date,Description,Amount
2025-04-01,Monthly salary,100000
2025-04-05,Books,-75.50
```

## Checks

Run `mvn -f backend/pom.xml test` with Docker for Testcontainers. The optional PW_EPHEMERAL_URL override is for empty disposable PostgreSQL databases only. It runs migrations and creates test records. Never use a personal database. In frontend run `npm run build`, `npm run typecheck`, and `npm test` with the simulator running. Playwright uses Edge on Windows and Chromium elsewhere. The private write test is opt-in. Set PW_BROWSER_FIXTURE=yes in the test process only when a disposable personal instance is running against a blank test database.

## Receipts and paid bills

Choose **Scan receipt**, select one clear English PNG or JPEG (12 MB maximum), then choose the paying account and optionally a category and Smart Pocket. **Read receipt** shows the image, two OCR readings and editable fields. Check the payment date, description and final PKR amount. Only record bills you already paid. Saving adds a normal expense in PocketWise and does not initiate a payment.

Every scan opens an editable draft. Check the box confirming payment, date and total, then choose **Save expense**. Changing the account, date or amount requires confirmation again. An identical receipt file is blocked on repeat upload. For a similar payment on the same account and date, confirm it is a separate purchase before saving.

The frontend's npm prepare script copies the worker, WebAssembly and English language data into public/ocr. Run `node prepare.mjs` from frontend if installation scripts were skipped. The browser loads these assets from PocketWise on demand. Photos and raw OCR output stay in the browser. Only expense fields and a file-derived entry ID go to the Personal API. No external OCR service or API key is required.

This is a prototype tested with synthetic documents. Confidence scores are heuristics. Both reads can make the same mistake. Use manual review for low contrast, folds, blur, handwritten text, mixed languages or unfamiliar layouts. Correct eligible saved expenses from Activity.
