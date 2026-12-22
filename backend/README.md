# Reading Space backend

Phase 6.2 — authenticated GitHub webhook ingress plus GET/HEAD / and /health.
No WebSocket, broadcasting, persistence or AI requests yet. The existing frontend and GitHub sync are unchanged.

## Deployment

- Worker name: reading-space-api
- Target: https://reading-space-api.congnc2406.workers.dev/
- Repository Actions secrets: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID.
- Workflow: Deploy Reading Space backend. Runs on main when backend source or its
  workflow changes, and supports manual runs. No scheduled job.
- Keep credentials in Actions secrets, never in the repository or frontend.
- Tests: node --test backend/test/*.test.mjs
- The deploy job verifies the public health endpoint after publishing.

The Worker uses no paid bindings. Keep the Cloudflare account on Workers Free.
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
   or ignored for known unrelated changes. No side effects in Phase 6.2; repeats
   are harmless, not persistently deduplicated yet.
5. Missing secret returns 503, missing/invalid signature 401; bodies are bounded
   to 256 KiB. Large deliveries may be rejected (413); existing polling catches up.
   GitHub does not guarantee automatic redelivery, so realtime must retain polling.

Next: durable replay/delivery deduplication and authenticated fan-out in Phase 6.3.
No event endpoint is exposed to browser subscribers yet.
