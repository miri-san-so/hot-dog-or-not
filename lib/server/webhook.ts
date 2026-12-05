/**
 * Webhook notifications for finished checks and submitted feedback.
 *
 * Configured only by the deployer through WEBHOOK_URL and the optional WEBHOOK_SECRET.
 * The target never comes from a browser, which rules out server-side request forgery through
 * this feature. WEBHOOK_URL must use https, except http on localhost for development.
 * With WEBHOOK_URL unset the feature is off and nothing is logged.
 *
 * Delivery runs after the response through `after`, so nobody waits on it. With Supabase on,
 * every attempt is also recorded in hdon_webhook_deliveries. Each attempt
 * times out after WEBHOOK_TIMEOUT_MS, there is one retry on a network error, timeout or 5xx,
 * and all work stops before the route's maxDuration. Delivery is best effort: there is no
 * queue, so a receiver that is down for longer than one retry misses the event.
 *
 * Every event has a deterministic `id`, so receivers can de-duplicate retries and repeats.
 *
 * Request: POST, Content-Type application/json, body is the envelope
 *   { "id": "evt_…", "type": "check.completed", "occurredAt": "2026-12-05T15:58:00.000Z", "data": { … } }
 * Headers: X-Webhook-Id (the envelope id), X-Webhook-Event (the type), and when
 * WEBHOOK_SECRET is set, X-Webhook-Timestamp and X-Webhook-Signature.
 *
 * Verifying a signature (receiver side):
 *   1. Read the raw request body as text, before parsing it as JSON.
 *   2. Read X-Webhook-Timestamp (Unix seconds). Reject the delivery if it is more than
 *      300 seconds away from your clock, to stop replays.
 *   3. Compute "sha256=" + hex(HMAC-SHA256(key = WEBHOOK_SECRET, message = `${timestamp}.${rawBody}`)).
 *   4. Compare it with X-Webhook-Signature using a constant-time comparison.
 *   5. De-duplicate on the envelope `id`.
 *
 *   ```ts
 *   import { createHmac, timingSafeEqual } from "node:crypto";
 *
 *   function verifyWebhook(rawBody: string, timestamp: string, signature: string, secret: string): boolean {
 *     const ageSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
 *     if (!Number.isFinite(ageSeconds) || ageSeconds > 300) return false;
 *     const expected = "sha256=" + createHmac(SERVER_HASH_ALGORITHM, secret).update(`${timestamp}.${rawBody}`).digest("hex");
 *     const expectedBytes = Buffer.from(expected);
 *     const givenBytes = Buffer.from(signature);
 *     return expectedBytes.length === givenBytes.length && timingSafeEqual(expectedBytes, givenBytes);
 *   }
 *   ```
 */

import { createHash, createHmac } from "node:crypto";
import {
  CONTENT_TYPE_HEADER,
  JSON_CONTENT_TYPE,
  LOG_EVENT,
  SERVER_HASH_ALGORITHM,
  USER_AGENT_HEADER,
  WEBHOOK_EVENT,
  WEBHOOK_EVENT_HEADER,
  WEBHOOK_EVENT_ID_PREFIX,
  WEBHOOK_ID_HEADER,
  WEBHOOK_LOCAL_HOSTS,
  WEBHOOK_MIN_ATTEMPT_MS,
  WEBHOOK_RETRY_DELAY_MS,
  WEBHOOK_SECRET_ENV_VAR,
  WEBHOOK_SIGNATURE_HEADER,
  WEBHOOK_SIGNATURE_PREFIX,
  WEBHOOK_TIMEOUT_MS,
  WEBHOOK_TIMESTAMP_HEADER,
  WEBHOOK_URL_ENV_VAR,
  WEBHOOK_USER_AGENT,
} from "@/lib/constants";
import type { FeedbackExpected, FeedbackRating } from "@/lib/feedback";
import { runAfterResponse } from "@/lib/server/after-response";
import { recordDeliveryAttempt } from "@/lib/server/delivery-log";
import type { ProviderName } from "@/lib/server/providers/types";
import type { Verdict } from "@/lib/verdict";

/** A webhook event type. */
export type WebhookEventType = (typeof WEBHOOK_EVENT)[keyof typeof WEBHOOK_EVENT];

/** Body of every webhook request. */
export interface WebhookEnvelope<Data> {
  /** Deterministic id: the same event always has the same id. */
  id: string;
  type: WebhookEventType;
  /** When the event happened, as an ISO 8601 string. */
  occurredAt: string;
  data: Data;
}

/** Data for `check.completed`: one per distinct check, never for cache hits or shared calls. */
export interface CheckCompletedData {
  checkId: string;
  verdict: Verdict;
  probability: number;
  /** Hex SHA-256 of the photo bytes the model saw. */
  imageSha256: string;
  /** Time the model call took, in milliseconds. */
  durationMs: number;
  /** Model that answered, when the API reported it. */
  model?: string;
  /** Provider that answered: "jev", or "openai" when the backup answered. Missing for answers reused from storage. */
  provider?: ProviderName;
  occurredAt: string;
}

/** Data for `feedback.submitted`. verdict and probability are as reported by the browser. */
export interface FeedbackSubmittedData {
  checkId: string;
  rating: FeedbackRating;
  verdict: Verdict;
  probability: number;
  expected?: FeedbackExpected;
  comment?: string;
  /** True when this replaces earlier feedback for the same check seen by this server instance. */
  isUpdate: boolean;
  occurredAt: string;
}

/** Where to send events, and the optional signing secret. */
interface WebhookConfig {
  url: URL;
  secret?: string;
}

/** Outcome of one delivery attempt. */
interface AttemptResult {
  delivered: boolean;
  retryable: boolean;
  status?: number;
  error?: string;
}

/** Set once a bad WEBHOOK_URL has been reported, so the log is not flooded. */
let misconfigurationReported = false;

/**
 * Report a bad WEBHOOK_URL once per instance, without printing the URL itself.
 *
 * @param reason - What is wrong with it.
 */
function reportMisconfiguration(reason: string): void {
  try {
    if (misconfigurationReported) {
      return;
    }
    misconfigurationReported = true;
    console.warn(LOG_EVENT.webhookMisconfigured, { variable: WEBHOOK_URL_ENV_VAR, reason });
  } catch {
    return;
  }
}

/**
 * Read the webhook settings from the environment.
 *
 * @returns The settings, or null when webhooks are off or WEBHOOK_URL is not usable.
 */
export function readWebhookConfig(): WebhookConfig | null {
  try {
    const raw = process.env[WEBHOOK_URL_ENV_VAR]?.trim();
    if (!raw) {
      return null;
    }
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      reportMisconfiguration("not a valid URL");
      return null;
    }
    const isLocalHttp = url.protocol === "http:" && WEBHOOK_LOCAL_HOSTS.includes(url.hostname);
    if (url.protocol !== "https:" && !isLocalHttp) {
      reportMisconfiguration("must use https, or http on localhost");
      return null;
    }
    const secret = process.env[WEBHOOK_SECRET_ENV_VAR]?.trim() || undefined;
    return { url, secret };
  } catch {
    return null;
  }
}

/**
 * Build a deterministic event id from the event type and the values that identify it.
 *
 * @param type - Event type.
 * @param parts - Values that make the event unique.
 * @returns An id such as "evt_3f2a…".
 */
export function eventId(type: WebhookEventType, parts: readonly string[]): string {
  try {
    const digest = createHash(SERVER_HASH_ALGORITHM).update([type, ...parts].join("\n")).digest("hex");
    return `${WEBHOOK_EVENT_ID_PREFIX}${digest.slice(0, 32)}`;
  } catch {
    return `${WEBHOOK_EVENT_ID_PREFIX}${type}`;
  }
}

/**
 * Build a `check.completed` event. The id depends only on the check id.
 *
 * @param data - The finished check.
 * @returns The event envelope.
 */
export function checkCompletedEvent(data: CheckCompletedData): WebhookEnvelope<CheckCompletedData> {
  try {
    return {
      id: eventId(WEBHOOK_EVENT.checkCompleted, [data.checkId]),
      type: WEBHOOK_EVENT.checkCompleted,
      occurredAt: data.occurredAt,
      data,
    };
  } catch {
    return { id: data?.checkId, type: WEBHOOK_EVENT.checkCompleted, occurredAt: data?.occurredAt, data };
  }
}

/**
 * Build a `feedback.submitted` event. The id depends on the check id and on the feedback itself,
 * so a repeat has the same id and a changed rating has a new one.
 *
 * @param data - The feedback.
 * @returns The event envelope.
 */
export function feedbackSubmittedEvent(data: FeedbackSubmittedData): WebhookEnvelope<FeedbackSubmittedData> {
  try {
    return {
      id: eventId(WEBHOOK_EVENT.feedbackSubmitted, [
        data.checkId,
        data.rating,
        data.expected ?? "",
        data.comment ?? "",
      ]),
      type: WEBHOOK_EVENT.feedbackSubmitted,
      occurredAt: data.occurredAt,
      data,
    };
  } catch {
    return { id: data?.checkId, type: WEBHOOK_EVENT.feedbackSubmitted, occurredAt: data?.occurredAt, data };
  }
}

/**
 * Sign a webhook body.
 *
 * @param secret - WEBHOOK_SECRET.
 * @param timestamp - Unix seconds, as sent in X-Webhook-Timestamp.
 * @param body - The exact JSON text sent.
 * @returns "sha256=" followed by the hex HMAC-SHA256 of `${timestamp}.${body}`.
 */
export function signPayload(secret: string, timestamp: string, body: string): string {
  try {
    return WEBHOOK_SIGNATURE_PREFIX + createHmac(SERVER_HASH_ALGORITHM, secret).update(`${timestamp}.${body}`).digest("hex");
  } catch {
    return "";
  }
}

/**
 * Wait for a while.
 *
 * @param milliseconds - How long to wait.
 * @returns A promise that resolves after the wait.
 */
function pause(milliseconds: number): Promise<void> {
  try {
    return new Promise<void>(
      /**
       * Resolve after the wait.
       *
       * @param resolve - Settles the promise.
       */
      function wait(resolve) {
        try {
          setTimeout(resolve, milliseconds);
        } catch {
          resolve();
        }
      },
    );
  } catch {
    return Promise.resolve();
  }
}

/**
 * Make one delivery attempt. Redirects are not followed, so the target is always the configured URL.
 *
 * @param config - Where to send it.
 * @param envelope - The event.
 * @param body - The envelope as JSON.
 * @param timeoutMs - Timeout for this attempt.
 * @returns Whether it was delivered, and whether a retry could help.
 */
async function attemptDelivery(
  config: WebhookConfig,
  envelope: WebhookEnvelope<unknown>,
  body: string,
  timeoutMs: number,
): Promise<AttemptResult> {
  try {
    const headers: Record<string, string> = {
      [CONTENT_TYPE_HEADER]: JSON_CONTENT_TYPE,
      [USER_AGENT_HEADER]: WEBHOOK_USER_AGENT,
      [WEBHOOK_ID_HEADER]: envelope.id,
      [WEBHOOK_EVENT_HEADER]: envelope.type,
    };
    if (config.secret) {
      const timestamp = String(Math.floor(Date.now() / 1000));
      headers[WEBHOOK_TIMESTAMP_HEADER] = timestamp;
      headers[WEBHOOK_SIGNATURE_HEADER] = signPayload(config.secret, timestamp, body);
    }
    const response = await fetch(config.url, {
      method: "POST",
      headers,
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    await response.body?.cancel().catch(ignoreBodyError);
    if (response.ok) {
      return { delivered: true, retryable: false, status: response.status };
    }
    return { delivered: false, retryable: response.status >= 500, status: response.status };
  } catch (error) {
    const name = error instanceof Error ? error?.name : typeof error;
    return { delivered: false, retryable: true, error: name };
  }
}

/**
 * Ignore a failure to discard a response body we do not read.
 */
function ignoreBodyError(): void {
  try {
    return;
  } catch {
    return;
  }
}

/**
 * Deliver an event, with one retry. Never throws. Logs the outcome with the receiver host only,
 * never the full URL, the secret or the signature. With Supabase on, each attempt is also
 * recorded in hdon_webhook_deliveries; those writes run alongside the retry and are awaited
 * once at the end so they finish inside the same deadline.
 *
 * @param envelope - The event.
 * @param deadlineAt - Time, in milliseconds since the epoch, by which all attempts must finish.
 */
export async function deliverWebhook(envelope: WebhookEnvelope<unknown>, deadlineAt: number): Promise<void> {
  const records: Promise<void>[] = [];
  try {
    const config = readWebhookConfig();
    if (!config) {
      return;
    }
    const body = JSON.stringify(envelope);
    const logBase = { id: envelope.id, type: envelope.type, host: config.url.host };
    let last: AttemptResult = { delivered: false, retryable: false };
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      if (attempt > 1) {
        await pause(WEBHOOK_RETRY_DELAY_MS);
      }
      const timeoutMs = Math.min(WEBHOOK_TIMEOUT_MS, deadlineAt - Date.now());
      if (timeoutMs < WEBHOOK_MIN_ATTEMPT_MS) {
        last = { ...last, delivered: false, error: last.error ?? "out_of_time" };
        break;
      }
      last = await attemptDelivery(config, envelope, body, timeoutMs);
      records.push(
        recordDeliveryAttempt({
          eventId: envelope.id,
          eventType: envelope.type,
          statusCode: last.status,
          ok: last.delivered,
          attempt,
          error: last.delivered ? undefined : (last.error ?? `status_${last.status}`),
        }),
      );
      if (last.delivered) {
        console.info(LOG_EVENT.webhookDelivered, { ...logBase, status: last.status, attempt });
        return;
      }
      if (!last.retryable) {
        break;
      }
    }
    console.warn(LOG_EVENT.webhookFailed, { ...logBase, status: last.status, error: last.error });
  } catch (error) {
    console.warn(LOG_EVENT.webhookFailed, {
      id: envelope?.id,
      type: envelope?.type,
      error: error instanceof Error ? error?.name : typeof error,
    });
  } finally {
    await Promise.allSettled(records);
  }
}

/**
 * Send an event after the response has gone out. Does nothing when webhooks are off.
 *
 * @param envelope - The event.
 * @param deadlineAt - Time, in milliseconds since the epoch, by which delivery must finish.
 */
export function scheduleWebhook(envelope: WebhookEnvelope<unknown>, deadlineAt: number): void {
  try {
    if (!readWebhookConfig()) {
      return;
    }
    runAfterResponse(deliverWebhook.bind(null, envelope, deadlineAt));
  } catch {
    return;
  }
}
