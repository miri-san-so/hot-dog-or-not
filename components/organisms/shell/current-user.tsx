"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_USER_NAME } from "@/components/organisms/shell/shell-constants";

/** The signed-in user, from HTTP Basic Auth (BASIC_AUTH_USER on the server). */
export interface CurrentUser {
  /** Display name. */
  name: string;
  /** True when sign-in is on (BASIC_AUTH_PASSWORD is set), so there is something to sign out of. */
  canSignOut?: boolean;
}

/** Context carrying the current user from the root layout to client components. */
const CurrentUserContext = createContext<CurrentUser>({ name: DEFAULT_USER_NAME });

/** Props for {@link CurrentUserProvider}. */
interface CurrentUserProviderProps {
  /** The user read on the server. */
  user: CurrentUser;
  /** The app. */
  children: ReactNode;
}

/**
 * Provides the current user to client components. Mounted by AppShell.
 *
 * @param props - The user and the app.
 * @returns The provider.
 */
export function CurrentUserProvider({ user, children }: CurrentUserProviderProps) {
  return <CurrentUserContext value={user}>{children}</CurrentUserContext>;
}

/**
 * The signed-in user, for "Uploaded by" and the sidebar user row.
 *
 * @example
 * const user = useCurrentUser();
 * <span>{user.name}</span>
 *
 * @returns The current user.
 */
export function useCurrentUser(): CurrentUser {
  return useContext(CurrentUserContext);
}
