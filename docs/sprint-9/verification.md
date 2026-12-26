# Sprint 9A.1 — local verification record (25 December 2026)

> **Earlier release.** For Step 23 with local staging, Resend and private MongoDB files, follow [Setup](../../START-HERE.md) and [Operations](../step-23-operations.md).

**Result: local source verification PASSED; production release NO-GO until operator gates are completed.** Source is a pre-release candidate, not a deployed release. Tests ran against a disposable local MongoDB replica set, never staging/production. The actual deployed v0.8.0 Git SHA, CI run, provider config and student feedback were not available. See engineering-baseline.md for freeze evidence and staging-security-acceptance.md for operator steps.

## Evidence
- Node **22.24.0**, npm **11.21.3**. Real registry dependency resolution created lockfile v3. Final package-lock SHA-256: `f96c9026ffc93df7a4ddf9b042e73336cdfc746d400f9b4759fa08874542db67`.
- Initial lock resolution exposed 7 audit findings (4 critical, 2 high, 1 moderate). Upgraded mongoose to 9.13.6 (MongoDB driver 7.9.1), nodemailer to 11.2.0, zod to 4.6.7, and Vitest to 5.1.2 in both workspaces. Fixed stricter Mongo query typing, nullable streak types, test fixture types and deprecated return-document options. Mailer forbids file/URL access. No schema/migration intended; major dependency upgrades require compatibility review and staging tests.
- npm ci --include=dev completed with real registry dependencies. npm audit --audit-level=high --json returned **0 vulnerabilities** (0 critical/high/moderate/low/info) after upgrades. Advisory result is date-sensitive, not an assurance that the application is free of security issues.
- Typecheck and both production workspace builds passed. Build HTML contains correct release meta; backend build excludes test fixture endpoints. Vercel environment policy tests pass with synthetic mapping; actual placeholder intentionally blocks deployment.
- npm run security:scan passed. This is a focused clean-tree signature check, not complete secret scanning, not Git history scanning. GitHub CodeQL configured, not executed here.
- npm run test:baseline: 6 passed, 0 skipped.
- npm run test:ci: **66 server tests + 2 client tests**, all passed, none skipped, on a disposable MongoDB **7.0.28** single-node replica set. In-process pilot (60 distinct students) verified 240 start/save/submit/redeem requests, one settlement, one-stock redemption and ledger invariants. Local p95 varied across two successful runs (1,732 ms and 2,850 ms); the latter exceeds proposed staging 2-second target. Treat as performance investigation, not a staging SLA result. The pilot pre-seeds sessions; separate local test exercised 60 identities behind one simulated NAT, not real Vercel/Render traffic.
- npm run test:e2e:ci: 2 passed, 0 skipped — full student quiz/award/redemption/download/recovery/revocation and mobile navigation + skip link. Playwright 1.66.1 matched Chrome for Testing headless shell 161.0.8219.4. CDN download failed (403) in this environment; used the matching browser from the official Chrome for Testing storage, selected via local PLAYWRIGHT_CHROMIUM_EXECUTABLE. CI still requires Playwright-managed browser. Test fixture launched via Node --import tsx to avoid CLI IPC socket failure. E2E radio changed from check() to click() plus explicit saved/checked assertion.
- MongoDB default local Unix socket/diagnostics startup failed on this executor; test-only setup used loopback TCP, no Unix socket and disabled local diagnostic data collection, retaining replica set and transaction behavior. Initial unreachable-instance run was not a pass; subsequent complete isolated runs passed. No need to modify live MongoDB Atlas settings.
- Dependency/runtime warnings: npm noted its executor-specific HTTP proxy config and esbuild installation scripts; both workspace builds succeeded. No production secrets or user data were used. GitHub CI/CodeQL provider-side status remains pending.

## Acceptance gates by ticket
| Gate | Status |
|---|---|
| CC9-01 original archive hash, reviewed change inventory, threat model, issue intake | Ready in source |
| CC9-01 current Git SHA, deployed IDs, private reporting enabled, feedback owner | Pending operator evidence |
| CC9-02 lock/version, local clean install, audit, static signatures, no skipped integration/E2E, typecheck/build | Passed locally |
| CC9-02 GitHub CI/CodeQL results, branch protections, current smoke and provider separation | Pending operator evidence |
| CC9-03 proxy setting validation, spoof-key regression, shared NAT identity simulation, 429/503, body and CORS/cache controls | Passed local regression |
| CC9-03 real verified ingress chain, cookie/cache direct + proxied, live staging 60 students, performance | Pending operator evidence |
| Production | NO-GO until pending gates and performance investigation reviewed. No P0 live incident inferred; actual security findings must have owner, mitigation and release decision. |

## Upgrade handoff
1. Back up v0.8.0 repo and tag; create branch sprint-9a-1. Compare the supplied full source with your actual latest v0.8.0 branch before copying. Keep your untracked environment files/credentials and existing provider config securely; never overwrite with examples or use production URI for tests.
2. Read the new root README, this record, and staging acceptance. Install exact Node line, run npm ci. Run all checks (see guide). Expect version 0.9.0-alpha.1 in health and footer. Local development remains npm run dev.
3. Commit the reviewed source and **package-lock.json**. Do not force-push existing tags. Use a pre-release tag only after review; final v0.9.0 reserved for later planned slices.
4. Live configuration migration: TRUST_PROXY_HOPS must be 0; verified explicit CIDRs optional. Vercel requires independent environment mappings and manual deployment from root. Run staging smoke, complete evidence and review before even considering production.
