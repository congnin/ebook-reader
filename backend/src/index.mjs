// Phase 6.2: health and authenticated webhook ingress.
import { handleWebhook } from "./webhook.mjs";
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
    if (path === "/webhook/github") return handleWebhook(request, env, respond);
    if (path !== "/" && path !== "/health") return respond({ error: "not_found" }, 404);
    if (request.method !== "GET" && request.method !== "HEAD")
      return respond({ error: "method_not_allowed" }, 405, { Allow: "GET, HEAD" });
    return respond({ service: SERVICE, status: "ok", phase: "6.2", realtime: false });
  },
};
