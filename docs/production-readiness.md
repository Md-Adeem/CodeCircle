# Pre-beta release gates — Sprint 7

> **Earlier release.** For Step 23 with local staging, Resend and private MongoDB files, follow [Setup](../START-HERE.md) and [Operations](step-23-operations.md).

No launch sign-off is implied by this ZIP. PRD targets: 60 concurrent students, ordinary API staging p95 under 500 ms, zero duplicate coin payouts and zero negative balances. Measure real staging with the same hosting, database region and workload; the included in-process test is only a first concurrency check.

| Gate | Evidence required |
|---|---|
| Reproducible build | Install, commit lockfile, typecheck, full tests, clean production build, CI green |
| Authentication | SMTP delivered verification and recovery, expired/replayed tokens rejected, old sessions revoked; admin access and step-up tested |
| Security | TLS at frontend and API, same-site cookie setup via same-origin reverse proxy, trusted proxy hops verified, correct CORS, CSRF, no secrets in logs, dependency audit and external security review |
| Admin | Dedicated least-privilege accounts, MFA or external access control for public launch, review and compensation policy, restricted operator credentials |
| Database | Replica set, indexes, backup/restore drill, negative balance/ledger drift zero, clocks synchronized |
| Files | Private encrypted S3 bucket, least privilege, versioning, real upload/download test and malware scanning or manually vetted founder uploads for supervised pilot |
| Competition | 60-user load scenario with no races; actual staging p95 target measured; no stale starts after settle; recovery after interrupted worker |
| Accessibility | keyboard and screen-reader test, 200% zoom, mobile 320/390px, light/dark contrast, timer accommodations policy |
| Privacy | notice, retention schedule, verified deletion request workflow, staff permissions, pseudonyms guidance; do not publicly expose personal info |
| Operations | named incident owner, status/alert monitoring, tested restore/rollback plan, support/dispute channel and abuse response |

`npm run check:production` reads server `.env` and requires NODE_ENV=production, HTTPS origins, SMTP configuration, private S3 configuration and Mongo URI. It checks transaction topology, required unique indexes, negative balances and coin cache/ledger mismatch counts (not private details). Run during paused writes for consistent scan; no mutations. It does not test SMTP/S3 network access, real TLS, dependency vulnerabilities, restoration, or perform a security audit. Set up actual staging credentials; do not share them. The Vite dev proxy is NOT a production proxy. Deploy with a same-origin `/api` reverse proxy and blank VITE_API_ORIGIN or properly designed same-site custom domains; unrelated hosting origins can block SameSite cookies. Configure static host headers/CSP and SPA rewrite in Sprint 8.

Release blockers remaining: dependency install and full build/test evidence; production SMTP/S3 and file scanning; multi-instance rate limits, admin MFA/access controls; manual accessibility review; performance measurement; privacy/retention and appeal operations; tested backup restore. This is a pilot-oriented source release only.
