import type { CSSProperties } from "react";
import type { Metadata, Viewport } from "next";
import { DM_Sans } from "next/font/google";
import { InlineScript } from "@/components/ui/atoms/inline-script";
import { AppToaster } from "@/components/organisms/toast/app-toaster";
import { AppShell } from "@/components/organisms/shell/app-shell";
import { DEFAULT_USER_NAME, SIDEBAR_BOOT_SCRIPT } from "@/components/organisms/shell/shell-constants";
import { DEFAULT_BRAND } from "@/lib/brand";
import { getDefaultBrandTokens } from "@/lib/brand-color";
import { BRAND_BOOT_SCRIPT } from "@/lib/brand-boot";
import { DARK_SCHEME_QUERY, LIGHT_SCHEME_QUERY, THEME_COLOR } from "@/lib/constants";
import { DISPLAY_BOOT_SCRIPT } from "@/lib/display-preferences";
import { DEFAULT_LOCALE, LOCALE_BOOT_SCRIPT } from "@/lib/i18n/core";
import "./globals.css";

/*
 * Font. DM Sans is loaded once as a variable font (weights 100 to 1000) and sets --font-noto-sans
 * (the variable keeps its original name so the token files do not change)
 * on <html>. app/styles/tokens/primitives.css maps it to --font-display and --font-interface, which
 * feed the --brand-font-* tokens in app/styles/tokens/semantic.css. Headings and body share the
 * family; hierarchy comes from weight, size and tracking. latin-ext covers German and Italian.
 * adjustFontFallback (the default, set explicitly) generates a metric-matched local fallback so the
 * swap from the fallback to DM Sans does not shift layout. To change the typeface, swap this
 * next/font call and keep the variable name.
 */
const brandSans = DM_Sans({
  variable: "--font-noto-sans",
  subsets: ["latin", "latin-ext"],
  weight: "variable",
  style: ["normal"],
  display: "swap",
  adjustFontFallback: true,
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
});

export const metadata: Metadata = {
  title: DEFAULT_BRAND.productName,
  description: DEFAULT_BRAND.description,
};

/** Brand colour tokens from lib/brand.ts, set on <html> so they override the fallbacks in globals.css. */
const brandStyle = getDefaultBrandTokens() as CSSProperties;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: LIGHT_SCHEME_QUERY, color: THEME_COLOR.light },
    { media: DARK_SCHEME_QUERY, color: THEME_COLOR.dark },
  ],
};

/**
 * Root layout. Loads the fonts, sets the brand colours from lib/brand.ts, and applies saved
 * display settings, branding and the sidebar state before the first paint. Wraps every page in the
 * dashboard AppShell with the signed-in user (BASIC_AUTH_USER, default "hotdog"), and mounts the one
 * notification toaster.
 *
 * @param props - Layout props carrying the page content.
 * @returns The document shell.
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  const currentUser = {
    name: process.env.BASIC_AUTH_USER?.trim() || DEFAULT_USER_NAME,
    canSignOut: Boolean(process.env.BASIC_AUTH_PASSWORD?.trim()),
  };
  return (
    <html
      lang={DEFAULT_LOCALE}
      className={brandSans.variable}
      style={brandStyle}
      suppressHydrationWarning
    >
      <body>
        <InlineScript html={DISPLAY_BOOT_SCRIPT} />
        <InlineScript html={BRAND_BOOT_SCRIPT} />
        <InlineScript html={LOCALE_BOOT_SCRIPT} />
        <InlineScript html={SIDEBAR_BOOT_SCRIPT} />
        <AppShell user={currentUser}>{children}</AppShell>
        <AppToaster />
      </body>
    </html>
  );
}
