"use client";

import { SettingsPanel } from "@/components/organisms/settings/settings-panel";
import { Page, PageHeader } from "@/components/ui";
import { useT } from "@/lib/i18n";

/**
 * The Settings page content: a titled page wrapping the settings panel.
 *
 * @returns The settings page.
 */
export function SettingsPage() {
  const translate = useT();

  return (
    <Page>
      <PageHeader title={translate("settings.title")} />
      <SettingsPanel />
    </Page>
  );
}
