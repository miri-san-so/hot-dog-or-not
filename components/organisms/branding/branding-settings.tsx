"use client";

import { useId, useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";
import { BrandLogo } from "@/components/organisms/branding/brand-logo";
import { prepareLogo, type LogoError } from "@/lib/brand-logo";
import {
  commitBrandName,
  getBrand,
  getServerBrand,
  removeBrandLogo,
  resetBrand,
  restoreBrand,
  setBrandAccent,
  setBrandLogo,
  setBrandName,
  submitAdminToken,
  subscribeToBrand,
  type BrandSnapshot,
  type LogoSaveResult,
} from "@/lib/brand-store";
import { DEFAULT_BRAND } from "@/lib/brand";
import {
  BRAND_ACCENT_PRESETS,
  BRAND_NAME_MAX_LENGTH,
  LOGO_ACCEPT,
  LOGO_ERROR_CODE,
  LOGO_LIMIT_VALUES,
  TOAST_ID,
} from "@/lib/constants";
import { useT, type MessageKey, type Translate } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { Button } from "@/components/ui/atoms/button";
import { Card } from "@/components/ui/atoms/card";
import { Field } from "@/components/ui/atoms/field";
import { TextField } from "@/components/ui/atoms/text-field";
import { ColorPicker } from "@/components/ui/molecules/color-picker";

/**
 * Raise the toast for the outcome of saving a logo.
 *
 * @param result - What the store did with the logo.
 * @param successKey - Message for a logo that was saved.
 * @param toastId - Toast to raise or update.
 * @returns Whether the outcome was reported; `false` means the logo was not valid.
 */
function reportLogoSave(result: LogoSaveResult, successKey: MessageKey, toastId: string): boolean {
  try {
    if (result === "pending") {
      // Shared save in progress: the store raises the outcome toast.
      return true;
    }
    if (result === "saved" || result === "unchanged") {
      notify.success(successKey, {}, { id: toastId });
      return true;
    }
    if (result === "quota") {
      notify.warning("error.logoQuota", {}, { id: toastId });
      return true;
    }
    if (result === "blocked") {
      notify.warning("error.logoBlocked", {}, { id: toastId });
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Undo removing a logo by putting the previous one back.
 *
 * @param previous - The logo data URL that was removed.
 */
function undoLogoRemoval(previous: string): void {
  try {
    // A separate toast id: the toast holding the Undo button is closing as this runs.
    if (!reportLogoSave(setBrandLogo(previous), "notify.logoRestored", TOAST_ID.brandRestored)) {
      notify.error("error.logoUnknown", {}, { id: TOAST_ID.brandRestored });
    }
  } catch {
    notify.error("error.logoUnknown", {}, { id: TOAST_ID.brandRestored });
  }
}

/**
 * Undo a branding reset.
 *
 * @param snapshot - Branding from before the reset.
 */
function undoReset(snapshot: BrandSnapshot): void {
  try {
    const result = restoreBrand(snapshot);
    if (result === "quota" || result === "blocked") {
      reportLogoSave(result, "notify.brandingRestored", TOAST_ID.brandRestored);
      return;
    }
    notify.success("notify.brandingRestored", {}, { id: TOAST_ID.brandRestored });
  } catch {
    // The defaults stay in place.
  }
}

/**
 * Turn a logo error into the message to show. File problems (type, size, unreadable) are shown
 * next to the upload button; storage problems are outcomes, so they are raised as toasts.
 *
 * @param error - The error code and template values, or `null` when there is no error.
 * @param translate - Translate function for the active locale.
 * @returns The message, or an empty string.
 */
function describeLogoError(error: LogoError | null, translate: Translate): string {
  try {
    if (!error) {
      return "";
    }
    return translate(`code.${error.code}`, error?.values);
  } catch {
    return translate("code.logo_unknown");
  }
}

/**
 * Whether a token error key has a translation.
 *
 * @param key - Key built from the server's error code.
 * @returns Whether it is one of the admin token messages.
 */
function isTokenErrorKey(key: string): boolean {
  try {
    return key === "code.admin_token_required" || key === "code.admin_token_invalid";
  } catch {
    return false;
  }
}

/**
 * Save the product name as it is typed.
 *
 * @param event - Change event from the name field.
 */
function handleNameChange(event: ChangeEvent<HTMLInputElement>): void {
  try {
    setBrandName(event?.target?.value ?? "");
  } catch {
    // The previous name stays in place.
  }
}

/**
 * Tidy the product name when the field loses focus.
 */
function handleNameBlur(): void {
  try {
    commitBrandName();
  } catch {
    // The name stays as typed.
  }
}

/**
 * Save the accent colour picked in the colour picker. The store applies it at once; shared
 * branding is saved after a short delay, so calling this while dragging is cheap.
 *
 * @param value - The colour as lowercase six digit hex.
 */
function handleAccentChange(value: string): void {
  try {
    setBrandAccent(value ?? "");
  } catch {
    // The previous colour stays in place.
  }
}

/**
 * Branding options in display settings: product name, logo and accent colour.
 * Changes apply immediately and are remembered in this browser.
 *
 * @returns The branding section.
 */
export function BrandingSettings() {
  const brand = useSyncExternalStore(subscribeToBrand, getBrand, getServerBrand);
  const translate = useT();
  const [logoError, setLogoError] = useState<LogoError | null>(null);
  const [adminToken, setAdminTokenDraft] = useState("");
  const latestUpload = useRef(0);
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const nameId = `${baseId}-name`;
  const accentId = `${baseId}-accent`;
  const logoLabelId = `${baseId}-logo-label`;
  const logoHintId = `${baseId}-logo-hint`;
  const logoErrorId = `${baseId}-logo-error`;

  /**
   * Check, downscale and save a chosen logo. If several are chosen quickly, only the last one is used.
   *
   * @param event - Change event from the logo file field.
   */
  async function handleLogoChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    try {
      const input = event?.currentTarget;
      const file = input?.files?.[0];
      latestUpload.current += 1;
      const upload = latestUpload.current;
      if (input) {
        // Clear the field so choosing the same file again still triggers a change.
        input.value = "";
      }
      if (!file) {
        return;
      }
      setLogoError(null);
      const prepared = await prepareLogo(file);
      if (upload !== latestUpload.current) {
        return;
      }
      if (!prepared.ok) {
        setLogoError(prepared.error);
        return;
      }
      if (!reportLogoSave(setBrandLogo(prepared.dataUrl), "notify.logoSaved", TOAST_ID.brandLogo)) {
        setLogoError({ code: LOGO_ERROR_CODE.unreadable });
      }
    } catch {
      notify.error("error.logoUnknown", {}, { id: TOAST_ID.brandLogo });
    }
  }

  /**
   * Keep the admin token as typed (in memory only).
   *
   * @param event - Change event from the token field.
   */
  function handleTokenChange(event: ChangeEvent<HTMLInputElement>): void {
    try {
      setAdminTokenDraft(event?.target?.value ?? "");
    } catch {
      // The field keeps its previous value.
    }
  }

  /**
   * Use the admin token once the field loses focus, and retry a change it was missing for.
   */
  function handleTokenBlur(): void {
    try {
      submitAdminToken(adminToken);
    } catch {
      // The change keeps waiting for a token.
    }
  }

  /**
   * Remove the custom logo, with Undo.
   */
  function handleRemoveLogo(): void {
    try {
      latestUpload.current += 1;
      setLogoError(null);
      const previous = removeBrandLogo();
      if (!previous) {
        return;
      }
      notify.success("notify.logoRemoved", {}, {
        id: TOAST_ID.brandLogo,
        action: { labelKey: "notify.undo", onAction: () => undoLogoRemoval(previous) },
      });
    } catch {
      // The logo stays in place.
    }
  }

  /**
   * Return all branding to the defaults, with Undo. Resetting branding that is already the
   * default changes nothing and raises no toast, so an earlier Undo stays available.
   */
  function handleReset(): void {
    try {
      latestUpload.current += 1;
      setLogoError(null);
      const snapshot = resetBrand();
      if (!snapshot) {
        return;
      }
      notify.success("notify.brandingReset", {}, {
        id: TOAST_ID.brandReset,
        action: { labelKey: "notify.undo", onAction: () => undoReset(snapshot) },
      });
    } catch {
      // The previous branding stays in place.
    }
  }

  return (
    <Card as="section" className="settings-card brand-settings" aria-labelledby={titleId}>
      <div className="brand-settings__header">
        <h3 id={titleId} className="settings-card__title">
          {translate("brandingTitle")}
        </h3>
        <Button variant="quiet" size="small" onClick={handleReset}>
          {translate("brandReset")}
        </Button>
      </div>
      <div className="settings-card__rows">
      {brand?.isShared ? <p className="field__hint">{translate("brandSharedHint")}</p> : null}

      {brand?.isShared && brand?.requiresAdminToken ? (
        <Field
          label={translate("brandAdminToken")}
          controlId={`${baseId}-token`}
          error={
            brand?.adminTokenError && isTokenErrorKey(`code.${brand.adminTokenError}`)
              ? translate(`code.${brand.adminTokenError}` as MessageKey)
              : ""
          }
        >
          {(control) => (
            <TextField
              {...control}
              type="password"
              value={adminToken}
              autoComplete="off"
              onChange={handleTokenChange}
              onBlur={handleTokenBlur}
            />
          )}
        </Field>
      ) : null}

      <Field label={translate("brandNameLabel")} controlId={nameId}>
        {(control) => (
          <TextField
            {...control}
            value={brand?.customName ?? ""}
            placeholder={DEFAULT_BRAND?.productName}
            maxLength={BRAND_NAME_MAX_LENGTH}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            onChange={handleNameChange}
            onBlur={handleNameBlur}
          />
        )}
      </Field>

      <div className="field" role="group" aria-labelledby={logoLabelId}>
        <span id={logoLabelId} className="field__label">
          {translate("brandLogoLegend")}
        </span>
        <div className="brand-logo">
          <span className="brand-logo__preview">
            <BrandLogo src={brand?.logoSrc ?? null} className="brand-logo__image" />
          </span>
          <div className="brand-logo__actions">
            <label className="button brand-logo__upload">
              {translate("brandUploadLogo")}
              <input
                type="file"
                className="visually-hidden"
                accept={LOGO_ACCEPT}
                aria-describedby={`${logoHintId} ${logoErrorId}`}
                onChange={handleLogoChange}
              />
            </label>
            {brand?.hasCustomLogo ? (
              <Button onClick={handleRemoveLogo}>{translate("brandRemoveLogo")}</Button>
            ) : null}
          </div>
        </div>
        <p id={logoHintId} className="field__hint">
          {translate("brandLogoHint", LOGO_LIMIT_VALUES)}
        </p>
        <p id={logoErrorId} className="field__error" role="alert">
          {describeLogoError(logoError, translate)}
        </p>
      </div>

      <div className="field">
        <label htmlFor={accentId} className="field__label">
          {translate("brandAccentLabel")}
        </label>
        <ColorPicker
          id={accentId}
          value={brand?.accent ?? DEFAULT_BRAND?.accent}
          presets={BRAND_ACCENT_PRESETS}
          label={translate("colorPicker.label")}
          onChange={handleAccentChange}
        />
      </div>
      </div>
    </Card>
  );
}
