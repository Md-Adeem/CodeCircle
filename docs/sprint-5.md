# CodeCircle Sprint 5 — Gamification Engine (v0.5.0)

Source: Master PRD v1.0 FR-03, FR-04, economy and fair-play sections; Orange Edition HLD; existing Sprint 4 source. This is a pilot implementation, not a production-tested release.

## Rules selected for pilot (approval pending)

| Rule | Default |
|---|---|
| Eligible completion | Server-finalized submitted/expired attempt, eligible=true, at least one saved answer, existing user |
| XP | 20 for completion + 10 per correct answer (no spend) |
| Completion coins | 2 |
| Placement | First 15; rank 2–5 10; rank 6–10 5; otherwise 0; highest applicable tier only |
| Exact tie | Competition ranking 1,1,3; every tied student receives full applicable tier subject to cap |
| Minimum cohort | 3 eligible students for placement and consecutive bonuses; completion XP/coins independent |
| Consecutive Top 3 / wins | +15 / +30 every third qualifying IST day (3,6,9...). Missing day, nonqualifying rank or too-small cohort resets the relevant run; if both trigger on same day, highest only. Independent counters can trigger on different days. |
| Daily / weekly coin cap | 47 / 150 per user across positive coin events, by quiz date, not processing time. Award order: completion, placement, run; partial credit or zero if cap reached. XP not capped. |
| Current streak | Eligible completed quiz per IST day; continues today/yesterday; otherwise displayed as 0. Raw stored streak reconciled on next settlement. |
| Weekly ranking | Monday–Sunday IST: aggregate correct answers, then aggregate elapsed milliseconds. Exact ties share rank. Attendance and question count affect total; no separate weekly awards. |

This deliberately credits completion, score-based XP, placement and run bonuses only after competition closes (separate ledger events in a single transaction), rather than immediate completion credits. That avoids leaking scores and makes caps and retries deterministic. The UI states that awards are pending until settlement. Flags from Sprint 4 are review signals, not evidence of misconduct or automatic exclusion. Review is read-only; compensating corrections and disputes must be implemented before public beta. No student can modify eligibility or balances. Pseudonymous rankings do not imply anonymity from administrators.

## Configuration

Set optional `GAME_RULES_JSON` in `server/.env` (one line; no secrets), restart the API, then publish a new quiz. Valid keys and defaults:

```json
{"completionCoins":2,"top10Coins":5,"top5Coins":10,"firstCoins":15,"top3RunCoins":15,"winRunCoins":30,"completionXp":20,"correctXp":10,"dailyCap":47,"weeklyCap":150,"minimumCohort":3}
```

Partial overrides are allowed; unknown keys, nonintegers, negative values, invalid cohort, inverted tier amounts and malformed JSON fail startup. The published quiz stores its rules snapshot. No edits to published policy via API. Deploy consistent config to every instance. For a changed weekly cap midweek the quiz's snapshot controls remaining credit against all earlier positive earnings in that week; schedule changes at week boundaries for predictable behavior. Existing Sprint 4 quizzes lack a rules snapshot and adopt the first successful settlement's startup defaults. Back up the DB, test with a separate database, and review historical quizzes before upgrading. No destructive migration; prior eligible closed attempts are automatically backfilled in chronological order. Old balances are assumed zero before this first ledger release; if manually changed, reconcile before launching. Do not manually edit balances or ledger rows.

## Data / transaction design

- `cointransactions`: signed integer amount (Sprint 5 only credits), user, attempt, quiz, IST day/week, reason, actor, unique idempotency key, created timestamp. No edit/delete endpoint. Future redemption and compensating debits need new reason/source types and atomic balance constraints.
- `xpevents`: non-spendable XP, attempt/quiz/user source, amount, actor, unique idempotency key.
- `dailystandings`: one per quiz/user, pseudonym snapshot, rank, score, elapsed time, award breakdown, run counters. Internal user/attempt IDs never exposed by public ranking endpoints.
- `users`: cached XP/coin balance and streak, plus lastQuizDay. `quizzes`: gameRules snapshot, gameSettledAt marker. All new collections/indexes initialized before workers.
- Transaction-capable Atlas/replica set/sharded MongoDB required. Startup rejects standalone DB. Worker attempts settlement immediately at start then every 10 seconds, up to five quizzes per sweep. API process must be running; no external scheduler is installed. Expiry worker finalizes active attempts separately. Earliest closed unsettled quiz is claimed by writing its marker in the same transaction as all credits, standings and cached balances. It waits if any attempts remain active. Concurrent writers conflict and retry through MongoDB driver; unique keys and marker prevent double payout. Failed transaction rolls back all writes, subsequent sweeps retry. Bulk writes reduce round trips; no concurrent operations inside a session. A single quiz-wide transaction is intentionally for pilot-size cohorts, not yet load-tested; benchmark 60 simultaneous students and redesign batching if required. Clock synchronization across API and DB hosts is an operational prerequisite. Weekly leaderboard is computed from settled daily snapshots; a closed pending quiz is indicated, not counted.

## REST contracts (all authenticated; `/api/v1` prefix)

| GET path | Response |
|---|---|
| /me/dashboard | user, recent five settled quiz summaries, lastQuizDay, arenaAvailable |
| /me/coins?page=1 | own balance, paginated credit entries, reason/amount/quiz date, total |
| /leaderboards/daily?day=YYYY-MM-DD&page=1 | quiz state/title, rank/username/score/total/elapsedMs, own rank, pagination |
| /leaderboards/weekly?day=YYYY-MM-DD&page=1 | Monday/Sunday dates, settled/pending count, rank/username/score/total/elapsedMs/quizzes, own rank, pagination |
| /admin/game/status | admin-only count of closed unsettled quizzes, latest settled quiz |
| /admin/game/flags?page=1 | admin-only read-only closed flagged attempts, pseudonym, internal attempt/quiz IDs, flags |

Student routes accept no client-supplied XP or coins. Ranking is available only after closure and successful settlement. Paginates 20 rows; weekly aggregation is in application memory for small beta cohorts. Private endpoints use no-store and session authentication. Dashboard and coin history refresh automatically while open; ranking views refresh every 15 seconds. Separate read queries may straddle a settlement commit; reload if totals/history briefly differ. Persisted cache and ledger updates are atomic.

## Acceptance and limitations

Run `npm install`, `npm run typecheck`, `npm test`, `npm run build` locally. For optional integration use a disposable transaction-capable DB URI via `TEST_MONGODB_URI`. Tests create/drop uniquely named test DBs only. See root README. Test cases cover shared rank, highest tier, cohort threshold, caps, run/reset, IST boundary, authentication and transaction retries/concurrent workers, blank exclusion, flags and private-field isolation. Tests for full rollback on injected mid-transaction failure, load/performance, browser UX, production SMTP and operational recovery still need staging validation. No reward purchase, transfer, cashout, interview booking, admin monetary override, dispute/correction workflow or leagues yet.
