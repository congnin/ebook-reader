// Phase 6.6: authenticated ingress and optional realtime event hub.
import { handleWebhook } from "./webhook.mjs";
import { handleRealtime, validSecret } from "./realtime-auth.mjs";
import { pdfIngress } from "./pdf-storage.mjs";
const SERVICE = "reading-space-api";
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const headers = {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    };
    const respond = (body, status = 200, extra = {}) =>
      new Response(request.method === "HEAD" ? null : JSON.stringify(body), {
        status, headers: { ...headers, ...extra },
      });
    if (path.startsWith("/pdf/")) return pdfIngress(request,env);
    if (path === "/session" || path === "/ws") return handleRealtime(request, env, respond);
    if (path === "/webhook/github") return handleWebhook(request, env, respond);
    if (path !== "/" && path !== "/health") return respond({ error: "not_found" }, 404);
    if (request.method !== "GET" && request.method !== "HEAD")
      return respond({ error: "method_not_allowed" }, 405, { Allow: "GET, HEAD" });
    return respond({ service: SERVICE, status: "ok", phase: "6.6", realtime: !!(env?.READING_EVENT_HUB && validSecret(env?.READER_EVENT_SECRET) && env.READER_EVENT_SECRET !== env.GITHUB_WEBHOOK_SECRET) });
  },
};
