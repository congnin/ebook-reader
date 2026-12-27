import { DurableObject } from "cloudflare:workers";
import worker from "./index.mjs";
import { PROTOCOL, LEASE_MS, readerEpoch } from "./realtime-auth.mjs";
import { DigestWindow, MAX_CLIENTS, activeSockets, broadcast, closeQuietly } from "./event-hub-core.mjs";
import {PdfStorage} from "./pdf-storage.mjs";
export default worker;
export class ReadingEventHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.bindings = env;
    this.window = new DigestWindow(ctx.storage);
    this.pdfs = new PdfStorage(ctx.storage,env.READER_PDFS);
  }
  async #epoch() {
    const secret = this.bindings.READER_EVENT_SECRET;
    return secret === this.bindings.GITHUB_WEBHOOK_SECRET ? null : readerEpoch(secret);
  }
  async publish(digest, scopes) {
    if (!this.window.accept(digest)) return "duplicate";
    // Invalidation is a hint, not guaranteed delivery; reconnect must pull state.
    broadcast(this.ctx.getWebSockets(), Date.now(), scopes, await this.#epoch());
    return "accepted";
  }
  async fetch(request) {
    if(new URL(request.url).pathname.startsWith("/pdf/"))return this.pdfs.handle(request);
    if (new URL(request.url).pathname !== "/connect" ||
        request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response(null, { status: 404 });
    const epoch = await this.#epoch();
    if (!epoch || request.headers.get("X-Reader-Epoch") !== epoch)
      return new Response(null, { status: 401 });
    const now = Date.now();
    if (activeSockets(this.ctx.getWebSockets(), now, epoch).length >= MAX_CLIENTS)
      return new Response("capacity", { status: 429 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ expires: now + LEASE_MS, epoch });
    try { server.send('{"type":"ready","v":1}'); }
    catch { closeQuietly(server, 1011, "send failed"); }
    return new Response(null, { status: 101, webSocket: client,
      headers: { "Sec-WebSocket-Protocol": PROTOCOL } });
  }
  async webSocketMessage(ws, message) {
    if (!activeSockets([ws], Date.now(), await this.#epoch()).length) return;
    // Only ping is accepted. Clients cannot publish events or send data.
    if (message === "ping") {
      try { ws.send("pong"); } catch { closeQuietly(ws, 1011, "send failed"); }
    } else closeQuietly(ws, 1008, "unsupported message");
  }
  async webSocketClose(ws, code) { closeQuietly(ws, code, ""); }
  async webSocketError(ws) { closeQuietly(ws, 1011, "socket error"); }
}
