# Backup and restore runbook

> **Earlier release.** For Step 23 with local staging, Resend and private MongoDB files, follow [Setup](../START-HERE.md) and [Operations](step-23-operations.md).

Owner: founder or explicitly authorized operator. Initial proposed RPO 24h, RTO 4h; validate with a timed restore drill. A backup is not verified until restore has succeeded. Keep backups encrypted, access-restricted, with a documented retention period; never commit dumps or credentials to Git.

## Before Sprint 7 upgrade

1. Announce maintenance, stop incoming write traffic and all API/expiry/settlement workers; wait for in-flight transactions to finish. Record UTC maintenance timestamp, Git release tag, database name, storage bucket/prefix, configuration version and content inventory. Do not mix v0.6 and v0.7 workers.
2. Prefer Atlas managed snapshots/PITR if your plan supports them; confirm coverage and retention. For small pilots, a logical dump is acceptable only with writes paused (MongoDB Database Tools installed). Example PowerShell commands, using operator-approved access and a URI stored securely in environment; never paste credentials into shared logs.

```powershell
# BACKUP_MONGODB_URI must point to the explicitly approved source DB server.
$sourceDb = "codecircle"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$archive = "D:\\CodeCircleBackups\\cc-$stamp.archive.gz"
New-Item -ItemType Directory -Force (Split-Path $archive) | Out-Null
mongodump --uri="$env:BACKUP_MONGODB_URI" --db=$sourceDb --archive=$archive --gzip
if ($LASTEXITCODE -ne 0) { throw "Backup failed" }
Get-FileHash -Algorithm SHA256 $archive
```

Use an encrypted disk/vault; hashes prove integrity, not confidentiality. Backup private resource files alongside the DB: preserve keys, bytes, checksums and exact versions. Local mode: copy private resource directory to encrypted backup while stopped. S3: enable versioning, encryption, lifecycle and restricted backup access; record object version IDs for recovery, include them in a tested independent copy plan. Do not expose objects publicly. Never back up live `.env` into Git. Keep secrets in the secret manager separately.

## Restore rehearsal (isolated destination only)

Never use `--drop` against an existing database. Choose a NEW name and a separate isolated test cluster; no production users or worker traffic. Ensure URI database/namespace and authSource are consistent with your Database Tools installation. Use a least-privilege restore account.

```powershell
$targetDb = "codecircle_restore_$(Get-Date -Format yyyyMMddHHmmss)"
# RESTORE_MONGODB_URI is for the isolated target, not the production source.
mongorestore --uri="$env:RESTORE_MONGODB_URI" --archive=$archive --gzip --nsFrom="$sourceDb.*" --nsTo="$targetDb.*" --stopOnError
if ($LASTEXITCODE -ne 0) { throw "Restore failed" }
```

Verify destination is correct before running commands. Restore private files/objects into an isolated storage directory/bucket with same keys. Before any restored service becomes reachable, revoke all sessions and clear reset/verification tokens on the isolated database; restoring older data could otherwise revive valid tokens. Use an explicitly selected restored DB in mongosh and verify `db.getName()` before updates:

```javascript
// ONLY in the confirmed isolated restored DB
if (!db.getName().startsWith('codecircle_restore_')) throw Error('wrong database');
db.sessions.deleteMany({});
db.users.updateMany({}, {$inc:{authVersion:1}, $unset:{resetHash:1,resetExpiresAt:1,resetSentAt:1,verificationHash:1,verificationExpiresAt:1,verificationSentAt:1}});
```

Verification gates: document counts/indexes; no negative balances; cached coins equal signed ledger totals; XP events match cached XP; no duplicate attempts, redemptions or entitlement grants; verify sample resource checksum and authorized download. Use read-only production check with paused writes, synthetic accounts and isolated storage. Rotate credentials if backup exposure suspected; never send test email to real students. Record elapsed restore time and mismatches; do not declare recovery successful until reconciled.

## Incident and rollback

Pause API/writes/workers, preserve logs/backup, identify affected releases, compare ledger/entitlement counts. Fix forward where possible. v0.6 code does not enforce auth epochs and does not understand new admin corrections; do not roll back only the binary after v0.7 writes. A coordinated restore to a pre-upgrade snapshot can lose subsequent student work: get explicit incident-owner approval, reconcile missing legitimate rewards and communicate. Resume only after auth, scoring, settlement, redemption and download checks pass. Keep a named contact and incident log, plus student support and appeal channel.
