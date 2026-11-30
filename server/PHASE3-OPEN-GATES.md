# Phase 3 backend rollout gates

## Required deployment configuration

- Set `SESSION_SECRET` to a high-entropy value of at least 32 bytes. The server refuses to start without it and never logs it.
- Set `APP_ORIGIN` to the exact browser origin when the UI and API are not directly same-origin at Express. For a trusted reverse proxy, set `TRUST_PROXY_HOPS` only to its known hop count; do not trust arbitrary forwarded headers.
- The backend defaults to port `5000` and honors a valid `PORT` override, including the existing `dev:test` value.
- Keep the API and UI on one HTTPS origin in deployment. Mongo-backed sessions use the already-connected Mongoose client, a host-only `HttpOnly`, `SameSite=Lax` cookie, a 30-minute rolling idle lifetime, and an eight-hour absolute lifetime.
- The Mongo-backed fixed-window limiter uses HMAC-derived IP/email keys and fails closed with `503` if its database operations fail. Optional `AUTH_LOGIN_*`, `AUTH_REGISTER_*`, and `AUTH_EMAIL_CHECK_*` window/limit settings are bounded; invalid values fall back to conservative defaults. Tune and monitor these limits for the deployed traffic profile.
- `NODE_ENV=production` skips fixture seeding before any sample lookup or write. Local and test modes retain idempotent fixture seeding.
- Destroyed session IDs are retained as revocation tombstones for the eight-hour absolute session lifetime, then cleaned by the session collection's TTL index. Old sessions still fail the `issuedAt` age check after tombstone cleanup, so a stale save cannot restore authenticated access.
- Schedule validation accepts at most 100 exceptions, matching the existing availability UI limit.

## Remaining release gates

- **Manual flow verification:** The client now hydrates identity from `GET /api/session`, sends the returned CSRF token as `X-CSRF-Token` on authenticated POSTs, includes `confirmPassword` during registration, and no longer restores identity from browser storage. Verify login, registration, logout, session expiry, and student/faculty ownership against a configured local MongoDB before release.
- **Credential migration:** Do not run `credentials:migrate` until an approved backup, duplicate canonical-email review, over-72-byte account reset plan, dry-run review, and forward-recovery procedure are complete. `--dry-run` reads data; `--apply` marks exact fixture IDs/emails as sample accounts before processing legacy credentials, processes at most the requested bounded batch, records restart progress, hashes each eligible credential, and never prints credential values. Neither mode was run for this change.
- **Deployment tuple and grading policy:** Confirm the supported Node/Mongoose/MongoDB/session-store combination, hosting provider, and instructor policy before deployment. Seed accounts are tagged and cannot authenticate when `NODE_ENV=production`; public faculty self-registration remains enabled.
- **Hash cost measurement:** Cost 10 is the selected minimum; benchmark it on the target runtime before release.

This note documents remaining backend/security gates; it does not authorize deployment, migration, or a README change.
