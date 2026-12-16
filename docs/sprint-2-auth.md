# Sprint 2 — Identity and access design (v0.2.0)

Foundation: Master PRD v1.0 FR-01 and the agreed HLD. Sprint 1 architecture in `architecture.md` remains a historical design record. This file supersedes its account placeholders and unauthenticated API descriptions.

## API contracts (under /api/v1)

| Method | Route | Body / response |
|---|---|---|
| POST | /auth/register | {email,username,password}; 201; duplicate 409 |
| POST | /auth/resend | {email,password}; new verification email after cooldown |
| POST | /auth/verify | {token,password}; one-time verification |
| POST | /auth/login | {email,password}; public account summary and session cookie |
| POST | /auth/logout | {}; deletes current server session, clears cookie; 204 |
| GET | /me | authenticated account summary |
| GET | /me/dashboard | authenticated identity stats; arenaAvailable:false |
| GET | /admin/status | verified admin only; 403 for students |

All mutations require JSON, exact allowlisted Origin and `X-CodeCircle-Request: 1`. Browser requests use credentials. This is a CSRF defense based on custom-header and origin validation, not merely CORS. API routes return no-store; private identifiers and password hashes are not returned. Dev email URLs are returned only with explicit development/test mode on loopback origins; production requires SMTP and HTTPS. Email ownership is **not** proved by dev mode. The API binds to 127.0.0.1 in dev mail mode. Do not expose it through a public proxy.

## Data and identity rules

Users: normalized email (unique), username display value, case-insensitive username key (unique), scrypt password hash with random salt, student/admin role, verified timestamp, hashed expiring verification token, send timestamp, zero-initialized XP/coins/streak. Password length 12–128 characters; pseudonyms 3–24 letters/digits/underscore beginning with a letter. Basic reserved names blocked; manual moderation and a real policy are future gates. Email remains private to administrators; public identity is a pseudonym, not anonymity from operators.

Sessions: random 256-bit opaque token, SHA-256 digest stored in MongoDB, user reference, 7-day absolute expiry and TTL index. A new login rotates the current browser session; logout deletes it. Each authenticated request checks token expiry and fetches current role from DB. Cookie HttpOnly, SameSite=Lax, host-only; Secure and __Host- prefix in production. No JWT or token stored in browser localStorage. Password hashing uses Node scrypt N=32768,r=8,p=3. Verification links expire in 30 minutes, require password, are one-time, and may be reissued after 60 seconds; hashed token replaced on resend. Links place the token in a URL fragment to avoid ordinary HTTP request logs. No password reset or account deletion UI yet. Account existence can be inferred from duplicate registration; review abuse/privacy tradeoff before launch.

Use a same-origin HTTPS reverse proxy in production (recommended), or same-site custom subdomains with explicit API origin; unrelated Vercel/Render domains can break cookie authentication. Configure trust proxy only for verified topology; current limits are per IP in process memory, not distributed, and will reset on restart. For public beta add per-account throttling, abuse controls, password recovery, email deliverability monitoring, admin audit and MFA, privacy/deletion process, index migration plan and a dependency/security review. Do not deploy unreviewed starter code to real students.

Admin grant is an operator CLI restricted to verified accounts; no registration role field and no public grant endpoint. Use an authorized DB operator, protect DB credentials, record admin grants externally until audit module exists.

## Acceptance checklist

- Register, verify with correct password, reject wrong/expired/reused verification link.
- Reject case-insensitive duplicate usernames and normalized duplicate email; reject role injection.
- Reject login until verified; wrong password fails; new login rotates current session.
- Reload dashboard with retained session; expired session denied; logout revokes token.
- Guest gets 401; student gets 403 from admin API; verified operator-granted admin gets 200.
- Reject untrusted Origin, missing custom header, missing database; never leak secrets in response.
- Verify SMTP delivery with a real test mailbox, secure cookies via HTTPS, mobile layout and accessibility.

Automated tests include unit/request tests and an opt-in MongoDB integration test. See root README. Full dependency install/build/browser/SMTP/DB tests were not possible in packaging environment. These are release gates, not completed validation.
