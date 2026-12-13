# CodeCircle | Orange Edition

**Sprint 1 – Foundation • v0.1.0**

Learn together. Compete anonymously. Grow into a developer.

An actual TypeScript MERN starter derived from the Master PRD v1.0 and the agreed high-level design. It includes a responsive public landing page, a student UI preview, light/dark mode, modular Express API, optional MongoDB connectivity in local development, configuration validation and health checks. It is not the full beta product.

## Windows quick start (PowerShell)

1. Install Node.js 22 LTS (22.12 or later), Git, and optionally VS Code. Open a **new** PowerShell terminal after installing Node. Check `node -v` and `npm -v`.
2. Extract the ZIP. Open the folder containing this README in VS Code or PowerShell. For example:

```powershell
cd D:\CodeCircle
npm install
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
npm run dev
```

`npm install` must run at repository root (npm workspaces). It generates `package-lock.json`; commit that file. No lockfile is supplied because dependency installation was blocked by registry access in the build environment. If PowerShell blocks npm.ps1, use `npm.cmd` instead of `npm` (no need to change system execution policy).

Open http://localhost:5173. Express runs at http://localhost:5000. The Vite proxy forwards `/api` to Express, so leave `VITE_API_ORIGIN` empty locally. The footer's **System status** page calls the real backend. Try switching themes and refreshing; your selection is saved in the browser.

```powershell
Invoke-RestMethod http://localhost:5000/api/v1/health
```

Expected: `status: ok`, `service: codecircle-api`, `database: not_configured`, `version: 0.1.0`. A blank URI intentionally permits local UI development; `/api/v1/ready` returns 503 until MongoDB is connected. Stop both processes with Ctrl+C.

## Connect MongoDB Atlas

1. Sign in at https://www.mongodb.com/atlas, create a development cluster, and create a database user with read/write access to the `codecircle` database (not your Atlas account credentials).
2. Add your current IP to the project's network access list. Avoid `0.0.0.0/0` where possible.
3. Choose your cluster's Connect > Drivers option and copy its connection URI. Replace the placeholder username/password and set the database path to `codecircle`. Percent-encode special characters in credentials. Never paste real credentials into public chats, GitHub or frontend files.
4. Edit **server/.env**:

```dotenv
MONGODB_URI=mongodb+srv://YOUR_DB_USER:YOUR_ENCODED_PASSWORD@YOUR_CLUSTER.mongodb.net/codecircle?retryWrites=true&w=majority
REQUIRE_DATABASE=true
```

Keep the other defaults. Restart `npm run dev`. `/health` should report `connected`; `/ready` should return HTTP 200. Atlas may not list the database until a later sprint writes a record. This sprint intentionally does not insert users or mock coin data.

For future transaction-based coin accounting, use Atlas or another replica-set deployment; a standalone MongoDB instance is not sufficient. Local development can use a local MongoDB replica set instead if desired. Never put MONGODB_URI in client/.env or any VITE_ variable.

## Commands

| Command (repository root) | Purpose |
|---|---|
| `npm run dev` | Both frontend and backend in watch mode |
| `npm run typecheck` | Check TypeScript across workspaces |
| `npm test` | Run URL and API/config unit and integration tests (DB status is stubbed) |
| `npm run build` | Build both workspaces |
| `npm start` | Run compiled backend (build first) |
| `npm run dev -w @codecircle/client` | Frontend only |
| `npm run dev -w @codecircle/server` | Backend only |

The API source is under `server/src`; output is `server/dist`. Frontend output is `client/dist`. Run all three checks before committing.

## Common errors

- `npm is not recognized`: install Node.js and reopen PowerShell.
- `EADDRINUSE` / port occupied: stop the conflicting process. If changing API port, also update Vite's proxy target in `client/vite.config.ts`; update CLIENT_ORIGIN if changing the frontend port.
- `bad auth` or MongoDB startup failure: check database user/password, URL encoding, IP allowlist and connection URI, not your Atlas login password. A nonempty URI that fails to connect stops startup rather than silently using mock DB data.
- API unavailable: start both services, inspect the API terminal and check the Vite proxy. With separate deployed origins, set VITE_API_ORIGIN and CLIENT_ORIGIN accordingly.
- If dependency installation fails, verify internet access and `npm config get registry`; default registry is https://registry.npmjs.org/.

## Deployment notes (not deployed)

For Vercel, configure the frontend project with `client` as root and workspace-aware installation from repository root if necessary; build `npm run build -w @codecircle/client` from root or `npm run build` from client; output `dist` relative to client. Set `VITE_API_ORIGIN` to the backend HTTPS origin and rebuild. The included Vercel SPA rewrite supports client routing. For Render, configure a Node web service, install dependencies at repository root, run `npm run build -w @codecircle/server`, and start with `npm start`. Set `NODE_ENV=production`, `MONGODB_URI` and `CLIENT_ORIGIN=https://your-frontend.example` in the host's environment; use the host's `PORT`. Health check `/api/v1/ready`. These are configuration suggestions, not verified deployments. Separate origins need explicit cookie/CSRF planning in Sprint 2; prefer same-site custom domains or a same-origin proxy for auth. No auth cookies are used now.

## GitHub

```powershell
git init
git add .
git status
git commit -m "feat: initialize CodeCircle Orange Edition foundation"
git branch -M main
# Create an empty private repository in GitHub, then:
git remote add origin https://github.com/YOUR_USERNAME/codecircle.git
git push -u origin main
```

Check that neither `.env` nor `node_modules` is staged. CI runs typecheck, test and build. Commit the generated lockfile before pushing.

## Sprint boundaries

Implemented source: landing, brand mark, responsive nav, theme persistence, sample dashboard tabs, status page, Express health/readiness routes, MongoDB connection lifecycle, safe environment examples and test sources. Sign-in/register routes are explicit placeholders without input collection. Future modules are marked with README files rather than fake implementations. Auth, scoring, XP, coin ledger, redemption, admin, content, payments and AI are not implemented. See `docs/architecture.md` and `docs/sprint-1-checklist.md`.

**Verification limitation:** the build environment could not resolve registry.npmjs.org; dependency install, TypeScript build, automated tests, browser rendering and real MongoDB connection have not been executed here. Validate locally before treating Sprint 1 as passed.
