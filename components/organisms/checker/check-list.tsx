import type { ReactNode } from "react";
import type { CheckItem } from "@/lib/check-types";
import { issueText, percentText } from "@/lib/describe-result";
import { isRetryable } from "@/lib/use-photo-check";
import { useT, type Translate } from "@/lib/i18n";
import { Button } from "@/components/ui/atoms/button";

/** Props for {@link CheckList}. */
interface CheckListProps {
  /** Every photo, in the order it was added. */
  items: CheckItem[];
  /** Checks one failed or cancelled photo again. */
  onRetry: (id: number) => void;
  /** Extra controls for a finished row, such as feedback buttons. Only called for `done` items. */
  renderActions?: (item: CheckItem) => ReactNode;
}

/** Props for {@link CheckRow}. */
interface CheckRowProps {
  item: CheckItem;
  onRetry: (id: number) => void;
  renderActions?: (item: CheckItem) => ReactNode;
}

/**
 * The status of a photo in words, so it never depends on colour.
 *
 * @param item - The photo.
 * @param translate - Translate function for the active locale.
 * @returns The verdict for finished photos, otherwise the status.
 */
function statusLabel(item: CheckItem, translate: Translate): string {
  try {
    if (item.status === "done" && item.result) {
      return translate(`verdict.${item.result.verdict}`);
    }
    if (item.status === "checking") {
      return translate("check.statusChecking");
    }
    if (item.status === "error") {
      return translate("check.statusError");
    }
    if (item.status === "cancelled") {
      return translate("check.statusCancelled");
    }
    return translate("check.statusQueued");
  } catch {
    return translate("check.statusQueued");
  }
}

/**
 * One photo in the list: thumbnail, status in words, file name, and either the
 * likelihood or a way to try again.
 *
 * @param props - The photo and the retry action.
 * @returns The row.
 */
function CheckRow({ item, onRetry, renderActions }: CheckRowProps) {
  const translate = useT();
  /**
   * Check this photo again.
   */
  function handleRetry(): void {
    try {
      onRetry(item.id);
    } catch {
      // The button can be pressed again.
    }
  }

  const retryLabel = item.fileName ? translate("check.retryItemLabel", { fileName: item.fileName }) : undefined;

  return (
    <li className="earlier__row" data-status={item.status}>
      {item.previewUrl ? (
        // A local blob preview; next/image cannot optimise it. The file name beside it describes it.
        // eslint-disable-next-line @next/next/no-img-element
        <img className="earlier__thumb" src={item.previewUrl} alt="" />
      ) : (
        <span className="earlier__thumb" aria-hidden="true" />
      )}
      <div className="earlier__text">
        <span className="earlier__verdict">{statusLabel(item, translate)}</span>
        {item.fileName && <span className="earlier__name">{item.fileName}</span>}
        {item.status === "error" && <span className="earlier__detail">{issueText(item.error)}</span>}
      </div>
      {item.status === "done" && item.result && (
        <span className="earlier__percent">{percentText(item.result.probability)}</span>
      )}
      {item.status === "done" && renderActions && <div className="earlier__slot">{renderActions(item)}</div>}
      {isRetryable(item) && (
        <Button className="earlier__action" aria-label={retryLabel} onClick={handleRetry}>
          {translate("check.tryAgain")}
        </Button>
      )}
    </li>
  );
}

/**
 * Every photo added on this page with its status or verdict. Takes the items as
 * props so other features (export, feedback) can reuse it with the same data.
 *
 * @param props - Items and the retry action.
 * @returns The list, or null when there are no items.
 */
export function CheckList({ items, onRetry, renderActions }: CheckListProps) {
  const translate = useT();
  if (!items?.length) {
    return null;
  }

  return (
    <section className="earlier" aria-labelledby="check-list-title">
      <h2 id="check-list-title" className="earlier__title">
        {translate("check.listTitle")}
      </h2>
      <ul className="earlier__list">
        {items.map((item) => (
          <CheckRow key={item.id} item={item} onRetry={onRetry} renderActions={renderActions} />
        ))}
      </ul>
    </section>
  );
}
