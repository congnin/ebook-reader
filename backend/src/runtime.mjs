import { DurableObject } from "cloudflare:workers";
import worker from "./index.mjs";
import { PROTOCOL, LEASE_MS } from "./realtime-auth.mjs";
import { DigestWindow, MAX_CLIENTS, activeSockets, broadcast, closeQuietly } from "./event-hub-core.mjs";
export default worker;
export class ReadingEventHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.window = new DigestWindow(ctx.storage);
  }
  async publish(digest) {
    if (!this.window.accept(digest)) return "duplicate";
    // Invalidation is a hint, not guaranteed delivery; reconnect must pull state.
    broadcast(this.ctx.getWebSockets());
    return "accepted";
  }
  async fetch(request) {
    if (new URL(request.url).pathname !== "/connect" ||
        request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response(null, { status: 404 });
    const now = Date.now();
    if (activeSockets(this.ctx.getWebSockets(), now).length >= MAX_CLIENTS)
      return new Response("capacity", { status: 429 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ expires: now + LEASE_MS });
    try { server.send('{"type":"ready","v":1}'); }
    catch { closeQuietly(server, 1011, "send failed"); }
    return new Response(null, { status: 101, webSocket: client,
      headers: { "Sec-WebSocket-Protocol": PROTOCOL } });
  }
  async webSocketMessage(ws, message) {
    if (!activeSockets([ws]).length) return;
    // Only ping is accepted. Clients cannot publish events or send data.
    if (message === "ping") {
      try { ws.send("pong"); } catch { closeQuietly(ws, 1011, "send failed"); }
    } else closeQuietly(ws, 1008, "unsupported message");
  }
  async webSocketClose(ws, code) { closeQuietly(ws, code, ""); }
  async webSocketError(ws) { closeQuietly(ws, 1011, "socket error"); }
}
