# Step 23 | Running the private beta

[Setup](../START-HERE.md) · [Local checks](step-23-verification.md) · [Private reporting](../SECURITY.md)

Use this runbook for the split web and API deployment. Select a single operator who can pause invitations and a backup operator with their own MFA. Start with practice quizzes only. Write down the current release SHA, last good release SHA, database project and hostname, frontend origin and planned quiz window in IST. Keep credentials separately.

## 1. First live administrator

1. Confirm both deployments use the reviewed revision. Verify HTTPS and the canonical web hostname in a fresh browser. Run the public smoke check in section 2.
2. Register at `/register` using the invite code and the exact founder address in `ADMIN_TOTP_SECRETS_JSON`. Check the sender, DKIM, SPF and DMARC results in the real inbox. Open the verification link, check the destination and enter the account password. The account starts as a student.
3. Use a trusted computer with disk encryption and a separate clean checkout. Temporarily allow its exact public IP in the live Atlas project. Check that neither the shell nor the checkout contains local staging or test variables. A variable inherited by Node can override `--env-file`.
4. From the repository root run `npm ci --include=dev` and `npm run build:api` **before** handling private settings. Copy the keys listed in `deploy/production.env.example` to an owner-only file outside the checkout, such as `$HOME\codecircle-live.env`. Use the same values as the live service. Do not include test flags or provider-generated settings. Wrap the JSON value in single quotes in the file, for example `ADMIN_TOTP_SECRETS_JSON='{"founder@your-domain.example":"REPLACE_WITH_REAL_TOTP_SECRET"}'`. Enter the raw JSON without the outer single quotes in Render.
5. While no students are using the service, replace the example address and run the commands below. Treat any error as a stop signal.

```powershell
node --env-file="$HOME\codecircle-live.env" server/dist/scripts/grant-admin.js founder@your-domain.example
node --env-file="$HOME\codecircle-live.env" server/dist/scripts/check-production.js
```

The grant revokes old sessions by advancing the account version. Run it once per verified administrator. The second command checks transaction support, selected unique indexes, admin MFA configuration, nonnegative coin balances and agreement with the ledger. Require at least one admin and zero for `adminsMissingMfa`, `negativeBalances` and `ledgerMismatch`. Run that check during quiet windows, with writing paused for reconciliation.

Remove the temporary file and Atlas access rule after use. Sign in again with the authenticator. Confirm a wrong code fails. Open `/admin`, `/admin/game`, `/admin/pilot` and `/admin/rewards`. Use a separate student session to confirm admin data is denied. If the key is lost, verify the operator's identity, provision a fresh unique authenticator key and replace the mapping securely on Render. Check access again after a controlled deployment.

## 2. Check the live routes

Open the website once before running the smoke test. A first request to a sleeping service can exceed the script's ten-second request timeout. Record that delay separately. A repeat timeout is a release blocker.

```powershell
npm run smoke:production -- https://quiz.your-domain.example
```

The optional GitHub Actions workflow **Beta smoke** reads the `BETA_ORIGIN` variable on environment `beta`. Select the deployed revision when running it manually. Use the exact frontend origin without any path. Neither method signs in or sends mail.

| Check | Expected result | What to do if it fails |
| --- | --- | --- |
| Open `/dashboard` from a new window | SPA loads and requests sign-in | Check frontend output directory, SPA fallback and HTTPS redirect |
| `/api/v1/health` on the web and direct API hosts | JSON with `codecircle-api` and the correct version | Compare release SHAs and rewrite order. HTML signals a broken API route |
| `/api/v1/ready` | HTTP 200 and `ready` from the DB probe | Check pinned hostname, password encoding, Render outbound list and Atlas status |
| `/api/v1/workers` | HTTP 200 and `ok` after startup | Check maintenance, Render logs and the worker panel at `/admin/game` |
| `/api/v1/me` without login | 401 and private, uncached response | Stop if cached account data is visible |
| Actual login through browser | `__Host-cc_session` on the frontend with Secure, HttpOnly, SameSite=Lax, path `/` and no Domain | Check exact origin, proxy forwarding and cookie flags |
| Password reset with another browser | Correct HTTPS link, prior sessions rejected, old token cannot be reused | Check sender logs and the account origin. Never share a link or token |

Create HTTP(S) availability monitors in UptimeRobot for the canonical web homepage and the two API checks for readiness and workers. Use GET, the actual URLs under the web origin and an interval allowed by your plan. Route alerts to the operator. Test alert delivery with the monitor's own test feature. During a maintenance rehearsal, expect a workers alert. Inspect the direct Render endpoints to distinguish an upstream outage from a web rewrite error. Do not use student tokens, privileged requests or a synthetic keep-alive loop.

Readiness tests database access. Worker health requires both tasks to complete successfully within the last minute and neither to report a backlog. The API runs expiry every five seconds and checks settlement every ten seconds while running. Startup triggers both tasks. The health panel only keeps process-local counters. It can reset after a deploy or a restart. A short-lived failure between monitor polls can go unseen.

On Render Free, sleep, restarts, resource limits and quota suspensions can delay jobs. No external scheduler is included. A ping cannot award coins or extend an attempt. Start a session only after checking the live application and worker status. If the first response is slow or a job is delayed, record the measured effect on students.

## 3. Three-student acceptance rehearsal

Use three isolated browser profiles, an additional admin profile and test identities you control. Run deliberate restarts and offline tests on staging. Repeat the normal path with a small, announced live practice round. The platform allows one published daily quiz per IST day. Reserve a separate day for a real launch. Practice attempts and transactions persist.

| Actor | Action | Evidence required |
| --- | --- | --- |
| Admin | Create and publish five questions with a known answer key and a short window | Only public metadata is visible before start. Each account gets the correct quiz |
| A | Answer all five, wait for the saved count, refresh and submit manually | Same selections, one attempt and locked review until close |
| B | Disconnect after starting, change one choice, refresh the same tab after reconnecting and allow sync | A pending choice never counts as saved until confirmed. A newer answer in a second tab wins |
| C | Save one choice, leave the tab and let the deadline pass | Server ends the attempt. Late writes fail and the stored choice is scored |
| Operator | On staging stop the API across close and restart it | Workers catch up. Check standings, ledger and account balances again after a second restart |
| A and B | With enough coins, race to redeem one published unit of a sample reward | One debit, one entitlement, one redemption, stock zero. The other account keeps its balance |
| Winner | Open `/library` and download, then revisit the store | Correct file and no duplicate charge. A different account cannot download it |
| C | Try a separate in-stock reward priced above the available balance | Refused with no debit or inventory change |
| Admin | Review `/admin/pilot`, `/admin/game` and `/admin/moderation` | No unexplained backlog, stale settlement, duplicate credit or reported identity in the public rankings |

Use `/coins` for the ledger and `/leaderboard` for daily and weekly standings. Compare the sum of signed transaction amounts to each balance. Compare XP, placement, streaks and any fair-play exclusions with the rules captured when the quiz was published. Distinguish a quiz that has yet to close from one that has closed and failed to settle. Test keyboard navigation, phone-sized screens and both themes.

The client keeps one unconfirmed selection per quiz per tab in session storage, falling back to memory when browser storage is blocked. Closing the tab or disabling storage can lose an unconfirmed choice. Refresh may require a network connection to load the app. A fresh read checks the attempt ID, deadline and revision before retry. Transient failures use up to six scheduled retries with increasing delay. On a rate limit, wait for the indicated time and reload the saved state. Submission stays blocked while a save is unresolved. Only answers committed before the server deadline count.

## 4. Keep the pilot within budget

- Review actual plan limits, usage and billing settings before inviting students. Budget alerts alone cannot cap charges. Use one Render Free web service, one eligible Vercel Hobby project and one Atlas Free cluster in each of the two projects. No paid staging server, external disk, S3, SMTP service, cron or extra worker is required. Check bandwidth, builds, compute time, Atlas storage and query load each session. Pause invitations before hitting a limit. Check the domain renewal charge separately.
- Production mail uses the Resend HTTPS API. The app reserves at most 96 messages per UTC day in the live database. New verification requests stop at 84 **total** reservations so the last 12 slots can serve recovery. A UTC day changes at 05:30 IST. A 31-day period at the daily cap gives 2,976 reservations. Uncertain failures consume budget. One retry after a network failure or provider 5xx reuses the same idempotency key. This is an application limit. Other senders, provider throttling and quota boundaries can reduce delivery. Avoid bulk invitations by email. Never send passwords or reset links in the community.
- The private rewards store accepts PDF or UTF-8 TXT up to 5 MiB each and 25 MiB total per database, including archived uploads. Scan files before uploading. Archiving does not reclaim space. Save a copy of the original resource off-platform. Monitor collection and index growth. Existing S3 assets are not imported.
- Default rate limits use the socket address. Requests through a shared proxy can share a quota. Test real logins from multiple networks and review 429s. Only configure `TRUSTED_PROXY_CIDRS` with `TRUST_PROXY_CONFIRMED=true` after independently confirming the actual ingress chain and its handling of forwarded addresses. Never rely on a hop count or use Atlas egress entries as proxy trust. In-process rate limits reset on restarts.

## 5. Encrypted backups from a trusted machine

Schedule an operator-led window after each event and before upgrades. The maximum data you could lose is everything since the last usable backup. No hosted backup job is configured. Rehearse with synthetic data before handling any student information. Protect the backup machine, keep decrypted data off shared drives and restrict access to the operator. Determine your retention and deletion rules before collecting student data.

Install [MongoDB Database Tools](https://www.mongodb.com/docs/database-tools/) and [age](https://github.com/FiloSottile/age) on a trusted machine. Confirm `mongodump`, `mongorestore`, `age` and `age-keygen` are on PATH. Generate a key pair once on an offline recovery machine. Use a new file outside the repository. Store the private key and its recovery copy separately from the backups.

```powershell
age-keygen -o "$HOME\codecircle.agekey"
age-keygen -y "$HOME\codecircle.agekey"
```

Only the public `age1…` recipient is needed for a backup. Create a dedicated read-only account for `codecircle_prod`, allowlist the operator IP temporarily and save a UTF-8 file named `cc-backup.private.json` outside the repository. Give only the owner access on Windows, or use `chmod 600` for the config and identity on Unix. Use a restricted directory for output. The JSON file should contain only the URI. Replace the placeholders.

```json
{"uri":"mongodb+srv://USERNAME:ENCODED_PASSWORD@CLUSTER.mongodb.net/codecircle_prod?retryWrites=true&w=majority"}
```

1. Confirm the last event has settled and that there are no open attempts or imminent quizzes. Record user, attempt, resource and transaction counts, total file bytes and a sample of balances for comparison. Announce downtime.
2. Set `CC_MAINTENANCE=true` on Render and deploy the same approved commit. Wait until prior instances have stopped. Stop any other writers and administrator tools. Require `/api/v1/me` to return 503 with `MAINTENANCE` on both hosts. Readiness should stay green and worker status should return 503. This is an application write pause. TTL cleanup may still occur. A logical dump cannot provide point-in-time recovery.
3. In a new operator terminal run the following. The confirmation flag records your manual check and does not itself stop writes. Replace both example values.

```powershell
$env:CC_BACKUP_CONFIG = "$HOME\cc-backup.private.json"
$env:CC_BACKUP_DIR = "$HOME\CodeCircleBackups"
New-Item -ItemType Directory -Force -Path $env:CC_BACKUP_DIR | Out-Null
$env:CC_BACKUP_HOST = "your-cluster.mongodb.net"
$env:CC_AGE_RECIPIENT = "REPLACE_WITH_THE_PUBLIC_RECIPIENT"
$env:CC_WRITES_PAUSED = "yes"
try {
  npm run backup
  if ($LASTEXITCODE -ne 0) { throw "Backup failed" }
} finally {
  Remove-Item Env:CC_WRITES_PAUSED -ErrorAction SilentlyContinue
}
```

4. Require a completed `.archive.age` file and its matching `.sha256` sidecar. A partial file or lone checksum is unusable. Copy both to a separate protected location. The script pipes a compressed dump directly to encryption. The checksum detects accidental change and age verifies ciphertext integrity. Keep the identity offline.
5. Remove temporary Atlas access, return `CC_MAINTENANCE` to false and redeploy the same revision. Confirm readiness, workers, smoke, sign-in and settlement. If the backup failed, preserve the previous good copy, record the gap and resolve the failure before the next event.

### Restore drill

Use a dedicated, disposable local MongoDB process on the recovery machine with encrypted storage. Bind to loopback only. No production connection, shared development server or internet-facing database should be present on this machine. The drill uses a direct local connection without credentials. Run the following first in its own PowerShell terminal with a new empty directory and an unused port.

```powershell
$drill = Join-Path $HOME ("cc-drill-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $drill | Out-Null
mongod --bind_ip 127.0.0.1 --port 27029 --dbpath $drill
```

From a second terminal in the release checkout with dependencies installed, use the actual absolute archive path. Keep the matching checksum beside it.

```powershell
$env:CC_DRILL_PORT = "27029"
$env:CC_AGE_IDENTITY = "$HOME\codecircle.agekey"
npm run restore:drill -- "$HOME\CodeCircleBackups\REPLACE_WITH_ARCHIVE.archive.age"
```

The command verifies the checksum and decryptability before restoring into a fresh `codecircle_restore_…` database. It remaps only the production namespace. It clears sessions and verification/reset secrets, increments the account authentication version, reconciles coin and XP balances and validates each file against its stored length and SHA-256 digest and the total usage record.

Require `Restore checks passed` and compare the reported counts to your notes. Independently check redemptions, entitlements, latest ledger entries and the last settled quiz. Record elapsed recovery time. Any failure or mismatch invalidates this drill. Stop the disposable process and securely dispose of all recovered plaintext, including partial restores. Never launch an app against the drill database.

For actual recovery, freeze writes and preserve the damaged deployment. Recover the last verified backup in isolation. Have a second operator review data loss, outstanding attempts, affected redemptions and sanitized credentials. Prepare a **fresh** protected Atlas target with the required database name. Use a reviewed migration of the verified, sanitized copy, confirm counts, indexes, MFA, mail limits and balances, and test before cutting over. Keep the old target isolated. The drill deliberately cannot overwrite a live database. Communicate any lost period and require sign-in again.

## 6. Decision at launch and response to an incident

- **Go** only after current GitHub checks, verified backups, the three-account rehearsal, real inbox delivery, TLS, cookie checks and a successful warm and cold start observation. Start with 5–10 invited participants. Measure save latency, errors, settlement delay and quota use. Grow the cohort gradually.
- **Hold** if a confirmed save is missing, an account sees another student's file, a deployment differs from the approved SHA, balances drift, recovery fails, alerts are untested or availability is unreliable. Delay competitive quizzes until the hosted behaviour is acceptable.
- **If a quiz is interrupted**, pause new invitations, tell students the round is under review and record time, affected IDs and request IDs privately. Preserve logs without session tokens, answers or reset links. Recover service and wait for workers to reconcile. Do not mass-credit coins or rewrite deadlines. If needed, invalidate the competitive result by policy and offer a later practice round. Record any correction through the audited admin flow only after reconciling.
- **If a release fails**, restore both web and API to the last reviewed, schema-compatible build with matching environment values and API destination. Do not point an older S3 or Brevo build at this database. For a first deployment with no compatible rollback, close access and repair in staging. Repeat the smoke check and ledger review before resuming.
- **If a credential leaks**, revoke and rotate it at the provider, remove unauthorized access, inspect logs, invalidate affected sessions and review recent writes. Never paste private evidence into a public GitHub issue. Record impact, owner, timeline, corrective actions and retest date.
