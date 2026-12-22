# Realtime sync — optional transport (Phase 6.4)

Cloudflare only sends a generic invalidation hint. GitHub and IndexedDB remain authoritative. Existing merge, conflict handling, local commit, retry and manual sync are unchanged.

## Enable on a device
1. Cloudflare production Worker: configure READER_EVENT_SECRET (separate from webhook/deploy token).
2. Reader: connect GitHub and enable Auto sync. Library → Sync Center → Realtime sync (optional).
3. Enter the reader event secret privately, Enable / retry. Wait for Realtime connected.
4. The secret lives in memory and sessionStorage for the current tab session. It is not exported or sent to GitHub, is not in source, and is not a GitHub PAT. Reload normally retains the session; closing it may require re-entry. Turn off realtime clears the credential for the tab. Browser session restore may retain sessionStorage.

## Behavior
- Foreground-only, requires auto sync and GitHub token. Fixed HTTPS session and WSS endpoint; bearer secret used only for /session, short-lived ticket only in WebSocket subprotocol.
- Ready/reconnect and invalidate trigger existing sync scheduler; events are coalesced; an event during a running sync remains pending. No new direct metadata writes from event transport.
- Existing local edits are still debounced and uploaded as before. A self-generated notification may cause one extra no-op cloud check.
- Fallback polling threshold 90s; connected safety check 5 minutes. A 15s local timer evaluates the threshold (does not itself request GitHub unless due). Existing resume/manual sync and retry policy remain. Actual intervals depend on browser timers and safe-to-sync checks.
- 45s heartbeat, 15s timeout; exponential reconnect up to 5 minutes with jitter. Authorization failure stops reconnect until explicit retry or new active lifecycle. Offline/hidden/disabled/logout closes the socket. No scheduled AI execution.
- AI Inbox existing GitHub result polling is unchanged in this phase; dedicated result notifications are Phase 6.6.
- Feature is opt-in and unconfigured devices keep polling. No extra paid service or AI calls. Backend failure does not block reading or manual sync.
- Browser secret is not a secure vault: same-origin script/XSS can access it, so use a separate low-privilege secret; rotate in Cloudflare if exposed. Never paste it into chat or screenshots.

## Verification
Node fake-transport tests in realtime-provider.test.mjs; actual browser/device, production socket and end-to-end latency need separate verification. To test Android/Mac: enable on both, edit a synthetic note, confirm the other receives it; test disable, wrong secret, offline/reconnect and concurrent edits; don't clear browser data. Existing polling is always available.
