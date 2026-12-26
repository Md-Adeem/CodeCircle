# CodeCircle — Sprint 1 architecture

> **Earlier release.** For Step 23 with local staging, Resend and private MongoDB files, follow [Setup](../START-HERE.md) and [Operations](step-23-operations.md).

Source: CodeCircle Master PRD v1.0 (5 Dec 2026) and the agreed Orange Edition HLD. This document records design decisions; later-sprint contracts are not implemented endpoints.

## Scope

P0 core beta: verified identity, daily Arena, dashboard, anonymous leaderboard, XP/coins/streaks, Rewards/My Library, admin. P1: lessons, manually scheduled interviews, leagues/challenges. P2: AI, payments, social. Sprint 1 establishes only the application and API foundation. Keep WhatsApp as community channel. The preview has no authentic student data.

## Topology

Browser → React / Vite → `/api/v1` (Vite proxy locally, HTTPS in production) → Express modular monolith → Mongoose / MongoDB. Later: private object storage for learning files and email service for verification. No Redis, microservices, queue or code execution at launch unless justified.

- `client/src/pages`: public landing, preview, status, account placeholders.
- `client/src/features`: module boundaries reserved for subsequent sprints.
- `client/src/lib`: API URL, health query, persisted theme.
- `server/src/app.ts`: injectable Express factory (testable without opening a listener).
- `server/src/server.ts`: environment loading, startup, graceful shutdown.
- `server/src/config`: validated config and Mongo lifecycle.
- `server/src/modules/health`: real liveness/readiness.
- `server/src/modules/*`: reserved domain folders, no fake implementations.

## Implemented API

| Method | Path | Behavior |
|---|---|---|
| GET | /api/v1/health | 200 when API process responds; includes connection state, not a DB query |
| GET | /api/v1/ready | 200 when Mongoose reports connected; otherwise 503 |
| Any unmatched | — | 404 with structured error object |

Health status uses Mongoose's reported connection state, not a database ping. Health is public and returns no connection URI or student information. CORS permits configured origins, not a replacement for access control. Helmet, bounded JSON parser and a rate-limit middleware are established for future API routes; infrastructure probes are exempt. Before deploying behind a reverse proxy configure trusted proxy handling explicitly and review rate limits. API uses no credentialed requests in Sprint 1.

## Next-sprint design constraints

- Identity: normalized unique email/pseudonym, secure password hashing, verification tokens, server-side authorization, session invalidation, HTTP-only cookies, CSRF defenses. Do not expose private identity on leaderboard responses.
- Arena: immutable published quiz version, one attempt per user/quiz unique index, server-authoritative deadline, server grading, answers hidden until quiz closes. Rank eligible finalized attempts by correct count then elapsed time; exact ties share rank. Define tie payouts and weekly formula before implementation.
- Economy: append-only coin ledger, signed amount, source event, reason, actor and unique idempotency key. Atomically update balance, inventory and entitlement using MongoDB transactions. No negative balances, transfers or cashouts. XP is non-spendable. Proposed completion +2, top 10 +5, top 5 +10, first +15 (highest tier only), three top-three +15, three wins +30, example resource 60 coins. Bonus overlap, caps, XP formula remain undecided.
- Streak: proposed eligible completion once per IST calendar day; test day boundaries and missed days.
- Library: authenticated entitlement checks and private storage; avoid public resource URLs.
- Operations: audit admin actions, review anti-cheat flags manually, test concurrency and restore, do not silently edit ledger records.

## UI decisions

Orange #F97316, burnt orange #C2410C, dark #101114, dark panel #1C1D22, light #FAFAFA. Orange is the accent; primary buttons use darker orange on light backgrounds and dark text on bright orange in dark mode to improve contrast. Original SVG mark approximates the selected circular community/code logo; it is a starter asset, not a trademark clearance or pixel-perfect recreation. CSS names Inter, Space Grotesk and JetBrains Mono with local/system fallbacks; no external font download or font files bundled. Theme is persisted locally; first load follows system preference if no saved preference exists. Public pages prioritize mobile navigation and keyboard focus; formal accessibility testing remains outstanding.

## Acceptance for Sprint 1

Run the checklist. Sprint 2 begins only after local install, build, tests, browser checks and a real DB connection pass. Future beta targets (60 concurrent users, p95 ordinary API latency <500ms, no duplicate payouts or negative balances) remain goals, not measured claims.

## Sprint 4 implementation addendum

Arena now uses `QuizAttempt` records with immutable `quizRevision`, `startedAt`, `deadlineAt`, a nullable answer array, revision-based compare-and-set, server score, elapsed time, status and eligibility. Unique user/quiz index enforces one attempt. The API process sweeps expiries every five seconds; access paths also reconcile missed jobs. Published snapshot keys stay private until close; server derives scores. Admins cannot compete. See `sprint-4-arena.md` for final API contract and decisions. Leaderboards and ledger are future sprint work. All earlier sections describe the initial architecture and historical scope.

## Sprint 5 implementation addendum

Game engine: `gamification/game.rules.ts`, `game.config.ts`, `game.models.ts`, `game.service.ts`, `game.routes.ts`. All awards settle after quiz close in a single transaction; an ordered worker retries unfinished closed quizzes. CoinTransaction, XpEvent and DailyStanding provide ledger and ranking snapshots; cached balances and streaks are written atomically. Daily/weekly leaderboard, coin history, dashboard and read-only game operations APIs/UI now implemented. See `docs/sprint-5.md` for proposed policy, configuration, API, upgrade/backfill and limits. MongoDB transactions are mandatory for database-backed operation. Reward debits/redemption and compensating corrections are not yet implemented.

## Sprint 6 implementation addendum

Rewards are draft/published/archived catalog items with immutable private resource metadata, price, stock and revision. Redemption transaction atomically debits User, decrements stock, inserts signed CoinTransaction, Redemption and Entitlement; duplicate protection uses unique user/reward indexes and ledger event ID. Private file adapter uses local disk only in development or AWS S3 in production, with authenticated entitlement check and integrity-checked attachment delivery. See `sprint-6.md` for exact contracts, decisions and limits.

## Sprint 8 addendum
Production pilot: Vercel root deployment rewrites same-origin `/api` to one paid always-on Render Express service (Singapore); Atlas transaction cluster, private encrypted AWS S3, TLS SMTP. Mandatory production invite and per-admin TOTP secrets configured in backend environment; replay marker is consumed atomically and session carries seed digest to invalidate sessions on rotation. No client secrets or public storage URLs. `/api/v1/admin/pilot` derives aggregate metrics from existing records, no additional personal tracking. Runtime readiness checks DB connectivity via ping; existing structured logs and worker backlog support monitoring. CI must pass with committed lockfile, manual release of verified SHA plus staging smoke; real services and checks require founder setup. See `sprint-8-launch-runbook.md` and `beta-onboarding.md`.
