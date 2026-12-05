/**
 * Sliding window rate limiting held in memory.
 *
 * Honest limits: on Vercel every serverless instance has its own memory, instances start and
 * stop freely, and a burst can be spread across several of them. These counters therefore damp
 * abuse from one client on one warm instance; they are not a hard guarantee.
 * Upgrade path: a shared store (Upstash Redis or Vercel KV) or Vercel Firewall rate limiting rules.
 * When Supabase is configured, shared-rate-limit.ts adds a database counter behind these.
 */

import {
  CLIENT_KEY_MAX_LENGTH,
  FORWARDED_FOR_HEADER,
  RATE_LIMIT_SCOPE,
  REAL_IP_HEADER,
  SERVER_RATE_LIMIT_MAX_CLIENTS,
  SERVER_RATE_LIMIT_UPSTREAM,
  SERVER_RATE_LIMIT_WINDOW_MS,
  SHARED_CLIENT_KEY,
} from "@/lib/constants";

/** Result of asking the limiter for room. */
export interface RateDecision {
  allowed: boolean;
  /** Whole seconds until a slot frees up. Zero when allowed. */
  retryAfterSeconds: number;
}

/** Settings for a limiter. */
export interface RateLimiterOptions {
  /** Requests allowed per key in each window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /** Most keys kept. The least recently seen are dropped first. */
  maxKeys: number;
}

/** Hits recorded for one key. */
interface KeyHits {
  /** Times of allowed requests inside the window, oldest first. Never longer than the limit. */
  timestamps: number[];
  /** Last time this key asked, allowed or not. */
  lastSeen: number;
}

/**
 * A sliding window log limiter. Memory is bounded: at most `maxKeys` keys, each with at most
 * `limit` timestamps. Keys are kept in least recently seen order, so expired keys are swept
 * from the front and, under pressure, the oldest live keys are dropped. Dropping a live key
 * forgets its count, which is the accepted cost of a hard memory cap.
 */
export class SlidingWindowRateLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;
  private readonly hits = new Map<string, KeyHits>();

  /**
   * Create a limiter.
   *
   * @param options - Limit, window and key cap.
   */
  constructor(options: RateLimiterOptions) {
    try {
      this.limit = Math.max(1, Math.floor(options?.limit));
      this.windowMs = Math.max(1, Math.floor(options?.windowMs));
      this.maxKeys = Math.max(1, Math.floor(options?.maxKeys));
    } catch {
      this.limit = 1;
      this.windowMs = 1;
      this.maxKeys = 1;
    }
  }

  /**
   * Ask for one request's worth of room. Records the request when it is allowed.
   *
   * @param key - Who is asking, for example a client address.
   * @param now - Current time in milliseconds.
   * @returns Whether the request may go ahead, and how long to wait if not.
   */
  take(key: string, now: number): RateDecision {
    try {
      const entry = this.touch(key, now);
      const windowStart = now - this.windowMs;
      while (entry.timestamps.length > 0 && entry.timestamps[0] <= windowStart) {
        entry.timestamps.shift();
      }
      if (entry.timestamps.length < this.limit) {
        entry.timestamps.push(now);
        return { allowed: true, retryAfterSeconds: 0 };
      }
      const oldest = entry.timestamps[0] ?? now;
      const waitMs = oldest + this.windowMs - now;
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
    } catch {
      // Fail open: a bug in the limiter must not take the whole app down.
      return { allowed: true, retryAfterSeconds: 0 };
    }
  }

  /** Number of keys currently held. Exposed for tests and diagnostics. */
  get size(): number {
    try {
      return this.hits.size;
    } catch {
      return 0;
    }
  }

  /**
   * Fetch or create the entry for a key and move it to the most recently seen end.
   *
   * @param key - Who is asking.
   * @param now - Current time in milliseconds.
   * @returns The entry for the key.
   */
  private touch(key: string, now: number): KeyHits {
    try {
      const existing = this.hits.get(key);
      if (existing) {
        this.hits.delete(key);
        existing.lastSeen = now;
        this.hits.set(key, existing);
        return existing;
      }
      this.evict(now);
      const created: KeyHits = { timestamps: [], lastSeen: now };
      this.hits.set(key, created);
      return created;
    } catch {
      return { timestamps: [], lastSeen: now };
    }
  }

  /**
   * Make room for a new key: drop keys idle for a whole window, then the least recently seen
   * keys while the cap is still reached.
   *
   * @param now - Current time in milliseconds.
   */
  private evict(now: number): void {
    try {
      const idleBefore = now - this.windowMs;
      for (const [key, entry] of this.hits) {
        if (entry.lastSeen > idleBefore) {
          break;
        }
        this.hits.delete(key);
      }
      while (this.hits.size >= this.maxKeys) {
        const oldestKey = this.hits.keys().next().value;
        if (oldestKey === undefined) {
          break;
        }
        this.hits.delete(oldestKey);
      }
    } catch {
      this.hits.clear();
    }
  }
}

/** A named per-client limit, such as "classify" or "feedback". Each has its own counters. */
export type RateScope = keyof typeof RATE_LIMIT_SCOPE;

/** One in-memory limiter per scope, created on first use. */
const scopeLimiters = new Map<RateScope, SlidingWindowRateLimiter>();

/** Per-instance ceiling on new model calls, across all clients. */
const upstreamLimiter = new SlidingWindowRateLimiter({
  limit: SERVER_RATE_LIMIT_UPSTREAM,
  windowMs: SERVER_RATE_LIMIT_WINDOW_MS,
  maxKeys: 1,
});

/**
 * Work out a rate limit key for the client that sent a request.
 * Uses the first address in x-forwarded-for, then x-real-ip. On Vercel the platform sets
 * x-forwarded-for itself, so the first hop is the real client. Requests without either header
 * share one bucket.
 *
 * @param headers - Request headers.
 * @returns A short key for the client.
 */
export function clientKeyFrom(headers: Headers): string {
  try {
    const forwarded = headers?.get(FORWARDED_FOR_HEADER)?.split(",")?.[0]?.trim();
    const realIp = headers?.get(REAL_IP_HEADER)?.trim();
    const address = forwarded || realIp;
    if (!address) {
      return SHARED_CLIENT_KEY;
    }
    return address.slice(0, CLIENT_KEY_MAX_LENGTH).toLowerCase();
  } catch {
    return SHARED_CLIENT_KEY;
  }
}

/**
 * Count a request against its client's in-memory limit for a scope.
 *
 * @param scope - Which limit to use.
 * @param clientKey - Key from clientKeyFrom.
 * @param now - Current time in milliseconds.
 * @returns Whether the request may go ahead.
 */
export function takeLocalSlot(scope: RateScope, clientKey: string, now: number): RateDecision {
  try {
    let limiter = scopeLimiters.get(scope);
    if (!limiter) {
      limiter = new SlidingWindowRateLimiter({
        limit: RATE_LIMIT_SCOPE[scope].limit,
        windowMs: SERVER_RATE_LIMIT_WINDOW_MS,
        maxKeys: SERVER_RATE_LIMIT_MAX_CLIENTS,
      });
      scopeLimiters.set(scope, limiter);
    }
    return limiter.take(clientKey, now);
  } catch {
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

/**
 * Count a new model call against this instance's ceiling.
 *
 * @param key - Bucket for the ceiling.
 * @param now - Current time in milliseconds.
 * @returns Whether the call may go ahead.
 */
export function takeUpstreamSlot(key: string, now: number): RateDecision {
  try {
    return upstreamLimiter.take(key, now);
  } catch {
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

/** Count for one key in the current fixed window. */
interface WindowCount {
  windowStart: number;
  count: number;
}

/**
 * A fixed-window counter aligned to the Unix epoch, like the hdon_take_rate_limit database
 * function, so a daily window resets at 00:00 UTC on every instance. One number per key keeps
 * memory small even for large limits. Keys are kept in least recently seen order and the
 * oldest are dropped when the cap is reached, which forgets their counts.
 */
export class FixedWindowCounter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;
  private readonly counts = new Map<string, WindowCount>();

  /**
   * Create a counter.
   *
   * @param options - Limit, window and key cap.
   */
  constructor(options: RateLimiterOptions) {
    try {
      this.limit = Math.max(1, Math.floor(options?.limit));
      this.windowMs = Math.max(1, Math.floor(options?.windowMs));
      this.maxKeys = Math.max(1, Math.floor(options?.maxKeys));
    } catch {
      this.limit = 1;
      this.windowMs = 1;
      this.maxKeys = 1;
    }
  }

  /**
   * Count one request for a key in the current window.
   *
   * @param key - Who is asking.
   * @param now - Current time in milliseconds.
   * @returns Whether the request may go ahead, and the seconds until the window resets if not.
   */
  take(key: string, now: number): RateDecision {
    try {
      const windowStart = Math.floor(now / this.windowMs) * this.windowMs;
      const existing = this.counts.get(key);
      const current = existing && existing.windowStart === windowStart ? existing : { windowStart, count: 0 };
      this.counts.delete(key);
      while (this.counts.size >= this.maxKeys) {
        const oldestKey = this.counts.keys().next().value;
        if (oldestKey === undefined) {
          break;
        }
        this.counts.delete(oldestKey);
      }
      this.counts.set(key, current);
      if (current.count >= this.limit) {
        const waitMs = windowStart + this.windowMs - now;
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
      }
      current.count += 1;
      return { allowed: true, retryAfterSeconds: 0 };
    } catch {
      return { allowed: true, retryAfterSeconds: 0 };
    }
  }
}
