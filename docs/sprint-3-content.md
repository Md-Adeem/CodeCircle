# Sprint 3 — Admin content studio (v0.3.0)

Basis: Master PRD v1.0 §02 P0 Admin, §03 FR-01/02/04, §05 Arena + Operations, and the prior HLD. This sprint prepares content for the future timed competition. Orange Edition design tokens and Sprint 2 identity remain in use.

## Delivered scope

- Admin UI: create/edit/archive four-option single-answer MCQs, choose topic and difficulty, write explanations, browse/filter/paginate question bank.
- Quiz UI: choose and order questions by selection order, save/edit drafts, review questions and keys, publish with explicit confirmation, inspect immutable published snapshot. Published quiz list shows scheduled/open/closed status. Admin-only history API records actor ID, action, revision and UTC time for each change.
- Student dashboard: authenticated schedule endpoint gives today's published daily quiz plus next upcoming quiz; no actual attempt starts, content or answers. No scoring, rank payout, XP or coin writes occur.

## Proposed rules (configurable in later sprint)

- One published quiz per IST calendar day; multiple drafts are allowed. Schedule inputs are IST and saved as UTC. Opening must be in the future at publication; closing is exclusive and may equal the next midnight. The window must be at least the configured attempt duration. Valid range: 1–30 questions, 1–120 minutes. Each question has four distinct trimmed options, one correct index (zero-based), and an explanation. These are implementation defaults, not approved final product policy.
- Published schedule and snapshot are immutable; a later question edit/archive cannot change a published quiz. Drafts reference active bank questions; publishing copies the question content and its revision in selection order. Concurrent question changes around publication are resolved by the version read during snapshot assembly. Draft review is a preview of the current bank, not a lock. A stronger cross-document publication lock/transaction can be added if needed. No unpublish/cancel/reschedule after publication in this sprint; define operational correction policy before public beta.
- Optimistic revision checking protects edits, archiving and publishing from stale form writes. MongoDB unique partial index on publishedDay prevents concurrent duplicate publication. Atomic single-document writes pair revisions with embedded change events. History is append-only through these API routes, not a tamper-proof external audit store; database administrators can edit it. No permanent deletion, restore, bulk import, approval workflow or admin-wide audit dashboard yet.
- Backend reuses Sprint 2 verified session, role checks, origin/CSRF guard and rate limiting. Student endpoint uses an explicit safe metadata allowlist and does not return question IDs, answer keys or explanations. Admin routes return content only to verified admins and use no-store. Production SMTP, HTTPS, cookie and proxy configuration unchanged.

## REST API (prefix /api/v1)

All /admin routes require verified administrator session. POST/PUT require allowed Origin, X-CodeCircle-Request: 1 and application/json. All responses use JSON except prior logout endpoint. All reads require verified session; errors follow existing {error:{code,message}} convention.

| Method | Path | Request / response |
| --- | --- | --- |
| GET | /admin/questions | page, topic (exact), difficulty, status; {items,total,page,pageSize} |
| POST | /admin/questions | question input; 201 {item} |
| GET | /admin/questions/:id | {item} |
| PUT | /admin/questions/:id | {revision,question}; {item} |
| POST | /admin/questions/:id/archive | {revision}; {item} |
| GET | /admin/questions/:id/history | {history} |
| GET | /admin/quizzes | page; {items,total,page,pageSize} |
| POST | /admin/quizzes | quiz input; 201 {item} |
| GET | /admin/quizzes/:id | {item}, without snapshot |
| PUT | /admin/quizzes/:id | {revision,quiz}; draft only |
| POST | /admin/quizzes/:id/publish | {revision}; publish once |
| GET | /admin/quizzes/:id/review | {revision,status,questions}; draft current bank or published snapshot |
| GET | /admin/quizzes/:id/history | {history} |
| GET | /quizzes/today | {today,next,serverTime}; safe student metadata only |

Question input: {prompt,topic,difficulty:'easy'|'medium'|'hard',options:[string,string,string,string],correctIndex:0..3,explanation}. Quiz input: {title,questionIds:[ObjectId strings],opensAt:ISO datetime with offset,closesAt:ISO datetime with offset,durationMinutes:int}. Student metadata: {id,title,opensAt,closesAt,durationMinutes,questionCount,status:'scheduled'|'open'|'closed'}. Responses 400 invalid input/unavailable questions, 401 unauthenticated, 403 unauthorized or CSRF denied, 404 unknown detail, 409 stale write or duplicate published day, 503 DB unavailable.

## MongoDB collections

questions: prompt, topic, difficulty, options, correctIndex, explanation, status, revision, history, timestamps. quizzes: title, questionIds, opensAt, closesAt, durationMinutes, status, revision, publishedDay, publishedAt, snapshot (private by default), history, timestamps. Snapshot embeds questionId, questionRevision and complete question fields. Existing users/sessions unchanged. Startup awaits model indexes. No seeded questions or credentials.

## Local acceptance

- [ ] Install dependencies, typecheck, test and build. Run optional disposable Mongo integration tests (README).
- [ ] Verified student gets 403 for admin question/review/publish routes; anonymous gets 401; no CSRF headers gets 403 on writes.
- [ ] Create question; reject duplicate options, invalid answer, malformed IDs; filter by topic/difficulty/status; edit and archive; stale revision gets 409.
- [ ] Create/edit draft, reject duplicate/unavailable questions and invalid schedules; review ordered questions and explanations; publish future quiz; a second published quiz on same IST date gets 409.
- [ ] Student schedule excludes drafts, reflects published quiz, never contains answers or explanations. Try mobile and both themes.
- [ ] Edit/archive bank question after publication; published review stays unchanged; verify history and reject edits to published quiz.
- [ ] Existing auth registration/login/logout and session persistence still work.

## Sprint 4 handoff

Use Quiz.snapshot as the sole source for attempt questions and answer keys; student attempt responses must construct a safe DTO without correctIndex/explanation until quiz closes. Implement unique (userId,quizId), server-measured deadlines (min(openedAt + duration, closesAt)), idempotent start/submit, autosave, expiry finalization, scoring and result review. Define cancellation and correction policy before beta. Do not infer score, XP, coins or rankings from the schedule.
