# Sprint 6 — Rewards Store & My Library

Based on Master PRD FR-05, MVP P0, and the agreed HLD. Digital resources only; interviews, cash purchases, subscriptions, refunds, and coin corrections remain future work.

## Policy decisions (pilot, not final)
- One redemption per verified student per reward. Admins manage catalog but do not redeem. Prices are positive integer coins (1–100,000), default UI 60. Stock is finite remaining entitlement count (0–100,000), default UI 10; admin can restock a published reward. No automatic expiry, transfer or cashout. Resource upload allowed only once on a draft; new versions require new rewards. Published metadata, price and stock are editable; archived entries are permanently retired from the catalog. Prior entitlements and historical title/price remain unchanged.
- PDF or UTF-8 TXT, 1 byte–5 MiB, simple ASCII filename, no directory components. PDF header checking is not malware scanning. Admins must review files for safety and rights. No public object URLs. Downloads are attachments, verified by SHA-256 and size, protected by user-owned entitlement. Users can still redistribute downloaded files; this is access control, not DRM.
- Price confirmation is server enforced; stale price returns 409. Retries for an already-owned reward return original redemption even if price/stock/status changed. Inventory/price edits use revision comparison; redemptions increment revision so stale admin stock changes cannot overwrite live stock. All administrative changes have actor, time, action and detail. No hard deletes.
- The MongoDB transaction reads student and reward, checks current price, stock and balance, updates stock and balance conditionally, inserts Redemption, Entitlement and negative CoinTransaction. A failed operation rolls everything back. Unique user/reward indexes and stable ledger key `redeem:<userId>:<rewardId>` prevent duplicate charge. Concurrent settlement and redemption serialize on the user document; earning caps count positive ledger amounts only, not negative debits. XP is never spent.

## API contracts (prefix /api/v1)
| Method | Route | Purpose |
|---|---|---|
| GET | /rewards?page=1 | Student catalog, current balance, ownership and available stock |
| POST | /rewards/:id/redeem | JSON `{expectedCost:60}`; 201 new redemption, 200 replay; 409 insufficient/sold-out/stale |
| GET | /me/library?page=1 | Entitlements owned by current student |
| GET | /me/library/:id/download | Authorized attachment, 404 for missing/other user's entitlement |
| GET | /me/redemptions?page=1 | Immutable redemption history |
| GET | /admin/rewards?page=1 | Catalog including drafts/archived and audit history |
| POST | /admin/rewards | `{title,description,category,coinCost,stock}` creates draft |
| PUT | /admin/rewards/:id | Same fields plus revision; edits draft/published |
| POST | /admin/rewards/:id/file | `{revision,filename,base64}`; one immutable file, authenticated admin only |
| POST | /admin/rewards/:id/publish | `{revision}`; verifies private file exists and hash matches |
| POST | /admin/rewards/:id/archive | `{revision}`; retire reward |

All mutation requests require existing JSON CSRF header and allowed Origin. Catalog and library never expose storage keys or other student IDs. Dashboard `/me/dashboard` adds libraryCount and cheapest available unowned nextReward. Ledger `/me/coins` now includes signed entries (`reward_redemption` is a debit). Existing positive quiz event schema and idempotency keys remain compatible. Errors use the existing structured API envelope. Pages are 20 rows.

## Storage configuration
Development defaults to `.private-resources` relative to server working directory (ignored by Git). Keep it outside any static/public directory. `RESOURCE_LOCAL_DIR` can be an absolute private folder; use the same path on restarts. Back up files alongside MongoDB; a DB-only backup is incomplete. Do not run multiple API replicas with separate local folders.

Production requires private AWS S3 (`RESOURCE_STORAGE=s3`, `RESOURCE_S3_BUCKET`, `RESOURCE_S3_REGION`). Create a dedicated bucket with Block Public Access enabled; do not configure website hosting, public bucket policies or public ACLs. The SDK uses its standard credential provider chain (prefer role credentials; for a host without IAM roles use narrowly scoped service credentials in secret environment settings, rotate them). Grant `s3:PutObject` and `s3:GetObject` on `arn:aws:s3:::YOUR_BUCKET/codecircle/*` only; no delete permission required for the app. Use encryption at rest (uploads request SSE-S3), TLS and versioning/backup policy. No signed/public URLs are exposed: API reads the object and checks ownership and SHA-256, then returns attachment. Test credentials and actual download in staging. Startup validates config but does not test bucket access.

Object uploads and DB writes cannot share a Mongo transaction. Failed or concurrent draft uploads can leave unreferenced private objects; no object is automatically deleted. An operator should periodically reconcile object keys against Reward and Entitlement records, then remove only verified unreferenced objects after a grace period and backup. Never delete a referenced file. Archived resources continue to be available to past owners. Storage outages produce a retryable error, not automatic refund; production support policy still needs approval. Large-file streaming, malware scanning, refunds, manual corrections and automated orphan cleanup are not implemented.

## Acceptance / upgrade
1. Back up existing database and any resource directory. Stop older server versions before starting v0.6.0 (older ledger schemas do not understand debits). Use Atlas or replica set; new indexes create at startup. No destructive migration required; existing quizzes/XP/coins preserved. Historical unprocessed quizzes may settle on startup as in Sprint 5.
2. Start frontend/API. Log in as founder admin, open `/admin/rewards`, create a draft named DSA Revision Guide, cost 60, stock 10, category DSA, description Original revision notes for arrays, search, stacks and graphs. Upload `docs/samples/DSA-Revision-Guide.txt` and publish. It is a small original sample, not a fake catalog item. Catalog begins empty; founder publishes real content.
3. Sign in as student; earn coins by playing quizzes. Verify actual store balance and insufficient coins disabled; try server POST with insufficient coins. When balance >= price confirm redemption. Verify debit, unchanged XP, remaining stock and library entry. Repeat POST, confirm no double charge. Download. Archive reward, confirm catalog removal but download still works. Verify student B cannot download student's A entitlement ID. Test concurrent stock=1 and simultaneous different rewards with only enough coins for one.
4. Verify stale edits after redemption, stale price, draft invisibility and admin-only endpoints. Restart server and verify file still available. Configure S3 and test in staging; run full typecheck/build/tests and browser/mobile checks before deploying.
5. Optional `TEST_MONGODB_URI` integration suite uses a disposable `codecircle_rewards_test_*` database and temporary local files; only test DB is dropped. Tests cover duplicate charge, negative ledger reconciliation, cross-user access, stock and balance races, archive persistence and price checks. See verification notes for executed checks.
