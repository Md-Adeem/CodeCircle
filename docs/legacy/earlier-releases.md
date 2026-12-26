# Archived project notes through Sprint 9A.1

See [the current setup](../../START-HERE.md). Older provider commands are retained for reference.

Start with [Sprint 9A.1 engineering baseline](../sprint-9/engineering-baseline.md), [staging acceptance](../sprint-9/staging-security-acceptance.md), and [verification evidence](../sprint-9/verification.md). This is a pre-release; do not deploy to production until those gates pass. Sprint 8 instructions are historical where they conflict.

This is an extension of the original Sprint 1 repository (not a separate mockup). It preserves the responsive landing page, logo, theme switching, preview, API health/readiness and MERN + TypeScript structure. Sprint 2 adds verified registration, login/logout, private sessions, student dashboard with real zeroed account stats, and admin access checks. Sprint 3 adds the real question bank, quiz drafts, publication, immutable snapshots, record audit history and student schedule. Sprint 4 adds persistent timed attempts, autosave, server grading, expiry and post-close review. Sprint 5 adds transaction-backed XP/coin awards, streaks, daily and weekly rankings, coin history and admin fair-play monitoring. Sprint 6 adds private resource upload, rewards catalog, transactional coin redemption, inventory and My Library.

## Windows PowerShell setup

Install a current patched Node.js 22.x (>=22.12, <23) and npm 10+, VS Code, and Git if needed. Extract the ZIP into a NEW folder, e.g. `D:\CodeCircle-Sprint8\CodeCircle`. If you already modified earlier sprints, commit/back up your work, then compare/merge the files instead of overwriting blindly. Do not copy `node_modules`, `dist`, or old lockfile over this snapshot. Retain your existing DB URI securely.

From the folder containing this README:

```powershell
npm ci --include=dev
if (!(Test-Path server\.env)) { Copy-Item server\.env.example server\.env }
if (!(Test-Path client\.env)) { Copy-Item client\.env.example client\.env }
```

If PowerShell blocks npm.ps1 use `npm.cmd`. The supplied package-lock.json is required; commit it, review changes and use npm ci.

Edit `server/.env` with your MongoDB Atlas database user's URI. In Atlas create a development cluster, add current IP under Network Access, create database user with read/write permissions to `codecircle`, and use Connect > Drivers. URL-encode special characters in the password. Never put DB credentials in client env or GitHub.

```dotenv
NODE_ENV=development
PORT=5000
CLIENT_ORIGIN=http://localhost:5173,http://localhost:4173
APP_ORIGIN=http://localhost:5173
MONGODB_URI=mongodb+srv://USERNAME:ENCODED_PASSWORD@CLUSTER.mongodb.net/codecircle?retryWrites=true&w=majority
REQUIRE_DATABASE=true
MAIL_MODE=dev
```

Keep `client/.env` with `VITE_API_ORIGIN=` blank to use the Vite proxy. Existing Sprint 1 `.env` works if defaults match localhost; set the new fields explicitly when copying old settings. MongoDB is mandatory for auth; the optional UI-only mode still works with empty URI and REQUIRE_DATABASE=false, but registration returns 503. Sprint 7 requires MongoDB Atlas or a local replica set/sharded cluster for transactions; standalone MongoDB is unsupported.

```powershell
npm run dev
```

Open http://localhost:5173 (not 127.0.0.1 unless you reconfigure origins consistently). API runs on port 5000. Check:

```powershell
Invoke-RestMethod http://127.0.0.1:5000/api/v1/health
Invoke-RestMethod http://127.0.0.1:5000/api/v1/ready
```

Expected health status ok, version 0.7.0, database connected; readiness HTTP 200.

## First student account (local test)

1. Open http://localhost:5173/register. Use a test email and public username (e.g. ByteNinja), plus a unique password at least 12 characters long.
2. In dev mode click **Open local verification link** in the registration response. Reenter your password and verify. This tests the flow, NOT actual email ownership. The API binds to 127.0.0.1 in dev mail mode. Never expose it via a public proxy.
3. Sign in at `/sign-in`. `/dashboard` displays the authenticated username, verified status and account XP/coins/streak (initially zero). Refresh to test persistence.
4. Visit `/admin` while signed in as a student: access denied. Sign out, and confirm `/dashboard` redirects to login.
5. If a link expires or delivery fails, `/resend-verification` requests a new one with email and password; wait at least 60 seconds from the previous send.

## Create your first admin

Register and verify your own test account first. In a separate root terminal:

```powershell
npm run admin:grant -w @codecircle/server -- founder@example.com
```

Replace with your verified account email. Use only an authorized operator terminal; DB credentials are sensitive. Sign out and sign in again (the grant revokes old sessions), then visit `/admin`. The admin API verifies the role server-side. Admin grant does not create a user or bypass verification. No public promotion endpoint exists. Open the Content Studio at `/admin` to manage questions and publish daily quizzes.

## Sprint 3: create your first quiz

1. Sign in with a verified administrator account and open http://localhost:5173/admin.
2. Choose **Question bank**. Add a question with four different options, one selected correct answer, a topic, difficulty and explanation. Create several original questions.
3. Choose **Daily quizzes**. Enter a title, choose active questions and set opening and closing times (IST), both within one calendar day. Example: tomorrow 6:00 PM to 8:00 PM IST, 10-minute attempts.
4. Save the draft, then select **Review questions**. Edit the draft if needed. Click Publish and confirm before its opening time. Published quiz schedule and question snapshot are locked. No cancellation/unpublish flow is provided yet.
5. Open a separate browser profile as a student and visit `/dashboard`. Today's or the next published quiz should appear with its time and question count. Open the Arena to start a timed attempt once the quiz opens. Answer keys are withheld until the quiz closes.
6. Change/archive a question in the bank. The published quiz review must still show the frozen version. Drafts referencing archived questions cannot publish until updated.

Try this original example: **What is the worst-case time complexity of binary search on a sorted array?** Topic DSA; difficulty easy; options O(n), O(log n), O(1), O(n²); correct answer O(log n); explanation: Each iteration halves the remaining search interval.

See `docs/sprint-3-content.md` for API contracts, rules and acceptance checklist. Existing verified users and sessions remain compatible; no destructive database migration or seed is required. Startup creates the new collections/indexes. Back up your DB first.

## Sprint 4: test the Daily Quiz Arena

1. Publish a small quiz with a near-future opening time and a short duration (e.g. 1 minute); keep opening and closing within one IST calendar day. Use a window longer than the duration to test result locking.
2. In a separate browser profile sign in as a verified **student**, not admin. On `/dashboard`, open the Arena. Click Start after opening. Each choice saves immediately; wait for confirmation before navigation. Clear answer saves null.
3. Refresh: the same attempt ID, deadline and saved selections must return. Open a second tab and test stale edits; reload the saved state if a conflict is shown. Do not use a production quiz for tests.
4. Submit manually, or let the deadline pass (even with the tab closed). The API worker sweeps expired attempts every five seconds when running, and reads/writes reconcile missed expiry. The server grades only acknowledged saved answers. No browser timestamp is trusted.
5. Before closing, the status page shows only completion and saved answer count. After closing, open the result for correct/incorrect/unanswered totals, score, elapsed time and explanations. Open `/arena` to revisit previous attempts. Verify a second student cannot read your attempt.
6. After competition close, the settlement worker credits XP/coins and updates streaks/rankings. See Sprint 5 below.

See `docs/sprint-4-arena.md` for details, API contract, timing policy, fair-play boundaries and acceptance checks. Existing data is preserved; startup creates a new quizattempts collection and indexes. Back up the database before upgrading.

## Sprint 5: test the Game Engine

- Back up your existing database before starting Sprint 5. Existing closed Sprint 4 quizzes are automatically settled in chronological order, including real historical eligible attempts. Use a fresh test database if you do not want old test attempts to become awards. Do not run old Sprint 4 and Sprint 5 servers together on the same database.
- Publish a future quiz and play with at least three distinct verified student accounts (not admins). Answer at least one question per eligible account. A blank attempt earns nothing. Before close, rankings and rewards are not released. After close/expiry, the worker runs every 10 seconds while the API is running; it retries on failure/restart.
- Open `/dashboard` for real XP, balance, streak and recent rank; `/leaderboard` for daily/weekly views; `/coins` for your private credit ledger. Select the quiz date if needed. `/admin/game` shows settlement status and read-only flags. No student can access this admin page or API.
- Defaults: 20 XP + 10 XP per correct answer, 2 completion coins, highest rank tier only (+15 first / +10 Top 5 / +5 Top 10), full tier for exact ties, minimum 3 eligible participants for placement/run bonuses. Every third consecutive Top 3 or win pays +15 or +30 respectively; highest simultaneous bonus only. Cap 47/day, 150/week. A blank attempt gets no rewards; a suspicious speed flag does not automatically disqualify. Daily/weekly caps can reduce even completion payout if exhausted.
- Rules are proposed, configurable via `GAME_RULES_JSON` in `server/.env` and frozen on publication; old Sprint 4 quizzes snapshot startup defaults at first settlement. Restart after edits. See `docs/sprint-5.md` for details. Only administrators can publish, no client can submit reward amounts.
- Weekly ranking aggregates correct answers and elapsed time for Monday–Sunday IST; no extra weekly payout. XP/coin events, user caches, streaks, standings and settlement marker commit atomically. Sprint 6 implements resource redemption and negative ledger debits. Sprint 7 adds audited coin corrections. Leagues, interview rewards, AI and payments remain later work.

## Sprint 6: test Rewards Store & My Library

- Use the same Atlas/replica-set URI only after backing up and stopping Sprint 5. Set `RESOURCE_STORAGE=local` in `server/.env` for development. Files are stored privately under the server `.private-resources` directory by default; back up this directory alongside MongoDB. Never point it at `client/public` or a publicly served folder.
- Sign in as administrator, open `/admin/rewards`, create a draft, set the coin cost and remaining stock, upload a PDF or TXT (max 5 MiB), then publish. Try the included original `docs/samples/DSA-Revision-Guide.txt` (suggested price 60 coins). Catalog starts empty; no fake student credits are seeded.
- Student signs in, earns coins through quizzes, opens `/rewards`, selects a resource and confirms the price. Check `/coins` for the debit and `/library` for the downloadable file and redemption history. Duplicate attempts do not charge again. Archive a reward and check that existing owners still have access. Try an unauthorized download and sold-out item.
- For production, configure a private S3 bucket (see `docs/sprint-6.md` for IAM, backup and staging setup). Production rejects local file storage. Set `RESOURCE_STORAGE=s3`, `RESOURCE_S3_BUCKET` and `RESOURCE_S3_REGION`, plus appropriate AWS credentials. Real object storage and SMTP need staging verification.

## Real email verification (SMTP)

Obtain SMTP credentials from your mail provider. Set server `.env` (example placeholders, no secrets bundled):

```dotenv
MAIL_MODE=smtp
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=YOUR_SMTP_USERNAME
SMTP_PASSWORD=YOUR_SMTP_PASSWORD
MAIL_FROM=CodeCircle <verified-sender@example.com>
```

Port 587 uses required STARTTLS; if your provider uses implicit TLS on 465, set SMTP_PORT=465 and SMTP_SECURE=true. Use a provider-authorized sender. Restart and register a new test user; check email/spam. Verify SMTP delivery before opening to students. Never share secrets.

## Quality checks

```powershell
npm run typecheck
npm test
npm run build
```

Optional real-Mongo test, using a disposable development test cluster with create/drop permissions (not production). Test creates and drops only generated `codecircle_test_*` `codecircle_content_test_*` and `codecircle_arena_test_*` and `codecircle_game_test_*` and `codecircle_rewards_test_*` databases; normal tests skip it without this env variable:

```powershell
$env:TEST_MONGODB_URI='mongodb://localhost:27017/?replicaSet=rs0'
npm test -w @codecircle/server
Remove-Item Env:TEST_MONGODB_URI
```

This assumes a locally running MongoDB replica set named rs0. To use Atlas instead, set its disposable test connection URI. Do not commit it. Unit tests cover hashing, validation, CSRF, guest restrictions and config; DB integration covers registration, duplicate pseudonyms, verification, sign-in, role check, expiry and logout. CI uses npm ci with the supplied lockfile and rejects skipped database suites.

## Deployment (not yet public-beta ready)

Use HTTPS and a same-origin reverse proxy for `/api` (preferred) or same-site custom domains. Locally Vite proxies to Express. For Vercel/Render, configure Vercel to rewrite `/api/:path*` to your actual HTTPS Render URL **before** the existing SPA fallback rewrite. Keep VITE_API_ORIGIN empty with a same-origin proxy, and test Set-Cookie and Origin forwarding. No fake Render URL is bundled. Separate unrelated domains may block SameSite=Lax cookies. Set production NODE_ENV, MONGODB_URI, CLIENT_ORIGIN and APP_ORIGIN to exact HTTPS frontend origin, MAIL_MODE=smtp and real SMTP settings. Keep TRUST_PROXY_HOPS=0; Sprint 9A.1 requires verified explicit TRUSTED_PROXY_CIDRS with TRUST_PROXY_CONFIRMED=true to trust forwarded IPs. Production rejects dev email mode. Render start: build server workspace, `npm start` at root; health `/api/v1/ready`.

Before public beta: complete password recovery, data retention/deletion, pseudonym moderation, admin MFA/audit, distributed and per-account rate limits if needed, SMTP tests, accessibility and dependency/security review. See `docs/sprint-2-auth.md` for decisions and API contracts. No payment or AI integration.

## Packaging verification

Sprint 6 ZIP extended into v0.7.0. See `docs/sprint-7-verification.md` for executed checks and outstanding verification. Source release only, not production certified.

## Sprint 7 — Security and acceptance

- `/forgot-password` and `/reset-password`: recover verified accounts via a one-use email link, valid 30 minutes. Dev links are exposed only in loopback development mode; SMTP is required in production. Existing sessions stop working after reset.
- `/admin/moderation`: record append-only reviews of flagged settled attempts, and apply signed coin corrections with administrator password confirmation and a reason. Corrections are visible in the wallet. No retroactive ranking edits or revocation of downloaded resources.
- Admin access requires a session younger than 12 hours. Sign out and sign in again when needed.
- Before upgrade, stop Sprint 6, back up the DB and private resource directory or S3 objects. Do not run old and new workers together. See `docs/sprint-7.md`, `docs/backup-recovery.md`, and `docs/production-readiness.md`.

```powershell
npm run typecheck
npm test
npm run build
# Explicitly point to a disposable transaction-capable test cluster. Never production.
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27017/?replicaSet=rs0"
npm run test -w @codecircle/server
$env:RUN_PILOT_LOAD = "1"
npm run test -w @codecircle/server -- tests/pilot.mongo.test.ts
Remove-Item Env:RUN_PILOT_LOAD
# Stop npm run dev first. Browser test starts isolated API and Vite on 5000/5173.
npx playwright install chromium
npm run test:e2e
```

The browser fixture, Mongo tests and load test create uniquely named disposable databases and drop only their own databases. Use a dedicated test cluster with sufficient permissions; do not point tests at real student data. Production checks: `npm run check:production` with production-mode server environment and the application stopped/paused for a consistent ledger scan. The package is not a security-certified production release.

## Sprint 8 — private beta deployment (v0.8.0)
Read **[the launch runbook](../sprint-8-launch-runbook.md)** before provisioning or inviting students. Includes Render Blueprint, Vercel routing, Atlas, private S3 IAM, SMTP, TOTP, invite code, monitoring, CI and rollback. See [beta onboarding](../beta-onboarding.md) and [verification](../sprint-8-verification.md). Deployment is not performed by the ZIP. Production intentionally fails closed until real SMTP, S3, Atlas, one canonical HTTPS origin, admin TOTP mapping and invite code are configured. Use the supplied lockfile, commit and pass CI before deploying. For staging use independent services/database/bucket. `/beta` is the onboarding guide; `/admin/pilot` is protected aggregate analytics. `npm run beta:secrets -- YOUR_EMAIL` generates private values; never run it in CI. Configure the independent staging/production mapping first as described in the Sprint 9 staging guide, then run configure:vercel for the approved API target. `npm run smoke:production -- https://YOUR_DOMAIN` checks the deployed frontend and API after manual release. Sprint 9A.1 overrides conflicting release and proxy configuration; see the new docs above.
