# Step 23 | Continue from GitHub

**CodeCircle Free Infrastructure Edition · v0.9.0-beta.1**

First confirm a clean build, then test locally using your three student identities. You can do this before buying a domain. A public link, actual student invitations and the final domain purchase are separate operator decisions.

## 1. Keep your Step 22 work

Extract the ZIP into a fresh folder. Open the **CodeCircle** directory with the root `package.json`, `client`, `server` and `.github`. Use a patched Node 22 version from 22.12 onwards and npm 10 or later. Use `npm.cmd` in PowerShell if Windows blocks the npm script.

In the extracted folder, before creating private settings, run the following. Stop on any failure.

```powershell
node --version
npm ci --include=dev
npm run verify:release
npm run security:scan
npm run test:baseline
npm run typecheck
npm run build
npm audit --audit-level=high
```

Expect `0.9.0-beta.1`, successful type checks, and both `client/dist/index.html` and `server/dist/server.js`. The hosted `build:web` command deliberately refuses the placeholder URL until step 6.

To integrate with the repo from Step 22, open a **clean clone** of the approved commit and run these commands from its root.

```powershell
git status --short
git rev-parse HEAD
git switch -c pilot/free
```

Keep the old commit SHA. If the branch already exists, use your own new branch name consistently. Compare and merge the extracted files including the root lockfile and hidden workflow files into the clone. Preserve your later fixes. Exclude `.git`, generated folders, credentials and reports. If upgrading v0.8.0, review and remove the obsolete `client/vercel.json`. The current config belongs at the repo root. Avoid a second nested CodeCircle folder.

Repeat the clean checks, stage reviewed files in your editor and verify the staged diff. Confirm that no old hosting integration will deploy the branch automatically.

```powershell
git diff --cached --name-status
git diff --cached --check
git commit -m "Prepare CodeCircle private beta on free infrastructure"
git push -u origin pilot/free
```

Check GitHub Actions for this exact commit. CI uses a disposable local MongoDB replica set. It needs no Atlas URL, Resend credential or administrator secret. The security scan is intentionally strict about local environment files. Run it in a clean checkout.

## 2. Separate Atlas projects

Use two Atlas projects with a Free cluster in each. Choose nearby available regions. Free is also called M0. Avoid billable features if the budget is strict. The names below are enforced for this release.

| | Local staging | Hosted test |
| --- | --- | --- |
| Suggested project | CodeCircle-Staging | CodeCircle-Live |
| Database | `codecircle_staging` | `codecircle_prod` |
| Access | Your current development IP | Listed Render outbound ranges |
| Account | Staging-only DB user | Different live-only DB user |
| Settings location | `server/.env` | Render private environment |
| Sender | Local link in test response | Verified Resend sender |

Create one dedicated account per project with `readWrite` on just its named database. Use separate random passwords. Limit network access. The same operator can own both projects. Never allow all IPs. Never put either URI in `TEST_MONGODB_URI`. The automated suites create and remove temporary databases and accept loopback replica sets only.

Copy each SRV URI from Connect → Drivers. Percent-encode any reserved password characters. Insert the explicit database name before the question mark. Keep majority writes and TLS. Use this placeholder shape for staging.

```text
mongodb+srv://USERNAME:ENCODED_PASSWORD@CLUSTER.mongodb.net/codecircle_staging?retryWrites=true&w=majority
```

Record the actual hostname separately as `CC_ATLAS_HOST`. It includes `.mongodb.net` and excludes the scheme, user, password, path and query. Verify each hostname against its project dashboard. Code can compare it with the URI but cannot prove which project you intended.

## 3. Run staging on Windows

From the repository root use the staging template in a clean checkout. Preserve any existing settings first.

```powershell
if (!(Test-Path server\.env)) { Copy-Item deploy\staging.env.example server\.env }
if (!(Test-Path client\.env)) { Copy-Item client\.env.example client\.env }
notepad server\.env
```

Set only `CC_ATLAS_HOST` and `MONGODB_URI` in the new staging file. Confirm the remaining values against `deploy/staging.env.example`. Keep `VITE_API_ORIGIN` blank. Clear any inherited live or test variables by opening a clean terminal. Run `npm run dev`. Visit `http://localhost:5173`. Use the same spelling on each visit to avoid switching cookie origins.

In another PowerShell window, check the two endpoints after startup.

```powershell
Invoke-RestMethod http://127.0.0.1:5000/api/v1/ready
Invoke-RestMethod http://127.0.0.1:5000/api/v1/workers
```

Expect `ready` and `ok`. The first worker tick may take a moment. Register a test administrator, use the local verification link and verify the account. Replace the sample address below with your own verified staging email.

```powershell
npm run admin:grant -w @codecircle/server -- founder@your-domain.example
```

Sign in again. Register three separate student accounts. In `/admin` publish a short practice quiz, then use three browser profiles. Let student A submit, B disconnect during a selection and reconnect, and C time out. At close check scoring, one settlement and the ledger. Try a stock-one reward using `docs/samples/DSA-Revision-Guide.txt`. Verify ownership and private download access. See [the full checklist](docs/step-23-operations.md).

For an entirely offline rehearsal, use `server/.env.example` without `CC_DEPLOYMENT`, a dedicated local replica-set development database such as `mongodb://127.0.0.1:27017/codecircle_dev?replicaSet=rs0` and `RESOURCE_STORAGE=local`. This alternative uses local files. Never expose development mail links or a development API to the public internet.

## 4. Choose the frontend and sender names

Use one domain you control. The examples are illustrative. You can defer the GoDaddy purchase until the local rehearsal passes.

| Purpose | Example |
| --- | --- |
| Canonical HTTPS website and `APP_ORIGIN` | `https://quiz.your-domain.example` |
| Sender domain to verify in Resend | `mail.your-domain.example` |
| Bare `MAIL_FROM` value | `accounts@mail.your-domain.example` |

Register the domain only. Review renewal price and checkout extras. At GoDaddy keep DNS control and add the exact DKIM TXT and return-path MX and SPF TXT entries from Resend for the sending subdomain. GoDaddy appends the zone in host fields. Keep existing root MX records. Avoid duplicate SPF records for any one name. Configure DMARC with a monitoring policy first and confirm alignment before stricter enforcement. Disable open and click tracking for account links. Wait for domain verification. Create a sending-only key restricted to that domain. Keep it on Render.

Generate your administrator settings in a private terminal. Substitute the actual lowercase founder login email.

```powershell
npm run beta:secrets -- founder@your-domain.example
```

Store the generated JSON, invite code and authenticator key in a password manager. Add the key to a TOTP app using six digits, SHA-1 and 30 seconds. Only the beta invitation code is intended for testers. Keep a recovery copy of your authenticator settings. Never paste them into chat or a public issue.

## 5. Configure one Render API

Connect the approved GitHub branch to one Free Node web service. Use the root `render.yaml` or configure the following manually. Check that the preview shows one Free service, zero disks, zero extra workers and no paid subscriptions.

| Setting | Value |
| --- | --- |
| Root | Repository root |
| Node | `>=22.12.0 <23` |
| Build | `npm ci --include=dev && npm run build:api` |
| Start | `npm start` |
| Health | `/api/v1/ready` |
| Automatic deployment | Off |
| Private settings | `deploy/production.env.example` |

The Blueprint sets `NODE_ENV=production`, `CC_DEPLOYMENT=live`, `MAIL_MODE=resend-api` and `RESOURCE_STORAGE=mongo`. Enter the seven remaining values in Render. Use the actual frontend HTTPS origin without a trailing slash, the live Atlas hostname and URI, verified sender email, Resend key, administrator JSON and invitation code. Enter raw JSON with braces and double quotes. Leave `CLIENT_ORIGIN`, `VITE_API_ORIGIN`, `CC_FREE_PILOT`, `TEST_MONGODB_URI` and `PORT` unset. `CC_MAINTENANCE` defaults to false.

Under Render → Connect → Outbound, copy all listed ranges into the live Atlas network allowlist. They are shared egress ranges. Do not use them as inbound trusted proxy settings. If the first startup happened before allowlisting, deploy the approved SHA again once Atlas applies the change. Verify `/api/v1/health`, `/api/v1/ready` and `/api/v1/workers` directly on Render. A 404 at the root of this API-only service is expected.

## 6. Connect Vercel Hobby to the one API

From a clean release checkout, substitute your actual Render hostname. Set the branch to the one you reviewed. This command updates the API destination in the root `vercel.json`. It changes a public hostname only.

```powershell
$env:CC_DEPLOY_ENV = "production"
$env:CC_PRODUCTION_API_ORIGIN = "https://ACTUAL-SERVICE.onrender.com"
$env:CC_DEPLOY_BRANCH = "pilot/free"
npm run configure:vercel -- $env:CC_PRODUCTION_API_ORIGIN
npm run build:web
git diff -- vercel.json
git add vercel.json
git commit -m "Route beta web requests to the approved API"
git push
```

Wait for CI and manually deploy the same reviewed commit on both services outside quiz hours. In Vercel set project root to the repository root, Node 22, build `npm run build:web` and output `client/dist`. Enter the same three variables from `deploy/vercel.env.example` in the Production scope. Use the correct production branch. Keep provider credentials out of Vercel. Leave the Vite API variable blank. The web app uses relative `/api/v1` paths.

This package disables automatic Git deployments. Use a manual production deployment from the reviewed branch, for example `vercel --prod` from a clean linked checkout with the Vercel CLI. The word production here is Vercel's environment label. Do not deploy a preview against the live API. There is no hosted staging URL to enter. Keep local staging separate.

Add the canonical domain in Vercel and enter its exact recommended DNS records at GoDaddy. If you add a second hostname, redirect it to the canonical one. Wait for the TLS certificate, confirm the site in the browser, then run the smoke check. Open the site first if the backend is cold.

```powershell
npm run smoke:production -- https://quiz.your-domain.example
```

## 7. Verify before inviting testers

Complete the [operator checklist](docs/step-23-operations.md), including the first live admin grant, TLS, email delivery, backup, interruption tests and rollback plan. Record actual provider limits, SHA and measured results. Start with your three test accounts and then 5–10 invited volunteers. Keep the first sessions low stakes.

Use UptimeRobot for availability alerts. Render Free can restart and can sleep after inactivity. A successful ping cannot guarantee that every save or settlement runs on time. Keep usage within included allowances, watch bandwidth and builds, and decline paid upgrades. Use Hobby only while eligible. The only planned purchase is your domain, subject to free-plan usage and provider terms.

### Official references

[Atlas Free limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) · [Render Free](https://render.com/docs/free) · [Render outbound ranges](https://render.com/docs/outbound-ip-addresses) · [Vercel rewrites](https://vercel.com/docs/routing/rewrites) · [Vercel terms](https://vercel.com/legal/terms) · [Resend and GoDaddy](https://resend.com/docs/guides/dns/godaddy) · [Mail quotas](https://resend.com/docs/knowledge-base/account-quotas-and-limits)
