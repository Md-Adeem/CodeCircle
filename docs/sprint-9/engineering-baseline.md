# Sprint 9A.1 — Engineering Baseline and Security Hardening

> **Earlier release.** For Step 23 with local staging, Resend and private MongoDB files, follow [Setup](../../START-HERE.md) and [Operations](../step-23-operations.md).

Release candidate: **0.9.0-alpha.1**, 25 December 2026. Authoritative source for migration from this archive is this document + [staging acceptance](staging-security-acceptance.md) + [verification evidence](verification.md). The Sprint 8 launch runbook is historical where it conflicts. No change to the Orange Edition UI/brand, student roles, fair-play/coins rules, or DB schema is intended. Dependency changes require staging validation; never restore this ZIP over existing environment files.

## CC9-01 — Baseline and triage

Source recovered: CodeCircle_Sprint8_Orange_Edition.zip (SHA-256 `4d16f5fbbfa08f7b0de45c448ae5b4304efe3c021bd55b4ceea6028d954fb2da`). It contains v0.8.0 and no Git metadata or lockfile. It may predate changes in your GitHub checkout. Record the actual deployed SHA, release tags and deployment IDs separately; these cannot be inferred from the ZIP. This release does not invent student feedback. No live student data, service credentials, logs or telemetry were available.

| Evidence item | Status / action |
|---|---|
| Archive digest | Verified above |
| Git SHA and v0.8.0 tag | **Operator pending**: capture existing repo `git rev-parse HEAD`, `git rev-parse v0.8.0` if tag exists; preserve tag and branch |
| Live staging / prod deployment ID, reviewed SHA | Operator pending: Render Deploys and Vercel Deployments |
| Current lockfile | Included; SHA in verification report; review changes against repo |
| Provider versions/setting names | Operator pending; use evidence checklist below, never capture secret values |
| Real beta feedback | Not supplied; no reported defect asserted beyond observed archive and local tests |
| CI | Local verification in verification.md; GitHub Actions status pending |
| Live staging acceptance | Pending; NO-GO for production until closed |

### Freeze evidence, privately
1. Record UTC time, deployment author/reviewer, Git SHA and tag, Render service/environment/deploy ID/runtime version; Vercel project/environment/deploy ID/build version; Atlas cluster region/version/backup policy, database *classification* (staging vs production); S3 bucket environment, block-public-access/encryption/versioning and IAM policy revision; SMTP sender auth verification status; CI run ID/commit and pass/fail.
2. Save fingerprints of **non-secret** configuration setting names/boolean controls and the lockfile. Do not hash low-entropy secret values. Keep identifiers that reveal internal topology private. Never include .env files, URLs with credentials, tokens, reset links, raw IPs, email addresses, private traces or student names. Record only setting presence for secret environment values.
3. Compare ZIP and current Git checkout on a feature branch; preserve the v0.8.0 tag. If the source differs, cherry-pick/merge changes and rerun all gates. For rollback retain known-good artifact references and backup evidence; never undo coin ledger/attempt changes by replacing data blindly.
4. Record each issue as observed defect (repro/evidence), observed design limitation, or unverified risk. Suggested owner: Adeem/maintainer (assign explicitly before release). P0: ongoing compromise, reward/ledger corruption, inability to complete quiz for cohort, data exposure or P0 security finding. Stop rollout, contain, preserve sanitized evidence, communicate privately, fix and rerun; P1: material degraded workflow/security, fix or consciously approve mitigation; P2/P3: safe backlog. Record request ID, environment, expected/actual, reproduction, mitigation, responsible owner and test.
5. Opt-in student feedback: ask for module, timestamp, device/browser, steps, desired behavior; do not ask for secrets, screenshots with personal details or quiz answers. Public bug form is not security intake. Enable private vulnerability reporting and private opt-in feedback channel; confirm owner before beta.

### Threat model and acceptance mapping
Trust boundaries: student browser ↔ Vercel same-origin proxy ↔ Render Express API ↔ Atlas; Render ↔ Brevo and private S3; staff role + TOTP/reauth; build/CI to provider releases. Threat model informed by [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) (reference only; no certification).

| Boundary | Threat / current safeguard | Residual risk / evidence |
|---|---|---|
| Login / recovery / invite | Credential abuse, email enumeration, brute force; IP+identity/token/MFA limits, bounded scrypt, password reset epoch | Distributed abuse, targeted lockout, email failure; verify staging reset/MFA, future shared store |
| Proxy / API | Spoofed XFF, cross-origin mutations, cache leak, body resource abuse; exact allowlist, socket-first, explicit narrow proxy CIDRs, origin+marker, private no-store, bounded JSON | Provider chain/caching unverified; direct request and shared-NAT gate |
| Staff | Account takeover, correction abuse; admin TOTP, reauth, audit, actor limits | Staff credential rotation and dual approval beyond this slice |
| Attempts | Time tampering, double submission, leaked answers; existing server deadline, snapshot, scoring, revision | Live concurrency and timer gates; later Sprint 9 tickets |
| Rewards / transactions | Double payout, stock race, negative balances; existing atomic transactions/idempotency | Verify ledger, indexes and race under real Atlas |
| Resource access | IDOR, public files, upload abuse; existing entitlement check/private S3, IP+actor limits, cap | Direct S3 auth and object lifecycle; scan/upload concurrency later |
| Backups | Secret/data exposure, restore confusion | Separate recovery dry run; encrypted restricted backups; no production restore here |
| Supply chain | Dependency vulnerability, secret leakage, workflow exfiltration | Lock, audit, pinned actions, read-only CI, targeted scan; monitor Dependabot and enable platform code scanning |

## CC9-02 — Build and release policy

Install current security-patched Node **22.x (>=22.12, <23)**, npm >=10; keep .node-version and package engine synchronized. Always use `npm ci --include=dev` for CI and deployments. This ZIP supplies a genuine lockfile. Updates must be reviewed with `npm install --package-lock-only`, audit and test; never silently run a force fix or edit lock manually. Workflow pins complete release commit IDs of checkout v7.0.1, setup-node v7.2.0, upload-artifact v7.0.2 (upstream release pages: https://github.com/actions/checkout/releases, https://github.com/actions/setup-node/releases, https://github.com/actions/upload-artifact/releases). GitHub runner image and Mongo 7.0 patch line remain provider-managed; CI records the pulled digest. Review both and pin the tested Mongo digest in your repository once a real CI run is successful.

`npm run verify:release` fails on stale version, missing lock, wrong Node range. Root/workspace manifests agree; backend health and Vite HTML build stamp use the workspace version. Footer retains original branding. CI runs local safety signatures, Node regression tests, dependency scan, isolated Mongo transactions and 60-student concurrency with tests-fail-if-skipped, typecheck, build, fixture-exclusion check, Playwright. It never needs production secrets; do not use pull_request_target to run code from untrusted PRs. Enable branch protection, Dependabot alerts, secret scanning/push protection (where available) and the included pinned CodeQL workflow (advanced setup, do not also enable default setup). CodeQL v4.39.7 uses the upstream patched bundle by default (https://github.com/github/codeql-action/releases). Review findings privately; require the analysis check and review of high/critical findings before deployment. The workflow needs code scanning availability for the repository, no production secrets. The included signature scan is focused, not comprehensive SAST or history scanning. Run it in a clean checkout (local .env must not be in that tree). Never publish logs/traces containing real data.
Deployments are deliberate, after CI + human review. Render already disables automatic deploys; Vercel root now disables Git auto-deploy. Build checks require independent environment mapping; see acceptance guide. The old client-only Vercel config was removed to prevent accidentally using an unguarded frontend deployment. Use the repo root.

## CC9-03 — Security policy
Default `TRUST_PROXY_HOPS=0`, no XFF trust. Reject nonzero legacy values on startup. Use `TRUSTED_PROXY_CIDRS` only after actual provider evidence and `TRUST_PROXY_CONFIRMED=true`. Express walks from socket right-to-left until first untrusted peer; do not trust broad networks or a hop count. Never whitelist all addresses. Socket-only mode groups all visitors behind a shared proxy if that is the socket seen by Render, by design; staging NAT tests are mandatory. IPv4 mapped aliases map to one key; IPv6 grouped /64; bucket keys hashed but not logged; hashing is not anonymization. Unknown IP shares a bucket. Limits are process-local; no guarantee across replicas or restarts; maintain one instance (CC9-14 later). Global 1800/min/IP; auth actions 300/15min/IP; recovery 180/15min/IP; identity/token 12/15min independently of IP; authenticated general 120/min/actor; downloads 180/min/IP & 20/min/actor; upload 60/min/IP & 8/min/actor; moderation and correction share 60/15min/IP & 12/15min/staff. Strict limits deliberately allow targeted account exhaustion; support route and review in staging. Limits reset with process restart; do not restart to circumvent abuse.

Password scrypt work shared across auth and admin reauth; 4 running, at most 64 queued, 15s queue timeout; queue full or expired returns JSON 503 with Retry-After 3. Hash parameters unchanged. General JSON 64KB, resource upload retains 7MB specialized bound after auth. Compressed bodies rejected. API responses private no-store including errors; cookies remain HttpOnly, SameSite=Lax, secure __Host-* in production, no Domain. Mutation requires exact Origin, X-CodeCircle-Request: 1 and JSON. APIs can still be called directly by non-browser clients; Origin is not client authentication. Never treat CORS as a firewall. JSON 429 includes Retry-After and error.retryAfterSeconds; frontend displays retry guidance without automatic retry of writes.

### Out of scope
CC9-04 onward, persistence/distributed shared limiter, new staff model, S3 malware checks, advanced telemetry, new features, and actual provider deployment. No release promotion or real student invitation performed here.
