/**
 * Optional admin token for changing shared branding.
 * With ADMIN_TOKEN set, writes need a matching X-Admin-Token header. With it empty, anyone may
 * change branding (the owner's current choice; the sign-in gate in proxy.ts still applies).
 */

import { createHash, timingSafeEqual } from "node:crypto";
import {
  ADMIN_TOKEN_ENV_VAR,
  ADMIN_TOKEN_HEADER,
  ERROR_CODE,
  HTTP_STATUS,
  SERVER_HASH_ALGORITHM,
  STORAGE_MESSAGE,
} from "@/lib/constants";
import { reject, type Rejection } from "@/lib/server/responses";

/**
 * Read the configured admin token.
 *
 * @returns The token, or undefined when none is set.
 */
function readAdminToken(): string | undefined {
  try {
    return process.env[ADMIN_TOKEN_ENV_VAR]?.trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether branding changes need an admin token.
 *
 * @returns True when ADMIN_TOKEN is set.
 */
export function isAdminTokenRequired(): boolean {
  try {
    return readAdminToken() !== undefined;
  } catch {
    return true;
  }
}

/**
 * Compare two strings in constant time by comparing their digests, so neither the content nor
 * the length of the real token leaks through timing.
 *
 * @param given - Value from the request.
 * @param expected - The configured token.
 * @returns True when they match.
 */
function tokensMatch(given: string, expected: string): boolean {
  try {
    const givenDigest = createHash(SERVER_HASH_ALGORITHM).update(given).digest();
    const expectedDigest = createHash(SERVER_HASH_ALGORITHM).update(expected).digest();
    return timingSafeEqual(givenDigest, expectedDigest);
  } catch {
    return false;
  }
}

/**
 * Check the admin token on a branding write.
 *
 * @param headers - Request headers.
 * @returns A 401 or 403 rejection, or null when the request may go ahead.
 */
export function checkAdminToken(headers: Headers): Rejection | null {
  try {
    const expected = readAdminToken();
    if (!expected) {
      return null;
    }
    const given = headers?.get(ADMIN_TOKEN_HEADER)?.trim();
    if (!given) {
      return reject(HTTP_STATUS.unauthorized, ERROR_CODE.adminTokenRequired, STORAGE_MESSAGE.adminTokenRequired);
    }
    if (!tokensMatch(given, expected)) {
      return reject(HTTP_STATUS.forbidden, ERROR_CODE.adminTokenInvalid, STORAGE_MESSAGE.adminTokenInvalid);
    }
    return null;
  } catch {
    return reject(HTTP_STATUS.forbidden, ERROR_CODE.adminTokenInvalid, STORAGE_MESSAGE.adminTokenInvalid);
  }
}
