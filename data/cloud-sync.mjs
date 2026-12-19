// Phase 5.2: compatible snapshot transport, record-level change planning and CAS retry.
import { emptyCloud, equalCloud, validateCloud } from './core.mjs?v=1';
import { planCloudDelta, applyCloudDelta } from './cloud-delta.mjs?v=1';

const copy = value => JSON.parse(JSON.stringify(value));

// In-memory conditional read cache only. Never persists token or cloud data.
export function createCloudReader(request, decode) {
  let cached = null;
  return {
    clear() { cached = null; },
    async read() {
      try {
        const reply = await request(cached?.etag || null);
        if (reply.notModified) {
          if (!cached) throw Error('Cloud returned 304 without a cached snapshot');
          return { sha: cached.sha, state: copy(cached.state) };
        }
        if (!reply.file) { cached = null; return { sha: null, state: emptyCloud() }; }
        const sha = reply.file.sha;
        if (typeof sha !== 'string' || !sha) throw Error('Cloud snapshot SHA missing');
        const state = validateCloud(decode(reply.file));
        cached = reply.etag ? { etag: reply.etag, sha, state: copy(state) } : null;
        return { sha, state };
      } catch (e) { cached = null; throw e; }
    }
  };
}

export async function syncCloudSnapshot({ read, write, capture, merge, assertCurrent, maxAttempts = 3 }) {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const remote = await read();
    const local = await capture();
    const merged = validateCloud(merge(local, remote.state));
    const delta = planCloudDelta(remote.state, merged);
    const snapshot = applyCloudDelta(remote.state, delta);
    if (!equalCloud(snapshot, merged)) throw Error('Cloud delta would discard records or conflict backups');
    if (equalCloud(snapshot, remote.state)) return { merged: snapshot, wrote: false, changedRecords: 0 };
    try {
      await assertCurrent();
      await write(snapshot, remote.sha);
      return { merged: snapshot, wrote: true, changedRecords: Object.keys(delta.upserts).length };
    } catch (e) {
      if (![409, 422].includes(e.status) || attempt + 1 >= maxAttempts) throw e;
    }
  }
  throw Error('Cloud changed repeatedly; local data retained');
}
