"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ComponentType } from "react";
import { GalleryIcon, HomeIcon, ReportsIcon, SettingsIcon, type IconProps } from "@/components/ui/atoms/icons";
import { NAV_ITEMS } from "@/components/organisms/shell/shell-constants";
import { getTourNavTarget } from "@/components/organisms/tour/tour-steps";
import { isMockMode, withMockParam } from "@/lib/dashboard-data";
import { useT } from "@/lib/i18n";

/** Icon component for each nav item. */
const NAV_ICONS: Record<(typeof NAV_ITEMS)[number]["icon"], ComponentType<IconProps>> = {
  home: HomeIcon,
  reports: ReportsIcon,
  gallery: GalleryIcon,
  settings: SettingsIcon,
};

/**
 * Re-read mock mode whenever the browser history changes.
 *
 * @param onChange - Called when the URL may have changed.
 * @returns A function that removes the listener.
 */
function subscribeToHistory(onChange: () => void): () => void {
  try {
    window.addEventListener("popstate", onChange);
    return () => {
      try {
        window.removeEventListener("popstate", onChange);
      } catch {
        // Nothing to remove.
      }
    };
  } catch {
    return () => undefined;
  }
}

/**
 * Server snapshot for mock mode: off, so server and first client render match.
 *
 * @returns False.
 */
function getServerMockMode(): boolean {
  try {
    return false;
  } catch {
    return false;
  }
}

/**
 * Whether a route is the current page. "/" matches only itself; others also match sub-paths.
 *
 * @param pathname - The current path.
 * @param href - The route.
 * @returns True when the route is current.
 */
function isCurrentRoute(pathname: string | null, href: string): boolean {
  try {
    if (!pathname) {
      return false;
    }
    return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
  } catch {
    return false;
  }
}

/** Props for {@link NavList}. */
interface NavListProps {
  /** Show labels only as tooltips (the collapsed rail). */
  isRail?: boolean;
  /** Called after a link is followed, so the mobile drawer can close. */
  onNavigate?: () => void;
}

/**
 * Primary navigation: icon + label links, the current route as a filled pill with
 * aria-current="page". Links keep `?mockData=true` while mock mode is on.
 *
 * @param props - Nav list props.
 * @returns The nav.
 */
export function NavList({ isRail = false, onNavigate }: NavListProps) {
  const translate = useT();
  const pathname = usePathname();
  const isMock = useSyncExternalStore(subscribeToHistory, isMockMode, getServerMockMode);

  /**
   * Tell the parent a link was followed.
   */
  function handleClick(): void {
    try {
      onNavigate?.();
    } catch {
      // Navigation still happens.
    }
  }

  return (
    <nav className="nav" aria-label={translate("nav.label")}>
      <ul className="nav__list">
        {NAV_ITEMS.map((item) => {
          const Icon = NAV_ICONS[item.icon];
          const label = translate(item.labelKey);
          const isCurrent = isCurrentRoute(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={isMock ? withMockParam(item.href) : item.href}
                className="nav__link"
                data-tour={getTourNavTarget(item.href)}
                aria-current={isCurrent ? "page" : undefined}
                title={isRail ? label : undefined}
                onClick={handleClick}
              >
                <Icon className="nav__icon" />
                <span className="nav__label">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
