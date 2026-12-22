# Reading Space backend

Phase 6.1 — deployment foundation. The Worker exposes GET/HEAD / and /health
only. It does not handle reading data, AI requests, GitHub webhooks or WebSocket
connections yet. The existing frontend and GitHub sync are unchanged.

## Deployment

- Worker name: reading-space-api
- Target: https://reading-space-api.congnc2406.workers.dev/
- Repository Actions secrets: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID.
- Workflow: Deploy Reading Space backend. Runs on main when backend source or its
  workflow changes, and supports manual runs. No scheduled job.
- Keep credentials in Actions secrets, never in the repository or frontend.
- Tests: node --test backend/test/health.test.mjs
- The deploy job verifies the public health endpoint after publishing.

The Worker uses no paid bindings. Keep the Cloudflare account on Workers Free.
The backend is optional: GitHub and IndexedDB remain the data sources.
If deployment or the Worker fails, the reader continues with existing polling.
Future realtime providers must remain replaceable, with polling fallback.
