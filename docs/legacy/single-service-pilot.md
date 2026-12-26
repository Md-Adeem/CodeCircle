> Archived layout. [Use the Step 23 setup](../../START-HERE.md) for this release.

# CodeCircle Orange Edition | ₹0 private pilot

**Continue here after Step 22.** The immediate goal is one working HTTPS link for a small, supervised test. Keep development and automated testing local or in GitHub Actions. Skip the paid staging and production pair, Vercel project, AWS account, custom domain, dedicated worker and external monitoring subscription.

This optional source snapshot, `0.9.0-alpha.1.pilot.1`, extends Sprint 9A.1. It includes the changes after v0.8.0. Your GitHub branch may contain further fixes. Review the differences before you merge. No hosted account, billing choice, database or deployment is created by extracting this ZIP.

## Decide whether hosting fits

| Component | Choice for this test | Budget or behavior to watch |
| --- | --- | --- |
| Web and API | One Render **Free** Node web service | Built React files and Express share one HTTPS origin. All Free web services in a workspace share 750 instance hours per month. There are separate bandwidth and build allowances. |
| Accounts, quiz history, coins, private files | One Atlas **M0 Free** cluster | 512 MB shared across collections and indexes, up to 100 operations per second. An action can issue many operations. |
| Verification and recovery | Brevo **Free** transactional API | Up to 300 emails per day across the account. Deliverability and sender approval must be checked. |
| Testing | Existing GitHub repository and local replica set | Use only included runner capacity. Keep billing for additional usage disabled. Do not run load tests on the hosted pilot. |

**Cost rule.** Check the estimated charge before confirming anything. Skip paid plans, trials with billing, add-ons, managed backups, dedicated IPs, disks and paid workers. Use a free workspace without a payment method where available. Render may charge for excess bandwidth or builds if a payment method is present. If a card, plan change or billable feature is required and ₹0 is absolute, stop the hosted setup and use the local path below. Review the provider dashboards weekly. The code cannot cap provider billing or guarantee that a plan stays free.

**Timing rule.** The free service can sleep after 15 idle minutes and take about a minute to respond again. Its disk is temporary. Quiz deadlines still pass while the service sleeps. Expiry and settlement resume at startup, then check every 5 and 10 seconds respectively while running. Avoid high-stakes events and rewards with cash value. Check the site shortly before a supervised quiz and again after close. A sleeping or busy service can interrupt an autosave. Do not run artificial traffic to keep it awake.

## Before Step 23 | Prepare the GitHub branch

1. Leave the Step 22 folder intact. Extract this ZIP into a separate folder. The source root contains `package.json`, `client`, `server`, `.github` and `render.yaml`.
2. Make a **fresh clone** from the repository you pushed in Step 22. Run these PowerShell commands from a parent directory, substituting your actual repository URL.

```powershell
git clone https://github.com/YOUR-USERNAME/CodeCircle.git CodeCircle-pilot
Set-Location CodeCircle-pilot
git switch -c pilot/free
git status --short
```

3. Start from a clean branch. Compare the extracted `CodeCircle` directory with the clone using your editor. Merge the updated source, tests, docs, lockfile, workflow and dotfiles into the clone root. Keep your own fixes. Avoid a nested `CodeCircle/CodeCircle` directory. If upgrading the original v0.8.0, remove the obsolete `client/vercel.json` after reviewing any custom changes. Keep `.git` and all credentials out of the copy. Confirm that the **root** `render.yaml` has exactly one service with `plan: free`.
4. Use a patched Node 22 release at least 22.12 and npm 10 or later. Run from the clone root. Stop at the first failing command. PowerShell users with script execution disabled can use `npm.cmd`.

```powershell
node --version
npm ci --include=dev
npm run security:scan
npm run test:baseline
npm run typecheck
npm audit --audit-level=high
$env:CC_FREE_PILOT = "true"
npm run build:pilot
Remove-Item Env:CC_FREE_PILOT
git status --short
git diff --stat
```

5. Stage the reviewed source files in your editor, including new files. Check the staged changes before the commit. Exclude every private environment file, key, log, database dump and test report. Only empty examples should be present. Avoid publishing screenshots of secrets.

```powershell
git diff --cached --name-status
git diff --cached --check
git commit -m "Add a single-service CodeCircle private pilot"
git push -u origin pilot/free
```

6. Open GitHub Actions. Wait for CI and review security results. The automatic tests use an isolated MongoDB replica set. Keep your real credentials out of Actions. Record the green commit SHA. Use that branch for the pilot and leave the main release alone. If an older hosting integration exists, check its auto-deploy and preview settings first.

## Step 23 | Make a clean Atlas database

1. Create a free Atlas project such as `codecircle-pilot`. Choose **Free / M0** in an available region near Singapore, the Render region here. Decline paid options. Avoid Flex and Dedicated for this test.
2. Create a dedicated database user with `readWrite` scoped to **codecircle_pilot** only. Generate a strong password and save it in a password manager. The Atlas website password is separate.
3. Under Connect → Drivers → Node.js, copy the SRV connection string privately. Use the actual cluster hostname, an encoded username and password, and the explicit database name directly before the question mark. Keep TLS verification on. A placeholder shape follows.

```text
mongodb+srv://USERNAME:ENCODED_PASSWORD@CLUSTER.mongodb.net/codecircle_pilot?retryWrites=true&w=majority
```

4. Keep that value for `MONGODB_URI` in Render. The first successful startup creates the collections and indexes. Use a separate empty database for this pilot. Never point `TEST_MONGODB_URI` at it. No existing S3 or local file contents move automatically.
5. In Atlas Network Access, grant your computer's current public IP temporarily for admin setup. Add Render's listed outbound ranges in Step 26. Avoid global access (`0.0.0.0/0`).

## Step 24 | Use the built-in private file store

Skip AWS. This build stores small files in MongoDB only in the explicitly enabled pilot mode. There is no public file directory. Dashboard and library access checks still apply.

- The upload formats are PDF and UTF-8 TXT. Each upload is limited to 5 MiB. The additional 25 MiB combined limit is set by CodeCircle for this test. Accounts, quiz data, indexes and other documents still consume Atlas space.
- Successful uploads count even when a reward is later archived. Archiving preserves existing downloads. Avoid unnecessary uploads. A full budget stops new uploads and keeps existing downloads available.
- Start with `docs/samples/DSA-Revision-Guide.txt`. Check the content of every file you publish. Format and checksum checks do not scan for malware.
- Do not flip storage modes on a populated database. Moving to S3 later requires an explicit copy and integrity check for each resource before changing the configuration.

## Step 25 | Set up email and administrator access

1. Choose Brevo Free. Complete account validation and enable transactional email. Add and verify a sender mailbox you control. Use an already authenticated domain if available. A personal mailbox may be rewritten or filtered. If Brevo requires a domain you do not have, stay local until you have a working sender.
2. Under SMTP & API, create an **API key** for this service. Restrict permissions to sending if available. Store the key privately. This build sends over HTTPS. Render Free blocks common SMTP ports. Avoid SMTP credentials, message tracking and link rewriting for account emails. Check delivery and verify that the link including its fragment survives.
3. Generate the admin and invitation settings on your own computer from the source root. Replace the sample address with the founder login email in lowercase. Use a private terminal with recording off.

```powershell
npm run beta:secrets -- you@your-domain.example
```

4. Store the JSON, authenticator setup key and invitation code securely. Add the key to your authenticator as time-based, SHA-1, six digits, 30 seconds. The setup key must remain private. Share only the invitation code with test participants through a private channel. The code is reusable until you rotate it.

## Step 26 | Deploy one free web service

In Render, choose **New → Web Service**, connect only the intended GitHub repository and select `pilot/free`. Check the commit. The manual settings below mirror the included Blueprint. Alternatively use the root `render.yaml` as a Blueprint on that same branch and verify the branch, service count and cost. Use only one method. Skip the paid example in `deploy/`.

| Field | Value |
| --- | --- |
| Name | A unique name such as `codecircle-pilot-yourname` |
| Root directory | Leave empty to use repository root |
| Runtime and region | Node, Singapore |
| Instance | **Free**, one service |
| Build command | `npm ci --include=dev && npm run build:pilot` |
| Start command | `npm start` |
| Health check | `/api/v1/ready` |
| Automatic deploys | Off. Manually deploy the reviewed SHA after CI passes. |

For manual setup, add every variable in this table to Render. The Blueprint supplies the first five. Enter each setting without its name or extra shell quotes in the value field.

| Variable | Value |
| --- | --- |
| `NODE_VERSION` | `>=22.12.0 <23` |
| `NODE_ENV` | `production` |
| `CC_FREE_PILOT` | `true` |
| `RESOURCE_STORAGE` | `mongo` |
| `MAIL_MODE` | `brevo-api` |
| `MONGODB_URI` | Full private Atlas URI from Step 23 |
| `MAIL_FROM` | Verified bare sender email, without a display name |
| `BREVO_API_KEY` | Brevo API key |
| `ADMIN_TOTP_SECRETS_JSON` | Entire generated JSON object including braces and double quotes |
| `BETA_INVITE_CODE` | Generated invitation code |

Leave `APP_ORIGIN`, `CLIENT_ORIGIN`, `PORT` and `VITE_API_ORIGIN` unset on Render. The pilot reads the HTTPS address from `RENDER_EXTERNAL_URL`. Keep proxy trust at its restrictive defaults. The outbound ranges for Atlas do not establish trust in incoming proxy headers. Shared network limits may affect testers on a common network. Watch for 429 responses.

Once the service is created, open **Connect → Outbound**. Copy all listed IP ranges into Atlas Network Access as separate entries. These ranges are shared with other Render services, so keep authentication and database-scoped roles enabled. The first startup can fail before Atlas applies the allowlist. Wait for it to take effect, then manually deploy the same reviewed commit. Check for `database_ready` and `server_listening` in the logs. Do not post logs with secrets.

## Step 27 | Check the link and grant admin

Open your actual generated HTTPS address in a browser first. Once awake, run these commands from the clone, replacing the sample origin. No trailing slash.

```powershell
$site = "https://YOUR-SERVICE.onrender.com"
Invoke-RestMethod "$site/api/v1/health"
Invoke-RestMethod "$site/api/v1/ready"
npm run smoke:production -- $site
```

Look for `ok`, version `0.9.0-alpha.1.pilot.1`, `ready` and a smoke-test PASS. The smoke check covers deep links, release matching, key headers, anonymous access and cross-origin protection. It times out after 10 seconds per request. Check the browser first after an idle period.

Register the founder at `/register` using the exact email and invitation code. Verify through your inbox. Check the hostname before entering the password. An account can exist even if delivery failed. Use `/resend-verification` if needed.

**Grant access from a trusted PC.** Use your clean clone with the reviewed build and temporary Atlas IP access. In a new shell with no old service settings, privately create `codecircle-pilot.env` in your home directory, outside the repository and cloud-sync folders. Restrict access to your OS user. Copy the ten settings from the table above as one `NAME=value` per line. Add `APP_ORIGIN=https://YOUR-SERVICE.onrender.com` using your exact URL. Enclose the JSON value in single quotes in this local file so its internal double quotes survive. A new process inherits existing shell variables ahead of file values, so confirm that no old database settings are set.

```powershell
$settings = Join-Path $HOME "codecircle-pilot.env"
node --env-file="$settings" server/dist/scripts/grant-admin.js you@your-domain.example
node --env-file="$settings" server/dist/scripts/check-production.js
```

Replace the email first. The grant revokes existing sessions. Check for one or more admins, zero admins missing MFA, zero negative balances and zero ledger mismatches. Run the read-only check while writes are paused. Delete your temporary credential file after the checks, remove your temporary IP from Atlas and sign in again with a new authenticator code. Keep the recovery information in a password manager.

## Step 28 | Keep the included HTTPS domain

Use only the generated Render hostname. Skip a domain purchase, DNS changes, Vercel settings and a reverse proxy. Open `/dashboard` in a private window and check for the sign-in screen. Inspect the session cookie after login for Secure and HttpOnly. Confirm that both the verification and password-reset email links target the same origin. Never put secrets in a `VITE_` variable.

## Step 29 | Rehearse before inviting students

Use your own disposable test identities and a practice quiz first. Reserve a different day for a real cohort because only one quiz can be published per quiz day. Keep the following evidence without personal information.

| Check | Expected outcome |
| --- | --- |
| Invite, verify and reset | A wrong invite fails. Email arrives. A reset revokes the old session. A student cannot use admin tools. |
| Three students | A submits, B refreshes after the saved indicator and resumes, C lets time run out. The deadline survives reload. |
| After close | Return to the site, wait for background checks, verify review, rank and one settlement. Refreshing creates no extra coins. |
| Private reward | Upload the included sample with low cost and stock one. Let two eligible students try it. One purchase succeeds, only that owner downloads, no duplicate charge. Test an unaffordable item too. |
| Persistence | Reopen the site after it has slept. Confirm accounts, attempts, balances and the original private download survive. |
| Experience | Check mobile, keyboard focus, both Orange Edition themes, slow responses, 429s, 503s, missed saves and unexpected restarts. |

Pause invitations if any check fails. In particular, avoid compensating an unsettled quiz by manually adding coins. Check for active attempts, database errors and `reward_settlement_failed` first. A local 60-student simulation provides regression coverage only. It gives no capacity guarantee for Render Free or Atlas M0.

## Step 30 | Operate a small supervised pilot

Start with 3 test accounts, then try 5–10 invited testers in staggered batches. Explain possible cold starts and practice-only rewards. Record build SHA, quiz window, number of successful completions, incidents and feedback. Avoid logging credentials, reset links or student details. Use the built-in `/admin/pilot` page and the provider dashboards to inspect activity, errors and quotas.

Before onboarding and after each session, back up the **entire** `codecircle_pilot` database to an encrypted, access-restricted location. Follow [the recovery procedure](../backup-recovery.md) with the pilot database name and no S3 steps. Suspend writes and workers outside quiz windows for a consistent logical backup. Include both private files and their usage counter. Restore into an isolated empty target, verify counts, ledger totals and an owned download, then record the recovery time. Never restore over the only good copy. Do not assume automatic snapshots are included.

If a revision breaks the site, pause testing, preserve a backup, and redeploy the last verified **pilot-compatible** commit. For a secret leak, rotate the affected credentials, review logs and affected accounts and recheck access before reopening. Remove any private data from shared reports. Avoid downgrading a live pilot database to the old storage configuration.

Stop taking new testers when usage approaches a quota or reliability degrades. Keep practice local if you need a hard budget guarantee. Before a larger public release, reassess always-on scheduling, backup automation, verified email domain, file migration, proxy handling and live capacity with a separate acceptance review.

## Local fallback without cloud accounts

With Node 22 and an existing local MongoDB replica set, follow the [README development setup](../../README.md). Use a dedicated local database, for example `mongodb://127.0.0.1:27017/codecircle_dev?replicaSet=rs0` for a local replica set named `rs0`. Keep `NODE_ENV=development`, `MAIL_MODE=dev`, `RESOURCE_STORAGE=local`, the loopback origins and a blank client API origin. Leave `CC_FREE_PILOT` unset. Run `npm run dev` and open `http://localhost:5173`. Development links stay on the local machine. Never expose that configuration via a public tunnel.

## Provider references

Check current limits before enabling a service. See [Render Free](https://render.com/docs/free), [Render environment settings](https://render.com/docs/environment-variables), [outbound IP ranges](https://render.com/docs/outbound-ip-addresses), [Atlas plans](https://www.mongodb.com/pricing), [Atlas Free limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/), [Brevo Free limits](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan) and [Brevo transactional API](https://developers.brevo.com/docs/send-a-transactional-email).
