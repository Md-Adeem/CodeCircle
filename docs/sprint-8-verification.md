# Sprint 8 verification record

## Checks actually executed in authoring environment

- All 129 files from Sprint 7 retained (some updated); 149 files after this record is added.
- All 86 TypeScript/TSX source/config/test files transpiled for syntax with global TypeScript; 277 static relative imports resolved. This is not full-project typechecking.
- JSON and YAML parsed successfully.
- TOTP module strictly compiled independently with Node type definitions. 26 standalone assertions passed, including all six RFC 6238 SHA-1 test vectors truncated to six digits, base32 roundtrip, time-window rejection and secret-map validation.
- Four deployment routing guard checks passed on an isolated copy: unconfigured placeholder rejected, valid test Render origin accepted, nonempty direct API origin rejected, insecure URL rejected. No actual provider was contacted in these checks.
- Final archive integrity and inclusion checked after creation.

## Blocked / pending

`npm view express version --fetch-retries=0 --fetch-timeout=6000` failed with `EAI_AGAIN` for `registry.npmjs.org`. The environment lacks the required dependencies. No lockfile, dependency installation, full TypeScript build, Vitest/API suite, MongoDB transaction tests, MFA replay integration, pilot analytics integration, browser tests, actual load measurements or dependency audit were executed here. New test source is included in `server/tests/launch.test.ts` and `launch.mongo.test.ts`; previous tests are retained. No live Vercel/Render/Atlas/S3/SMTP/DNS service has been provisioned. Hosting configuration, HTTPS cookie forwarding, CSP, live SMTP/S3 and backup/restore must be tested in staging. Follow the launch runbook and do not invite students until all release gates are signed off.

## Deliberate pilot policies

- Single paid Render instance (Singapore), same-origin frontend proxy and a manually approved production release (CI plus post-deploy smoke workflow, not auto-deploy).
- Production Atlas SRV URI with explicit database, one canonical HTTPS frontend origin, SMTP and S3; shared registration code; per-admin environment-managed TOTP, 12-hour admin sessions, seed rotation invalidates sessions, and atomic code replay prevention. Manual enrollment/recovery, no student MFA. Invite is not a fixed 60-seat entitlement.
- Per-IP and per-email/account in-memory rate limiting, not distributed. No blanket trust of forwarding headers. Validate shared ingress limits before pilot.
- Admin analytics uses existing records, not tracking pixels; settled data only for completion/retention, current verified students are cohort denominator. WhatsApp attribution manual.
- Malware scanning, distributed rate limiting, privacy approval and deletion workflow, live accessibility/security review, and actual backup restore remain operational/release blockers. See `sprint-8-launch-runbook.md`.
