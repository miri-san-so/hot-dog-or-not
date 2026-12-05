/**
 * Default brand for this deployment. This is the single place a deployer changes to re-skin the app.
 *
 * - productName: shown in the header and used as the page title.
 * - description: used for page metadata.
 * - logoPath: a file in /public (for example "/logo.svg"), or null to use the built-in mark.
 * - accent: brand colour for the logo mark and the "Hot dog" verdict. Six digit hex, such as "#3805f0".
 * - negative: colour for the "Not hot dog" verdict. Six digit hex.
 *
 * Text colours on the accent and negative are worked out automatically so they always meet
 * WCAG AA contrast (4.5:1). Fonts are loaded with next/font in app/layout.tsx and feed the
 * --brand-font-* tokens in app/globals.css.
 *
 * People can still change the name, logo, and accent for their own browser in display settings;
 * "Reset branding" brings them back to these values.
 *
 * This file must not import anything so lib/constants.ts can derive APP_NAME from it.
 */

/** Shape of the deployer brand settings. */
export interface BrandConfig {
  /** Product name shown in the header and page title. */
  readonly productName: string;
  /** Short description used for page metadata. */
  readonly description: string;
  /** Path of a logo file in /public, or null for the built-in mark. */
  readonly logoPath: string | null;
  /** Accent colour as a six digit hex value. */
  readonly accent: string;
  /** Negative colour as a six digit hex value. */
  readonly negative: string;
}

/** The default brand for this deployment. */
export const DEFAULT_BRAND: BrandConfig = {
  productName: "Hot Dog or Not",
  description: "Add a photo and find out whether it shows a hot dog.",
  logoPath: null,
  accent: "#3805f0",
  negative: "#c2331f",
};
