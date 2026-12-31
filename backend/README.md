# Reading Space backend

Current scope (2026-12-31): authenticated hibernatable WebSocket invalidations for metadata, translations, articles and learning catalog. No AI requests or note payloads through realtime. Optional private R2 PDF storage is a separate opt-in feature; see [PDF cloud](../data/PDF_CLOUD.md). Frontend refactor 2A–2G does not change this backend.

## Deployment

- Worker name: reading-space-api
- Target: https://reading-space-api.congnc2406.workers.dev/
- Repository Actions secrets: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID.
- Workflow: Deploy Reading Space backend. Runs on main when backend source or its
  workflow changes, and supports manual runs. No scheduled job.
- Keep credentials in Actions secrets, never in the repository or frontend.
- Tests: node --test backend/test/*.test.mjs
- The deploy job verifies the public health endpoint after publishing.

Realtime is designed for Workers Free; optional R2 has separate limits and billing considerations. Do not assume provider costs are guaranteed.
The backend is optional: GitHub and IndexedDB remain the data sources.
If deployment or the Worker fails, the reader continues with existing polling.
Future realtime providers must remain replaceable, with polling fallback.

## Connect the private repository webhook

1. Generate a new random secret of at least 32 characters using a password manager.
   Do not reuse the deployment API token, or place the secret in code, chat or logs.
2. Cloudflare Worker > Settings > Variables and Secrets > Add: type Secret,
   name GITHUB_WEBHOOK_SECRET, value the generated secret. Deploy.
3. In the private congnin/second-brain repository, Settings > Webhooks > Add webhook:
   Payload URL https://reading-space-api.congnc2406.workers.dev/webhook/github;
   Content type application/json; Secret the same value; SSL verification enabled;
   Just the push event; Active. Save. Check Recent Deliveries for a signed ping
   returning 200 {"status":"pong"}. Do not paste delivery payloads into public logs.
4. Subsequent signed push on main returns accepted for relevant or uncertain changes,
   or ignored for known unrelated changes. Relevant signed pushes publish coarse invalidation hints; identical signed bodies are deduplicated within the latest 512 distinct deliveries.
5. Missing secret returns 503, missing/invalid signature 401; bodies are bounded
   to 256 KiB. Large deliveries may be rejected (413); existing polling catches up.
   GitHub does not guarantee automatic redelivery, so realtime must retain polling.

## Enable reader connections (optional, before Phase 6.4)
In Worker Settings > Variables and Secrets, add a **new** Production Secret
READER_EVENT_SECRET (32–128 random letters, digits, underscores or hyphens).
It must differ from GITHUB_WEBHOOK_SECRET and the deployment API token.
Do not put it in GitHub, URLs, or frontend source. This is a reader-only shared
credential; later enter it privately in the reader settings on each device.
Without it, /session and /ws fail closed. Health realtime:true means configured,
not a proof of connectivity.

POST /session from https://congnin.github.io with Authorization: Bearer <reader secret>
returns a signed 60-second ticket. Open /ws using subprotocols
reading-space.v1 and ticket.<ticket>. The Worker verifies Origin and ticket and
forwards no credential to the Durable Object. Max 8 active sessions, 6-hour
lease checked on connect, message or broadcast; short tickets can be reused
until expiry. Rotation blocks new authentication with the old secret. Old-generation and legacy sockets are revoked at the next operation under the current deployed configuration (event, heartbeat, or connection check).
Only ready/invalidate messages and ping/pong are supported. Client cannot publish.
An invalidate may include a fixed allowlisted scopes array (metadata, translations,
articles, learning); complete pushes with only unrelated paths are ignored. Uncertain,
forced or truncated pushes send a generic hint. No paths, issue IDs, commit
details or secret material are in messages. Older readers accept generic
invalidations as before; newer readers accept older generic server events.
Use a catch-up pull on ready/reconnect and keep polling fallback. No reading payload is
sent over WebSocket. Dedup is bounded, not permanent anti-replay; older replays
may cause an extra pull, never a write or AI call. Events are best effort.
The Cloudflare runtime can hibernate the object while sockets stay connected.
No recurring tasks, alarms, or AI API calls.

CI includes pure Node/SQLite tests and a local Workers runtime integration with
two synthetic WebSocket clients. Actual Cloudflare network and Android/Mac
browser tests remain separate. Existing polling and manual sync remain authoritative; no new variables or migrations are required.
