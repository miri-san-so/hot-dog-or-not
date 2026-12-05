/**
 * The seam between the classify pipeline and the model providers (Jev, and the OpenAI backup).
 * Everything after a provider answers (cache, in-flight sharing, checkId, storage, webhooks)
 * only sees a ProviderAnswer and does not care which provider produced it.
 */

import type { PROVIDER } from "@/lib/constants";
import type { Rejection } from "@/lib/server/responses";

/** Name of a provider. */
export type ProviderName = (typeof PROVIDER)[keyof typeof PROVIDER];

/** A validated answer from a provider. */
export interface ProviderAnswer {
  /** Probability from 0 to 1 that the photo shows a hot dog. */
  probability: number;
  /** Model that answered, when the provider reported it. */
  model?: string;
  provider: ProviderName;
  /** Provider request id, for logs. */
  requestId?: string;
}

/**
 * Who a failure belongs to.
 * - `input`: the upload itself was refused (bad image). Never falls back.
 * - `provider`: the provider failed (timeout, connection, overload, rate limit, auth, bad answer). May fall back.
 * - `aborted`: every browser waiting for the call went away. Never falls back.
 */
export type ProviderFailureKind = "input" | "provider" | "aborted";

/** A provider failure, with what to tell the browser if nothing else answers. */
export class ProviderError extends Error {
  /** Who the failure belongs to. */
  readonly kind: ProviderFailureKind;
  /** Short failure class for logs, such as "timeout", "connection", "overloaded", "auth". */
  readonly failureClass: string;
  /** The response to send when this is the final failure. */
  readonly rejection: Rejection;

  /**
   * Create the error.
   *
   * @param kind - Who the failure belongs to.
   * @param failureClass - Short failure class for logs.
   * @param rejection - The response to send when this is the final failure.
   */
  constructor(kind: ProviderFailureKind, failureClass: string, rejection: Rejection) {
    super(failureClass);
    try {
      this.name = "ProviderError";
      this.kind = kind;
      this.failureClass = failureClass;
      this.rejection = rejection;
    } catch {
      this.kind = kind;
      this.failureClass = failureClass;
      this.rejection = rejection;
    }
  }
}

/** A model that can answer the hot dog question for one photo. */
export interface ClassifierProvider {
  readonly name: ProviderName;
  /**
   * Classify one photo whose bytes have already been validated.
   *
   * @param bytes - JPEG or PNG bytes.
   * @param mimeType - "image/jpeg" or "image/png", from the bytes.
   * @param signal - Cancels the call when every waiting browser has gone away.
   * @param budgetMs - Longest this call may take in total, in milliseconds.
   * @param photo - Short photo fingerprint for logs.
   * @returns The answer. Throws a ProviderError on failure.
   */
  classify(
    bytes: Uint8Array,
    mimeType: string,
    signal: AbortSignal,
    budgetMs: number,
    photo?: string,
  ): Promise<ProviderAnswer>;
}
