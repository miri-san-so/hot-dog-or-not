"use client";

import type { DragEvent, ReactNode } from "react";

/** Props for {@link FileDropTarget}. */
export interface FileDropTargetProps {
  /** True while a file is dragged over the target. */
  dragging: boolean;
  /** Called when a drag enters the target. */
  onDragEnter?: (event: DragEvent<HTMLDivElement>) => void;
  /** Called while a drag moves over the target. */
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void;
  /** Called when a drag leaves the target. */
  onDragLeave?: (event: DragEvent<HTMLDivElement>) => void;
  /** Called when a file is dropped on the target. */
  onDrop?: (event: DragEvent<HTMLDivElement>) => void;
  /** Content of the target. */
  children: ReactNode;
  /** Extra class names appended to the target. */
  className?: string;
  /** Accessible name of the target region. */
  label?: string;
  /** Optional button slot rendered in the actions row. */
  button?: ReactNode;
}

/**
 * Presentational drop zone. Drag state and file handling live with the caller.
 *
 * @example
 * <FileDropTarget dragging={dragging} onDrop={handleDrop} label={copy.dropLabel}>
 *   <Preview />
 * </FileDropTarget>
 */
export function FileDropTarget({
  dragging,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  children,
  className,
  label,
  button,
}: FileDropTargetProps) {
  const classes = className ? `photo ${className}` : "photo";
  return (
    <div
      className={classes}
      data-dragging={dragging ? "" : undefined}
      role={label ? "group" : undefined}
      aria-label={label}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {children}
      {button ? <div className="photo__actions">{button}</div> : null}
    </div>
  );
}
