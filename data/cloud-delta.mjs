// Phase 5: pure incremental cloud planning. No network requests or mutations.
// A manifest stores per-record revision identifiers; it is not an authority for deletions.
import { validateCloud, equalCloud } from './core.mjs?v=1';

const clone = value => JSON.parse(JSON.stringify(value));
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
export function cloudManifest(state) {
  validateCloud(state);
  return { version: 1, revisions: Object.fromEntries(
    Object.entries(state.records).map(([key, record]) => [key, record.rev])
  ) };
}
export function validateManifest(manifest) {
  if (!manifest || manifest.version !== 1 || !manifest.revisions ||
      typeof manifest.revisions !== 'object' || Array.isArray(manifest.revisions)) {
    throw Error('Invalid cloud manifest');
  }
  for (const [key, rev] of Object.entries(manifest.revisions)) {
    if (typeof key !== 'string' || !key || typeof rev !== 'string' || !rev) {
      throw Error('Invalid manifest revision');
    }
  }
  return manifest;
}
// Compare complete revision + value, not revision alone: revisions can be equal
// while ancestors differ after a conflict resolution.
export function planCloudDelta(base, next) {
  validateCloud(base); validateCloud(next);
  const upserts = {};
  for (const [key, record] of Object.entries(next.records)) {
    if (!own(base.records, key) || !equalCloud(base.records[key], record)) {
      upserts[key] = clone(record);
    }
  }
  // Missing records are NOT deletions. Only explicit tombstones (value:null)
  // may propagate deletion, preventing partial downloads from erasing data.
  return { version: 1, upserts, conflicts: clone(next.conflicts),
    changed: Object.keys(upserts).length || !equalCloud(base.conflicts, next.conflicts) };
}
export function applyCloudDelta(base, delta) {
  validateCloud(base);
  if (!delta || delta.version !== 1 || !delta.upserts ||
      typeof delta.upserts !== 'object' || Array.isArray(delta.upserts) ||
      !delta.conflicts || typeof delta.conflicts !== 'object' ||
      Array.isArray(delta.conflicts)) throw Error('Invalid cloud delta');
  const result = { version: 1, records: { ...base.records, ...clone(delta.upserts) },
    conflicts: { ...base.conflicts, ...clone(delta.conflicts) } };
  return validateCloud(result);
}
// A stale base must not be silently overwritten. Caller must fetch/merge/retry.
export function assertRemoteRevision(expected, actual) {
  if (expected !== actual) throw Error('Remote changed; fetch, merge and retry');
}
