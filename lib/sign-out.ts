import { SIGN_OUT_PATH, SIGN_OUT_USER } from "@/lib/constants";

/**
 * Go to the start page, where the browser asks for the user name and password again once the
 * saved sign-in has been replaced.
 */
function goToStart(): void {
  try {
    window.location.assign(SIGN_OUT_PATH);
  } catch {
    // The page stays as it is; the next request asks for the sign-in again.
  }
}

/**
 * Sign out of HTTP Basic Auth. Browsers keep the user name and password for the tab and offer no
 * way to forget them, so this sends one request with a deliberately wrong sign-in, which replaces
 * the saved one, and then reloads the start page so the browser asks again. This works in
 * Chromium browsers and Firefox; Safari may keep the old sign-in until the window is closed. The
 * wrong sign-in counts as one failed attempt for the server's sign-in throttle.
 */
export function signOut(): void {
  try {
    const request = new XMLHttpRequest();
    request.open("GET", SIGN_OUT_PATH, true, SIGN_OUT_USER, SIGN_OUT_USER);
    request.onloadend = goToStart;
    request.send();
  } catch {
    goToStart();
  }
}
