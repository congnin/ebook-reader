// Phase 6.1: standalone, stateless health endpoint.
// No user data, GitHub credentials, AI calls or persistence.
const SERVICE = "reading-space-api";
export default {
  async fetch(request) {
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
    if (path !== "/" && path !== "/health") return respond({ error: "not_found" }, 404);
    if (request.method !== "GET" && request.method !== "HEAD")
      return respond({ error: "method_not_allowed" }, 405, { Allow: "GET, HEAD" });
    return respond({ service: SERVICE, status: "ok", phase: "6.1", realtime: false });
  },
};
