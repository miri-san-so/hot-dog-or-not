import type { ReactNode } from "react";

/** Props for {@link EmptyState}. */
export interface EmptyStateProps {
  /** Optional short heading. */
  title?: ReactNode;
  /** The message explaining why there is nothing to show. */
  children: ReactNode;
  /** Optional call to action, such as a button. */
  action?: ReactNode;
  /** Extra class names appended to the state. */
  className?: string;
}

/**
 * Placeholder shown when a list or view has no content.
 *
 * @example
 * <EmptyState title={copy.title} action={<Button>{copy.add}</Button>}>
 *   {copy.message}
 * </EmptyState>
 */
export function EmptyState({ title, children, action, className }: EmptyStateProps) {
  const classes = className ? `empty-state ${className}` : "empty-state";
  return (
    <div className={classes}>
      {title ? <p className="empty-state__title">{title}</p> : null}
      <p className="empty-state__message">{children}</p>
      {action ? <div className="empty-state__action">{action}</div> : null}
    </div>
  );
}
