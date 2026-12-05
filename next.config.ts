import type { NextConfig } from "next";

/**
 * Security headers sent with every page, API route and static file.
 * Kept in this file because next.config.ts is loaded before the app is built.
 *
 * The Content-Security-Policy only sets frame-ancestors. The app relies on inline pre-paint
 * scripts and inline brand styles, so a full script and style policy would need nonces; that is
 * not done yet. Nothing here limits images (blob:, data: and the Supabase storage logo URL stay
 * allowed) or speech synthesis.
 */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

/**
 * Sample photos in public/mock keep stable file names, so they are not marked immutable: a day
 * of fresh cache, then a week in which a stale copy may show while the browser revalidates.
 * Without this, public/ files are sent with "public, max-age=0" and revalidated on every view.
 */
const MOCK_PHOTO_HEADERS = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,

  /**
   * Apply the security headers to every path, and a day-long cache to the sample photos.
   *
   * @returns The rule covering all paths and the rule for the sample photos.
   */
  async headers() {
    try {
      return [
        { source: "/:path*", headers: SECURITY_HEADERS },
        { source: "/mock/:path*", headers: MOCK_PHOTO_HEADERS },
      ];
    } catch {
      return [];
    }
  },
};

export default nextConfig;
