# Sprint 1 acceptance checklist

Run from repository root on Windows after extraction.

- [ ] `node -v` confirms supported Node version; `npm install` completes and generates lockfile.
- [ ] Copy both `.env.example` files; leave Mongo URI blank at first.
- [ ] `npm run typecheck`, `npm test`, `npm run build` pass.
- [ ] `npm run dev` starts both services.
- [ ] Open http://localhost:5173; landing has correct branding and links.
- [ ] At 375px and desktop widths, check menu, cards, text and horizontal overflow.
- [ ] Tab through links and controls; focus is visible; mobile menu is operable.
- [ ] Switch light/dark; refresh and verify preference is retained.
- [ ] Explore demo; sample dashboard and other tabs respond, with no real balance or rewards implied.
- [ ] Sign-in and register show placeholder notices without collecting data.
- [ ] `/status` shows API online and DB not configured. Stop backend and refresh status; verify clear error.
- [ ] With API running and no Mongo, GET /api/v1/ready returns 503.
- [ ] Configure real MongoDB Atlas URI; restart; /health says connected and /ready returns 200.
- [ ] Invalid URI/credentials cause startup failure without exposing the URI in logs.
- [ ] `.env` is ignored and no credentials are staged. Commit lockfile.

## Build-environment record

- Node 22.16.0 / npm 10.9.2 available during packaging.
- npm registry connectivity check failed (EAI_AGAIN DNS resolution); dependencies not installed.
- No successful TypeScript compilation, Vitest run, browser screenshot or live MongoDB test is claimed.
- JSON configs, source presence and archive integrity checked separately. All TypeScript source files passed syntax-only transpilation using the globally available TypeScript compiler; this is not dependency-aware type checking.

## Next sprint

Implement verified account registration, login/logout, pseudonym uniqueness, session storage, role-based access, CSRF protection, protected student/admin routes and tests. Keep quiz answers and coin rules out of Sprint 2 until identity is secured.
