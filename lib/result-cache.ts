/** A small store of recent results, keyed by photo fingerprint. Oldest entries are dropped first. */
export interface ResultCache<Value> {
  /** Look up a result and mark it as recently used. */
  get: (key: string | null) => Value | undefined;
  /** Remember a result. */
  set: (key: string | null, value: Value) => void;
}

/**
 * Create an in-memory cache that keeps at most `limit` entries, dropping the
 * least recently used one when full.
 *
 * @param limit - Largest number of entries kept.
 * @returns The cache.
 */
export function createResultCache<Value>(limit: number): ResultCache<Value> {
  const entries = new Map<string, Value>();

  /**
   * Look up a result and mark it as recently used.
   *
   * @param key - Fingerprint of the photo.
   * @returns The remembered result, if any.
   */
  function get(key: string | null): Value | undefined {
    try {
      if (!key || !entries.has(key)) {
        return undefined;
      }
      const value = entries.get(key) as Value;
      entries.delete(key);
      entries.set(key, value);
      return value;
    } catch {
      return undefined;
    }
  }

  /**
   * Remember a result, dropping the oldest entry when the cache is full.
   *
   * @param key - Fingerprint of the photo.
   * @param value - Result to remember.
   */
  function set(key: string | null, value: Value): void {
    try {
      if (!key) {
        return;
      }
      entries.delete(key);
      entries.set(key, value);
      while (entries.size > Math.max(1, limit)) {
        const oldest = entries.keys().next()?.value;
        if (oldest === undefined) {
          return;
        }
        entries.delete(oldest);
      }
    } catch {
      // Remembering results is an optimisation; the check result is still shown.
    }
  }

  return { get, set };
}
