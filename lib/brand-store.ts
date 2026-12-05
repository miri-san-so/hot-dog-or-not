import { DEFAULT_BRAND } from "@/lib/brand";
import { normalizeHex, pickOnColor } from "@/lib/brand-color";
import { isValidLogoDataUrl } from "@/lib/brand-logo";
import type { SharedBranding } from "@/lib/branding-api";
import {
  BRAND_LOGO_STORAGE_KEY,
  BRAND_NAME_MAX_LENGTH,
  BRAND_PROPERTY,
  BRAND_STORAGE_KEY,
  DATA_SOURCE,
  ERROR_CODE,
  ON_COLOR,
  TOAST_ID,
} from "@/lib/constants";
import type { MessageKey } from "@/lib/i18n/core";
import { notify } from "@/lib/notify";
import {
  fetchSharedBranding,
  resetSharedBranding,
  saveSharedBranding,
  setAdminToken,
  uploadSharedLogo,
  type SharedWriteResult,
} from "@/lib/shared-branding";

/**
 * Branding: product name, accent colour and logo.
 * Read with `useSyncExternalStore` and applied to <html> as custom properties.
 *
 * Layers: the deployer defaults in lib/brand.ts, then the shared branding from /api/branding.
 * When the server's source is "supabase", changes are saved to the server and apply to everyone,
 * and per-browser overrides are ignored. Otherwise, or when a shared save fails, changes are saved
 * in this browser only (localStorage), as before, with a warning toast.
 */

/** Resolved branding, ready to render. */
export interface BrandState {
  /** Name to show: the custom name, or the default when the custom name is empty. */
  productName: string;
  /** The custom name as typed, for the name field. Empty means "use the default". */
  customName: string;
  /** Accent colour as lowercase six digit hex. */
  accent: string;
  /** Text colour on the accent. */
  onAccent: string;
  /** Logo source: a custom data URL, the deployer logo path, or `null` for the built-in mark. */
  logoSrc: string | null;
  /** Whether a custom logo is in use (uploaded in this browser, or shared). */
  hasCustomLogo: boolean;
  /** Whether changes are saved to the server for everyone. */
  isShared: boolean;
  /** Whether shared changes need an admin token. */
  requiresAdminToken: boolean;
  /** Error code from the last shared save that was refused for its token, else `null`. */
  adminTokenError: string | null;
}

/** What happened when a logo was set. */
export type LogoSaveResult = "saved" | "unchanged" | "quota" | "blocked" | "invalid" | "pending";

/** A shared save waiting for a valid admin token. */
interface PendingShared {
  task: () => Promise<SharedWriteResult>;
  fallback: () => void;
  successKey?: MessageKey;
}

/** Settings kept under {@link BRAND_STORAGE_KEY}. */
interface StoredSettings {
  name: string;
  accent: string | null;
}

/** Outcome of writing to localStorage. */
type WriteResult = "saved" | "quota" | "blocked";

type Listener = () => void;

const EMPTY_SETTINGS: StoredSettings = { name: "", accent: null };

export { BRAND_BOOT_SCRIPT } from "@/lib/brand-boot";

/** Wait after the last colour change before saving it to the server, in milliseconds. */
const SHARED_ACCENT_DELAY_MS = 400;

/** Token error codes shown next to the admin token field. */
const TOKEN_ERROR_CODES: readonly string[] = [ERROR_CODE.adminTokenRequired, ERROR_CODE.adminTokenInvalid];

const listeners = new Set<Listener>();
let settings: StoredSettings = EMPTY_SETTINGS;
let logo: string | null = null;
let shared: SharedBranding | null = null;
let requiresAdminToken = false;
let adminTokenError: string | null = null;
let sharedDraftName: string | null = null;
let sharedDraftAccent: string | null = null;
let pendingShared: PendingShared | null = null;
let hasRequestedShared = false;
let accentTimer: ReturnType<typeof setTimeout> | null = null;
let current: BrandState = buildState(EMPTY_SETTINGS, null);
let hasLoaded = false;

/** Branding used during server rendering and before anything is saved. */
const DEFAULT_STATE: BrandState = current;

/**
 * Tidy a product name: collapse runs of whitespace, trim, and cap the length.
 *
 * @param value - The name as typed.
 * @returns The tidy name, possibly empty.
 */
function cleanName(value: string): string {
  try {
    return (value ?? "").replace(/\s+/g, " ").trim().slice(0, BRAND_NAME_MAX_LENGTH);
  } catch {
    return "";
  }
}

/**
 * Combine saved settings with the deployer defaults.
 *
 * @param saved - Saved name and accent.
 * @param savedLogo - Saved logo data URL, if any.
 * @returns The resolved branding.
 */
function buildState(saved: StoredSettings, savedLogo: string | null): BrandState {
  try {
    const defaultAccent = normalizeHex(DEFAULT_BRAND?.accent) ?? ON_COLOR.dark;
    if (shared) {
      const sharedAccent = sharedDraftAccent ?? normalizeHex(shared.accentColor) ?? defaultAccent;
      const sharedName = sharedDraftName ?? shared.productName ?? "";
      return {
        productName: cleanName(sharedName) || DEFAULT_BRAND?.productName,
        customName: sharedName,
        accent: sharedAccent,
        onAccent: pickOnColor(sharedAccent),
        logoSrc: shared.logoUrl ?? DEFAULT_BRAND?.logoPath ?? null,
        hasCustomLogo: Boolean(shared.logoUrl),
        isShared: true,
        requiresAdminToken,
        adminTokenError,
      };
    }
    const accent = saved?.accent ?? defaultAccent;
    return {
      productName: cleanName(saved?.name ?? "") || DEFAULT_BRAND?.productName,
      customName: saved?.name ?? "",
      accent,
      onAccent: pickOnColor(accent),
      logoSrc: savedLogo ?? DEFAULT_BRAND?.logoPath ?? null,
      hasCustomLogo: savedLogo !== null,
      isShared: false,
      requiresAdminToken,
      adminTokenError,
    };
  } catch {
    return {
      productName: DEFAULT_BRAND?.productName,
      customName: "",
      accent: DEFAULT_BRAND?.accent,
      onAccent: ON_COLOR.dark,
      logoSrc: null,
      hasCustomLogo: false,
      isShared: false,
      requiresAdminToken: false,
      adminTokenError: null,
    };
  }
}

/**
 * Read the saved name and accent, dropping anything missing or invalid.
 *
 * @returns The saved settings.
 */
function readStoredSettings(): StoredSettings {
  try {
    const saved = JSON.parse(window.localStorage.getItem(BRAND_STORAGE_KEY) ?? "{}") ?? {};
    return {
      name: typeof saved?.name === "string" ? saved.name.slice(0, BRAND_NAME_MAX_LENGTH) : "",
      accent: normalizeHex(saved?.accent),
    };
  } catch {
    return EMPTY_SETTINGS;
  }
}

/**
 * Read the saved logo, dropping it if it is not a data URL this app would have produced.
 *
 * @returns The saved logo data URL, or `null`.
 */
function readStoredLogo(): string | null {
  try {
    const saved = window.localStorage.getItem(BRAND_LOGO_STORAGE_KEY);
    return isValidLogoDataUrl(saved) ? saved : null;
  } catch {
    return null;
  }
}

/**
 * Whether a storage error means localStorage is full.
 *
 * @param error - The error thrown by localStorage.
 * @returns Whether the error is a quota error.
 */
function isQuotaError(error: unknown): boolean {
  try {
    if (!(error instanceof DOMException)) {
      return false;
    }
    return error?.name === "QuotaExceededError" || error?.name === "NS_ERROR_DOM_QUOTA_REACHED";
  } catch {
    return false;
  }
}

/**
 * Save a value in localStorage, or remove the key when the value is `null`.
 *
 * @param key - Storage key.
 * @param value - Text to save, or `null` to remove the key.
 * @returns Whether it was saved, and why not if it was not.
 */
function writeStorage(key: string, value: string | null): WriteResult {
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
    return "saved";
  } catch (error) {
    return isQuotaError(error) ? "quota" : "blocked";
  }
}

/**
 * Save the name and accent. Removes the key when both are back to their defaults.
 *
 * @param next - Settings to save.
 */
function saveSettings(next: StoredSettings): void {
  try {
    const isEmpty = !next?.name && !next?.accent;
    writeStorage(BRAND_STORAGE_KEY, isEmpty ? null : JSON.stringify(next));
  } catch {
    // Storage can be blocked (private windows). The change still applies to this visit.
  }
}

/**
 * Apply branding to the page: brand colour properties on <html> and the document title.
 * Setting the same values again changes nothing.
 *
 * @param state - Branding to apply.
 */
function applyBrand(state: BrandState): void {
  try {
    const style = document.documentElement?.style;
    if (style?.getPropertyValue(BRAND_PROPERTY.accent) !== state?.accent) {
      style?.setProperty(BRAND_PROPERTY.accent, state?.accent);
    }
    if (style?.getPropertyValue(BRAND_PROPERTY.onAccent) !== state?.onAccent) {
      style?.setProperty(BRAND_PROPERTY.onAccent, state?.onAccent);
    }
    if (state?.productName && document.title !== state.productName) {
      document.title = state.productName;
    }
  } catch {
    // The page keeps its previous branding.
  }
}

/**
 * Store new settings and logo, apply them, and tell subscribers.
 *
 * @param nextSettings - New name and accent.
 * @param nextLogo - New logo data URL, or `null`.
 */
function commit(nextSettings: StoredSettings, nextLogo: string | null): void {
  try {
    settings = nextSettings;
    logo = nextLogo;
    current = buildState(settings, logo);
    applyBrand(current);
    listeners.forEach((listener) => listener?.());
  } catch {
    // Leave the previous branding in place.
  }
}

/**
 * Load saved branding the first time it is needed in the browser.
 */
function ensureLoaded(): void {
  try {
    if (hasLoaded) {
      return;
    }
    hasLoaded = true;
    settings = readStoredSettings();
    logo = readStoredLogo();
    current = buildState(settings, logo);
  } catch {
    // Defaults stay in place.
  }
}

/**
 * Rebuild and apply the current branding and tell subscribers.
 */
function refresh(): void {
  try {
    commit(settings, logo);
  } catch {
    // The previous branding stays in place.
  }
}

/**
 * Cache the shared accent under the local key, so the boot script applies it before the first paint.
 */
function cacheSharedAccent(): void {
  try {
    const accent = normalizeHex(shared?.accentColor);
    writeStorage(BRAND_STORAGE_KEY, accent ? JSON.stringify({ name: "", accent }) : null);
  } catch {
    // The colour still applies after loading.
  }
}

/**
 * Use new shared branding from the server and clear any drafts.
 *
 * @param branding - Shared branding from the server.
 */
function applyShared(branding: SharedBranding): void {
  try {
    shared = branding;
    sharedDraftName = null;
    sharedDraftAccent = null;
    adminTokenError = null;
    pendingShared = null;
    cacheSharedAccent();
    refresh();
  } catch {
    // The previous branding stays in place.
  }
}

/**
 * Read the shared branding once and layer it over the defaults when the server shares branding.
 */
async function loadShared(): Promise<void> {
  try {
    const response = await fetchSharedBranding();
    if (response?.ok !== true) {
      return;
    }
    requiresAdminToken = response.requiresAdminToken === true;
    if (response.source === DATA_SOURCE.supabase && response.branding) {
      applyShared(response.branding);
      return;
    }
    refresh();
  } catch {
    // Per-browser branding stays in use.
  }
}

/**
 * Save a change to the server. On success everyone gets it. A refused token keeps the change
 * waiting for a new token; any other failure switches to per-browser branding and applies the
 * change locally, with a warning toast.
 *
 * @param pending - The save, the local fallback, and the success toast, if any.
 */
async function runShared(pending: PendingShared): Promise<void> {
  try {
    const result = await pending.task();
    if (result.ok) {
      applyShared(result.branding);
      if (pending.successKey) {
        notify.success(pending.successKey, {}, { id: TOAST_ID.brandShared });
      }
      return;
    }
    if (TOKEN_ERROR_CODES.includes(result.code)) {
      adminTokenError = result.code;
      pendingShared = pending;
      refresh();
      return;
    }
    // Carry the shared look over to this browser so nothing jumps, then apply the change locally.
    const carried: StoredSettings = {
      name: (shared?.productName ?? "").slice(0, BRAND_NAME_MAX_LENGTH),
      accent: normalizeHex(shared?.accentColor),
    };
    shared = null;
    sharedDraftName = null;
    sharedDraftAccent = null;
    pendingShared = null;
    adminTokenError = null;
    saveSettings(carried);
    commit(carried, logo);
    pending.fallback();
    notify.warning("notify.sharedBrandingFailed", {}, { id: TOAST_ID.brandShared });
  } catch {
    // The change stays as shown; it is saved again with the next change.
  }
}

/**
 * Use an admin token for shared changes (kept in memory only) and retry a change it refused.
 *
 * @param token - Token as typed.
 */
export function submitAdminToken(token: string): void {
  try {
    setAdminToken(token);
    const pending = pendingShared;
    if (!pending || !token?.trim()) {
      return;
    }
    adminTokenError = null;
    pendingShared = null;
    refresh();
    void runShared(pending);
  } catch {
    // The change keeps waiting for a token.
  }
}

/**
 * Subscribe to branding changes. Designed for `useSyncExternalStore`.
 *
 * @param listener - Called whenever branding changes.
 * @returns A function that removes the subscription.
 */
export function subscribeToBrand(listener: Listener): () => void {
  try {
    listeners.add(listener);
    applyBrand(getBrand());
    if (!hasRequestedShared) {
      hasRequestedShared = true;
      void loadShared();
    }
    return () => {
      try {
        listeners.delete(listener);
      } catch {
        // The listener is already gone.
      }
    };
  } catch {
    return () => undefined;
  }
}

/**
 * Current branding in the browser. Reads localStorage the first time it is called.
 *
 * @returns The current branding.
 */
export function getBrand(): BrandState {
  try {
    ensureLoaded();
    return current;
  } catch {
    return DEFAULT_STATE;
  }
}

/**
 * Branding used while rendering on the server: the deployer defaults.
 *
 * @returns The default branding.
 */
export function getServerBrand(): BrandState {
  try {
    return DEFAULT_STATE;
  } catch {
    return DEFAULT_STATE;
  }
}

/**
 * Change the custom product name while it is being typed.
 * Spaces are kept so people can type between words; {@link commitBrandName} tidies it.
 *
 * @param value - The name as typed.
 */
export function setBrandName(value: string): void {
  try {
    ensureLoaded();
    if (shared) {
      sharedDraftName = (value ?? "").slice(0, BRAND_NAME_MAX_LENGTH);
      refresh();
      return;
    }
    const name = (value ?? "").slice(0, BRAND_NAME_MAX_LENGTH);
    if (name === settings.name) {
      return;
    }
    const next = { ...settings, name };
    saveSettings(next);
    commit(next, logo);
  } catch {
    // The previous name stays in place.
  }
}

/**
 * Tidy the custom product name once editing ends: trim and collapse spaces.
 * An empty name falls back to the default.
 */
export function commitBrandName(): void {
  try {
    ensureLoaded();
    if (shared) {
      if (sharedDraftName === null) {
        return;
      }
      const name = cleanName(sharedDraftName);
      void runShared({ task: () => saveSharedBranding({ productName: name || null }), fallback: () => setBrandName(name) });
      return;
    }
    setBrandName(cleanName(settings.name));
  } catch {
    // The name stays as typed.
  }
}

/**
 * Change the accent colour. The text colour on it is worked out automatically.
 *
 * @param value - A six digit hex colour.
 * @returns Whether the colour was valid and is now in use.
 */
export function setBrandAccent(value: string): boolean {
  try {
    ensureLoaded();
    const accent = normalizeHex(value);
    if (!accent) {
      return false;
    }
    if (accent === current.accent) {
      return true;
    }
    if (shared) {
      sharedDraftAccent = accent;
      refresh();
      if (accentTimer) {
        clearTimeout(accentTimer);
      }
      const defaultHex = normalizeHex(DEFAULT_BRAND?.accent);
      accentTimer = setTimeout(() => {
        void runShared({
          task: () => saveSharedBranding({ accentColor: accent === defaultHex ? null : accent }),
          fallback: () => setBrandAccent(accent),
        });
      }, SHARED_ACCENT_DELAY_MS);
      return true;
    }
    const defaultAccent = normalizeHex(DEFAULT_BRAND?.accent);
    const next = { ...settings, accent: accent === defaultAccent ? null : accent };
    saveSettings(next);
    commit(next, logo);
    return true;
  } catch {
    return false;
  }
}

/**
 * Use a custom logo. It applies to this visit even when it cannot be saved.
 *
 * @param dataUrl - A logo data URL from `prepareLogo`.
 * @returns Whether the logo was saved, and why not if it was not.
 */
export function setBrandLogo(dataUrl: string): LogoSaveResult {
  try {
    ensureLoaded();
    if (!isValidLogoDataUrl(dataUrl)) {
      return "invalid";
    }
    if (shared) {
      void runShared({
        task: () => uploadSharedLogo(dataUrl),
        fallback: () => void setBrandLogo(dataUrl),
        successKey: "notify.logoSaved",
      });
      return "pending";
    }
    if (dataUrl === logo) {
      return "unchanged";
    }
    const result = writeStorage(BRAND_LOGO_STORAGE_KEY, dataUrl);
    commit(settings, dataUrl);
    return result;
  } catch {
    return "invalid";
  }
}

/**
 * Remove the custom logo and go back to the default.
 *
 * @returns The logo that was removed, for Undo, or `null` when there was none.
 */
export function removeBrandLogo(): string | null {
  try {
    ensureLoaded();
    if (shared) {
      void runShared({
        task: () => saveSharedBranding({ logoPath: null }),
        fallback: () => void removeBrandLogo(),
        successKey: "notify.logoRemoved",
      });
      return null;
    }
    writeStorage(BRAND_LOGO_STORAGE_KEY, null);
    const previous = logo;
    if (previous === null) {
      return null;
    }
    commit(settings, null);
    return previous;
  } catch {
    return null;
  }
}

/** Branding as it was before a reset, so the reset can be undone. */
export interface BrandSnapshot {
  readonly settings: Readonly<StoredSettings>;
  readonly logo: string | null;
}

/**
 * Return the name, accent and logo to the deployer defaults in lib/brand.ts.
 *
 * @returns The branding before the reset, for Undo, or `null` when it was already the default.
 */
export function resetBrand(): BrandSnapshot | null {
  try {
    ensureLoaded();
    if (shared) {
      void runShared({ task: resetSharedBranding, fallback: () => void resetBrand(), successKey: "notify.brandingReset" });
      return null;
    }
    writeStorage(BRAND_STORAGE_KEY, null);
    writeStorage(BRAND_LOGO_STORAGE_KEY, null);
    if (!settings.name && !settings.accent && logo === null) {
      return null;
    }
    const snapshot: BrandSnapshot = { settings, logo };
    commit(EMPTY_SETTINGS, null);
    return snapshot;
  } catch {
    return null;
  }
}

/**
 * Put back branding saved by {@link resetBrand}. Restoring the same snapshot twice changes nothing more.
 *
 * @param snapshot - Branding from before the reset.
 * @returns Whether the logo could be saved again ("saved"), or why not.
 */
export function restoreBrand(snapshot: BrandSnapshot): LogoSaveResult {
  try {
    ensureLoaded();
    const nextSettings: StoredSettings = {
      name: typeof snapshot?.settings?.name === "string" ? snapshot.settings.name.slice(0, BRAND_NAME_MAX_LENGTH) : "",
      accent: normalizeHex(snapshot?.settings?.accent),
    };
    const nextLogo = isValidLogoDataUrl(snapshot?.logo) ? snapshot.logo : null;
    saveSettings(nextSettings);
    const result = nextLogo === logo ? "unchanged" : writeStorage(BRAND_LOGO_STORAGE_KEY, nextLogo);
    commit(nextSettings, nextLogo);
    return result;
  } catch {
    return "invalid";
  }
}
