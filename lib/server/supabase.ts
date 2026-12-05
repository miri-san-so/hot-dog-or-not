/**
 * Optional Supabase storage layer, server side only.
 *
 * Turned on by SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. With either missing, getSupabase()
 * returns null and every caller keeps its in-memory behaviour. The service role key bypasses
 * row level security, so it must never reach the browser, the logs or an error body:
 * `server-only` makes the build fail if this module is ever imported into client code, and
 * failures are logged as an operation name and error code only.
 *
 * Every database or storage call goes through withStore(), which applies a timeout, turns
 * errors and timeouts into a `failed` result instead of throwing, and logs each kind of
 * failure at most once a minute so an outage does not flood the logs. Calls marked `hotPath`
 * (rate limits and the stored-answer lookup) share a short circuit breaker: after one fails,
 * they skip the database for STORAGE_HOT_PATH_BACKOFF_MS on this instance.
 */

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  STORAGE_HOT_PATH_BACKOFF_MS,
  STORAGE_LOG_EVENT,
  STORAGE_LOG_THROTTLE_MS,
  SUPABASE_FETCH_TIMEOUT_MS,
  SUPABASE_SERVICE_ROLE_KEY_ENV_VAR,
  SUPABASE_URL_ENV_VAR,
} from "@/lib/constants";
import type { Database } from "@/lib/server/database.types";

/** The typed Supabase client. */
export type StoreClient = SupabaseClient<Database>;

/** Outcome of a storage call. `off` means Supabase is not configured; `failed` covers errors and timeouts. */
export type StoreResult<Value> =
  | { ok: true; value: Value }
  | { ok: false; reason: "off" | "failed"; code?: string };

/** The shape of a Supabase response that may carry an error. */
interface MaybeError {
  error: { code?: string; message?: string; name?: string } | null;
}

/** An error returned by Supabase, with its code kept for callers that need to react to it. */
export class StoreError extends Error {
  /** Postgres or storage error code, when there is one. */
  readonly code?: string;

  /**
   * Create the error.
   *
   * @param code - Error code from Supabase.
   * @param name - Error class name from Supabase.
   */
  constructor(code: string | undefined, name: string | undefined) {
    super(name ?? "StoreError");
    try {
      this.name = "StoreError";
      this.code = code;
    } catch {
      this.code = undefined;
    }
  }
}

/** The client and the settings it was built from, created on first use. */
let clientHolder: { url: string; key: string; client: StoreClient } | undefined;

/** Until when hot-path calls skip the database on this instance, in milliseconds since the epoch. */
let hotPathSkipUntil = 0;

/** Options for one storage call. */
export interface StoreCallOptions {
  /** True for calls on the photo check path, which use the circuit breaker. */
  hotPath?: boolean;
}

/** Last time each kind of failure was logged. */
const lastLogged = new Map<string, number>();

/**
 * Fetch with a default timeout, combined with any signal the caller passed.
 *
 * @param input - Request URL or object.
 * @param init - Request options.
 * @returns The response.
 */
function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try {
    const timeout = AbortSignal.timeout(SUPABASE_FETCH_TIMEOUT_MS);
    const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    return fetch(input, { ...init, signal });
  } catch (error) {
    return Promise.reject(error);
  }
}

/**
 * Read the Supabase settings from the environment.
 *
 * @returns The URL and key, or null when either is missing.
 */
function readSettings(): { url: string; key: string } | null {
  try {
    const url = process.env[SUPABASE_URL_ENV_VAR]?.trim();
    const key = process.env[SUPABASE_SERVICE_ROLE_KEY_ENV_VAR]?.trim();
    return url && key ? { url, key } : null;
  } catch {
    return null;
  }
}

/**
 * Whether the storage layer is configured. Says nothing about whether it is reachable.
 *
 * @returns True when both environment variables are set.
 */
export function isSupabaseConfigured(): boolean {
  try {
    return readSettings() !== null;
  } catch {
    return false;
  }
}

/**
 * Return the server client for this instance, building it on first use or when the settings change.
 *
 * @returns The client, or null when Supabase is not configured or the settings are unusable.
 */
export function getSupabase(): StoreClient | null {
  try {
    const settings = readSettings();
    if (!settings) {
      return null;
    }
    if (clientHolder?.url === settings.url && clientHolder?.key === settings.key) {
      return clientHolder.client;
    }
    const client = createClient<Database>(settings.url, settings.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: fetchWithTimeout },
    });
    clientHolder = { url: settings.url, key: settings.key, client };
    return client;
  } catch {
    clientHolder = undefined;
    logStoreFailure("create_client", undefined, "config");
    return null;
  }
}

/**
 * Throw a StoreError when a Supabase response carries an error. Use inside withStore().
 *
 * @param response - Any Supabase response.
 */
export function throwOnError(response: MaybeError): void {
  try {
    if (response?.error) {
      throw new StoreError(response.error.code, response.error.name);
    }
  } catch (error) {
    throw error;
  }
}

/**
 * Log a storage failure, at most once per operation and reason in each throttle window.
 * Only the operation, the reason and the error code are logged.
 *
 * @param operation - What was being done, such as "insert_check".
 * @param code - Error code, when known.
 * @param reason - "timeout", "error" or "config".
 */
function logStoreFailure(operation: string, code: string | undefined, reason: string): void {
  try {
    const key = `${operation}:${reason}`;
    const now = Date.now();
    const last = lastLogged.get(key);
    if (last !== undefined && now - last < STORAGE_LOG_THROTTLE_MS) {
      return;
    }
    lastLogged.set(key, now);
    console.warn(STORAGE_LOG_EVENT.failed, { operation, reason, code });
  } catch {
    return;
  }
}

/**
 * Wait for a promise, but give up when a signal aborts.
 *
 * @param pending - The work.
 * @param signal - Gives up the wait.
 * @returns The work's result.
 */
function raceSignal<Value>(pending: Promise<Value>, signal: AbortSignal): Promise<Value> {
  try {
    return new Promise<Value>(
      /**
       * Settle with the work, or reject when the signal aborts first.
       *
       * @param resolve - Settles with the value.
       * @param rejectPromise - Settles with an error.
       */
      function settle(resolve, rejectPromise) {
        try {
          /** Reject with the abort reason. */
          function onAbort(): void {
            try {
              rejectPromise(signal.reason);
            } catch {
              return;
            }
          }
          if (signal.aborted) {
            onAbort();
            return;
          }
          signal.addEventListener("abort", onAbort, { once: true });
          pending.then(resolve, rejectPromise).finally(
            /** Stop listening once the work settles. */
            function cleanUp() {
              try {
                signal.removeEventListener("abort", onAbort);
              } catch {
                return;
              }
            },
          );
        } catch (error) {
          rejectPromise(error);
        }
      },
    );
  } catch (error) {
    return Promise.reject(error);
  }
}

/**
 * Run one storage operation with a timeout. Never throws.
 *
 * @param operation - Short name for logs, such as "insert_check".
 * @param timeoutMs - Longest wait in milliseconds.
 * @param run - The work, given the client and a signal to pass to `.abortSignal()`.
 * @param options - `hotPath: true` for calls on the photo check path.
 * @returns The value, or why there is none.
 */
export async function withStore<Value>(
  operation: string,
  timeoutMs: number,
  run: (client: StoreClient, signal: AbortSignal) => Promise<Value>,
  options?: StoreCallOptions,
): Promise<StoreResult<Value>> {
  const client = getSupabase();
  if (!client) {
    return { ok: false, reason: "off" };
  }
  if (options?.hotPath && Date.now() < hotPathSkipUntil) {
    return { ok: false, reason: "failed" };
  }
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const value = await raceSignal(run(client, signal), signal);
    return { ok: true, value };
  } catch (error) {
    const code = error instanceof StoreError ? error.code : undefined;
    if (options?.hotPath) {
      hotPathSkipUntil = Date.now() + STORAGE_HOT_PATH_BACKOFF_MS;
    }
    logStoreFailure(operation, code, signal.aborted ? "timeout" : "error");
    return { ok: false, reason: "failed", code };
  }
}
