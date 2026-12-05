/**
 * Database types for the objects created by supabase/migrations/0001_hot_dog_or_not.sql,
 * written by hand in the shape the Supabase CLI generates so queries are typed without `any`.
 * Keep this in step with the migration.
 */

import type { AnalyticsReport } from "@/lib/analytics";

/** A row in hdon_checks. */
export type CheckRow = {
  id: string;
  image_sha256: string;
  verdict: string;
  probability: number;
  duration_ms: number | null;
  model: string | null;
  client_id: string | null;
  locale: string | null;
  created_at: string;
};

/** A row in hdon_feedback. */
export type FeedbackRow = {
  check_id: string;
  rating: string;
  expected: string | null;
  comment: string | null;
  created_at: string;
  updated_at: string;
};

/** The single row in hdon_branding. */
export type BrandingRow = {
  id: string;
  product_name: string | null;
  accent_color: string | null;
  logo_path: string | null;
  updated_at: string;
};

/** A row in hdon_webhook_deliveries. */
export type WebhookDeliveryRow = {
  id: string;
  event_id: string;
  event_type: string;
  status_code: number | null;
  ok: boolean;
  attempt: number;
  error: string | null;
  created_at: string;
};

/** One row returned by hdon_take_rate_limit. */
export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retry_after_seconds: number;
};

/** The public schema as seen by the service role. */
export type Database = {
  public: {
    Tables: {
      hdon_checks: {
        Row: CheckRow;
        Insert: Omit<CheckRow, "created_at" | "duration_ms" | "model" | "client_id" | "locale"> &
          Partial<Pick<CheckRow, "created_at" | "duration_ms" | "model" | "client_id" | "locale">>;
        Update: Partial<CheckRow>;
        Relationships: [];
      };
      hdon_feedback: {
        Row: FeedbackRow;
        Insert: Pick<FeedbackRow, "check_id" | "rating"> &
          Partial<Pick<FeedbackRow, "expected" | "comment" | "created_at" | "updated_at">>;
        Update: Partial<FeedbackRow>;
        Relationships: [
          {
            foreignKeyName: "hdon_feedback_check_id_fkey";
            columns: ["check_id"];
            isOneToOne: true;
            referencedRelation: "hdon_checks";
            referencedColumns: ["id"];
          },
        ];
      };
      hdon_branding: {
        Row: BrandingRow;
        Insert: Partial<BrandingRow>;
        Update: Partial<BrandingRow>;
        Relationships: [];
      };
      hdon_webhook_deliveries: {
        Row: WebhookDeliveryRow;
        Insert: Pick<WebhookDeliveryRow, "event_id" | "event_type" | "ok"> &
          Partial<Omit<WebhookDeliveryRow, "event_id" | "event_type" | "ok">>;
        Update: Partial<WebhookDeliveryRow>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      hdon_take_rate_limit: {
        Args: { p_bucket: string; p_limit: number; p_window_seconds: number };
        Returns: RateLimitResult[];
      };
      hdon_analytics: {
        Args: { p_days?: number };
        Returns: AnalyticsReport;
      };
    };
  };
};
