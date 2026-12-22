// A notification is only a hint. Scan known sent issue numbers in bounded batches;
// no issue creation, file paths, IDs, meanings or credentials arrive from the socket.
export const TRANSLATION_BATCH = 5;
export const translationPollInterval = ready => ready ? 300000 : 45000;
export class TranslationSweep {
  remaining = [];
  requested = false;
  mark() { this.requested = true; }
  clear() { this.remaining = []; this.requested = false; }
  get urgent() { return this.requested || this.remaining.length > 0; }
  batch(issues) {
    const valid = [...new Set(issues.filter(n => Number.isSafeInteger(n) && n > 0))];
    const live = new Set(valid);
    this.remaining = this.remaining.filter(n => live.has(n));
    // Finish the current pass first; repeated hints cannot starve later issues.
    if (!this.remaining.length) {
      this.remaining = valid;
      this.requested = false;
    }
    return this.remaining.slice(0, TRANSLATION_BATCH);
  }
  complete(numbers) {
    const checked = new Set(numbers);
    this.remaining = this.remaining.filter(n => !checked.has(n));
  }
}
export function translationFailure(error, failures, now) {
  const auth = error?.status === 401 || (error?.status === 403 && !error.rateLimited);
  const rate = error?.status === 429 || (error?.status === 403 && error.rateLimited);
  const retry = Number.isFinite(error?.retryAfterMs) && error.retryAfterMs > 0 ? error.retryAfterMs : 0;
  return { blocked: auth, rate, retryAt: now + Math.max(retry, rate ? 60000 : 0,
    Math.min(900000, 30000 * 2 ** Math.min(failures, 5))) };
}
