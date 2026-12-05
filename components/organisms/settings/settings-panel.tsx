"use client";

import { useId, useState, useSyncExternalStore, type ChangeEvent } from "react";
import { BrandingSettings } from "@/components/organisms/branding/branding-settings";
import { HistorySettings } from "@/components/organisms/settings/history-settings";
import { TEXT_SIZE_OPTIONS, THEME_OPTIONS } from "@/lib/constants";
import {
  getPreferences,
  getServerPreferences,
  subscribeToPreferences,
  updatePreferences,
  type TextSize,
  type ThemeChoice,
} from "@/lib/display-preferences";
import { LOCALE_NAMES, LOCALES, isLocale, setLocale, translate, useLocale, useT } from "@/lib/i18n";
import { SegmentedControl } from "@/components/ui/atoms/segmented-control";
import { Switch } from "@/components/ui/atoms/switch";
import { Card } from "@/components/ui/atoms/card";
import { SettingsGroup } from "@/components/ui/molecules/settings-group";

/**
 * Save the theme picked on the settings page.
 *
 * @param theme - The picked theme.
 */
function handleThemeChange(theme: ThemeChoice): void {
  try {
    updatePreferences({ theme });
  } catch {
    // The previous theme stays in place.
  }
}

/**
 * Save the text size picked on the settings page.
 *
 * @param textSize - The picked text size.
 */
function handleTextSizeChange(textSize: TextSize): void {
  try {
    updatePreferences({ textSize });
  } catch {
    // The previous text size stays in place.
  }
}

/**
 * Save the higher contrast switch.
 *
 * @param event - Change event from the switch.
 */
function handleContrastChange(event: ChangeEvent<HTMLInputElement>): void {
  try {
    updatePreferences({ highContrast: event?.target?.checked === true });
  } catch {
    // The previous setting stays in place.
  }
}

/**
 * Save the reduce motion switch.
 *
 * @param event - Change event from the switch.
 */
function handleMotionChange(event: ChangeEvent<HTMLInputElement>): void {
  try {
    updatePreferences({ reduceMotion: event?.target?.checked === true });
  } catch {
    // The previous setting stays in place.
  }
}

/**
 * Save the read aloud switch.
 *
 * @param event - Change event from the switch.
 */
function handleReadAloudChange(event: ChangeEvent<HTMLInputElement>): void {
  try {
    updatePreferences({ readAloud: event?.target?.checked === true });
  } catch {
    // The previous setting stays in place.
  }
}

/**
 * The settings as titled cards in two columns (one under 56rem): Appearance (language, theme, text
 * size) and Accessibility (contrast, motion, read aloud) on the left, Branding and History on the right.
 * Settings apply immediately and are remembered on this device.
 *
 * @returns The settings groups.
 */
export function SettingsPanel() {
  const preferences = useSyncExternalStore(subscribeToPreferences, getPreferences, getServerPreferences);
  const translateMessage = useT();
  const locale = useLocale();
  const baseId = useId();
  const [languageAnnouncement, setLanguageAnnouncement] = useState("");

  /**
   * Switch the language right away, save it, and announce the change in the new language.
   *
   * @param next - The picked language code.
   */
  function handleLanguageChange(next: string): void {
    try {
      if (!isLocale(next)) {
        return;
      }
      setLocale(next);
      setLanguageAnnouncement(translate(next, "languageChanged", { language: LOCALE_NAMES[next] }));
    } catch {
      // The previous language stays.
    }
  }

  return (
    <div className="settings-page">
      <div className="settings-column">
        <Card as="section" className="settings-card" aria-labelledby={`${baseId}-appearance`}>
          <h3 id={`${baseId}-appearance`} className="settings-card__title">
            {translateMessage("settings.appearance")}
          </h3>
          <div className="settings-card__rows">
            <SettingsGroup legend={translateMessage("languageLegend")}>
              <SegmentedControl
                name="language"
                value={locale}
                options={LOCALES.map((option) => ({ value: option, label: LOCALE_NAMES[option], lang: option }))}
                onChange={handleLanguageChange}
              />
              <p className="visually-hidden" role="status">
                {languageAnnouncement}
              </p>
            </SettingsGroup>

            <SettingsGroup legend={translateMessage("themeLegend")}>
              <SegmentedControl
                name="theme"
                value={preferences?.theme}
                options={THEME_OPTIONS.map((option) => ({ value: option.value, label: translateMessage(`theme.${option.value}`) }))}
                onChange={handleThemeChange}
              />
            </SettingsGroup>

            <SettingsGroup legend={translateMessage("textSizeLegend")}>
              <SegmentedControl
                name="text-size"
                value={preferences?.textSize}
                options={TEXT_SIZE_OPTIONS.map((option) => ({
                  value: option.value,
                  label: translateMessage(`textSize.${option.value}`),
                }))}
                onChange={handleTextSizeChange}
              />
            </SettingsGroup>
          </div>
        </Card>

        <Card as="section" className="settings-card" aria-labelledby={`${baseId}-accessibility`}>
          <h3 id={`${baseId}-accessibility`} className="settings-card__title">
            {translateMessage("settings.accessibility")}
          </h3>
          <div className="settings-card__rows settings-card__rows--switches">
            <Switch label={translateMessage("highContrast")} checked={preferences?.highContrast === true} onChange={handleContrastChange} />
            <Switch label={translateMessage("reduceMotion")} checked={preferences?.reduceMotion === true} onChange={handleMotionChange} />
            <Switch label={translateMessage("readAloud")} checked={preferences?.readAloud === true} onChange={handleReadAloudChange} />
          </div>
        </Card>
      </div>

      <div className="settings-column">
        <BrandingSettings />
        <HistorySettings />
      </div>
    </div>
  );
}
