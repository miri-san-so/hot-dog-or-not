import type { ReactNode } from "react";

/** Props shared by every icon. */
export interface IconProps {
  /** Extra class names. */
  className?: string;
}

/**
 * Shared SVG frame: 24 unit grid, stroke in the current text colour, hidden from assistive
 * technology (the control next to or around the icon carries the accessible name).
 *
 * @param props - Class name and the icon's paths.
 * @returns The SVG element.
 */
function IconFrame({ className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      className={className ? `icon ${className}` : "icon"}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/**
 * Home navigation icon.
 *
 * @example
 * <HomeIcon />
 *
 * @param props - Icon props.
 * @returns The icon.
 */
export function HomeIcon({ className }: IconProps) {
  return (
    <IconFrame className={className}>
      <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1Z" />
    </IconFrame>
  );
}

/**
 * Reports navigation icon (a pulse line).
 *
 * @example
 * <ReportsIcon />
 *
 * @param props - Icon props.
 * @returns The icon.
 */
export function ReportsIcon({ className }: IconProps) {
  return (
    <IconFrame className={className}>
      <path d="M3 12h4l2.5-6 5 12L17 12h4" />
    </IconFrame>
  );
}

/**
 * Gallery navigation icon (a framed picture).
 *
 * @example
 * <GalleryIcon />
 *
 * @param props - Icon props.
 * @returns The icon.
 */
export function GalleryIcon({ className }: IconProps) {
  return (
    <IconFrame className={className}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="9" cy="10" r="1.75" />
      <path d="m4 18 5.5-5 4 3.5 2.5-2 4 3.5" />
    </IconFrame>
  );
}

/**
 * Settings navigation icon (a hexagonal nut).
 *
 * @example
 * <SettingsIcon />
 *
 * @param props - Icon props.
 * @returns The icon.
 */
export function SettingsIcon({ className }: IconProps) {
  return (
    <IconFrame className={className}>
      <path d="M12 3 19.8 7.5v9L12 21l-7.8-4.5v-9Z" />
      <circle cx="12" cy="12" r="3" />
    </IconFrame>
  );
}

/**
 * Collapse icon (a bar with an arrow pointing at it). Mirror it with CSS to mean "expand".
 *
 * @example
 * <CollapseIcon />
 *
 * @param props - Icon props.
 * @returns The icon.
 */
export function CollapseIcon({ className }: IconProps) {
  return (
    <IconFrame className={className}>
      <path d="M6 5v14M18 6l-6 6 6 6" />
    </IconFrame>
  );
}

/**
 * Bell icon, for notifications.
 *
 * @example
 * <BellIcon />
 *
 * @param props - Icon props.
 * @returns The icon.
 */
export function BellIcon({ className }: IconProps) {
  return (
    <IconFrame className={className}>
      <path d="M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6" />
      <path d="M9 17v1a3 3 0 0 0 6 0v-1" />
    </IconFrame>
  );
}

/**
 * Menu icon (three lines), for opening the navigation drawer.
 *
 * @example
 * <MenuIcon />
 *
 * @param props - Icon props.
 * @returns The icon.
 */
export function MenuIcon({ className }: IconProps) {
  return (
    <IconFrame className={className}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </IconFrame>
  );
}

/**
 * Close icon (a cross), for closing the navigation drawer.
 *
 * @example
 * <CloseIcon />
 *
 * @param props - Icon props.
 * @returns The icon.
 */
export function CloseIcon({ className }: IconProps) {
  return (
    <IconFrame className={className}>
      <path d="M6 6l12 12M18 6 6 18" />
    </IconFrame>
  );
}

/**
 * Chevron icon pointing down, for disclosures and selects. Rotate it with CSS for other directions.
 *
 * @example
 * <ChevronIcon />
 *
 * @param props - Icon props.
 * @returns The icon.
 */
export function ChevronIcon({ className }: IconProps) {
  return (
    <IconFrame className={className}>
      <path d="m6 9 6 6 6-6" />
    </IconFrame>
  );
}

/**
 * Calendar icon, for date pickers.
 *
 * @example
 * <CalendarIcon />
 *
 * @param props - Icon props.
 * @returns The icon.
 */
export function CalendarIcon({ className }: IconProps) {
  return (
    <IconFrame className={className}>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M4 10h16" />
    </IconFrame>
  );
}

/**
 * Sign-out icon: a door with an arrow leaving it.
 *
 * @example
 * <LogoutIcon />
 *
 * @param props - Icon props.
 * @returns The icon.
 */
export function LogoutIcon({ className }: IconProps) {
  return (
    <IconFrame className={className}>
      <path d="M14 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2" />
      <path d="M9 12h12l-3-3" />
      <path d="m18 15 3-3" />
    </IconFrame>
  );
}

/**
 * Take tour icon (a compass).
 *
 * @example
 * <TourIcon />
 *
 * @param props - Icon props.
 * @returns The icon.
 */
export function TourIcon({ className }: IconProps) {
  return (
    <IconFrame className={className}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m15.5 8.5-2 5-5 2 2-5Z" />
    </IconFrame>
  );
}
