"use client";

import { Button, Card, Heading } from "@/components/ui";
import { TOUR_TARGET_IDS } from "@/components/organisms/tour/tour-steps";
import { CloseIcon } from "@/components/ui/atoms/icons";
import { formatNumber } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n";

/** A photo that has been chosen but not sent for checking yet. */
export interface StagedPhoto {
  /** Unique among the photos staged on this page. */
  id: number;
  /** The chosen file. */
  file: File;
  /** Local object URL for the thumbnail. Revoked by the owner when the photo leaves the list. */
  previewUrl: string;
}

/** Props for {@link StagedPhotos}. */
export interface StagedPhotosProps {
  /** Photos waiting for the person to start the check, in the order they were added. */
  photos: readonly StagedPhoto[];
  /** Id for the panel heading, so the region can be labelled by it. */
  titleId: string;
  /** Takes one photo out of the list. */
  onRemove: (id: number) => void;
  /** Opens the file picker to choose a new set, replacing this one. */
  onUploadAgain: () => void;
  /** Sends the listed photos for checking. */
  onCheck: () => void;
}

/**
 * The chosen photos before they are checked: a thumbnail each with a remove button, and the two
 * actions "Upload again" and "Check N images". Takes the place of the upload bar while photos
 * are waiting.
 *
 * @param props - The staged photos and their actions.
 * @returns The staged photos panel.
 */
export function StagedPhotos({ photos, titleId, onRemove, onUploadAgain, onCheck }: StagedPhotosProps) {
  const translate = useT();
  const count = photos?.length ?? 0;
  const formattedCount = formatNumber(count);
  const unnamed = translate("home.pick.unnamed");

  return (
    <Card as="section" sunken className="check-panel" data-tour={TOUR_TARGET_IDS.upload} aria-labelledby={titleId}>
      <div className="check-panel__header">
        <Heading level={2} size="subtitle" id={titleId}>
          {count === 1 ? translate("home.stagedOne") : translate("home.stagedOther", { count: formattedCount })}
        </Heading>
        <div className="check-panel__actions">
          <Button onClick={onUploadAgain}>{translate("home.uploadAgain")}</Button>
          <Button variant="primary" onClick={onCheck}>
            {count === 1 ? translate("home.checkOne") : translate("home.checkOther", { count: formattedCount })}
          </Button>
        </div>
      </div>
      <ul className="check-panel__tiles">
        {photos.map((photo) => (
          <li key={photo.id} className="photo-tile">
            {/* A local blob preview; next/image cannot optimise it. The remove button names the file. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="photo-tile__image" src={photo.previewUrl} alt="" />
            <button
              type="button"
              className="photo-tile__remove"
              aria-label={translate("home.removeImage", { fileName: photo?.file?.name || unnamed })}
              onClick={() => onRemove(photo.id)}
            >
              <CloseIcon className="photo-tile__remove-icon" />
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
