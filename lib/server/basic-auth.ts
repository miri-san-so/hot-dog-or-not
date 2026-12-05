/**
 * HTTP Basic Auth for the whole app, used by proxy.ts, with a throttle on failed sign-ins.
 *
 * Self-contained on purpose: the Next.js 16 proxy docs advise against relying on shared app
 * modules or globals in Proxy, so the constants below are kept here rather than imported from
 * lib/constants.ts. ERROR_CODE.unauthorized and ERROR_CODE.rateLimited there hold the same values.
 *
 * The failed sign-in throttle lives in this module's memory. That is per server instance and
 * best effort: an instance can restart and forget, and a guesser spread over several instances
 * gets up to the limit on each. It still turns unlimited guessing into a few per minute.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

/** Environment variable holding the sign-in user name. */
export const BASIC_AUTH_USER_ENV_VAR = "BASIC_AUTH_USER";

/** Environment variable holding the sign-in password. An empty value turns sign-in off. */
export const BASIC_AUTH_PASSWORD_ENV_VAR = "BASIC_AUTH_PASSWORD";

/** User name used when none is configured. */
export const BASIC_AUTH_DEFAULT_USER = "hotdog";

/** Scheme prefix of a Basic authorization header. */
const BASIC_SCHEME_PREFIX = "Basic ";

/** Value of the challenge header sent with a 401 so the browser shows its sign-in prompt. */
export const BASIC_AUTH_CHALLENGE = 'Basic realm="Hot Dog or Not", charset="UTF-8"';

/** Failed sign-ins allowed from one client in a window before further attempts are refused. */
const SIGN_IN_MAX_FAILURES = 10;

/** Length of the failed sign-in window, in milliseconds. */
const SIGN_IN_WINDOW_MS = 10 * 60 * 1000;

/** Most clients tracked at once. The least recently seen are dropped first. */
const SIGN_IN_MAX_TRACKED_CLIENTS = 5000;

/** Longest client key kept, so a huge header cannot use up memory. */
const SIGN_IN_CLIENT_KEY_MAX_LENGTH = 64;

/** Key shared by requests whose address cannot be read. */
const SIGN_IN_SHARED_KEY = "shared";

/** Paths answered with JSON instead of plain text. */
const API_PATH_PREFIX = "/api/";

/** Header names and values used in the responses. */
const AUTHENTICATE_HEADER = "WWW-Authenticate";
const CACHE_CONTROL_HEADER = "Cache-Control";
const NO_STORE = "no-store";
const RETRY_AFTER_HEADER = "Retry-After";
const FORWARDED_FOR_HEADER = "x-forwarded-for";
const REAL_IP_HEADER = "x-real-ip";

/** Failure codes, matching ERROR_CODE.unauthorized and ERROR_CODE.rateLimited in lib/constants.ts. */
const UNAUTHORIZED_CODE = "unauthorized";
const RATE_LIMITED_CODE = "rate_limited";

/** Messages shown with the 401 and the 429. */
const SIGN_IN_MESSAGE = "Sign in to continue.";
const SIGN_IN_THROTTLED_MESSAGE = "Too many sign-in attempts. Wait a few minutes and try again.";

/** Outcome of checking a request's sign-in. */
export type SignInDecision =
  | { kind: "allowed" }
  | { kind: "challenge" }
  | { kind: "throttled"; retryAfterSeconds: number };

/** Sign-in details read from the environment. */
export interface BasicAuthConfig {
  user: string;
  password: string;
}

/**
 * Read the sign-in details from the environment.
 *
 * @returns The configured user and password, or `null` when no password is set and sign-in is off.
 */
export function readBasicAuthConfig(): BasicAuthConfig | null {
  try {
    const password = process.env[BASIC_AUTH_PASSWORD_ENV_VAR]?.trim();
    if (!password) {
      return null;
    }
    const user = process.env[BASIC_AUTH_USER_ENV_VAR]?.trim() || BASIC_AUTH_DEFAULT_USER;
    return { user, password };
  } catch {
    return null;
  }
}

/**
 * Compare two strings without leaking, through timing, how much of them matched.
 * Both sides are hashed first so their lengths do not matter.
 *
 * @param received - Value sent by the client.
 * @param expected - Value it must equal.
 * @returns Whether the two values are equal.
 */
function safeEqual(received: string, expected: string): boolean {
  try {
    const receivedDigest = createHash("sha256").update(received).digest();
    const expectedDigest = createHash("sha256").update(expected).digest();
    return timingSafeEqual(receivedDigest, expectedDigest);
  } catch {
    return false;
  }
}

/**
 * Check a Basic authorization header against the configured sign-in details.
 *
 * @param header - Value of the Authorization header, if any.
 * @param config - Sign-in details the header must match.
 * @returns Whether the header carries the right user name and password.
 */
export function isAuthorized(header: string | null | undefined, config: BasicAuthConfig): boolean {
  try {
    if (!header?.startsWith(BASIC_SCHEME_PREFIX)) {
      return false;
    }
    const decoded = Buffer.from(header.slice(BASIC_SCHEME_PREFIX.length).trim(), "base64").toString("utf8");
    const separatorIndex = decoded.indexOf(":");
    if (separatorIndex < 0) {
      return false;
    }
    const userMatches = safeEqual(decoded.slice(0, separatorIndex), config?.user ?? "");
    const passwordMatches = safeEqual(decoded.slice(separatorIndex + 1), config?.password ?? "");
    return userMatches && passwordMatches;
  } catch {
    return false;
  }
}

/** Recent failed sign-ins for one client. */
interface FailureRecord {
  /** Times of failures inside the window, oldest first. Never longer than the limit. */
  times: number[];
  /** Last time this client failed. */
  lastFailure: number;
}

/**
 * Counts failed sign-ins per client in a sliding window, with bounded memory: at most
 * SIGN_IN_MAX_TRACKED_CLIENTS clients, each with at most SIGN_IN_MAX_FAILURES times.
 */
class FailedSignInLimiter {
  private readonly records = new Map<string, FailureRecord>();

  /**
   * How long a client must wait before its next attempt is looked at.
   *
   * @param key - Client key.
   * @param now - Current time in milliseconds.
   * @returns Seconds to wait, or 0 when the client may try.
   */
  retryAfterSeconds(key: string, now: number): number {
    try {
      const record = this.records.get(key);
      if (!record) {
        return 0;
      }
      this.prune(record, now);
      if (record.times.length < SIGN_IN_MAX_FAILURES) {
        return 0;
      }
      const oldest = record.times[0] ?? now;
      return Math.max(1, Math.ceil((oldest + SIGN_IN_WINDOW_MS - now) / 1000));
    } catch {
      return 0;
    }
  }

  /**
   * Record a failed sign-in.
   *
   * @param key - Client key.
   * @param now - Current time in milliseconds.
   */
  recordFailure(key: string, now: number): void {
    try {
      const record = this.records.get(key) ?? { times: [], lastFailure: now };
      this.records.delete(key);
      this.evict(now);
      this.prune(record, now);
      record.times.push(now);
      if (record.times.length > SIGN_IN_MAX_FAILURES) {
        record.times.shift();
      }
      record.lastFailure = now;
      this.records.set(key, record);
    } catch {
      return;
    }
  }

  /**
   * Forget a client's failures after it signs in successfully. Other clients are not affected.
   *
   * @param key - Client key.
   */
  clear(key: string): void {
    try {
      this.records.delete(key);
    } catch {
      return;
    }
  }

  /**
   * Drop failure times that have left the window.
   *
   * @param record - The client's record.
   * @param now - Current time in milliseconds.
   */
  private prune(record: FailureRecord, now: number): void {
    try {
      const windowStart = now - SIGN_IN_WINDOW_MS;
      while (record.times.length > 0 && record.times[0] <= windowStart) {
        record.times.shift();
      }
    } catch {
      return;
    }
  }

  /**
   * Make room for one more client: drop clients idle for a whole window, then the least recently seen.
   *
   * @param now - Current time in milliseconds.
   */
  private evict(now: number): void {
    try {
      const idleBefore = now - SIGN_IN_WINDOW_MS;
      for (const [key, record] of this.records) {
        if (record.lastFailure > idleBefore) {
          break;
        }
        this.records.delete(key);
      }
      while (this.records.size >= SIGN_IN_MAX_TRACKED_CLIENTS) {
        const oldestKey = this.records.keys().next().value;
        if (oldestKey === undefined) {
          break;
        }
        this.records.delete(oldestKey);
      }
    } catch {
      this.records.clear();
    }
  }
}

/** Failed sign-ins seen by this instance. */
const failedSignIns = new FailedSignInLimiter();

/**
 * Work out a key for the client: the first address in x-forwarded-for, then x-real-ip.
 * On Vercel the platform sets x-forwarded-for, so its first hop is the real client.
 *
 * @param headers - Request headers.
 * @returns A short key for the client.
 */
export function signInClientKey(headers: Headers): string {
  try {
    const forwarded = headers?.get(FORWARDED_FOR_HEADER)?.split(",")?.[0]?.trim();
    const address = forwarded || headers?.get(REAL_IP_HEADER)?.trim();
    return address ? address.slice(0, SIGN_IN_CLIENT_KEY_MAX_LENGTH).toLowerCase() : SIGN_IN_SHARED_KEY;
  } catch {
    return SIGN_IN_SHARED_KEY;
  }
}

/**
 * Decide what to do with a request. A throttled client is refused before its password is looked
 * at. A request without an Authorization header gets the challenge and is not counted, because
 * it is not a guess (browsers send one first). A wrong header counts as a failed sign-in; a
 * right one clears that client's failures.
 *
 * @param header - Value of the Authorization header, if any.
 * @param clientKey - Key from signInClientKey.
 * @param config - Sign-in details the header must match.
 * @param now - Current time in milliseconds.
 * @returns Whether to let the request through, challenge it or refuse it for a while.
 */
export function evaluateSignIn(
  header: string | null | undefined,
  clientKey: string,
  config: BasicAuthConfig,
  now: number,
): SignInDecision {
  try {
    const waitSeconds = failedSignIns.retryAfterSeconds(clientKey, now);
    if (waitSeconds > 0) {
      return { kind: "throttled", retryAfterSeconds: waitSeconds };
    }
    if (!header) {
      return { kind: "challenge" };
    }
    if (isAuthorized(header, config)) {
      failedSignIns.clear(clientKey);
      return { kind: "allowed" };
    }
    failedSignIns.recordFailure(clientKey, now);
    return { kind: "challenge" };
  } catch {
    return { kind: "challenge" };
  }
}

/**
 * Build the 401 that makes the browser show its sign-in prompt. JSON for API paths, text otherwise.
 *
 * @param pathname - Request path.
 * @returns The response, with the challenge header and caching off.
 */
export function signInRequiredResponse(pathname: string): NextResponse {
  const headers = { [AUTHENTICATE_HEADER]: BASIC_AUTH_CHALLENGE, [CACHE_CONTROL_HEADER]: NO_STORE };
  try {
    if (pathname?.startsWith(API_PATH_PREFIX)) {
      return NextResponse.json(
        { ok: false, code: UNAUTHORIZED_CODE, message: SIGN_IN_MESSAGE },
        { status: 401, headers },
      );
    }
    return new NextResponse(SIGN_IN_MESSAGE, { status: 401, headers });
  } catch {
    return new NextResponse(SIGN_IN_MESSAGE, { status: 401, headers });
  }
}

/**
 * Build the 429 for a client with too many failed sign-ins. JSON for API paths, text otherwise.
 *
 * @param pathname - Request path.
 * @param retryAfterSeconds - Seconds until the client may try again.
 * @returns The response, with Retry-After and caching off.
 */
export function signInThrottledResponse(pathname: string, retryAfterSeconds: number): NextResponse {
  const headers = { [RETRY_AFTER_HEADER]: String(retryAfterSeconds), [CACHE_CONTROL_HEADER]: NO_STORE };
  try {
    if (pathname?.startsWith(API_PATH_PREFIX)) {
      return NextResponse.json(
        { ok: false, code: RATE_LIMITED_CODE, message: SIGN_IN_THROTTLED_MESSAGE, retryAfterSeconds },
        { status: 429, headers },
      );
    }
    return new NextResponse(SIGN_IN_THROTTLED_MESSAGE, { status: 429, headers });
  } catch {
    return new NextResponse(SIGN_IN_THROTTLED_MESSAGE, { status: 429, headers });
  }
}
