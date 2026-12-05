/** Props for {@link BrandLogo}. */
interface BrandLogoProps {
  /** Logo source (a data URL or a path in /public), or `null` for the built-in mark. */
  src: string | null;
  /** Class for the image or the built-in mark. */
  className?: string;
}

/**
 * The logo, or the built-in mark when there is none.
 * Custom logos, including SVG, are only ever rendered through <img> so they cannot run script.
 * The logo sits next to the product name, so it is decorative and has empty alt text.
 *
 * @param props - Logo source and class.
 * @returns The logo element.
 */
export function BrandLogo({ src, className }: BrandLogoProps) {
  if (src) {
    // Logos are tiny data URLs or local files, so next/image optimisation adds nothing here.
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={className} src={src} alt="" decoding="async" />;
  }
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <path
        d="M7 17c2.2-4 4.4-4 6 0s3.8 4 6 0 3.8-4 6 0"
        fill="none"
        stroke="var(--on-accent)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
