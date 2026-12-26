# Free pilot | Verification record

> **Earlier release.** For Step 23 with local staging, Resend and private MongoDB files, follow [Setup](../START-HERE.md) and [Operations](step-23-operations.md).

**Release 0.9.0-alpha.1.pilot.1 · 25 December 2026 · local checks passed**

Source base is the Sprint 9A.1 Orange Edition snapshot. This verification applies to the supplied ZIP. The current GitHub SHA, any local modifications at the end of Step 22 and hosted settings were unavailable. Repeat CI after merging. Begin with [the setup guide](../START-HERE.md).

## Test results

| Check | Result and boundary |
| --- | --- |
| Install and dependency review | Node 22.24.0, npm 11.21.3. Clean npm ci including development tools passed. npm audit reported zero known vulnerabilities at test time. npm reported an install-script policy advisory for esbuild. Review lifecycle scripts on future upgrades. |
| Static and baseline | Version and lockfile alignment, focused source safety scan, 6 baseline tests, TypeScript checks and production pilot build passed. These checks do not replace manual review. |
| Application suites | 73 server and 2 client tests passed, no skips. Used an isolated local MongoDB 7.0.28 single-node replica set. |
| Reward files | Tested local and Mongo-backed reward flows, private file retrieval, duplicate and insufficient-balance handling, file integrity, transaction rollback and simultaneous requests for the final bytes of storage. |
| Mail and configuration | Mocked the Brevo HTTPS endpoint. Checked verification and recovery requests, generic errors and refusal of invalid deployment combinations. No email was sent. |
| Browser | 2 Playwright scenarios passed against the compiled frontend served by Express and the same 2 passed in the split development setup. The disposable test harness used loopback, test accounts and local email links. It covered quiz save and refresh, results, redemption, download, password reset with session revocation, mobile navigation and the keyboard skip link. |
| HTTPS smoke | Ran the smoke script against the compiled Express app locally with a temporary TLS certificate and simulated database readiness. Verified version, routing, key response headers, anonymous access denial, CORS and request marker enforcement. The separate database tests used actual MongoDB. |
| Concurrency | The isolated in-process simulation used 60 synthetic student identities with existing sessions. It checked starts, autosaves, submissions, settlement and the last unit of stock. All 240 timed requests completed with the expected outcomes. The 95th percentile was 3,597 ms on the final run and 2,050 ms on a previous run. Host scheduling affects these figures. No remote provider, sign-in burst or network capacity is measured by that test. |

Lockfile SHA-256 is `18e98e5b5d560966a09863fb752d6c25d8be771fcacb5cb2be3d7a8c4de66cea`. The earlier Sprint 9 verification file records a different base release.

## Repeat on a disposable development machine

Use a clean copy and Node 22. Start a disposable local MongoDB replica set named `rs0` on port 27017. The CI workflow includes the initialization commands on a Linux runner. These tests create and drop temporary databases. Do not supply the pilot database or a production connection.

```powershell
npm ci --include=dev
npm run verify:release
npm run security:scan
npm run test:baseline
npm audit --audit-level=high
npm run typecheck
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27017/?replicaSet=rs0"
$env:RUN_PILOT_LOAD = "1"
npm run test:ci
$env:CC_FREE_PILOT = "true"
npm run build:pilot
Remove-Item Env:CC_FREE_PILOT
npx --no-install playwright install chromium
npm run test:e2e:ci
$env:CC_PILOT_E2E = "1"
npm run test:e2e:ci
Remove-Item Env:CC_PILOT_E2E, Env:RUN_PILOT_LOAD, Env:TEST_MONGODB_URI
```

## Hosted checks still open

- Confirm the free account options, included quotas, absence of paid extras and actual linked commit in each provider dashboard.
- Recheck network allowlists, Atlas transaction support and HTTPS behavior on the real URL. Test verification and recovery using real inboxes. Never paste private tokens into a test report.
- Verify founder TOTP, secure cookies, shared-network rate limits, quiz close after sleep, durable files after redeploy and ledger consistency using test data.
- Complete an encrypted backup and isolated restore rehearsal. Measure a small supervised practice session before increasing the pilot. The public production launch gates remain open.
