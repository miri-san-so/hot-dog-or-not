/**
 * Contract for /api/branding and /api/branding/logo, shared by the browser and the server.
 * Types only; no server-only imports.
 */

import type { DataSource } from "@/lib/analytics";
import type { ApiFailure } from "@/lib/verdict";

/** Branding shared by everyone using this deployment. A null field means "use the app default". */
export type SharedBranding = {
  productName: string | null;
  /** Six digit hex colour such as "#3805f0". */
  accentColor: string | null;
  /** Public URL of the shared logo, with a version parameter that changes when branding changes. */
  logoUrl: string | null;
};

/** Body returned by GET /api/branding. `branding` is null when shared storage is off. */
export type BrandingReadSuccess = {
  ok: true;
  source: DataSource;
  branding: SharedBranding | null;
  /** True when changes need the X-Admin-Token header. */
  requiresAdminToken: boolean;
};

/**
 * JSON body for PUT /api/branding. Leave a field out to keep it, send null to clear it.
 * `logoPath` only accepts null or a path returned by this server; upload logos through POST /api/branding/logo.
 */
export type BrandingUpdateRequest = {
  productName?: string | null;
  accentColor?: string | null;
  logoPath?: string | null;
};

/** Body returned by PUT and DELETE /api/branding and POST /api/branding/logo. */
export type BrandingWriteSuccess = { ok: true; branding: SharedBranding };

/** Any body GET /api/branding can return. */
export type BrandingReadResponse = BrandingReadSuccess | ApiFailure;

/** Any body the branding write routes can return. */
export type BrandingWriteResponse = BrandingWriteSuccess | ApiFailure;
