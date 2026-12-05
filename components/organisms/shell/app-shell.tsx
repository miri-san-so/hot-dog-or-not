"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { IconButton } from "@/components/ui/atoms/icon-button";
import { CloseIcon, CollapseIcon, LogoutIcon, MenuIcon } from "@/components/ui/atoms/icons";
import { BrandMark } from "@/components/organisms/branding/brand-mark";
import { CurrentUserProvider, type CurrentUser } from "@/components/organisms/shell/current-user";
import { NavList } from "@/components/organisms/shell/nav-list";
import { NotificationsButton } from "@/components/organisms/shell/notifications-button";
import {
  getServerSidebarCollapsed,
  isSidebarCollapsed,
  setSidebarCollapsed,
  subscribeToSidebar,
} from "@/components/organisms/shell/sidebar-store";
import { NOTIFICATIONS_PLACEMENT } from "@/lib/constants";
import { useT } from "@/lib/i18n";
import { Tour } from "@/components/organisms/tour/tour";
import { TourButton } from "@/components/organisms/tour/tour-button";
import { TOUR_MENU_TARGET } from "@/components/organisms/tour/tour-steps";
import { signOut } from "@/lib/sign-out";

/** Props for {@link AppShell}. */
interface AppShellProps {
  /** The signed-in user, read on the server from BASIC_AUTH_USER. */
  user: CurrentUser;
  /** The current page. */
  children: ReactNode;
}

/**
 * Close the drawer when its backdrop is clicked (the click then targets the dialog itself).
 *
 * @param event - Click event from the drawer dialog.
 */
function handleDrawerBackdropClick(event: MouseEvent<HTMLDialogElement>): void {
  try {
    if (event?.target === event?.currentTarget) {
      event.currentTarget?.close?.();
    }
  } catch {
    // The drawer can still be closed with its button or Escape.
  }
}

/**
 * Sign out when the sign-out button is pressed.
 */
function handleSignOut(): void {
  try {
    signOut();
  } catch {
    // The person stays signed in; the button can be pressed again.
  }
}

/**
 * The signed-in user row at the bottom of the sidebar and drawer: the name, and a sign-out button
 * when sign-in is on. Signing out of HTTP Basic Auth depends on the browser (see lib/sign-out.ts).
 *
 * @param props - The user.
 * @returns The user row.
 */
function UserRow({ user }: { user: CurrentUser }) {
  const translate = useT();
  return (
    <div className="sidebar__user">
      <p className="sidebar__user-identity" title={user?.name}>
        <span className="sidebar__avatar" aria-hidden="true">
          {user?.name?.slice(0, 1)?.toUpperCase()}
        </span>
        <span className="visually-hidden">{translate("shell.signedInAs", { name: user?.name ?? "" })}</span>
        <span className="sidebar__user-name" aria-hidden="true">
          {user?.name}
        </span>
      </p>
      {user?.canSignOut ? (
        <IconButton variant="quiet" label={translate("shell.signOut")} icon={<LogoutIcon />} onClick={handleSignOut} />
      ) : null}
    </div>
  );
}

/**
 * Dashboard app shell: a dark sidebar (brand, nav, user) beside the page
 * panel from 56rem up, and a top bar with a drawer below that. Wraps every page in the root
 * layout and provides the current user.
 *
 * @param props - The user and the page.
 * @returns The shell.
 */
export function AppShell({ user, children }: AppShellProps) {
  const translate = useT();
  const pathname = usePathname();
  const drawerRef = useRef<HTMLDialogElement>(null);
  const isCollapsed = useSyncExternalStore(subscribeToSidebar, isSidebarCollapsed, getServerSidebarCollapsed);

  useEffect(() => {
    try {
      drawerRef.current?.close?.();
    } catch {
      // The drawer was not open.
    }
  }, [pathname]);

  /**
   * Toggle the collapsed sidebar.
   */
  function handleToggleCollapse(): void {
    try {
      setSidebarCollapsed(!isSidebarCollapsed());
    } catch {
      // The sidebar keeps its state.
    }
  }

  /**
   * Open the navigation drawer (narrow screens).
   */
  function handleOpenDrawer(): void {
    try {
      drawerRef.current?.showModal?.();
    } catch {
      // The drawer is already open.
    }
  }

  /**
   * Close the navigation drawer.
   */
  function handleCloseDrawer(): void {
    try {
      drawerRef.current?.close?.();
    } catch {
      // The drawer is already closed.
    }
  }

  return (
    <CurrentUserProvider user={user}>
      <div className="app-frame">
        <aside className="sidebar">
          <div className="sidebar__brand">
            <BrandMark />
            <div className="sidebar__brand-actions">
              <NotificationsButton placement={NOTIFICATIONS_PLACEMENT.sidebar} />
              <IconButton
                variant="quiet"
                className="sidebar__collapse"
                label={isCollapsed ? translate("shell.expand") : translate("shell.collapse")}
                aria-expanded={!isCollapsed}
                icon={<CollapseIcon />}
                onClick={handleToggleCollapse}
              />
            </div>
          </div>
          <NavList isRail={isCollapsed} />
          <div className="sidebar__footer">
            <TourButton isRail={isCollapsed} />
            <UserRow user={user} />
          </div>
        </aside>

        <header className="app-topbar">
          <BrandMark />
          <div className="sidebar__brand-actions">
            <NotificationsButton placement={NOTIFICATIONS_PLACEMENT.topbar} />
            <IconButton
              variant="quiet"
              label={translate("shell.openMenu")}
              aria-haspopup="dialog"
              data-tour={TOUR_MENU_TARGET}
              icon={<MenuIcon />}
              onClick={handleOpenDrawer}
            />
          </div>
        </header>

        <dialog
          ref={drawerRef}
          className="drawer"
          aria-label={translate("nav.label")}
          onClick={handleDrawerBackdropClick}
        >
          <div className="drawer__body">
            <div className="sidebar__brand">
              <BrandMark />
              <IconButton
                variant="quiet"
                label={translate("shell.closeMenu")}
                icon={<CloseIcon />}
                onClick={handleCloseDrawer}
              />
            </div>
            <NavList onNavigate={handleCloseDrawer} />
            <div className="sidebar__footer">
              <TourButton onBeforeStart={handleCloseDrawer} />
              <UserRow user={user} />
            </div>
          </div>
        </dialog>

        <main id="main" className="app-main">
          {children}
        </main>
        <Tour />
      </div>
    </CurrentUserProvider>
  );
}
