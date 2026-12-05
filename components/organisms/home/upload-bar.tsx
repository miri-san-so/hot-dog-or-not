"use client";

import { useState, type DragEvent } from "react";
import { Button, Card } from "@/components/ui";
import { TOUR_TARGET_IDS } from "@/components/organisms/tour/tour-steps";
import type { PhotoPick } from "@/lib/check-types";
import { useT } from "@/lib/i18n";
import { pickFromDrop } from "@/lib/pick-photo";

/** Props for {@link UploadBar}. */
export interface UploadBarProps {
  /** False when the browser is known to be offline. */
  isOnline: boolean;
  /** Opens the file picker. */
  onChoose: () => void;
  /** Receives whatever the person dropped. */
  onPick: (pick: PhotoPick) => void;
}

/**
 * Full-width upload bar. The whole bar is the drop target; the button opens the file picker
 * (several images at once). Pasting works anywhere on the page through the photo check hook.
 * What happened to the offered files is shown in the Current check card, not here.
 *
 * @param props - Online state and handlers.
 * @returns The bar.
 */
export function UploadBar({ isOnline, onChoose, onPick }: UploadBarProps) {
  const translate = useT();
  const [isDragging, setIsDragging] = useState(false);

  /**
   * Show the drop highlight while files are dragged over the bar.
   *
   * @param event - Drag event.
   */
  function handleDragOver(event: DragEvent<HTMLElement>): void {
    try {
      event.preventDefault();
      if (!isDragging) {
        setIsDragging(true);
      }
    } catch {
      // The highlight is cosmetic.
    }
  }

  /**
   * Remove the drop highlight when the files leave the bar.
   *
   * @param event - Drag event.
   */
  function handleDragLeave(event: DragEvent<HTMLElement>): void {
    try {
      if (event.currentTarget?.contains(event.relatedTarget as Node | null)) {
        return;
      }
      setIsDragging(false);
    } catch {
      setIsDragging(false);
    }
  }

  /**
   * Pass on the photos dropped on the bar.
   *
   * @param event - Drop event.
   */
  function handleDrop(event: DragEvent<HTMLElement>): void {
    try {
      event.preventDefault();
      setIsDragging(false);
      onPick(pickFromDrop(event?.dataTransfer));
    } catch {
      onPick({ photos: [], notices: [{ code: "noPhotoFound" }] });
    }
  }

  return (
    <Card
      as="section"
      sunken
      className="upload-bar"
      data-tour={TOUR_TARGET_IDS.upload}
      aria-label={translate("home.uploadRegion")}
      data-dragging={isDragging ? "" : undefined}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="upload-bar__row">
        <div className="upload-bar__text">
          <p className="upload-bar__prompt">{translate("home.uploadPrompt")}</p>
          <p className="upload-bar__note">{translate("privacy")}</p>
          {isOnline ? null : <p className="upload-bar__note">{translate("check.offlineNote")}</p>}
        </div>
        <Button variant="primary" onClick={onChoose}>
          {translate("home.newClassification")}
        </Button>
      </div>
    </Card>
  );
}
