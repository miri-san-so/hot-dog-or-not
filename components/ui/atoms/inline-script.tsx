"use client";

/** Props for {@link InlineScript}. */
interface InlineScriptProps {
  /** JavaScript source to run while the browser parses the page. */
  html: string;
}

/**
 * Render a script that runs before the first paint.
 * The type differs between server and client so React does not warn about
 * script tags created during client rendering; the server copy is the one that runs.
 *
 * @param props - The script source.
 * @returns The script element.
 */
export function InlineScript({ html }: InlineScriptProps) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
