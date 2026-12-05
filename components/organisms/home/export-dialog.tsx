"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type MouseEvent } from "react";
import {
  EXPORT_FILE_NAME_INVALID_PATTERN,
  EXPORT_FILE_NAME_MAX_LENGTH,
  EXPORT_FORMAT,
  EXPORT_REVOKE_DELAY_MS,
  RESULTS_TOAST_ID,
} from "@/lib/constants";
import { downloadRecords, exportFileName, type ExportFormat } from "@/lib/export-records";
import { useT } from "@/lib/i18n";
import type { CheckRecord } from "@/lib/records-store";
import { notifyResults } from "@/lib/results-notify";
import { Button, Field, SegmentedControl, TextField, type SegmentedOption } from "@/components/ui";

/** One file type offered in the dialog. */
export interface ExportChoice {
  /** The file extension without the dot, such as "csv". Also identifies the choice. */
  value: string;
  /** Name shown on the option. */
  label: string;
}

/** What the dialog exports. By default it downloads `records` as CSV or JSON. */
interface ExportSource {
  /** Records to export with the built-in CSV and JSON downloads. */
  records?: readonly CheckRecord[];
  /** Heading of the dialog. Defaults to "Export activity". */
  title?: string;
  /** File types offered, the first one selected. Defaults to CSV and JSON. */
  formats?: readonly ExportChoice[];
  /** Default file name without extension for a file type. Defaults to the dated export name. */
  getDefaultName?: (format: string) => string;
  /**
   * Does the download for the chosen file type and full file name, and reports the outcome
   * itself. Without it the dialog downloads `records` and shows the export toasts.
   */
  onDownload?: (format: string, fileName: string) => void;
}

/** Props for {@link ExportDialog}. */
export interface ExportDialogProps extends ExportSource {
  /** Whether the dialog is open. */
  isOpen: boolean;
  /** Called when the dialog closes, by any route (button, Escape, backdrop, download). */
  onClose: () => void;
}

/** Props for the form inside the dialog, which only exists while the dialog is open. */
interface ExportFormProps extends ExportSource {
  onDone: () => void;
}

/**
 * Remove characters that are not valid in a file name.
 *
 * @param rawName - Name as typed.
 * @param fallbackName - Name to use when nothing usable is left.
 * @returns A safe name without extension.
 */
function cleanFileName(rawName: string, fallbackName: string): string {
  try {
    const cleaned = (rawName ?? "")
      .replace(EXPORT_FILE_NAME_INVALID_PATTERN, "")
      .trim()
      .replace(/^\.+/, "")
      .slice(0, EXPORT_FILE_NAME_MAX_LENGTH)
      .trim();
    return cleaned || fallbackName;
  } catch {
    return fallbackName;
  }
}

/**
 * The default name for a format, without its extension.
 *
 * @param format - CSV or JSON.
 * @returns The name, such as hot-dog-checks-2026-12-05.
 */
function defaultBaseName(format: ExportFormat): string {
  try {
    return exportFileName(format).slice(0, -(format.length + 1));
  } catch {
    return "";
  }
}

/**
 * Form for the export dialog: file name, format, and the Cancel and Download buttons.
 *
 * @param props - Records to export and a callback for when the dialog should close.
 * @returns The form.
 */
function ExportForm({ records, title, formats, getDefaultName, onDownload, onDone }: ExportFormProps) {
  const translate = useT();
  const formatOptions: SegmentedOption<string>[] = formats?.length
    ? formats.map((choice) => ({ value: choice.value, label: choice.label }))
    : [
        { value: EXPORT_FORMAT.csv, label: translate("export.formatCsv") },
        { value: EXPORT_FORMAT.json, label: translate("export.formatJson") },
      ];
  const [format, setFormat] = useState<string>(formatOptions[0]?.value ?? EXPORT_FORMAT.csv);
  const [fileName, setFileName] = useState<string>(() => defaultNameFor(formatOptions[0]?.value ?? EXPORT_FORMAT.csv));
  const [isExporting, setIsExporting] = useState(false);
  const exportingRef = useRef(false);
  const formatLabelId = useId();

  /**
   * The default file name, without extension, for a file type.
   *
   * @param nextFormat - The file type.
   * @returns The name.
   */
  function defaultNameFor(nextFormat: string): string {
    try {
      return getDefaultName ? getDefaultName(nextFormat) : defaultBaseName(nextFormat as ExportFormat);
    } catch {
      return "";
    }
  }

  /**
   * Switch the file type. A name that is still the default follows the new type's default.
   *
   * @param nextFormat - The chosen file type.
   */
  function handleFormatChange(nextFormat: string): void {
    try {
      if (fileName === defaultNameFor(format)) {
        setFileName(defaultNameFor(nextFormat));
      }
      setFormat(nextFormat);
    } catch {
      // The previous file type stays.
    }
  }

  /**
   * Keep the file name as typed.
   *
   * @param event - Change event from the name field.
   */
  function handleNameChange(event: ChangeEvent<HTMLInputElement>): void {
    try {
      setFileName(event?.target?.value ?? "");
    } catch {
      // The previous name stays.
    }
  }

  /**
   * Download the records with the chosen format and name. Repeated presses while one starts are ignored.
   *
   * @param event - Submit event from the form.
   */
  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    try {
      event?.preventDefault();
      if (exportingRef.current) {
        return;
      }
      const baseName = cleanFileName(fileName, defaultNameFor(format));
      if (onDownload) {
        onDownload(format, `${baseName}.${format}`);
        onDone?.();
        return;
      }
      if (!records || records.length === 0) {
        return;
      }
      exportingRef.current = true;
      setIsExporting(true);
      try {
        downloadRecords(records, format as ExportFormat, `${baseName}.${format}`);
        notifyResults.success("exportDownloaded", undefined, { id: RESULTS_TOAST_ID.export });
      } catch {
        notifyResults.error("exportFailed", undefined, { id: RESULTS_TOAST_ID.export });
      }
      window.setTimeout(() => {
        exportingRef.current = false;
      }, EXPORT_REVOKE_DELAY_MS);
      onDone?.();
    } catch {
      exportingRef.current = false;
      setIsExporting(false);
    }
  }

  return (
    <form className="dialog__body export-dialog__form" onSubmit={handleSubmit}>
      <h3 className="dialog__title">{title ?? translate("export.title")}</h3>
      <div className="export-dialog__fields">
        <Field label={translate("export.fileName")}>
          {(control) => (
            <div className="export-dialog__name-group">
              <TextField
                {...control}
                value={fileName}
                autoComplete="off"
                spellCheck={false}
                maxLength={EXPORT_FILE_NAME_MAX_LENGTH}
                onChange={handleNameChange}
              />
              <span className="export-dialog__extension" aria-hidden="true">
                .{format}
              </span>
            </div>
          )}
        </Field>
        <div className="field">
          <span id={formatLabelId} className="field__label">
            {translate("export.format")}
          </span>
          <SegmentedControl
            name="export-format"
            labelledBy={formatLabelId}
            value={format}
            options={formatOptions}
            onChange={handleFormatChange}
          />
        </div>
      </div>
      <div className="export-dialog__footer">
        <Button type="button" onClick={onDone}>
          {translate("export.cancel")}
        </Button>
        <Button type="submit" variant="primary" aria-disabled={isExporting || undefined}>
          {translate("export.download")}
        </Button>
      </div>
    </form>
  );
}

/**
 * Modal that lets the person pick the file type and file name, then downloads: the given records
 * as CSV or JSON by default, or whatever `onDownload` produces for the offered file types.
 * A native dialog: Escape and a click on the backdrop close it, and focus returns to the opener.
 *
 * @param props - Records, open state and close callback.
 * @returns The dialog.
 */
export function ExportDialog({ isOpen, onClose, ...source }: ExportDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    try {
      const dialog = dialogRef.current;
      if (isOpen && !dialog?.open) {
        dialog?.showModal?.();
      } else if (!isOpen && dialog?.open) {
        dialog?.close?.();
      }
    } catch {
      // The dialog stays as it is.
    }
  }, [isOpen]);

  /**
   * Close the dialog when the backdrop is clicked.
   *
   * @param event - Click event from the dialog.
   */
  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>): void {
    try {
      if (event?.target === event?.currentTarget) {
        event.currentTarget?.close?.();
      }
    } catch {
      // The dialog can still be closed with Cancel or Escape.
    }
  }

  return (
    <dialog ref={dialogRef} className="dialog export-dialog" onClick={handleBackdropClick} onClose={onClose}>
      {isOpen ? <ExportForm {...source} onDone={onClose} /> : null}
    </dialog>
  );
}
