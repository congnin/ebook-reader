// Bounded durable replay window. Store only digests, never repository payloads.
export const MAX_DIGESTS = 512;
export const MAX_CLIENTS = 8;
export const validDigest = s => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
export class DigestWindow {
  constructor(storage) {
    this.storage = storage;
    storage.sql.exec("CREATE TABLE IF NOT EXISTS deliveries (id INTEGER PRIMARY KEY, digest TEXT NOT NULL UNIQUE)");
  }
  accept(digest) {
    if (!validDigest(digest)) throw new Error("invalid digest");
    return this.storage.transactionSync(() => {
      const sql = this.storage.sql;
      const inserted = sql.exec("INSERT OR IGNORE INTO deliveries(digest) VALUES (?) RETURNING id", digest).toArray();
      if (!inserted.length) return false;
      sql.exec("DELETE FROM deliveries WHERE id IN (SELECT id FROM deliveries ORDER BY id DESC LIMIT -1 OFFSET ?)", MAX_DIGESTS);
      return true;
    });
  }
}
export function closeQuietly(ws, code, reason) {
  try { ws.close(code, reason); } catch {}
}
export function activeSockets(sockets, now = Date.now()) {
  const active = [];
  for (const ws of sockets) {
    let expires;
    try { expires = ws.deserializeAttachment()?.expires; } catch {}
    if (!Number.isFinite(expires) || expires <= now) closeQuietly(ws, 1008, "session expired");
    else active.push(ws);
  }
  return active;
}
export function broadcast(sockets, now = Date.now()) {
  let sent = 0;
  for (const ws of activeSockets(sockets, now)) {
    try { ws.send('{"type":"invalidate","v":1}'); sent++; }
    catch { closeQuietly(ws, 1011, "send failed"); }
  }
  return sent;
}
