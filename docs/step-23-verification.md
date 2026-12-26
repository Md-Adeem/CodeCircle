# Verification record | CodeCircle 0.9.0-beta.1

**26 December 2026 · Local release rehearsal**
[Setup](../START-HERE.md) · [Hosted acceptance and recovery](step-23-operations.md)

This release builds on the prior Orange Edition free pilot and preserves the older single-service path for regression checks. It has no recorded GitHub deployment SHA. Review the diff against your Step 22 checkout before merging.

## Checks completed

Tests ran on Linux with Node 22.24.0, npm 11.21.3, MongoDB 7.0.28 in a single-member replica set and a local Chromium-compatible Chrome for Testing headless executable. The suite used disposable users, one-time fixture secrets and isolated databases. The clean build used the committed npm lockfile.

| Check | Local result | Scope |
| --- | --- | --- |
| Clean install, release manifests, source scan, TypeScript | Passed | npm ci, three package versions and lockfile, focused credential patterns, both workspaces |
| Dependency audit | Zero known advisories returned at check time | Re-run at release. This and the source scan cannot establish complete security |
| Baseline | 7 passed | Proxy trust, password queue, web destination and release rules |
| Server | 83 passed, zero skipped | Includes database integration, recovery, mail reservation, authorization, wallet and concurrency cases |
| Web client | 6 passed, zero skipped | Includes reconciliation of pending answers |
| Production builds | Passed | Compiled API and browser bundle. The hosted build guard used a temporary test Render destination |
| Browser tests | 3 passed in each of three configurations | Development web server, compiled frontend with separate API, and legacy combined pilot. Nine executions of three distinct journeys |
| Local HTTPS smoke | Passed | Compiled application with simulated routing and healthy database and worker probes. Checked version, headers, anonymous access, untrusted origins and CSRF |
| Backup and restore rehearsal | Passed | Real MongoDB Database Tools 100.12.2 and age 1.2.1 with temporary keys and synthetic data |

The npm install emitted a warning about esbuild lifecycle approvals and the test host emitted environment warnings. The builds succeeded with the versions above. Review package scripts before approving them on newer npm versions. GitHub-hosted CI and a Windows desktop run are still to be verified by the operator.

### What the concurrency run measured

The last clean run issued 240 requests through the local Express application. Sixty pre-authenticated synthetic students performed one start, one save, one submission and one redemption each, in four successive groups of 60 parallel requests. The pooled 95th percentile was **2,662 ms** on this machine. The test also raced two settlement calls and checked a further retry.

The assertions required 60 distinct attempts, successful compact saves and submissions, 60 standings, exactly one purchase of the sole unit, one entitlement, zero remaining stock and every user's coin balance equal to their ledger and at least zero. A separate restart test exercises overdue attempts and repeat settlement.

The timing includes application and local database work. It excludes hosting, DNS, TLS, browser rendering, login spikes, actual provider limits and long quizzes with repeated autosaves. It is a correctness rehearsal. It does not establish a safe hosted class size or a latency guarantee. Measure login, start, autosave, submit, settlement and redemption separately in a small live practice round before expanding enrollment.

### Failures addressed during development

- The original radio input could return to its old value while waiting for a save. A pending option now appears selected immediately. The saved counter changes only after server confirmation. Browser tests cover a request lost before commit, an acknowledgment lost after commit, an interrupted tab, refresh and a stale second tab.
- In the first compiled-web test, recovery links still used the development port. Fixture origins now follow the selected frontend. The reset test opens the link in a separate browser context and checks revocation in the original session.
- The first local integration setup started the database outside the test process's network environment. The successful rehearsal ran tests and the temporary replica on the same loopback network.

The other browser journeys cover quiz close and review, earning and redeeming coins, the private download and mobile navigation with a keyboard skip link. Browser tests use local email links. Provider tests stub HTTPS responses, exercise the retry key and reserve real MongoDB quota records. No email was sent.

The recovery rehearsal used one synthetic user with coin and XP history, a stale session and reset token and one 23-byte private file. A backup without the write-pause acknowledgment was refused. Restoration validated balances and file contents, invalidated the restored session and token, and preserved the source. A modified archive failed validation. No production restore was attempted.

## Reproduce safely on Windows

The GitHub Actions recipe is in `.github/workflows/ci.yml`. The local PowerShell sequence below assumes Node 22, Docker Desktop running Linux containers, a clean checkout, and unused ports 27017, 5000, 5173 and 4173. Do not run any application servers in parallel. Do not paste an Atlas URI into this terminal. Tests create and drop temporary databases.

First run the clean checks in [START-HERE](../START-HERE.md), including `npm run build`. Run the following from the repository root. If Docker reports a naming or port conflict, stop and inspect it. Do not delete a pre-existing database.

```powershell
npx --no-install playwright install chromium
docker run -d --name cc-step23-tests -p 127.0.0.1:27017:27017 mongo:7.0 --replSet rs0 --bind_ip_all
docker exec cc-step23-tests mongosh --quiet --eval 'db.adminCommand({ping:1})'
```

Wait until the ping succeeds. Initialize once and repeat only the second command until it prints `true`. The initialization uses the loopback address and matching internal and external ports.

```powershell
docker exec cc-step23-tests mongosh --quiet --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]})"
docker exec cc-step23-tests mongosh --quiet --eval 'db.hello().isWritablePrimary'
```

Use a fresh terminal without inherited `NODE_ENV=production`, `CC_DEPLOYMENT`, `CC_FREE_PILOT` or any real credentials. Stop on a nonzero exit. The strict wrappers detect missing, skipped and failing cases that a quick unit run could miss.

```powershell
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27017/?replicaSet=rs0"
$env:RUN_PILOT_LOAD = "1"
npm run test:ci
npm run test:e2e:ci
$env:CC_SPLIT_E2E = "1"
npm run test:e2e:ci
Remove-Item Env:CC_SPLIT_E2E
$env:CC_PILOT_E2E = "1"
npm run test:e2e:ci
Remove-Item Env:CC_PILOT_E2E
```

On a failure, read the first assertion and inspect the private JSON reports under `.ci-reports`. Use `npx --no-install playwright show-trace "PATH_TO_TRACE_ZIP"` with the actual local trace. Traces may contain session cookies, fixture credentials and responses. Never post them publicly. CI retains failure artifacts for a limited time. Use synthetic data only.

When finished, remove **only** the disposable container created in this session and close the test terminal.

```powershell
docker rm -f -v cc-step23-tests
Remove-Item Env:TEST_MONGODB_URI, Env:RUN_PILOT_LOAD, Env:CC_SPLIT_E2E, Env:CC_PILOT_E2E -ErrorAction SilentlyContinue
```

### Operator evidence still required

| Item | Record before real invitations |
| --- | --- |
| Revision | GitHub Actions run, Git SHA on both hosts and manual smoke result |
| Data separation | Distinct Atlas project IDs, hosts, database names and least-privilege users. Do not record passwords |
| Provider path | Domain TLS, rewrite, uncached cookies, ingress trust, monitor notification, real verification and recovery messages |
| Timed practice | First request after inactivity, p95 save time, error rate, quiz close time, catch-up delay, ledger and stock reconciliation |
| Recovery | Encrypted archive date, latest successful drill, elapsed restore time, last compatible release and operator contact |
| Budget | Current eligibility and usage for Render, Vercel, Atlas, Resend, UptimeRobot and domain renewal |

No GitHub repository, DNS record, provider account or student database is modified by extracting this release. The placeholder rewrite in `vercel.json` is intentional. Supply your actual API through the setup command before deploying the web client.
