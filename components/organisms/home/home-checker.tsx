"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { CheckAnnouncer } from "@/components/organisms/checker/check-announcer";
import { showEventToast } from "@/components/organisms/checker/check-event-toast";
import { CheckResults } from "@/components/organisms/home/check-results";
import { PickSummary } from "@/components/organisms/home/pick-summary";
import { StagedPhotos, type StagedPhoto } from "@/components/organisms/home/staged-photos";
import { UploadBar } from "@/components/organisms/home/upload-bar";
import type { CheckItem, CheckNotice, PhotoPick, PickOutcome } from "@/lib/check-types";
import { pickFromInput } from "@/lib/pick-photo";
import { usePhotoCheck } from "@/lib/use-photo-check";

/** Props for {@link HomeChecker}. */
export interface HomeCheckerProps {
  /** Called once per photo when it gets an answer, to record it. */
  onItemFinished: (item: CheckItem) => void;
}

/**
 * Release the object URLs of staged photos that are leaving the list.
 *
 * @param photos - The photos being dropped.
 */
function revokePreviews(photos: readonly StagedPhoto[]): void {
  try {
    photos.forEach((photo) => {
      try {
        URL.revokeObjectURL(photo?.previewUrl);
      } catch {
        // The URL is released when the page closes.
      }
    });
  } catch {
    // The URLs are released when the page closes.
  }
}

/**
 * The checker as presented on Home, in three steps. The upload bar takes photos from the picker,
 * a drop or a paste. The chosen photos are then listed as thumbnails, where each can be removed,
 * until the person presses "Check N images". The run then shows as a panel of tiles with a
 * verdict tag each, under the upload bar. Files that were offered but cannot be checked are
 * listed by reason. All queue behaviour stays in usePhotoCheck.
 *
 * @param props - Where finished photos are reported.
 * @returns The upload bar or the staged photos, then the results panel.
 */
export function HomeChecker({ onItemFinished }: HomeCheckerProps) {
  const stagedTitleId = useId();
  const resultsTitleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const stagedIdRef = useRef(0);
  const replaceOnPickRef = useRef(false);
  const [staged, setStaged] = useState<StagedPhoto[]>([]);
  const [stagedNotices, setStagedNotices] = useState<CheckNotice[]>([]);
  const stagedRef = useRef<StagedPhoto[]>([]);
  const { items, summary, actions } = usePhotoCheck({ onEvent: showEventToast, onItemFinished, onPastePick: stagePick });
  const [dismissedPick, setDismissedPick] = useState<PickOutcome | null>(null);
  const lastPick = summary.lastPick;
  const isPickShown = Boolean(lastPick) && lastPick !== dismissedPick && summary.notices.length > 0;
  const runItems = items.filter((item) => item?.runId === summary.run?.id);
  const isResultsShown = runItems.length > 0 || isPickShown;

  useEffect(() => {
    stagedRef.current = staged;
  }, [staged]);

  useEffect(() => {
    return () => {
      revokePreviews(stagedRef.current);
    };
  }, []);

  /**
   * Hold the offered photos until the person starts the check. A pick with no photo in it goes
   * straight to the queue, which reports why nothing could be checked.
   *
   * @param pick - Photos and messages from the picker, a drop or a paste.
   */
  function stagePick(pick: PhotoPick): void {
    try {
      const photos = pick?.photos ?? [];
      const notices = pick?.notices ?? [];
      if (photos.length === 0) {
        if (notices.length > 0) {
          actions.addPhotos(pick);
        }
        return;
      }
      const isReplacing = replaceOnPickRef.current;
      replaceOnPickRef.current = false;
      const added: StagedPhoto[] = photos.map((file) => {
        stagedIdRef.current += 1;
        return { id: stagedIdRef.current, file, previewUrl: URL.createObjectURL(file) };
      });
      if (isReplacing) {
        revokePreviews(stagedRef.current);
        setStaged(added);
        setStagedNotices(notices);
        return;
      }
      setStaged((current) => [...current, ...added]);
      setStagedNotices((current) => [...current, ...notices]);
    } catch {
      actions.addPhotos(pick);
    }
  }

  /**
   * Open the file picker.
   */
  function handleChoose(): void {
    try {
      inputRef.current?.click();
    } catch {
      // The picker could not open; the button can be pressed again.
    }
  }

  /**
   * Open the file picker to choose a new set. The staged photos are replaced only once new ones
   * are chosen, so closing the picker keeps the current set.
   */
  function handleUploadAgain(): void {
    try {
      replaceOnPickRef.current = true;
      inputRef.current?.click();
    } catch {
      replaceOnPickRef.current = false;
    }
  }

  /**
   * Pass on the files chosen in the picker. Closing the picker without choosing does nothing.
   *
   * @param event - Change event from the file input.
   */
  function handleInputChange(event: ChangeEvent<HTMLInputElement>): void {
    try {
      const pick = pickFromInput(event?.target?.files);
      if (event?.target) {
        event.target.value = "";
      }
      if (pick.photos.length === 0 && pick.notices.length === 0) {
        return;
      }
      stagePick(pick);
    } catch {
      actions.addPhotos({ photos: [], notices: [{ code: "noPhotoFound" }] });
    }
  }

  /**
   * Take one photo out of the staged list.
   *
   * @param id - The staged photo's id.
   */
  function handleRemoveStaged(id: number): void {
    try {
      revokePreviews(staged.filter((photo) => photo.id === id));
      setStaged((current) => current.filter((photo) => photo.id !== id));
    } catch {
      // The photo stays in the list.
    }
  }

  /**
   * Send the staged photos for checking and clear the staged list.
   */
  function handleCheck(): void {
    try {
      if (staged.length === 0) {
        return;
      }
      actions.addPhotos({ photos: staged.map((photo) => photo.file), notices: stagedNotices });
      revokePreviews(staged);
      setStaged([]);
      setStagedNotices([]);
    } catch {
      // The photos stay staged; the button can be pressed again.
    }
  }

  /**
   * Hide the summary of skipped files. Valid checks carry on.
   */
  function handleDismissPick(): void {
    try {
      setDismissedPick(lastPick);
    } catch {
      // The summary stays.
    }
  }

  return (
    <>
      <CheckAnnouncer summary={summary} />
      {staged.length > 0 ? (
        <StagedPhotos
          photos={staged}
          titleId={stagedTitleId}
          onRemove={handleRemoveStaged}
          onUploadAgain={handleUploadAgain}
          onCheck={handleCheck}
        />
      ) : (
        <UploadBar isOnline={summary.isOnline} onChoose={handleChoose} onPick={stagePick} />
      )}
      <input
        ref={inputRef}
        className="visually-hidden"
        type="file"
        accept="image/*"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        onChange={handleInputChange}
      />
      {isResultsShown ? (
        <CheckResults items={runItems} summary={summary} actions={actions} titleId={resultsTitleId}>
          {isPickShown && lastPick ? (
            <PickSummary
              outcome={lastPick}
              notices={summary.notices}
              onAddMore={handleChoose}
              onDismiss={handleDismissPick}
            />
          ) : null}
        </CheckResults>
      ) : null}
    </>
  );
}
