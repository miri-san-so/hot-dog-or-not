import type { CHECK_COPY, CHECK_EVENT_MESSAGE, CHECK_MESSAGE, CHECK_NOTICE } from "@/lib/constants";
import type { MessageValues } from "@/lib/format-message";
import type { Verdict } from "@/lib/verdict";

/**
 * Types shared by the photo check queue, its hook and the components that show it.
 * Kept free of React so other features (feedback, export, history) can import them anywhere.
 */

/** Outcome of a finished check. */
export interface CheckResult {
  /** Probability from 0 to 1 that the photo shows a hot dog. */
  probability: number;
  verdict: Verdict;
}

/** Client error code. Each one is a key of CHECK_MESSAGE. */
export type CheckErrorCode = keyof typeof CHECK_MESSAGE;

/** Code of a message about photos that were not added. Each one is a key of CHECK_NOTICE. */
export type CheckNoticeCode = keyof typeof CHECK_NOTICE;

/** Key of a CHECK_COPY template. */
export type CheckCopyKey = keyof typeof CHECK_COPY;

/**
 * Why a photo could not be checked. Stored as codes and values, never as finished text,
 * so it can be shown in any language at display time.
 */
export interface CheckIssue {
  /** Client error code, used to pick the message. */
  code: CheckErrorCode;
  /** Values for the message placeholders. */
  values?: MessageValues;
  /** Stable code from the server failure body (see ERROR_CODE), when the server sent one. */
  serverCode?: string;
  /** English message from the server, shown when there is no translation for `serverCode`. */
  serverMessage?: string;
}

/** A message about photos that were offered but not added. */
export interface CheckNotice {
  code: CheckNoticeCode;
  values?: MessageValues;
  /** Names of some of the files concerned, at most NOTICE_NAMES_LIMIT. `values.count` has the full number. */
  names?: string[];
}

/** What happened to the files most recently offered. */
export interface PickOutcome {
  /** Files offered, including the ones skipped. */
  selected: number;
  /** Photos that joined the queue. */
  accepted: number;
}

/** Where a photo is in the queue. */
export type CheckItemStatus = "queued" | "checking" | "done" | "error" | "cancelled";

/** One photo in the queue, from being added until it has an answer or has failed. */
export interface CheckItem {
  /** Unique for each photo added on this page. */
  id: number;
  /** Name of the file as chosen. Empty for pasted images without a name. */
  fileName: string;
  /** Local preview, or null when the file cannot be previewed. */
  previewUrl: string | null;
  status: CheckItemStatus;
  /** Present when `status` is `done`. */
  result?: CheckResult;
  /** Present when `status` is `error`. */
  error?: CheckIssue;
  /** Id the server gave this check. Needed for feedback. Optional because older servers do not send it. */
  checkId?: string;
  /** Fingerprint of the prepared upload (see lib/photo-hash.ts). */
  hash?: string;
  /** True when the answer came from the in-memory result cache, with no request. */
  fromCache?: boolean;
  /** When the photo last joined the queue (added or retried), in milliseconds since the epoch. */
  queuedAt: number;
  /** When checking began for the current attempt, in milliseconds since the epoch. */
  startedAt?: number;
  /** When the item reached done, error or cancelled, in milliseconds since the epoch. */
  finishedAt?: number;
  /** Time from sending the request to having the answer, in milliseconds. 0 for cached answers. */
  durationMs?: number;
  /** When the answer arrived, as an ISO 8601 timestamp. */
  checkedAt?: string;
  /** Run the photo belongs to. A run starts when photos are added to an idle queue. */
  runId: number;
  /** Number of the current attempt. Outcomes from older attempts are ignored. */
  attempt: number;
  /** Size of the chosen file, in bytes. */
  fileSizeBytes?: number;
  /** Small JPEG data URL made from the prepared upload, for galleries and history. */
  thumbnailUrl?: string;
}

/** Why the queue is not starting new checks. */
export type PauseReason = "clientLimit" | "serverLimit" | "offline";

/** A pause in the queue. Checks already sent carry on; new ones wait. */
export interface QueuePause {
  reason: PauseReason;
  /** When checking continues, in milliseconds since the epoch. Absent for `offline`. */
  until?: number;
  /** Whole seconds until checking continues. 0 for `offline`. */
  seconds: number;
  /** For `serverLimit`: the server's code and message. */
  serverCode?: string;
  serverMessage?: string;
}

/** Progress of the current run: the photos added since the queue was last idle. */
export interface RunProgress {
  id: number;
  total: number;
  /** Done, failed or cancelled. */
  finished: number;
  done: number;
  failed: number;
  cancelled: number;
  isRunning: boolean;
}

/** Everything about the queue that is worked out from the items. */
export interface CheckSummary {
  total: number;
  queued: number;
  checking: number;
  done: number;
  failed: number;
  cancelled: number;
  /** True while any photo is waiting or being checked. */
  isRunning: boolean;
  run: RunProgress;
  /** The photo to feature in the answer panel. */
  featured: CheckItem | null;
  /** Set while new checks are held back. */
  pause: QueuePause | null;
  /** False when the browser is known to be offline. */
  isOnline: boolean;
  /** Messages about the photos most recently offered. */
  notices: CheckNotice[];
  /** Counts for the files most recently offered, or null before the first pick. */
  lastPick: PickOutcome | null;
}

/** What was found in a drop, paste or file picker selection. */
export interface PhotoPick {
  /** Photos to add, in order. Files with no type are included and tried. */
  photos: File[];
  /** Messages about what was left out. */
  notices: CheckNotice[];
}

/** Actions the interface can take on the queue. */
export interface CheckActions {
  /** Add photos from the file picker, a drop or a paste. */
  addPhotos: (pick: PhotoPick) => void;
  /** Check one failed or cancelled photo again. */
  retry: (id: number) => void;
  /** Check every failed photo again. */
  retryFailed: () => void;
  /** Stop one photo that is waiting or being checked. */
  cancel: (id: number) => void;
  /** Stop every photo that is waiting or being checked. */
  cancelRemaining: () => void;
}

/** Code of a queue event. Each one except `photosSkipped` is a key of CHECK_EVENT_MESSAGE. */
export type CheckEventCode = keyof typeof CHECK_EVENT_MESSAGE | "photosSkipped";

/** Suggested kind of toast for an event. */
export type CheckEventTone = "success" | "warning" | "info";

/**
 * Something worth a toast: a batch finished, the connection changed, the queue paused
 * or resumed, or photos were skipped. Carries codes and values, never finished text.
 */
export interface CheckEvent {
  /** Stable id (see CHECK_EVENT_ID). The same id should update an existing toast. */
  id: string;
  code: CheckEventCode;
  /** Values for the message placeholders. */
  values?: MessageValues;
  tone: CheckEventTone;
  /** For `photosSkipped`: what was skipped. Its text is CHECK_NOTICE[notice.code]. */
  notice?: CheckNotice;
}

/** Options for the photo check hook. */
export interface PhotoCheckOptions {
  /**
   * Called for queue events that suit a toast. Never called during render. Not called for
   * a single-photo run finishing (the answer panel shows it) or for the page loading offline.
   */
  onEvent?: (event: CheckEvent) => void;
}
