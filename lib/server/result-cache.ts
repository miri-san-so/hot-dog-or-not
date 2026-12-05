/**
 * A small least recently used cache with a time to live, held in memory.
 * Like the rate limiter, it lives per serverless instance, so it saves repeat model calls on a
 * warm instance but is not shared between instances.
 */

/** One stored value and when it stops being valid. */
interface CacheEntry<Value> {
  value: Value;
  expiresAt: number;
}

/** Settings for a cache. */
export interface TtlLruCacheOptions {
  /** Most entries kept. The least recently used are dropped first. */
  maxEntries: number;
  /** How long an entry stays valid, in milliseconds. */
  ttlMs: number;
}

/**
 * Least recently used cache with a time to live. Map insertion order doubles as recency order:
 * a read moves the entry to the end, and eviction takes from the front.
 */
export class TtlLruCache<Value> {
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private readonly entries = new Map<string, CacheEntry<Value>>();

  /**
   * Create a cache.
   *
   * @param options - Entry cap and time to live.
   */
  constructor(options: TtlLruCacheOptions) {
    try {
      this.maxEntries = Math.max(1, Math.floor(options?.maxEntries));
      this.ttlMs = Math.max(0, Math.floor(options?.ttlMs));
    } catch {
      this.maxEntries = 1;
      this.ttlMs = 0;
    }
  }

  /**
   * Read a value that has not expired, and mark it as recently used.
   *
   * @param key - Cache key.
   * @param now - Current time in milliseconds.
   * @returns The value, or undefined when it is missing or expired.
   */
  get(key: string, now: number): Value | undefined {
    try {
      const entry = this.entries.get(key);
      if (!entry) {
        return undefined;
      }
      this.entries.delete(key);
      if (entry.expiresAt <= now) {
        return undefined;
      }
      this.entries.set(key, entry);
      return entry.value;
    } catch {
      return undefined;
    }
  }

  /**
   * Store a value, dropping expired entries and then the least recently used ones to stay under the cap.
   *
   * @param key - Cache key.
   * @param value - Value to store.
   * @param now - Current time in milliseconds.
   */
  set(key: string, value: Value, now: number): void {
    try {
      this.entries.delete(key);
      this.evict(now);
      this.entries.set(key, { value, expiresAt: now + this.ttlMs });
    } catch {
      this.entries.clear();
    }
  }

  /** Number of entries held, including any expired ones not yet swept. */
  get size(): number {
    try {
      return this.entries.size;
    } catch {
      return 0;
    }
  }

  /**
   * Drop expired entries, then the least recently used ones until there is room for one more.
   *
   * @param now - Current time in milliseconds.
   */
  private evict(now: number): void {
    try {
      for (const [key, entry] of this.entries) {
        if (entry.expiresAt <= now) {
          this.entries.delete(key);
        }
      }
      while (this.entries.size >= this.maxEntries) {
        const oldestKey = this.entries.keys().next().value;
        if (oldestKey === undefined) {
          break;
        }
        this.entries.delete(oldestKey);
      }
    } catch {
      this.entries.clear();
    }
  }
}
