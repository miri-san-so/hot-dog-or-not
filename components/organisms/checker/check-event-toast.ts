import type { CheckEvent } from "@/lib/check-types";
import { notify } from "@/lib/notify";

/**
 * Show a toast for a queue event. Skipped files are listed in the Current check card instead,
 * and the checker's own live regions already announce these events, so these toasts
 * stay silent for screen readers.
 *
 * @param event - Event from the photo check hook.
 */
export function showEventToast(event: CheckEvent): void {
  try {
    const options = { id: event.id, announce: false };
    if (event.code === "runFinished") {
      const values = { done: event.values?.done ?? 0, total: event.values?.total ?? 0 };
      if (event.tone === "warning") {
        notify.warning("notify.batchFinished", values, options);
        return;
      }
      notify.success("notify.batchFinished", values, options);
      return;
    }
    if (event.code === "wentOffline") {
      notify.warning("notify.wentOffline", {}, options);
      return;
    }
    if (event.code === "backOnline") {
      notify.success("notify.backOnline", {}, options);
      return;
    }
    if (event.code === "paused") {
      notify.warning("notify.checksPaused", {}, options);
      return;
    }
    if (event.code === "resumed") {
      notify.info("notify.checksResumed", {}, options);
    }
  } catch {
    // Toasts are a convenience; the panel shows the same state.
  }
}
