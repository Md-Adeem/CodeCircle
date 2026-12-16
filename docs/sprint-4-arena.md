# CodeCircle Sprint 4 — Daily Quiz Arena (v0.4.0)

Extends the exact Sprint 3 repository, Master PRD FR-01–FR-04 and HLD. Orange Edition, auth, admin publishing and immutable snapshots remain intact. No payments, AI, rankings or coin/XP/streak awards in this sprint.

## Rules and design decisions

- Verified student accounts only (admins see answer keys and are excluded from competitive participation). One unique `(userId, quizId)` attempt; concurrent start requests return the same attempt, including after it ends. No restart.
- Quiz opening is inclusive; close and attempt deadline are exclusive. Deadline = min(server start + configured duration, quiz close). Late starts get a shorter window, explicitly disclosed before starting. Timestamps stored as UTC; display IST. Server clock must be synchronized with MongoDB; the database uses `$$NOW` to guard atomic answer writes and finalization. The browser timer is approximate and anchored to server responses plus a monotonic local clock. It never controls scoring or grants extra time; network latency can make it display a slightly optimistic countdown.
- One answer per MCQ: option index 0–3, null for unanswered. Immediate per-selection autosave, acknowledged before next navigation. No offline queue; failed/ambiguous save blocks edits until reload. Unacknowledged answers may have been committed; reload reconciles. Refresh restores saved answers, not the previously displayed question index. Timer continues offline and on refresh.
- Each save increments a revision; compare-and-set guards conflicting edits, expiry and finalization. Score is correct count, no penalty; accuracy = correct / total × 100 (unanswered count against accuracy). Elapsed time measured by server; expiry uses deadline, not worker run time. Stored score/elapsed/eligibility are inputs for Sprint 5.
- Manual submission and expiry lock the attempt. Repeat submissions return the same final result state. Auto-expiry job every 5 seconds, bounded batch of 100; it starts on boot, no overlapping ticks within one instance. Read/submit/write paths also reconcile expiry. A stopped/sleeping server cannot run the worker, but expired writes remain forbidden when back online and pending attempts catch up. Multiple workers are safe via revision CAS. No exact five-second SLA.
- All score fields, correct answers and explanations are withheld from student API until competition close (including history). No client answer key. Admins keep existing content review. Result review only for the owning student.
- Provisional fast-completion flag: manual finalization with fewer than 500 ms per answered question. Flag stored internally for later human review; no auto-disqualification. No browser surveillance or claim to detect all cheating. `eligible` defaults true; minimum participation, empty attempts, exact ties, weekly ranking and payout policy require Sprint 5 approval. Admin moderation/disputes UI not in scope. Rate limit is inherited IP-based; tune and add per-account/distributed limits before shared-network beta.

## New API (prefix /api/v1)

All routes require verified student session, no-store responses, and existing origin/custom-header/JSON CSRF protection on mutations. Server always derives userId from session. Requests reject extra fields.

| Method | Path | Body / response |
|---|---|---|
| GET | /quizzes/:id/attempt | Quiz metadata, serverTime, own attempt or null; no snapshot for nonparticipants |
| POST | /quizzes/:id/attempts | `{}` → `{attempt}` (201 new, 200 existing, 409 closed/not open if none) |
| GET | /attempts | `?page=1` → own paginated summaries, 20/page |
| GET | /attempts/:id | `{attempt}` (including active safe questions or released review) |
| PUT | /attempts/:id/answers | `{revision, questionIndex, optionIndex}` (nullable option) → updated `{attempt}`; stale or ended 409 |
| POST | /attempts/:id/submit | `{revision}` → finalized `{attempt}`; same result if already finalized |
| GET | /attempts/:id/result | `{attempt}` after close; 409 before release |

Unauthorized ownership returns 404; admin participation 403; invalid ID or inputs 400. Attempt view exposes no internal user ID, flags or answer key before release. Own selections, safe questions, revision and server times returned while active. Submitted state before close has no questions/result. Results are derived from immutable published snapshot and locked answer array. New collection `quizattempts`: unique identity/quiz index, deadline sweep index, history and rank indexes. No destructive migration; startup awaits index creation.

## Acceptance checks

- Start before/after window rejected; concurrent starts same ID/deadline; admin cannot compete; unauthorized owner denied.
- Save correct/wrong/null; invalid indices fail; stale revision rejected; refresh and two-tab recovery; late writes rejected even before sweep.
- Submit twice; manual submit versus autosave/expiry races; server score unchanged by bank edits; no results before close; release and history after close.
- Close browser mid-attempt, wait, restart server if desired: worker or next read finalizes using stored deadline and saved answers.
- Check responsive screen, keyboard navigation, both themes, slow/unreliable connection, timer warning, and student dashboard link. Test 60 concurrent students in staging; target not yet measured.
- Run `npm run typecheck`, `npm test`, `npm run build`; optional `TEST_MONGODB_URI` enables isolated DB tests. Production needs real SMTP, load and security checks, plus later economy modules. See root README.

## Current packaging limits

npm registry DNS failed in the build environment. No installed dependencies/lockfile, full typecheck, Vite build, live DB, Vitest or browser smoke test is claimed. Standalone pure-rule assertions and TypeScript syntax/transpilation are separate checks. Do not deploy this as a verified production release.
