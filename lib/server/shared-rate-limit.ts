/**
 * Rate limiting across server instances.
 *
 * The in-memory sliding window in rate-limit.ts always runs first, so a flood from one client
 * is refused on the instance without touching the database. When that allows the request and
 * the scope is marked `shared`, the hdon_take_rate_limit database function counts it across
 * instances in a fixed window. If the database is off, slow or failing, the in-memory decision
 * stands: a database problem never blocks a request.
 */

import {
  DAILY_CHECK_LIMIT_PER_CLIENT_DEFAULT,
  DAILY_CHECK_LIMIT_PER_CLIENT_ENV_VAR,
  DAILY_CHECK_LIMIT_TOTAL_DEFAULT,
  DAILY_CHECK_LIMIT_TOTAL_ENV_VAR,
  DAILY_CLIENT_BUCKET_PREFIX,
  DAILY_MAX_TRACKED_CLIENTS,
  DAILY_TOTAL_BUCKET,
  DAILY_WINDOW_MS,
  DB_FUNCTION,
  RATE_LIMIT_BUCKET_IP,
  RATE_LIMIT_SCOPE,
  SERVER_RATE_LIMIT_WINDOW_MS,
  SUPABASE_RATE_LIMIT_TIMEOUT_MS,
} from "@/lib/constants";
import { FixedWindowCounter, takeLocalSlot, type RateDecision, type RateScope } from "@/lib/server/rate-limit";
import { throwOnError, withStore } from "@/lib/server/supabase";
import type { RateLimitResult } from "@/lib/server/database.types";

/**
 * Ask the database for a slot in a shared bucket.
 *
 * @param bucket - Bucket name, such as "classify:ip:203.0.113.7".
 * @param limit - Requests allowed per window.
 * @param windowMs - Window length in milliseconds (the database accepts 1 second to 1 day).
 * @returns The database's decision, or null when it could not be asked.
 */
async function takeDatabaseSlot(
  bucket: string,
  limit: number,
  windowMs: number = SERVER_RATE_LIMIT_WINDOW_MS,
): Promise<RateDecision | null> {
  try {
    const result = await withStore<RateLimitResult | undefined>(
      "rate_limit",
      SUPABASE_RATE_LIMIT_TIMEOUT_MS,
      /**
       * Take one slot from the shared counter.
       *
       * @param client - Supabase client.
       * @param signal - Aborts the call on timeout.
       * @returns The first result row.
       */
      async function call(client, signal) {
        try {
          const response = await client
            .rpc(DB_FUNCTION.takeRateLimit, {
              p_bucket: bucket,
              p_limit: limit,
              p_window_seconds: Math.round(windowMs / 1000),
            })
            .abortSignal(signal);
          throwOnError(response);
          return response.data?.[0];
        } catch (error) {
          throw error;
        }
      },
      { hotPath: true },
    );
    if (!result.ok || !result.value || typeof result.value.allowed !== "boolean") {
      return null;
    }
    return {
      allowed: result.value.allowed,
      retryAfterSeconds: result.value.allowed ? 0 : Math.max(1, Number(result.value.retry_after_seconds) || 1),
    };
  } catch {
    return null;
  }
}

/**
 * Count a request against a client's limit for a scope: in memory first, then in the database
 * when the scope is shared and Supabase is on.
 *
 * @param scope - Which limit to use.
 * @param clientKey - Key from clientKeyFrom.
 * @param now - Current time in milliseconds.
 * @returns Whether the request may go ahead.
 */
export async function takeRateSlot(scope: RateScope, clientKey: string, now: number): Promise<RateDecision> {
  try {
    const local = takeLocalSlot(scope, clientKey, now);
    const settings = RATE_LIMIT_SCOPE[scope];
    if (!local.allowed || !settings.shared) {
      return local;
    }
    const shared = await takeDatabaseSlot(`${settings.bucket}${RATE_LIMIT_BUCKET_IP}${clientKey}`, settings.limit);
    return shared ?? local;
  } catch {
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

/** In-memory daily counters, created on first use with the limit in force at that time. */
const dailyCounters = new Map<string, FixedWindowCounter>();

/**
 * Read a daily cap from the environment.
 *
 * @param envVar - Variable name.
 * @param fallback - Value used when the variable is not set at all.
 * @returns The cap, or 0 when it is turned off (set to 0 or to an empty value).
 */
export function readDailyLimit(envVar: string, fallback: number): number {
  try {
    const raw = process.env[envVar];
    if (raw === undefined) {
      return fallback;
    }
    if (raw.trim() === "") {
      return 0;
    }
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Count one request against a daily cap: in memory first, then in the database when Supabase is on.
 *
 * @param bucket - Shared bucket name.
 * @param limit - Requests allowed per day.
 * @param now - Current time in milliseconds.
 * @returns Whether the request may go ahead.
 */
async function takeDailyBucket(bucket: string, limit: number, now: number): Promise<RateDecision> {
  try {
    const counterKey = `${bucket === DAILY_TOTAL_BUCKET ? "total" : "client"}:${limit}`;
    let counter = dailyCounters.get(counterKey);
    if (!counter) {
      counter = new FixedWindowCounter({ limit, windowMs: DAILY_WINDOW_MS, maxKeys: DAILY_MAX_TRACKED_CLIENTS });
      dailyCounters.set(counterKey, counter);
    }
    const local = counter.take(bucket, now);
    if (!local.allowed) {
      return local;
    }
    const shared = await takeDatabaseSlot(bucket, limit, DAILY_WINDOW_MS);
    return shared ?? local;
  } catch {
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

/**
 * Count a new model call against the daily caps: first the client's own, then the total for
 * all clients. Call it only right before a model call, so cache hits, stored answers and shared
 * calls never count. A cap of 0 is off.
 *
 * @param clientKey - Key from clientKeyFrom.
 * @param now - Current time in milliseconds.
 * @returns Whether the call may go ahead, and the seconds until the window resets if not.
 */
export async function takeDailySlot(clientKey: string, now: number): Promise<RateDecision> {
  try {
    const perClient = readDailyLimit(DAILY_CHECK_LIMIT_PER_CLIENT_ENV_VAR, DAILY_CHECK_LIMIT_PER_CLIENT_DEFAULT);
    if (perClient > 0) {
      const decision = await takeDailyBucket(`${DAILY_CLIENT_BUCKET_PREFIX}${clientKey}`, perClient, now);
      if (!decision.allowed) {
        return decision;
      }
    }
    const total = readDailyLimit(DAILY_CHECK_LIMIT_TOTAL_ENV_VAR, DAILY_CHECK_LIMIT_TOTAL_DEFAULT);
    if (total > 0) {
      return await takeDailyBucket(DAILY_TOTAL_BUCKET, total, now);
    }
    return { allowed: true, retryAfterSeconds: 0 };
  } catch {
    return { allowed: true, retryAfterSeconds: 0 };
  }
}
