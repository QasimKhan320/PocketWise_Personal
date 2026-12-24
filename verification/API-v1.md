# PocketWise Personal API v1

Use the same origin as Personal through the Next.js proxy. Both that proxy and the loopback Spring service expose the same paths. V1 identifies the current contract without introducing a second route prefix.

## Identity and transport

Start with `GET /api/auth/csrf`. Send the returned `csrf` as `X-CSRF-TOKEN` on mutations and retain the HTTP-only session cookie. Register with JSON at `POST /api/auth/register`, sign in with form-encoded username and password at `POST /api/auth/login` and get a fresh token. Recovery uses JSON at `POST /api/auth/recover` with username, code and new password. Store the replacement recovery code privately. Sign out with `POST /api/auth/logout`. A revoked session gets 401 and cookie expiry on its next authenticated request. The server takes the owner from the session. Never place credentials, files or reports in URLs.

Use opaque UUIDs, ISO calendar dates in Asia/Karachi, and PKR only. A journal amount is a positive integer in paisas up to 99,999,999,999,999. Opening money may be zero. Aggregated balances can exceed the safe JavaScript integer range. Read string totals as exact integers. Do not use floating-point arithmetic for money.

## Reads

`GET /api/book` returns one repeatable-read snapshot with accounts, current entries, correction history, pocket totals, plan, debts, payments, statements, links, pending evidence and a compatibility CSRF field. Archived accounts remain in history. Use `GET /api/auth/csrf` for token retrieval independently of this snapshot.

`GET /api/book?compact=true` keeps the same snapshot and provides `entryFormat=compact-v1`. Each entry is a tuple in this order.

```text
[id, day, kind, description, amount, source, destination, destinationDay, pocket, category, salary, covered]
```

The default representation uses those names as object fields. History is complete, ordered by source day descending then ID. There is no API cursor. The web activity list renders a limited number of rows at a time. Matching, reports, printing and CSV use the full snapshot. Discard it on sign-out or session failure.

## Financial commands

| Request | Body and behavior |
|---|---|
| POST /api/accounts | name, kind (Bank, Wallet or Cash), opening, day, requestKey. Opening and account creation are atomic. |
| DELETE /api/accounts/{id} | Archive only at zero with no live schedule or pending observation. Retains history. |
| POST /api/entries | entries array of 1–1,000 commands. Supply id, day, kind, description, amount, source and destination. Optional category, pocket for expenses, salary for income, destinationDay for transfers. |
| POST /api/entries/{id}/correct | Supply UUID header `Idempotency-Key`, amount, description, category and optional day and destinationDay. Returns original, reversal and replacement IDs. Retains account, pocket and type. |
| POST /api/pockets/moves | id, source, destination and amount. A null side means unassigned funds. |
| POST /api/imports | account, requestKey, entries, observations (one file row UUID per new entry, in the same order), matches and pending. Combined limit 1,000. Legacy requests without observations use entry IDs. |
| POST /api/reconcile | account, day and signed closing in paisas. Verifies only an exact match with no pending evidence through the date. |

An expense has a source. Income and refunds have a destination. Transfers need two different accounts. For a confirmed transfer, day is the debit and destinationDay is the credit on or after the debit. Omission means confirmed same day for legacy clients. Both dates must have occurred. An uncertain credit stays pending. Never post an estimated date.

A match contains row, journal, day, amount and debit (boolean). Pending evidence contains row, day, amount, debit and description. Resolve it by importing the same observation as a confirmed posting or match. Multiple files can attach observations to one account-side event. A single command cannot assign two distinct rows to the same leg. Only send minimal, reviewed fields. Keep raw files and PDF passwords local.

The server applies entries in submitted order under a per-owner transaction lock. Resolve ambiguous ordering before sending multiple pocket effects. An exact retry uses the same IDs, same order and same command body. Preserve requestKey on account creation and import. Preserve journal IDs and movement IDs across retries. Occurrence identity combines schedule and due date. A missing optional request key supports legacy clients with fewer replay guarantees. An uncertain save should be retried with the original key before changing any fields.

## Failure handling

400 covers invalid input including future dates. 401 requires signing in. 403 requires checking the session and CSRF token. 404 indicates an unavailable record. 409 covers conflicting replays, links, nonzero archives and failed reconciliation. Refresh and review the original entry or statement. 422 indicates insufficient pocket funds. Respect the 429 retry delay. Failed financial transactions roll back their claims and all associated entries.
