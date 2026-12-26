# CodeCircle | Free Infrastructure Edition

**Step 23 · Orange Edition · v0.9.0-beta.1**

[Start here after Step 22](START-HERE.md) · [Operations and recovery](docs/step-23-operations.md) · [Verification record](docs/step-23-verification.md)

This source snapshot supports an invite-only, non-commercial practice beta with a Vercel web client, one Render API, Resend and a private Atlas database. The staging web client and API run on a developer machine with a different Atlas project. The repository does not contain live hostnames or credentials.

The browser uses one HTTPS origin. Vercel sends requests under `/api` to Render. Express authenticates the user and checks the request origin, roles, attempt ownership and server deadlines. Credentials and scoring keys stay on the server.

```mermaid
flowchart TD
  Browser[Student or administrator] --> Web[Vercel web client]
  Web -->|API rewrite| API[Render Express API]
  API --> Live[(Live Atlas project)]
  API --> Mail[Resend HTTPS]
  Jobs[Expiry and settlement in the API process] --> Live
  Watch[UptimeRobot] -->|Readiness and worker checks| API
  Dev[Local Vite and Express] --> Staging[(Staging Atlas project)]
  CI[GitHub Actions] --> Disposable[(Disposable replica set)]
```

## Where to make changes

| Area | Main entry points |
| --- | --- |
| Deployment validation | `server/src/config/edition.ts`, `server/src/config/env.ts`, `scripts/deployment-policy.mjs` |
| Login, MFA, verification and reset | `server/src/modules/auth/`, `server/src/modules/security/` |
| Answer recovery and timing | `client/src/features/arena/` and `server/src/modules/attempts/` |
| Settlement and status | `server/src/modules/gamification/`, `server/src/modules/health/workers.ts` and `client/src/features/admin/WorkerStatus.tsx` |
| Private rewards | `server/src/modules/rewards/pilot-files.ts`, `reward.routes.ts` and `resource.storage.ts` |
| Encrypted logical backups and isolated restore | `scripts/vault.mjs` |
| Tests | `tests/`, `server/tests/`, `client/src/`, `e2e/student.spec.ts` and `.github/workflows/ci.yml` |

## Compatibility

The starting point is the earlier Orange Edition pilot based on Sprint 9A.1. A change in deployment layout requires reviewing credentials and data placement. Start with fresh beta databases. There is no automatic copying of old Atlas databases, S3 buckets, local resources, user accounts or balances.

The combined Render/Brevo pilot and older split SMTP/S3 paths remain available for existing developers. Their environment flags are incompatible with this profile. The [historical developer notes](docs/legacy/earlier-releases.md), [older single-service walkthrough](docs/legacy/single-service-pilot.md) and Sprint 8 runbook describe those earlier versions. For current instructions, use the links at the top of this page.
