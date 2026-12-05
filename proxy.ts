import { NextResponse, type NextRequest } from "next/server";
import {
  evaluateSignIn,
  readBasicAuthConfig,
  signInClientKey,
  signInRequiredResponse,
  signInThrottledResponse,
} from "@/lib/server/basic-auth";

/**
 * Ask for a user name and password (HTTP Basic Auth) before any page or API route is served.
 * Sign-in is off when BASIC_AUTH_PASSWORD is not set, so local development works without it.
 * After 10 failed sign-ins in 10 minutes a client gets 429 with Retry-After for the rest of the
 * window, without its password being checked (per instance, best effort; see basic-auth.ts).
 * API paths get JSON bodies (`{ ok: false, code, message }`); pages get plain text.
 *
 * @param request - Incoming request.
 * @returns The request passed through, a 401 that makes the browser show its sign-in prompt, or a 429.
 */
export function proxy(request: NextRequest): NextResponse {
  const pathname = request?.nextUrl?.pathname ?? "";
  try {
    const config = readBasicAuthConfig();
    if (!config) {
      return NextResponse.next();
    }
    const decision = evaluateSignIn(
      request?.headers?.get("authorization"),
      signInClientKey(request.headers),
      config,
      Date.now(),
    );
    if (decision.kind === "allowed") {
      return NextResponse.next();
    }
    if (decision.kind === "throttled") {
      return signInThrottledResponse(pathname, decision.retryAfterSeconds);
    }
    return signInRequiredResponse(pathname);
  } catch {
    return signInRequiredResponse(pathname);
  }
}

/** Run on every page and API route. Build assets are skipped: they hold no data. */
export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
