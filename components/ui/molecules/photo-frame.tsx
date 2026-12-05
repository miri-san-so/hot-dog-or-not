"use client";

import { useState } from "react";
import { Skeleton } from "@/components/ui/atoms/skeleton";
import { PHOTO_STATUS } from "@/lib/constants";

/** Props for {@link PhotoFrame}. */
export interface PhotoFrameProps {
  /** Address of the photo: a data URL or a file from public/. */
  src: string;
  /** Text alternative. Empty for a decorative photo. */
  alt?: string;
  /** Class name for the image, which should fill the positioned parent. */
  className?: string;
  /** Whether the browser may wait to load the photo until it is near the screen. Defaults to "eager". */
  loading?: "lazy" | "eager";
}

/** What is known about one address: the address itself, so a new photo starts over without an effect. */
interface PhotoState {
  src: string;
  status: (typeof PHOTO_STATUS)[keyof typeof PHOTO_STATUS];
}

/**
 * A photo that fills its positioned parent. Until the image has loaded a skeleton sweep covers the
 * area; then the image fades in. An image that was already cached shows at once, with no skeleton
 * and no fade. A broken image leaves the parent's plain background, with no endless sweep. The
 * parent decides the size, so nothing moves when the image arrives.
 *
 * @param props - Photo frame props.
 * @returns The skeleton and the image, as siblings.
 */
export function PhotoFrame({ src, alt = "", className, loading = "eager" }: PhotoFrameProps) {
  const [state, setState] = useState<PhotoState>({ src, status: PHOTO_STATUS.loading });
  // A new src starts again from loading, without waiting for an effect.
  const status = state.src === src ? state.status : PHOTO_STATUS.loading;

  /**
   * Ref callback: an image that is already complete when it mounts was cached, so it is shown at
   * once with no skeleton and no fade. Runs before the first paint.
   *
   * @param node - The image element, or null when it unmounts.
   */
  function attachImage(node: HTMLImageElement | null): void {
    try {
      if (node?.complete && status === PHOTO_STATUS.loading) {
        setState({ src, status: (node.naturalWidth ?? 0) > 0 ? PHOTO_STATUS.ready : PHOTO_STATUS.failed });
      }
    } catch {
      // The load event settles the state instead.
    }
  }

  /**
   * The image arrived after the first paint: fade it in.
   */
  function handleLoad(): void {
    try {
      setState((previous) => (previous.src === src && previous.status === PHOTO_STATUS.ready ? previous : { src, status: PHOTO_STATUS.loaded }));
    } catch {
      // The skeleton stays until the next load event.
    }
  }

  /**
   * The image could not load: stop the sweep and leave the plain background.
   */
  function handleError(): void {
    try {
      setState({ src, status: PHOTO_STATUS.failed });
    } catch {
      // The skeleton stays.
    }
  }

  return (
    <>
      {status === PHOTO_STATUS.loading ? (
        <span className="photo-frame__skeleton" aria-hidden="true">
          <Skeleton shape="block" />
        </span>
      ) : null}
      {/* A small local data URL or /public file; next/image adds nothing here. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={attachImage}
        className={className}
        data-photo-status={status}
        src={src}
        alt={alt}
        loading={loading}
        decoding="async"
        onLoad={handleLoad}
        onError={handleError}
      />
    </>
  );
}
