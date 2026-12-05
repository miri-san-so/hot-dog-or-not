/**
 * Circuit breaker for the primary provider (Jev), used only when a backup is configured.
 * After JEV_BREAKER_FAILURE_THRESHOLD provider-side failures in a row, Jev is skipped for
 * JEV_BREAKER_COOLDOWN_MS and requests go straight to the backup. After the cool-down the next
 * request tries Jev again: a success closes the breaker, a failure opens it for another cool-down.
 * Per instance and in memory, like the other limiters.
 */

import { JEV_BREAKER_COOLDOWN_MS, JEV_BREAKER_FAILURE_THRESHOLD } from "@/lib/constants";

/** Consecutive-failure breaker. */
export class CircuitBreaker {
  private readonly threshold: number;
  private readonly cooldownMs: number;
  private consecutiveFailures = 0;
  private openUntil = 0;

  /**
   * Create a breaker.
   *
   * @param threshold - Failures in a row that open it.
   * @param cooldownMs - How long it stays open, in milliseconds.
   */
  constructor(threshold: number, cooldownMs: number) {
    try {
      this.threshold = Math.max(1, Math.floor(threshold));
      this.cooldownMs = Math.max(0, Math.floor(cooldownMs));
    } catch {
      this.threshold = 1;
      this.cooldownMs = 0;
    }
  }

  /**
   * Whether calls should be skipped right now.
   *
   * @param now - Current time in milliseconds.
   * @returns True while the breaker is open.
   */
  isOpen(now: number): boolean {
    try {
      return now < this.openUntil;
    } catch {
      return false;
    }
  }

  /**
   * Record a successful call, which closes the breaker.
   */
  recordSuccess(): void {
    try {
      this.consecutiveFailures = 0;
      this.openUntil = 0;
    } catch {
      return;
    }
  }

  /**
   * Record a provider-side failure. Opens the breaker when the threshold is reached.
   *
   * @param now - Current time in milliseconds.
   * @returns True when this failure opened the breaker.
   */
  recordFailure(now: number): boolean {
    try {
      this.consecutiveFailures += 1;
      if (this.consecutiveFailures >= this.threshold) {
        this.consecutiveFailures = 0;
        this.openUntil = now + this.cooldownMs;
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }
}

/** The breaker for Jev on this instance. */
export const jevBreaker = new CircuitBreaker(JEV_BREAKER_FAILURE_THRESHOLD, JEV_BREAKER_COOLDOWN_MS);
