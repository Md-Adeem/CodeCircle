# CodeCircle v0.8.0 — private beta launch runbook

> **Earlier release.** For Step 23 with local staging, Resend and private MongoDB files, follow [Setup](../START-HERE.md) and [Operations](step-23-operations.md).

**Status: source release, not deployed or approved for public launch.** This runbook implements the Master PRD v1.0 P0 core loop and Orange Edition HLD. P1 interviews, lessons and leagues and P2 AI, payments and social features stay out of scope. Start with the existing WhatsApp community (~60 students). The founder is the release owner until named delegates are assigned. All proposed thresholds and policies require founder approval.

## 1. Release order and Windows setup

1. Extract to a new folder, stop Sprint 7 and keep a copy. Back up MongoDB and resource files before an upgrade; for staging use a fresh, isolated Atlas database and separate S3 bucket. **Do not point production at test data.** Existing local-resource entitlements will not automatically migrate to S3: if importing real prior data, copy each UUID object into `codecircle/<uuid>`, verify SHA-256 and byte size against every entitlement, then test downloads. Do not drop or rewrite the ledger.
2. Install Node.js 22 LTS (22.12+), npm 10+, Git and VS Code. From the root in PowerShell:

```powershell
npm install
npm run typecheck
npm test
npm run build
npx playwright install chromium
# Set TEST_MONGODB_URI to a disposable replica-set test server, never the production cluster.
$env:TEST_MONGODB_URI = 'YOUR_DISPOSABLE_TEST_URI'
npm run test -w @codecircle/server
$env:RUN_PILOT_LOAD = '1'
npm run test -w @codecircle/server -- tests/pilot.mongo.test.ts
Remove-Item Env:RUN_PILOT_LOAD
npm run test:e2e
npm audit --audit-level=high
```

3. Fix all failures; inspect audit findings. Commit the generated `package-lock.json`. The archive has no lockfile because npm registry access failed in the authoring environment. CI and production intentionally use `npm ci` and will fail until the lockfile exists. Do not bypass the gate.
4. Local dev: copy `server/.env.example` and `client/.env.example` to `.env` in each workspace; set a dev Mongo URI, `REQUIRE_DATABASE=true`, `MAIL_MODE=dev`, `RESOURCE_STORAGE=local`; run `npm run dev`. Production-only invite and MFA are optional in development, but can be enabled locally with test secrets. Dev email does not verify real ownership. Do not copy production credentials to a shared dev machine.
5. Push a private GitHub repo. Protect the main branch; require PR review and the CI `verify` job. GitHub Actions runs typecheck, unit and database integration tests, build, 60-student concurrency test, browser tests and dependency audit. It does not push code to production automatically. Commit a reviewed release SHA and tag it. Use separate staging and production provider projects, environment secrets and buckets. Do not expose production secrets to untrusted PRs or previews.

## 2. MongoDB Atlas

- Create staging and production projects/clusters (transaction-capable). Select a region near the Singapore Render service and S3; measure from India. Use a database named `codecircle_staging` or `codecircle_production`. Configure an application-specific database user with readWrite on that database only; separate operator/backup credentials. Do not use an Atlas owner account as application credential.
- Allow only Render's documented outbound IP ranges for the selected service plus temporary operator IP entries. Use private connectivity if supported by your plan. Avoid `0.0.0.0/0`. Copy the SRV driver URI, URL-encode user/password and insert explicit database name. Use TLS defaults; never disable certificate validation. Store as `MONGODB_URI` in provider secrets.
- App initializes its declared indexes on startup; readiness remains unavailable until transaction topology and index setup succeed. For existing data, verify unique indexes before launch and resolve duplicates deliberately. Do not use `syncIndexes()` or destructive migrations without review.
- Configure backups for the selected tier; rehearse isolated restore. See `backup-recovery.md`. Target RPO ≤24h, RTO ≤4h, not guaranteed. Backup file objects separately and retain the associated database snapshot. Confirm restoration of private files, sessions, ledger and quiz snapshots.

Official setup: https://www.mongodb.com/docs/atlas/security/quick-start/ and https://www.mongodb.com/docs/atlas/security/ip-access-list/.

## 3. Private AWS S3

Create a distinct private bucket for each environment. Enable all four Block Public Access settings, Object Ownership Bucket owner enforced (ACLs disabled), default SSE-S3 encryption and versioning. Do not enable static website hosting or anonymous bucket access. Use `deploy/s3-bucket-policy.example.json` (replace bucket placeholder) to deny insecure transport. Use an application-specific IAM principal restricted to `s3:PutObject` and `s3:GetObject` on `arn:aws:s3:::BUCKET/codecircle/*` using `deploy/s3-iam-policy.example.json`. No public ACL, broad S3 access, list, delete or bucket-admin permissions required by app. Use separate recovery credentials. Set `RESOURCE_STORAGE=s3`, `RESOURCE_S3_BUCKET`, `RESOURCE_S3_REGION`, and credentials in Render secrets (or supported secure AWS credentials chain). Rotate keys; do not put them into Vite variables or source control. No S3 CORS rule required: downloads go through the backend, not directly to S3.

Only founder-controlled original PDF/TXT files ≤5 MiB are allowed in this supervised pilot. File type/signature and hash checks are not malware detection. Scan files with a trusted malware scanner before upload; automated scanning/quarantine is a release gate for broader uploader access. Restrict staff uploads to trusted resources, and verify upload/download at both small and maximum accepted sizes through Vercel. If provider body limits fail, reduce the upload limit consistently in code/UI and retest before launch. Versioning and retention incur storage costs.

Official reference: https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html.

## 4. SMTP email

Choose a transactional email provider, authenticate sender domain using provider-provided SPF/DKIM records, set up DMARC after verifying alignment, and ensure account sending limits cover signup/resend/reset. Use real SMTP credentials (not your normal mailbox password). Set `MAIL_MODE=smtp`, `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_SECURE=false` for STARTTLS, or port 465 and `true` for implicit TLS. Set `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` (verified sender). Nodemailer requires TLS in either mode. Render free services block typical SMTP ports and can sleep; select a paid always-on service for this architecture. Test actual inbox and spam folder delivery, links on the canonical domain, expired/replayed tokens, resend and reset. Monitor bounces and delivery failures; no provider account or DNS has been configured by the archive.

## 5. Founder MFA and invitation setup

On a private local terminal, generate unique random values:

```powershell
npm run beta:secrets -- YOUR_REAL_FOUNDER_EMAIL
```

Enter the authenticator setup key manually in a trusted TOTP authenticator (time-based, 6 digits, 30s, SHA-1). Keep a secure offline backup of the seed in a password manager; never share screenshots or put it in Git. Put the `ADMIN_TOTP_SECRETS_JSON` mapping and `BETA_INVITE_CODE` into Render secret settings. Each admin requires a separate random seed; merge mappings securely for additional admins. The script generates a single admin mapping and shared invite code each time; do not overwrite existing admin mappings accidentally. Production refuses startup without these values. The invite code gates registration, not login; share only in the pilot, rotate if leaked and do not promise a strict cap of 60 users. Verification is still required. If additional accounts leak in, pause registration access operationally and rotate the invite; existing verified accounts retain access.

Register founder via the deployed website and verify the real email. Then in an authorized operator shell configured for the correct database and full production environment:

```powershell
npm run admin:grant -w @codecircle/server -- YOUR_REAL_FOUNDER_EMAIL
```

Sign in again using password plus current authenticator code. Old sessions are revoked by the promotion; MFA code replay is blocked by a conditional database update. Admin session expires after 12 hours. Existing production admin sessions without MFA are invalid. Changing a mapped seed invalidates its existing MFA sessions; a newly rotated seed might require waiting a time step due to replay marker. Password recovery does not remove MFA. Never log seeds. If device is lost, authorized operator verifies identity offline, rotates seed in the provider secrets, deploys/restarts and reauthenticates; no email-only bypass. Remove mapped seed to block admin login and existing sessions; keep at least one enrolled admin. No self-service enrollment/recovery codes; admin access remains operator-managed. Before launch test two different admins, incorrect/expired/reused code, password reset and seed rotation. Avoid sharing staff accounts.

## 6. Render API deployment

1. Push the tested root repository with lockfile. In Render create Blueprint using root `render.yaml` (paid Starter, Singapore, one instance, manual deploy). Confirm costs and region; no credentials in YAML. Set all `sync:false` environment values and actual canonical frontend `APP_ORIGIN` and `CLIENT_ORIGIN` (exact same HTTPS origin, no trailing slash). For first bootstrap, create a Vercel project/domain or decide its actual final hostname first, then use it here. Do not use an unrelated frontend hostname for cookies. Render assigns `PORT`; do not override it. Use a supported patched Node 22.x version. Check plan and SMTP outbound before purchasing.
2. Build command: `npm ci --include=dev && npm run build -w @codecircle/server`. Start: `npm start`. Readiness: `/api/v1/ready` (live database ping in runtime). `/api/v1/health` is liveness. Render handles TLS on `onrender.com`; browser sessions are scoped to the Vercel host using the proxy.
3. Wait for ready and inspect redacted logs. Copy the **actual** `https://YOUR-SERVICE.onrender.com` origin. `TRUST_PROXY_HOPS=0` intentionally uses a conservative shared ingress IP limit until trusted forwarding chain is verified. Identity and authenticated account limits are in-process and reset on restart; keep one service instance, do not enable horizontal scaling before distributed rate limiting and proxy verification. Provider WAF/rate limit and abuse monitoring are additional defenses. If staging shared-IP test fails, measure and adjust safely, never blindly trust all forwarded headers.
4. Workers require always-on backend (expiry every 5s, settlement every 10s). Schedule maintenance outside competitions; do not run old versions of workers on the same DB. Short deploy overlap is protected by existing transaction claims, but test restart recovery. Render paid services support SMTP; free services are unsuitable here. Set budget alerts.

Docs: https://render.com/docs/blueprint-spec and https://render.com/docs/health-checks and https://render.com/articles/can-i-send-email-over-smtp-from-render.

## 7. Vercel frontend and custom domain

1. From repository root run `npm run configure:vercel -- https://YOUR-ACTUAL-SERVICE.onrender.com`. Review diff in root `vercel.json` and commit; build rejects placeholder or non-HTTPS Render URL. Never embed secrets. Configure Vercel project using **repository root** (not `client/`), Vite preset, Node 22.x, install/build/output from `vercel.json`. Set `VITE_API_ORIGIN` empty (or unset). Build command verifies proxy. The Vite dev proxy is not production routing. Disable toolbar for production if it conflicts with CSP. Preview builds must target separate staging services and never point to production secrets; use separate projects/branches/configurations rather than sharing the committed production rewrite blindly.
2. Rewrites send `/api/:path*` to Render and other deep links to `index.html`; frontend routes and API share the public hostname. Verify cookies are `__Host-cc_session`, Secure, HttpOnly, SameSite=Lax, Path=/, no Domain; origin remains canonical. Test registration, login, refresh, logout, CSRF and download, including a second unrelated origin. Confirm no cached authenticated responses. Do not switch to cross-origin cookie workarounds or wildcard CORS. Static security headers and CSP are included; theme initializer now external to work with CSP. Test the real browser console and assets.
3. Add your purchased domain in Vercel Domains; enter exact DNS records supplied there by Vercel in your registrar. Use one canonical domain, redirect alternatives (including www or default Vercel URL if applicable), confirm HTTPS certificate issued and no mixed content. Don't guess DNS IPs. Use exactly that origin in Render and links. If changing domain, update origins, deploy together and sign in again. The generated configuration is not a DNS change; no domain has been purchased or configured.
4. Run `npm run smoke:production -- https://YOUR_CANONICAL_DOMAIN`. This verifies TLS, SPA deep link, headers, proxied version/readiness, anonymous access rejection and private caching, not login or authenticated functionality. Run the full staging acceptance checklist manually.

Docs: https://vercel.com/docs/routing/rewrites and https://vercel.com/docs/project-configuration/vercel-json.

## 8. Monitoring and release controls

- Configure external HTTPS uptime monitor for frontend `/` and `/api/v1/ready` every 1–5 minutes; alert founder after consecutive failures. Do not send credentials to public monitors. Provider monitoring accounts/alerts are not provisioned. Use Render service metrics (CPU, memory, restart, latency), Atlas connections/CPU/storage and provider SMTP delivery metrics. Configure AWS and hosting budgets. Redacted JSON logs include request IDs, status and duration; log errors without secrets. Search `reward_settlement_failed`, `attempt_expiry_failed`, `expiry_sweep_failed`, `password_reset_delivery_failed`, `unhandled_api_error`. Alert on repeated 5xx, sustained elevated latency or worker backlog; proposed threshold p95 >500 ms for ordinary staging API calls, sustained for 5 minutes. Logs are not a full APM system.
- Admin `/admin/pilot` (aggregate only, MFA/role protected) shows verified students, daily participation (settled eligible attempts), four-of-seven habit, avg streak, exact-day D7/D30 cohort retention when today's quiz is settled, quiz coins earned/redeemed and redemptions, stale expiry and settlement backlog. Verify no emails/user IDs returned. Dashboard is pilot-sized, not warehouse-scale; current verified students are cohort denominator, not WhatsApp attribution. Track WhatsApp invite count manually; divide verified activations by invited unique students (do not claim channel attribution). Interviews not included. If no closed quiz or still pending, daily rate is not final; if retention cohort empty report N/A. Report four-of-seven provisional until all seven settled.
- `npm run check:production` is a read-only DB check (run from secure operator environment with full production config, paused writes). Required uniqueness indexes, negative balances, ledger drift, admin MFA mapping and transaction topology. It does not validate network policies, SMTP, S3, restore, or security certification. Use separate staging first. Confirm production credential access permissions.
- CI is required; production release is deliberately manual, not unreviewed deploy hooks. Disable Vercel automatic production deployment until gates are complete (provider dashboard / protected release branch). Deploy reviewed same SHA backend then frontend, run smoke and real journeys. Optional GitHub workflow `Staging smoke (after manual deployment)` uses repository environment variable `STAGING_ORIGIN` with exact HTTPS origin. Require environment approval if available. Never attach production secrets to this public smoke job. Retain deploy IDs and tag. Once staging gates pass, repeat in prod before invitations.
- Rollback: stop invites and temporarily disable access if correctness/security incident. Pause old workers before schema changes. Revert to a previous **compatible** release SHA and paired frontend, not blindly to Sprint 7 (MFA and invite protections would be removed). Reconcile ledger before reopening; if restore needed, restore isolated snapshot, validate and perform controlled switchover. Record incidents and affected students privately. Revoke secrets/session access if compromised. Never delete ledger rows to fix balances.

## 9. Go/no-go checklist (founder signs off)

| Gate | Required evidence |
|---|---|
| Build | Committed lockfile, green CI, typecheck, build, dependency review |
| Identity | Real SMTP register/verify/resend/reset, old sessions revoked, production secure cookie, admin MFA/replay/rotation |
| Competition | 60 simultaneous staging students, resume, expiry, results, rankings and worker restart; ordinary API p95 <500 ms measured, not assumed |
| Economy | Zero negative balances or duplicate rewards, concurrent last-stock redemption, ledger reconciliation |
| Files | Private S3 with restricted IAM, scanner or supervised vetted uploads, real owned/non-owned downloads |
| Ops | Health probes, external alerts, tested backup/restore, paired rollback, named support owner |
| Accessibility | Manual keyboard, screen reader, zoom, mobile, contrast and timer accommodations |
| Privacy | Founder-approved notice/retention/deletion/dispute workflow, staff access, legal review as appropriate |
| Product | Confirm pilot coin rules, calendar, reward stock, original question content, support capacity |

All gates pending until actual evidence is collected. No production secrets, billing, account setup or deployments were performed in this package. In particular, TOTP implementation and proxy behavior need live tests and independent security review. Automated malware scanning, distributed rate limiting, user deletion automation, full legal policy, and formal penetration/accessibility review are not included; implement or mitigate before wider launch. The closed pilot is not a reason to waive security gates.
