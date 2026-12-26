# Founder pilot checklist — 60-student CodeCircle community

> **Earlier release.** For Step 23 with local staging, Resend and private MongoDB files, follow [Setup](../START-HERE.md) and [Operations](step-23-operations.md).

Use the existing WhatsApp community. Do not invite anyone until the launch runbook's release gates pass. Choose an adult/college cohort initially; agree age policy and applicable privacy requirements before expanding. The registration code gates signups but is shared, not per-student invitation tracking.

## Before invitations
- Approve privacy notice, data retention/deletion process, fair-play appeals and contact channel. Assign founder, content reviewer, incident owner and backup operator. Never post credentials or TOTP seeds in WhatsApp. Review proposed reward rules from `sprint-5.md` and stock/pricing from `sprint-6.md`.
- Prepare at least seven original, reviewed technical quizzes and 1–3 malware-scanned resources. Publish one reward (sample DSA guide is in docs/samples), verify download. Confirm daily schedule in IST, including accommodations and result-release time.
- Test with founder and 3 volunteer students first; then invite 10, then remaining cohort if reliable. Track actual invite count privately (not email exports or contact scraping). No payments, real-money coins, mock-interview commitments or AI in P0.

## Sample private WhatsApp invitation (replace placeholders)

> Welcome to the CodeCircle private beta! We're testing daily technical quizzes, anonymous public rankings and educational rewards. Register at [YOUR CANONICAL HTTPS URL]/beta using the code shared privately by the founder. Pick a username that does not reveal your identity, verify your email, and join the scheduled IST quiz. Coins are learning rewards, not money. Please do not share the invitation outside this group or post quiz answers until results are released. Read our approved privacy notice [LINK] before joining. For feedback, deletion requests, accessibility needs or scoring disputes, message [SUPPORT CONTACT] privately.

## First seven days
Day 0: verify accounts, explain one attempt, submit/expiry, results, coins and resources. Days 1–3: run daily quiz, monitor readiness, worker backlog and student issues. Days 4–7: review participation, publish original rewards, collect opt-in feedback and investigate disputes. At end of week, compare four-of-seven habit (target ≥60% of invited cohort after also reporting verified cohort), participation, redemptions and streaks. Do not interpret D7/D30 before cohort maturity; compare denominator and missing quiz days. Manually record WhatsApp-to-verified activation; do not attribute all signups automatically. Review pricing and reward caps after two weeks. Keep discussion and announcements in WhatsApp; platform community feed is future work.

## Policy draft for approval (not a final legal notice)
- Data categories: email, password hash, public pseudonym, quiz attempts/results, coin ledger/redemptions, admin moderation and operational logs. Use for authentication, learning progress, rankings, fraud prevention and service reliability. Public only pseudonyms/ranks/results; admins can connect data to identity.
- Define operator name/contact, processing purposes, providers/locations, retention periods, rights and applicable requirements before inviting users. Suggested operational policy: minimize log retention (e.g. 30 days, subject to provider controls), periodically review inactive accounts, retain only necessary audit data, document backups and delayed erasure. Do not promise deletion behavior that is not implemented.
- Requests: verify identity privately, record request and deadline, assess relevant retention and legal obligations, redact/anonymize or remove eligible data with audited operator workflow; preserve ledger consistency; remove data from backups according to approved expiration and avoid reintroducing erased data on restore. This workflow needs founder implementation and legal review; no automatic deletion endpoint is shipped.
- Disputes: record attempt/transaction reference and evidence, allow student response, do not assume fast submission proves cheating. Use audited moderation and compensating coin corrections; do not silently edit history. Explain outcome privately and offer review by a second operator where possible.
