/**
 * Run work after the response has been sent, using `after` from next/server.
 * The work shares the route's maxDuration, so callers pass their own deadlines.
 */

import { after } from "next/server";

/**
 * Swallow an error from background work. Each task logs its own failures.
 */
function ignoreError(): void {
  try {
    return;
  } catch {
    return;
  }
}

/**
 * Schedule work to run after the response. Never throws and never delays the response.
 * Outside a request (scripts, tests) `after` is unavailable, so the work starts at once in the background.
 *
 * @param task - The work. Its failures are swallowed here.
 */
export function runAfterResponse(task: () => Promise<unknown>): void {
  try {
    try {
      after(task);
    } catch {
      task().catch(ignoreError);
    }
  } catch {
    return;
  }
}
