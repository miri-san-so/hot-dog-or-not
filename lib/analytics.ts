/**
 * Contract for GET /api/analytics, shared by the browser and the server. Types only; no server-only imports.
 * `analytics` is the jsonb returned by the hdon_analytics database function, passed through as is,
 * so its keys are snake_case and verdict keys match VERDICT values.
 */

import type { DATA_SOURCE } from "@/lib/constants";
import type { ApiFailure } from "@/lib/verdict";

/** Counts per verdict. */
export type VerdictCounts = {
  "hot-dog": number;
  "not-hot-dog": number;
  unsure: number;
};

/** One UTC day in the analytics window. */
export type AnalyticsDay = {
  /** UTC date as YYYY-MM-DD. */
  date: string;
  checks: number;
  hot_dog: number;
  not_hot_dog: number;
  unsure: number;
};

/** Numbers for the last `days` UTC days, today included. */
export type AnalyticsReport = {
  days: number;
  /** First day of the window, YYYY-MM-DD. */
  from: string;
  /** Last day of the window, YYYY-MM-DD. */
  to: string;
  total_checks: number;
  verdicts: VerdictCounts;
  /** Null when there were no checks. */
  avg_probability: number | null;
  duration_ms: { median: number | null; p95: number | null };
  feedback: {
    total: number;
    up: number;
    down: number;
    /** Share of feedback that was "up", from 0 to 1. Null when there was none. */
    agreement_rate: number | null;
    expected_among_down: {
      "hot-dog": number;
      "not-hot-dog": number;
      other: number;
      unspecified: number;
    };
  };
  daily: AnalyticsDay[];
};

/** Where the numbers came from. "none" means shared storage is off; use local numbers instead. */
export type DataSource = (typeof DATA_SOURCE)[keyof typeof DATA_SOURCE];

/** Body returned when shared analytics are available. */
export type AnalyticsAvailable = { ok: true; source: "supabase"; analytics: AnalyticsReport };

/** Body returned when shared storage is off. */
export type AnalyticsUnavailable = { ok: true; source: "none" };

/** Any body GET /api/analytics can return. */
export type AnalyticsResponse = AnalyticsAvailable | AnalyticsUnavailable | ApiFailure;
