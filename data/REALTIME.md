# Realtime sync — optional transport (Phase 6.6)

Cloudflare only sends an invalidation hint with optional coarse categories. GitHub and IndexedDB remain authoritative. Existing merge, conflict handling, local commit, retry and manual sync are unchanged.

## Enable on a device
1. Cloudflare production Worker: configure READER_EVENT_SECRET (separate from webhook/deploy token).
2. Reader: connect GitHub and enable Auto sync. Library → Sync Center → Realtime sync (optional).
3. Enter the reader event secret privately, choose Remember on this device for a trusted personal browser (checked by default for new users), Enable / retry. Wait for Realtime connected. Existing session-only credentials remain session-only until explicitly saved with Remember.
4. Remember stores only the reader credential in localStorage; reopening in the same browser profile restores it automatically. Uncheck Remember and press Enable / retry to switch to session-only without re-entering the secret. A new secret replaces the old one. Turn off realtime clears local and current tab session credentials; remembered-mode tabs react to changes. Separate session-only tabs may need to be disabled individually. The secret is never exported, sent to GitHub or placed in source. If storage fails, the UI warns; do not assume deletion succeeded. Browser session restore may retain sessionStorage.

## Behavior
- Foreground-only, requires auto sync and GitHub token. Fixed HTTPS session and WSS endpoint; bearer secret used only for /session, short-lived ticket only in WebSocket subprotocol.
- Ready/reconnect and invalidate trigger existing sync scheduler; events are coalesced; an event during a running sync remains pending. No new direct metadata writes from event transport.
- Existing local edits are still debounced and uploaded as before. A self-generated notification may cause one extra no-op cloud check.
- Fallback polling threshold 90s; connected safety check 5 minutes. A 15s local timer evaluates the threshold (does not itself request GitHub unless due). Existing resume/manual sync and retry policy remain. Actual intervals depend on browser timers and safe-to-sync checks.
- 45s heartbeat, 15s timeout; exponential reconnect up to 5 minutes with jitter. Authorization failure stops reconnect in the current page until explicit retry or credential replacement, including hide/show cycles. A full reload may attempt again. Offline/hidden/disabled/logout closes the socket. No scheduled AI execution.
- Translation results: only the translation category triggers an immediate coalesced check of locally known sent issue numbers (5 per batch, further batches follow). Generic/older events and reconnect catch up all categories. No issue IDs, filenames, private contents or worker prompts are carried by the socket. When no sent items remain, there is no result polling. When connected, the translation safety check is 5 minutes after a sweep; disconnected fallback is 45 seconds. Send, manual check and foreground resume still trigger checks. A hint during a sweep is retained for a follow-up; selection, dialogs, storage transitions and other unsafe operations defer updates. Authentication failures pause retries until credential change/manual retry; rate limits honor Retry-After. No issue creation or processing happens from events.
- Article category marks the catalog for refresh (safe foreground library/catalog, minimum 15 seconds between checks); metadata category uses the existing cloud scheduler. Learning scope invalidates the catalog only; legacy or uncertain messages trigger catch-up. Review tracker rules are unchanged.
- The backend binds socket leases to the reader credential generation. After a new secret is deployed, old/legacy sockets are closed on their next event, heartbeat or connection-capacity check by the current runtime. A network/config propagation window remains; tickets are short-lived but reusable until expiry.
- Feature is opt-in and unconfigured devices keep polling. No extra paid service or AI calls. Backend failure does not block reading or manual sync.
- Browser secret is not a secure vault: same-origin script/XSS can access it, and remembered storage is not encrypted, so use a separate low-privilege secret; rotate in Cloudflare if exposed. Never paste it into chat or screenshots.

## Verification
Node fake-transport tests in realtime-provider.test.mjs, translation-sync.test.mjs and realtime-integration.test.mjs test actual reader-app orchestration with a deterministic clock; backend local Workers runtime tests signed pushes and two sockets. Physical devices, a live production authenticated socket and end-to-end latency need separate verification. To test Android/Mac: enable on both, edit a synthetic note, confirm the other receives it; test disable, wrong secret, offline/reconnect and concurrent edits; don't clear browser data. Existing polling is always available.

## Current frontend (2026-12-31)
Phase 2A–2G leaves the realtime transport, retry policy, record merge and repository intact. `data/app-state.mjs` publishes committed metadata; controller views share those references. The full regression workflow includes simulated two-device Chromium acceptance; physical-device/production latency remain separate. See [boundaries](../ui/README.md).
