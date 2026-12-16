# Sprint 7 / Integration, testing & security — v0.7.0

Scope: extend Sprint 6, retaining the Orange Edition and all original flows. The Master PRD v1.0 remains a draft; these technical rules are provisional. This source is a pilot candidate, not a verified production release.

## New API contracts (all `/api/v1`)

| Method / path | Payload or query | Access / effect |
|---|---|---|
| POST /auth/forgot-password | email | Generic reply; verified users get a 30-minute link, resend cooldown 60 sec. Loopback dev returns test link. |
| POST /auth/reset-password | token, password | SHA-256 token lookup, scrypt password, atomic consume and epoch increment; old sessions invalidated. |
| GET /admin/game/reviews | attemptId | Latest 100 immutable review events. |
| POST /admin/game/reviews | attemptId, decision, note, password, requestKey (UUID) | Admin password step-up; only flagged finalized attempts on settled quizzes. Decisions cleared/confirmed/reopened; retries with same key return existing event. |
| GET /admin/game/student | username | Admin lookup of student's balance (no email). |
| GET /admin/game/corrections | none | Latest 100 correction audit records, actor, signed amount, note, key and timestamp. |
| POST /admin/game/corrections | username, amount, note, password, requestKey (UUID) | Atomic user balance and compensating ledger entry, signed nonzero integer ±1000, no overdraft; same key and payload replay; mismatch rejected. |

Existing API responses gain optional `note` on wallet entries and `X-Request-ID` response header. No password, token, request body, URL, IP or user identity is logged in request logs. Logs include method, status, duration, event, timestamp, generated correlation ID. Some third-party infrastructure may log additional metadata; configure redaction there too.

## Migration and design decisions

- Existing users and sessions without authVersion are treated as epoch zero. Reset increments epoch; a session created with the previous password during a race is rejected on subsequent authentication. Old sessions are removed best-effort. Already-authorized in-flight requests cannot always be revoked. Admin grant via CLI increments epoch; administrators must sign in again. Admin access requires a session created within 12h; student sessions remain seven days. Password re-confirmation for moderation and coin corrections. MFA is still required as a future security gate for public launch; use restricted staff access during supervised testing.
- Recovery response text is uniform in SMTP mode; delivery timing can still differ. IP limits, per-account cooldown and high-entropy tokens mitigate abuse, but shared/restarting/multi-instance limits need external edge controls. Dev verification and reset links are intentionally exposed ONLY for local testing and do not establish email ownership. No password reset for unverified accounts: use resend verification.
- Moderation is post-settlement by design. Flags alone do not establish cheating. Review history is append-only; confirmed concerns do not silently change eligibility, ranks, XP or streaks. If compensation is justified, add a separate signed coin correction with the evidence/review reference in the note (do not include sensitive information). No negative balances; if coins are already spent, use the dispute process instead of taking away entitlements. Review decisions can be reopened; the latest event is the current decision. Document student contact and appeal procedure before beta. Full rank recalculation, appeal portal and independent dual approval are not implemented.
- The signed correction is not quiz income and does not consume earning caps. A request UUID is scoped to its admin. Reuse the same key and unchanged details if a response is lost. New keys represent new operations. The UI retains the key during a retry; after a reload inspect audit before retrying. Audit entries are application-append-only, not tamper-proof against direct DB operators. Limit database permissions and export audit logs.
- A quiz-start transaction now writes a small counter on the quiz (without changing its immutable content revision). This fences late attempt insertion against the settlement transaction on the same quiz document. Shared-IP API ceiling now 1800/min plus 120/min per authenticated actor; auth and upload limits remain stricter, stagger shared-network onboarding. These in-memory rate limits reset on restart and are not distributed.
- Accessibility: 44px button targets, keyboard skip link focus, route main focus, mobile nav control association and forced-color focus styles. No WCAG compliance certification; manually test screen readers, zoom, mobile and contrast. Timer accommodations remain a product policy decision.

## Test plan

`npm test` executes pure/API tests; Mongo integration suites skip without TEST_MONGODB_URI. `RUN_PILOT_LOAD=1` enables the 60-student concurrency suite. It uses synthetic users, one question, simultaneous start/save/submit, two settlement calls, 60 competing redemptions of one unit and ledger reconciliation. It reports in-process p95, not production end-to-end latency. Test fixture edits quiz closing times only inside disposable DBs. Existing Sprint 2–6 tests retain coverage for registration, expiry, tie payout, immutable snapshots, duplicate redemption and file access.

`npm run test:e2e` runs Playwright with a dedicated loopback fixture API and actual Vite UI. Fixture endpoints live in server/tests, are excluded from production build, and protected by a random fixture secret. It creates one synthetic student, a quiz and a private TXT reward. Tests verify login, saved answers after reload, submission, score release, settlement, redemption, download, password reset, session invalidation and mobile/keyboard navigation. Fixture advances the closing time after submit; production time is unaffected. Stop existing servers and use a disposable replica set.

CI installs deps, creates an ephemeral replica set, runs typecheck, unit/API/Mongo integration, build, 60-user test, Playwright and dependency audit. CI has not been executed during packaging. Commit package-lock.json generated by npm install and rerun CI before beta.
