# Frontend architecture

How the browser side of Hot Dog or Not is put together: styling, components, client state, localization, notifications and accessibility. For the server, see [api.md](api.md). For a shorter overview, see the [README](../README.md).

## Tokens

All colour, type, spacing, radius and timing values are CSS custom properties in `app/styles/tokens/`, in three layers.

| Layer | File | Holds | Read by |
|---|---|---|---|
| Primitives | `app/styles/tokens/primitives.css` | Raw scales: neutral and colour ramps, spacing (`--space-*`), radii, type sizes, durations, easing | Semantic and component tokens only |
| Semantic | `app/styles/tokens/semantic.css` | Meaning per theme and setting: `--bg`, `--surface`, `--ink`, `--line`, `--accent`, `--negative`, `--focus`, `--control-height` | Components |
| Component | `app/styles/tokens/components.css` | One knob per component property, defaulting to a semantic token: `--button-height`, `--button-bg`, `--button-primary-bg` | Components |

The rule: component CSS reads semantic or component tokens, never primitives, and sizes are in rem. A primitive renamed or retuned changes every component that means the same thing, and a single component can be adjusted by overriding its component token without touching the semantic layer.

```css
/* app/styles/tokens/components.css */
--button-height: var(--control-height);
--button-bg: var(--surface);
--button-primary-bg: var(--ink);
```

### Token reference for product surfaces

Pages, cards, tables and charts use these tokens rather than local values. Every size is in rem.

| Use | Tokens |
|---|---|
| Page title | `PageHeader` renders it: 1.5 rem at weight 600 |
| Card | `<Card>`; `--card-padding` (1 rem, 1.25 rem from 40 rem), `--card-radius`, `--card-line` (a hairline), `--card-bg` |
| Card title | `<Heading level={2} size="subtitle">`: `--type-card-title-size`, `--type-card-title-weight` (1 rem at 600) |
| Body and small text | `--type-body-size` (0.9375 rem), `--type-small-size` (0.875 rem) |
| Muted labels | `--type-label-size` (0.8125 rem), `--type-label-weight`, `--type-label-ink`; sentence case, never uppercase |
| Numbers | `font-variant-numeric: var(--type-numeric)` (tabular figures) |
| Tables | `--table-header-size`, `--table-header-weight`, `--table-header-ink`, `--table-row-padding-block`, `--table-cell-padding-inline`, `--table-line`. Outer columns have no inline padding, so their edges line up with titles and cards. |
| Charts | `--chart-bar`, `--chart-bar-muted`, `--chart-axis-ink` |
| Status | `--status-positive`, `--status-negative`, `--status-neutral`, `--status-pending`, through `<StatusDot>`, which always shows its label as text |
| Controls | `--control-height` (2.25 rem on fine pointers, 2.75 rem on coarse), `--radius-control` |
| Lines | `--hairline`, `--line`, `--line-strong` |

Colour is reserved for state (status dots, verdicts). Surfaces stay neutral, with hairline borders, small radii, and no shadows or gradients.

### Brand tokens

The brand feeds the semantic layer through six tokens:

| Brand token | Semantic token | Used for |
|---|---|---|
| `--brand-accent` | `--accent` | Logo mark, "Hot dog" verdict |
| `--brand-on-accent` | `--on-accent` | Text and lines on the accent |
| `--brand-negative` | `--negative` | "Not hot dog" verdict |
| `--brand-on-negative` | `--on-negative` | Text on the negative colour |
| `--brand-font-display` | `--font-heading` | Headings and the product name |
| `--brand-font-interface` | `--font-body` | Everything else |

`app/layout.tsx` writes the brand colours from `lib/brand.ts` onto `<html>` as inline properties, with the on-colours computed by `lib/brand-color.ts` to reach 4.5:1 contrast. Inline properties beat the fallbacks in `semantic.css`. An accent chosen in Settings is applied the same way by the brand store. DM Sans is loaded with `next/font` in `app/layout.tsx`, which sets `--font-noto-sans`; `primitives.css` maps it to `--font-display` and `--font-interface`.

### Themes and settings as root attributes

Every display setting is an attribute on `<html>`, and `semantic.css` redefines tokens under it:

| Attribute | Values | Set from |
|---|---|---|
| `data-theme` | `light`, `dark` | Settings, Theme. "Match device" resolves to one of the two and follows the device when it changes. |
| `data-text` | `small`, `large` (absent is standard) | Settings, Text size, and the sidebar font size control. Changes the root font size, so every rem scales. Body text is 0.875rem: 12px at small, 14px at standard, 16px at large. |
| `data-contrast` | `more` | Settings, Higher contrast |
| `data-motion` | `reduce` | Settings, Reduce motion. Applies on top of the OS `prefers-reduced-motion` query. |
| `lang` | `en`, `de`, `it` | The locale |
| `data-sidebar` | `collapsed` | The sidebar's collapse button (`components/organisms/shell/sidebar-store.ts`) |

`lib/display-preferences.ts` owns the display settings and applies their attributes. Four inline scripts in `app/layout.tsx` run before the first paint, each mirroring its store's logic without imports:

| Script | From | Applies |
|---|---|---|
| `DISPLAY_BOOT_SCRIPT` | `lib/display-preferences.ts` | Theme, text size, contrast and motion attributes |
| `BRAND_BOOT_SCRIPT` | `lib/brand-boot.ts` | A saved accent colour and its on-colour |
| `LOCALE_BOOT_SCRIPT` | `lib/i18n/core.ts` | `<html lang>` |
| `SIDEBAR_BOOT_SCRIPT` | `components/organisms/shell/shell-constants.ts` | `data-sidebar="collapsed"` when the sidebar was left collapsed |

## Cascade layers and file layout

`app/globals.css` holds a header comment and `@import`s only. It also declares the layer order:

```css
@layer tokens, base, atoms, molecules, organisms, utilities;
```

That statement documents the intent, but it is not what decides the order. The production build emits the imported files before the entry file's own `@layer` statement, so layer priority is decided by the order in which each layer first appears in the imports, lowest first. The imports therefore stay grouped in exactly the order below. A new file is imported in its layer's group (new organisms files go before `utilities.css`), and a file never contains a block for a layer that comes later than its own, which would make that later layer appear early. The utility classes live in their own file, `app/styles/utilities.css`, imported last among the layered files, so the `utilities` layer is the last to appear and beats every component rule:

| Order | Layer | Files |
|---|---|---|
| 1 | `tokens` | `app/styles/tokens/primitives.css`, `semantic.css`, `components.css` |
| 2 | `base` | `app/styles/base.css`: reset, body, focus ring |
| 3 | `atoms` | `app/styles/atoms/`: `button`, `card`, `field`, `panel`, `progress-bar`, `segmented-control`, `spinner`, `status-dot`, `switch`, `typography` |
| 4 | `molecules` | `app/styles/molecules/`: `calendar`, `color-picker`, `confirm-inline`, `date-picker`, `data-table`, `empty-state`, `error-state`, `likelihood-scale`, `stat` |
| 5 | `organisms` | `app/styles/organisms/`: `app-shell` (sidebar, rail, top bar, drawer, page), `notifications` (bell and panel), `branding-settings`, `check-list`, `gallery`, `home`, `photo-picker`, `reports`, `results`, `settings`, `verdict-panel` |
| 6 | `utilities` | `app/styles/utilities.css`: `.visually-hidden`, `.fine-pointer-only`, which must beat any component rule |
| 7 | none | `app/styles/organisms/toast.css`, imported last and unlayered |

`toast.css` stays outside every layer for good. Sonner injects its own unlayered stylesheet after ours, and unlayered rules beat anything inside an `@layer`, so layered toast rules would lose to it. Sonner's own look is switched off and the toasts are drawn from the tokens, so themes, higher contrast and text size apply to them too.

## Component layers

Each layer may use the layers below it, never above. [components/README.md](../components/README.md) holds the rules in short form.

| Layer | Folder | May know and import |
|---|---|---|
| Atoms | `components/ui/atoms/` | Nothing about the app. No data, no stores, no copy: every user-visible string, including aria labels, arrives as a prop. Styled through component tokens. |
| Molecules | `components/ui/molecules/` | Atoms. Still no stores, no data fetching, no business logic from `lib/`; copy comes in as props. |
| Organisms | `components/organisms/<feature>/` | Hooks, stores, `lib/` and the message catalogue. |
| Pages | `app/` | Layout and composition only. |

Atoms and molecules are imported from the barrel, `@/components/ui`, which also exports the `joinClassNames` helper from `components/ui/class-names.ts`. Organisms are imported from their own paths. The layer rules have one documented exception, a `label.button` used for uploads, described in [components/README.md](../components/README.md).

### Atoms

| Component | File | Purpose |
|---|---|---|
| `Button` | `components/ui/atoms/button.tsx` | The shared `.button`; disabled and loading use `aria-disabled` so it stays focusable |
| `IconButton` | `components/ui/atoms/icon-button.tsx` | Square glyph-only button; the label is required and becomes its accessible name |
| `Field` | `components/ui/atoms/field.tsx` | Label, control, hint and error with ids wired up |
| `TextField` | `components/ui/atoms/text-field.tsx` | Single-line input, at least 1 rem so iOS does not zoom |
| `TextArea` | `components/ui/atoms/text-area.tsx` | Multi-line input with an optional character count |
| `Select` | `components/ui/atoms/select.tsx` | Native select, keeping the platform picker |
| `SegmentedControl` | `components/ui/atoms/segmented-control.tsx` | Single choice from a few options, built on native radios |
| `Switch` | `components/ui/atoms/switch.tsx` | Native checkbox with `role="switch"` in a full-width row |
| `ProgressBar` | `components/ui/atoms/progress-bar.tsx` | Determinate fill scaled with transform, or indeterminate |
| `Spinner` | `components/ui/atoms/spinner.tsx` | Rotating ring; pulses instead when motion is reduced |
| `Panel` | `components/ui/atoms/panel.tsx` | Bordered, rounded container on the surface colour |
| `Heading` | `components/ui/atoms/heading.tsx` | Level and size set separately, so the outline stays correct |
| `Text` | `components/ui/atoms/text.tsx` | Body copy with tone, size and weight from type tokens |
| `VisuallyHidden` | `components/ui/atoms/visually-hidden.tsx` | Read by screen readers, takes no space |
| `InlineScript` | `components/ui/atoms/inline-script.tsx` | Script that runs before the first paint (the boot scripts) |
| `Card` | `components/ui/atoms/card.tsx` | Bordered panel (`as` section, article or div; `padded`, `sunken`) |
| `StatusDot` | `components/ui/atoms/status-dot.tsx` | A state marker (`positive`, `negative`, `neutral`, `pending`) with a required text label |
| Icons | `components/ui/atoms/icons.tsx` | `HomeIcon`, `ReportsIcon`, `GalleryIcon`, `SettingsIcon`, `CollapseIcon` and others, drawn in `currentColor` |

### Molecules

| Component | File | Purpose |
|---|---|---|
| `Stat` | `components/ui/molecules/stat.tsx` | A labelled figure with optional context |
| `EmptyState` | `components/ui/molecules/empty-state.tsx` | Placeholder for a list or view with no content |
| `ErrorState` | `components/ui/molecules/error-state.tsx` | Error message with an optional retry |
| `ConfirmInline` | `components/ui/molecules/confirm-inline.tsx` | Inline confirmation step instead of a modal dialog |
| `FileDropTarget` | `components/ui/molecules/file-drop-target.tsx` | Presentational drop zone; drag state lives with the caller |
| `LikelihoodScale` | `components/ui/molecules/likelihood-scale.tsx` | Track with a marker showing how likely an outcome is |
| `SettingsGroup` | `components/ui/molecules/settings-group.tsx` | A labelled settings row (`role="group"` named by its visible title): title left, control right, stacked when the card is narrow |
| `Page`, `PageHeader` | `components/ui/molecules/page-header.tsx` | Page wrapper (padding and max width) and the title row with optional actions |
| `DataTable` | `components/ui/molecules/data-table.tsx` | Table with typed columns (`numeric` columns right-aligned with tabular figures), an empty slot, and a stacked layout on phones, an optional loading state (`loadingRows` placeholder rows sized by each column's `skeletonWidth`, `skeletonDot` for a leading circle; header stays real, rows `aria-hidden`), and an optional row action (`onRowClick` with `getRowLabel`: the whole row is clickable and the first cell's content becomes a real `<button class="data-table__row-action">` named by `getRowLabel`, so keyboard and screen reader users can open it; the `<tr>` itself is not focusable) |
| `Calendar` | `components/ui/molecules/calendar.tsx` | Month grid for one day, a thin wrapper around `react-day-picker` v10 (the library under shadcn/ui's Calendar; Tailwind and shadcn's files are not used). Own class names via `classNames`, own CSS in `calendar.css`, no library stylesheet. Locale from `useLocale()` (en maps to `en-GB`, Monday first); `min` and `max` disable days; no month change animation |
| `DatePicker` | `components/ui/molecules/date-picker.tsx` | Replaces `<input type="date">`: a `.field__input` styled button (`aria-haspopup="dialog"`, `aria-expanded`) and a native `popover="auto"` (`role="dialog"`) holding the `Calendar`, `position: fixed` under the trigger, left aligned, flipped right or above to stay in the viewport, closed on scroll and resize. Value API is "YYYY-MM-DD" strings (converted with local getters, never `toISOString`). Choosing a day closes it and returns focus to the trigger; a quiet Clear action shows when a date is set. Used by the Gallery From and To filters |
| `ColorPicker` | `components/ui/molecules/color-picker.tsx` | Replaces `<input type="color">`: a trigger (round swatch and uppercase hex in one bordered box, `aria-haspopup="dialog"`) and a native `popover="auto"` positioned under it with `position: fixed` (right edges aligned, flipped to stay in the viewport, repositioned on scroll and resize). The popover holds a saturation and brightness area (pointer capture; keyboard through two visually hidden range inputs, arrows move 1%, Shift 10%), a hue range input, a hex field (accepts `#rgb`, `rgb`, `#rrggbb`, `rrggbb`; commits on Enter and blur) and preset swatches. Calls `onChange` with lowercase six digit hex on every change, so the accent previews live; HSV is held in state so the hue survives passing through grey. Colour maths is in `lib/color.ts`. Used for the accent colour in Settings, Branding (`BRAND_ACCENT_PRESETS` in `lib/constants/` (split into `core`, `mock`, `export`, `ui` and `server`, re-exported from `index.ts`)) |

### Organisms

| Feature | Folder | Files | Purpose |
|---|---|---|---|
| Checker | `components/organisms/checker/` | `verdict-panel.tsx`, `check-list.tsx`, `check-announcer.tsx`, `check-event-toast.ts` | `check-announcer.tsx` (the queue's screen reader announcements) and `showEventToast` (queue events as toasts) are mounted by Home. `verdict-panel.tsx` and `check-list.tsx` are the earlier single-answer panel and photo list; Home no longer mounts them (it uses `home/check-results.tsx`), so they are unused until something else needs them |
| Results | `components/organisms/results/` | `feedback-control.tsx`, `feedback-form.tsx`, `thumb-button.tsx`, `bar-series.tsx` | Thumbs up or down per answer and the follow-up form, used by Home through `renderActions`; the bar chart used by Home's daily chart cards |
| Shell | `components/organisms/shell/` | `app-shell.tsx`, `nav-list.tsx`, `notifications-button.tsx`, `current-user.tsx`, `sidebar-store.ts`, `shell-constants.ts` | `AppShell` wraps every page: sidebar or icon rail (the rail is `--sidebar-rail-width` wide with square items), top bar and drawer on narrow screens, `<main>`; the navigation links (they keep `?mockData`); the collapsed state; the notification bell and its panel; the "Take tour" button; the signed-in user with a sign-out icon button, shown only when sign-in is on (`canSignOut`, set in `app/layout.tsx` from `BASIC_AUTH_PASSWORD`). Signing out calls `signOut()` in `lib/sign-out.ts`: HTTP Basic Auth has no real sign-out, so it sends one request with a deliberately wrong sign-in to replace the browser's saved one and reloads the start page (works in Chromium and Firefox; Safari may keep the sign-in until the window closes; counts as one failed attempt for the throttle). Theme, language and text size are set on the Settings page only |
| Tour | `components/organisms/tour/` | `tour.tsx`, `tour-button.tsx`, `tour-store.ts`, `tour-steps.ts` | The guided tour started from "Take tour" in the sidebar and drawer: up to six steps (upload bar, Classifications chart, Activity table, then the Reports, Gallery and Settings links) with a spotlight cut-out around the target and a card with Skip tour, Back and Next. Targets are found by `data-tour` attributes (`TOUR_TARGET_IDS`); a step whose target is not on screen is dropped. Starting from another page goes to Home first. Escape skips, arrow keys move between steps, focus returns to the button. `<Tour />` is mounted once in `AppShell` and renders into `<body>`; styles in `organisms/tour.css` (the cut-out has a white ring and tint so it shows on the dark sidebar; movement between steps uses `--ease-move` and stops under reduced motion) |
| Home | `components/organisms/home/` | `home-page.tsx`, `home-checker.tsx`, `upload-bar.tsx`, `staged-photos.tsx`, `check-results.tsx`, `pick-summary.tsx`, `daily-chart-card.tsx`, `verdict-split-chart-card.tsx`, `activity-card.tsx`, `export-dialog.tsx`, `batch-dialog.tsx` | The `/` route. Checking has three steps, all in `home-checker.tsx`: the upload bar takes photos (picker, drop or paste; pasted photos arrive through `usePhotoCheck`'s `onPastePick`); the chosen photos are then held in `staged-photos.tsx` as thumbnails with a remove button each, plus "Upload again" and "Check N images", and nothing is sent until that button is pressed; the run then shows in `check-results.tsx`, a panel of photo tiles under the upload bar with the progress or "N images classified", "View history" (Gallery) and "Download results" (the export dialog with this run's records). Each tile has a verdict tag; hovering the tag or focusing the tile shows the confidence, and pressing a tile opens its details under the row (file name, confidence, retry, and the feedback control). While a photo is checked a dotted scan band sweeps across it (`--scan-loop-duration`), and one full pass (`--scan-pass-duration`) plays when the answer arrives before the tag fades in; reduced motion dims the photo instead. Styles in `organisms/check-panel.css`. Also: the outcome of the last selection with skipped files by reason; the 7 day charts (Classifications is a stacked chart, one column per day split by verdict: hot dog at the bottom with faint diagonal stripes, can't tell, not hot dog on top, with a key, a y-axis with dashed gridlines and a `title` per column, fed by `dailyVerdictSplit`; False positives stays a single-colour `DailyChartCard`; colours come from `--chart-positive`, `--chart-neutral` and `--chart-negative` in `tokens/components.css`, styles in `organisms/split-chart.css`); the activity table, whose header gets one Export button from `home-page.tsx` (`actions={exportActions}`, real records only). The button opens `export-dialog.tsx`, a native modal `<dialog>` (Escape and backdrop click close it) where the person picks CSV or JSON and the file name, then downloads; the double-press guard and the success and error toasts live there. It has three bands: the title, the two fields (the file name is one bordered group where the input and a non-editable, `aria-hidden` extension suffix share the border and focus ring via `:focus-within`; the format is a natural-width segmented control on the same left edge), and a right-aligned Cancel and Download footer set apart by extra space. Reports reuse it with a custom title and PDF and CSV formats (one Download button per row; `ExportDialog` takes `title`, `formats`, `getDefaultName` and `onDownload`). Clicking an activity row (or pressing its first-cell button) opens `batch-dialog.tsx`: a wide native `<dialog>` with who uploaded and when, a one line summary (image count, total size), a close button and a grid of the batch's images, each with a tag of its verdict and confidence (`percentText`). `ActivityCard` receives all records (`records` prop) and filters them by the row's `batchId`; a record without `thumbnailUrl` shows the plain placeholder tile. Both dialogs share the box, backdrop, padding, title, entrance and inherited text reset rules (`text-align`, `white-space`, `font-weight` and the like, so a dialog mounted inside a right-aligned table cell does not inherit them) in `organisms/dialog.css` (`.dialog`, `.dialog--wide`, `.dialog__body`, `.dialog__title`); the wide width is `--dialog-width-wide` in `tokens/components.css` |
| Gallery | `components/organisms/gallery/` | `gallery-view.tsx`, `gallery-tile.tsx` | The `/gallery` route: one filter row (classification on the left, From and To `DatePicker`s on the right, "Clear dates" only when a date is set) over a grid of square tiles, `GALLERY_PAGE_SIZE` per page with Previous, "Page N of M" and Next under the grid; changing a filter returns to page 1. While data loads it shows `GALLERY_SKELETON_TILES` skeleton tiles (same box and line heights as a real tile) and a skeleton count line; each thumbnail shows a skeleton sweep until it loads, via `PhotoFrame` (`components/ui/molecules/photo-frame.tsx`, also used in the batch dialog): cached images appear at once, others fade in over 140 ms, broken ones stay plain |
| Reports | `components/organisms/reports/` | `reports-view.tsx` | The `/reports` route: a `DataTable` of monthly totals, newest first, with "Download PDF" as the primary row action (`lib/report-pdf.ts`, jsPDF loaded on click) and a quiet CSV download of the month's records. While records load it shows `ReportsSkeleton`: the real header row and `REPORTS_SKELETON_ROWS` (6) placeholder rows built with the same `data-table__*` markup, each cell holding a `Skeleton` sized by `REPORTS_SKELETON_WIDTH` (month, count, agreement, Download button), so rows, padding and edges match the loaded table. The region is `aria-busy` and a visually hidden `role="status"` says "Loading" once; there is no entrance animation when the rows replace it. It is a local copy of the table markup, to be switched to a shared `DataTable` skeleton API later |
| Settings | `components/organisms/settings/` | `settings-page.tsx`, `settings-panel.tsx`, `history-settings.tsx` | The `/settings` route: four titled cards in two columns (one under 56rem): Appearance (language, theme, text size) and Accessibility (contrast, motion, read aloud) on the left, Branding and History (clear, with Undo) on the right. Each card is a size container; rows put label and control side by side from 30rem of card width and stack below that. No per-row dividers. |
| Branding | `components/organisms/branding/` | `brand-mark.tsx`, `brand-logo.tsx`, `branding-settings.tsx` | Header logo and product name; a custom logo or the built-in mark; the branding section of the Settings page (admin token, name, logo, accent, reset) |
| Toasts | `components/organisms/toast/` | `app-toaster.tsx`, `live-announcer.tsx`, `toast-host.ts`, `toast-icons.tsx` | The one Sonner toaster; its live regions; moving it into an open dialog's top layer; state glyphs |

### Where a new component goes

1. A single control or text primitive with no idea which app it is in: atom.
2. A reusable combination of atoms that still takes all data and copy as props: molecule.
3. Anything that reads a hook, a store, `lib/` or the message catalogue: organism, in the folder of its feature.

Its CSS goes in `app/styles/<layer>/<component>.css` inside the matching `@layer`, imported from `app/globals.css` in layer order. Files are kebab-case, components and their `Props` interfaces are PascalCase named exports, and class names follow BEM (`.block__element`, `.block--modifier`).

## Routes and the app shell

```
app/layout.tsx            fonts, brand tokens on <html>, boot scripts, AppToaster
  AppShell                components/organisms/shell/app-shell.tsx
    app/page.tsx          HomePage
    app/gallery/page.tsx  GalleryView
    app/reports/page.tsx  ReportsView
    app/settings/page.tsx SettingsPage
```

- The root layout renders `AppShell` once with the signed-in user name, so the sidebar and its state survive moving between pages. Each page only renders its own content.
- Notifications: a bell (`notifications-button.tsx`) sits between the brand name and the collapse button (and left of the menu button in the mobile top bar). It opens a native popover panel (`popover="auto"`, top layer, so the scrolling sidebar cannot clip it; light dismiss and Escape come from the browser) placed with fixed coordinates measured from the bell on open and on resize. The panel lists the last toasts, newest first. Every toast raised through `notify` (`raise` in `lib/notify.ts`, which every helper such as `notifyResults` and `showEventToast` ends in) is recorded by `lib/notifications-store.ts`: loading toasts are skipped, a toast updated under the same id replaces its entry, the list is capped at `NOTIFICATIONS_LIMIT` (30) and kept in `sessionStorage` (memory when blocked). Entries keep the message key and values, so they render in the active language. Closing the panel marks everything read; the bell shows an `--accent` dot only while something is unread. Styles: `app/styles/organisms/notifications.css`.
- From 56 rem the sidebar is visible; it collapses to an icon rail (`sidebar-store.ts`, saved in localStorage). Below 56 rem a top bar opens the same `NavList` in a modal drawer.
- The sidebar is dark in every theme and reads its own tokens from `app/styles/tokens/semantic.css`: `--sidebar-bg`, `--sidebar-ink`, `--sidebar-ink-muted`, `--sidebar-ink-faint`, `--sidebar-active-bg`, `--sidebar-control-bg`, `--sidebar-header-bg`, `--sidebar-line`, `--sidebar-focus`. Sizes are component tokens: `--sidebar-width`, `--sidebar-rail-width`, `--sidebar-padding`, `--sidebar-item-radius`, `--sidebar-item-height` (compact from 56rem, touch-sized in the drawer), `--sidebar-control-height`, `--sidebar-control-radius`, `--sidebar-panel-radius`. The page panel is inset by `--page-padding-block` and `--page-padding-inline`.
- Pages use `Page` and `PageHeader` (`components/ui/molecules/page-header.tsx`) as the page wrapper and title row, `Card` (`components/ui/atoms/card.tsx`) for panels, `DataTable` (`components/ui/molecules/data-table.tsx`) for tables, and `StatusDot` (`components/ui/atoms/status-dot.tsx`) for a verdict shown as a dot plus its word, never colour alone.
- Charts read `--chart-bar`, `--chart-bar-radius`, `--chart-baseline` and `--chart-height` from `app/styles/tokens/components.css`.

### Dashboard data

`lib/dashboard-data.ts` is the one data layer for Home, Gallery and Reports.

- `useDashboardRecords()` returns `{ records, isMock, isReady }`. Real records come from the records store (`lib/records-store.ts`); with mock mode on, only generated records from `lib/mock-data.ts` are returned.
- Pages derive everything through selectors: `dailyClassifications`, `dailyFalsePositives`, `isFalsePositive`, `toBatchRows`, `toMonthlyReports`, `recordsInMonth`, `toExportRecords`, `monthlyExportFileName`.
- Mock records are the seeded set plus a fixed plan for each of the last seven days (`MOCK_WEEK_PLAN` in `lib/constants/` (split into `core`, `mock`, `export`, `ui` and `server`, re-exported from `index.ts`), added by `generateWeekRecords` in `lib/mock-data.ts`), so the Home charts always show a full week, including false positives.
- Mock mode: `?mockData=true` turns it on and `?mockData=false` off. `isMockMode()` remembers it in sessionStorage (`hdon.mockData`) for the tab, and `withMockParam()` keeps it on links. Generated data uses a fixed seed (`MOCK_SEED`), so it is the same on every visit, and it is never written to the records store or sent to the server. Each generated record gets a sample photo from `public/mock/` (480 x 480 px centre-cropped WebP squares of 9 to 49 KB, listed in `MOCK_PHOTOS` in `lib/constants/` (split into `core`, `mock`, `export`, `ui` and `server`, re-exported from `index.ts`)) chosen from the verdict it already had, so counts per day and batch are unchanged; the file name and `thumbnailUrl` match the photo. Some of these photos carry a stock-site watermark and are for the sample data only. `next.config.ts` serves `/mock/*` with `Cache-Control: public, max-age=86400, stale-while-revalidate=604800` (the names are stable, so not `immutable`; a config change needs a dev server restart). Regenerate a photo from its original: `ffmpeg -y -i ORIGINAL -vf "crop='min(iw,ih)':'min(iw,ih)',scale=480:480:flags=lanczos,format=rgb24" -frames:v 1 NAME.png && cwebp -quiet -q 75 -m 6 -sharp_yuv -sns 70 -metadata none NAME.png -o public/mock/NAME.webp` (quality 75 by default; 60 for croissants-cloth and bananas-green, 50 for radishes-light, 45 for radishes-dark, which are too detailed to reach about 25 KB at 75). Both tools are Homebrew packages. The photos are shown as plain `<img>` without `width`/`height` attributes because the CSS sizes every tile and real thumbnails keep their own aspect ratio.
- Reports: `toMonthlyReports` gives the table rows; `recordsInMonth` and `toExportRecords` feed the CSV, and `lib/report-pdf.ts` builds the PDF. jsPDF is imported only when "Download PDF" is pressed, so it stays out of the first page load.
- Thumbnails for the gallery come from `lib/thumbnail.ts`: a 240 px JPEG made from the prepared upload, kept for the 60 newest records. When storage is full, thumbnails are dropped before any record.
- Real records carry `uploadedBy` (the signed-in name, passed to `recordFinishedItem(item, { uploadedBy })`; empty shows as "You") and `batchId` (`run-<session id>-<run id>`, unique across page loads).
- No clock reads during prerender. `isReady` comes from `useSyncExternalStore` with a server snapshot of `false`, so it is false during the server render and the first hydration pass. Until then `useDashboardRecords` returns an empty list without reading the clock, and pages render fixed-size skeletons. The daily selectors read the clock for their day range, so call them only once `isReady` is true, or pass `today` as their third argument. Cache Components refuses a prerender that reads the current time.
- Home loading state: while `isReady` is false the Classifications and False positives cards and the Activity table show `Skeleton` placeholders with the same sizes as the loaded content (fixed column heights from `HOME_CHART_SKELETON_HEIGHTS`, six table rows via `DataTable` `loadingRows`), so nothing shifts when data arrives. `home-page.tsx` renders one visually hidden `role="status"` ("Loading", key `dashboard.loading`) and sets `aria-busy` on the charts and the Activity section; the Export button stays visible but disabled. There is no entrance animation when real content replaces the skeletons.

## Client state and data flow

### The check queue

`lib/use-photo-check.ts` owns every check in the current visit through one reducer over an ordered list of items. Each item moves through `queued`, `checking`, then `done`, `error` or `cancelled`. Types live in `lib/check-types.ts`, which has no React imports, so any feature can use them.

```ts
// lib/check-types.ts (abridged)
export interface CheckItem {
  id: number;
  fileName: string;
  status: CheckItemStatus;
  result?: CheckResult;
  error?: CheckIssue;
  checkId?: string;
  hash?: string;
  durationMs?: number;
  checkedAt?: string;
  runId: number;
  attempt: number;
  // ...
}
```

Nothing that can be computed is stored. `summarize()` derives the counts, the current run's progress ("3 of 12 checked"), the featured item for the answer panel, the effective pause (a stored rate limit pause, or offline from `navigator.onLine`) and whether anything is running. The hook returns `{ items, summary, actions }`.

Work that is not state lives in refs: the AbortController per running item (the true count of requests in flight), the chosen files, prepared uploads kept for retries, the in-memory result cache keyed by upload hash, and in-flight requests keyed by hash so duplicates share one. A scheduling effect starts queued items while fewer than two are running and the queue is not paused. Every item action carries an attempt number, and the reducer ignores outcomes from an attempt that is no longer current.

Supporting modules:

| Module | Role |
|---|---|
| `lib/pick-photo.ts` | Turns a drop, paste or file picker selection into photos plus summary notices |
| `lib/prepare-image.ts` | Decode (with an `<img>` fallback when `createImageBitmap` is missing), rotate, resize, re-encode |
| `lib/photo-hash.ts` | SHA-256 of the upload, with a non-cryptographic fallback where Web Crypto is unavailable |
| `lib/check-rate-limit.ts` | 10 per minute sliding window in localStorage, shared across tabs |
| `lib/request-verdict.ts` | The request, a 35 second timeout, response validation, 429 handling |
| `lib/describe-result.ts` | The one place where codes and values become words |

### The external store pattern

The other client stores share one shape: module state, a set of listeners, `subscribe`, `get` and `getServer` functions for `useSyncExternalStore`, localStorage persistence, cross-tab sync through the `storage` event, and an in-memory fallback when storage is blocked.

```ts
// lib/display-preferences.ts (abridged)
export function getPreferences(): DisplayPreferences {
  try {
    if (!hasLoaded) {
      current = readStored();
      hasLoaded = true;
    }
    return current;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}
```

| Store | File | Holds |
|---|---|---|
| Records | `lib/records-store.ts` | The 500 newest finished checks and their feedback. No image data. |
| Display preferences | `lib/display-preferences.ts` | Theme, text size, contrast, motion, read aloud |
| Brand | `lib/brand-store.ts` | Name, logo and accent override, shared through `/api/branding` when Supabase is on |
| Locale | `lib/i18n/core.ts` | The chosen language |

### Connecting features to the check queue

Home (`components/organisms/home/home-checker.tsx`) calls `usePhotoCheck({ onEvent, onItemFinished, onPastePick })` directly and renders `StagedPhotos` and `CheckResults`. The feedback control for a finished photo is rendered by `CheckResults` in the selected tile's details. Features attach through two seams instead of editing them:

| Prop | Type | Use |
|---|---|---|
| `renderActions` | `(item: CheckItem) => ReactNode` | Controls for each finished photo, under the featured verdict and at the end of each finished row. The feedback buttons use it. |
| `onItemFinished` | `(item: CheckItem) => void` | Called once per item id when it reaches `done`, from an effect, never during render. The records store's `recordFinishedItem` uses it. |
| `onEvent` | `(event: CheckEvent) => void` | Queue events suited to a toast (batch finished, offline and back online, pause and resume). `showEventToast` turns them into `notify` calls with `announce: false`, because the checker's own live regions already announce them. |

`renderActions` is a prop of `VerdictPanel` and `CheckList`. `onItemFinished` and `onEvent` are options of `usePhotoCheck`. `home-page.tsx` passes `onItemFinished`, which calls `recordFinishedItem(item, { uploadedBy })` with the name from `useCurrentUser()`.

## Localization

Every user-visible string, including aria labels, alt text and read-aloud sentences, is a key in `lib/i18n/messages/en.ts`. `de.ts` and `it.ts` must define every key, so a missing translation fails the type-check.

- Keys are flat strings. Interface copy has no prefix; groups use prefixes such as `check.`, `notify.`, `error.`, `verdict.`, `code.<error code>`, `home.`, `gallery.`, `reports.`, `nav.`, `shell.`, `export.`, `feedback.`.
- Each message is one whole template with `{name}` placeholders, filled by `formatMessage` in `lib/format-message.ts`. Sentences are never assembled from pieces. Plurals use separate keys for one and other, or wording that reads for any count.
- Components call `const translate = useT()` from `@/lib/i18n`, then `translate("check.progress", { finished, total })`. Where `translate` is already imported from `@/lib/i18n` (as in `settings-panel.tsx`), the hook result is named `translateMessage` instead. Code outside React calls `translateActive` from `lib/i18n/core.ts`. `formatNumber`, `formatPercent` and `formatDateTime` format with the active locale, and `getSpeechLang()` sets the language for read aloud.
- State never holds finished text. A failed check stores a client code, values, and the server's `code` and English message. `issueText` in `lib/describe-result.ts` shows `code.<serverCode>` when the catalogue has it, then the server's message, then `check.error.<code>`.

```ts
// lib/describe-result.ts
const serverKey = `code.${issue?.serverCode ?? ""}`;
if (issue?.serverCode && isMessageKey(serverKey)) {
  return translateActive(serverKey, issue?.values ?? {});
}
```

To add a language: add a file next to `en.ts`, register it in `lib/i18n/core.ts`, and add its name to the picker.

## Notifications

`lib/notify.ts` is the only way to raise a toast. Components never import Sonner.

```ts
notify.success("batchFinished", { done: 4, total: 5 }, { id: "batch" });
```

| Rule | Detail |
|---|---|
| Messages | A catalogue key plus values, never literal text |
| Ids | Default to the message key. The same id updates one toast instead of stacking. The checker uses `check-run-<runId>`, `check-connection` and `check-pause`. |
| Timing | About 4 s for success and info, 8 s for errors and warnings, 10 s with an action, longer for long text (up to 20 s). Error and warning toasts with an action stay until closed. Loading toasts stay until updated. |
| Pausing | While hovered, while focus is inside, and while the tab is hidden |
| Announcing | Polite for most, assertive for errors, through `components/organisms/toast/live-announcer.tsx`. Pass `announce: false` when the page already announces the same news. |

Toasts are for the outcome of an action. The state of the current check stays in the answer panel, and skipped files stay inline in the photo area.

## Accessibility and mobile conventions

| Area | Convention |
|---|---|
| Touch targets | At least 2.75 rem (`--control-height`) |
| Hover | Every `:hover` sits inside `@media (hover: hover) and (pointer: fine)`. Press feedback uses `:active`. |
| Focus | A visible focus ring from `base.css` on every focusable element, sized by `--focus-ring-width` and coloured by `--focus` |
| Disabled controls | `aria-disabled` so they stay focusable and announced, with visible text saying why |
| Live regions | The checker has its own polite and assertive regions (`components/organisms/checker/check-announcer.tsx`). A batch is announced at its start, every five finished photos and at its end. The panel itself is not a live region. Countdowns are visible but hidden from screen readers. |
| Colour | Never the only signal: verdicts and row statuses are words |
| Safe areas | The shell and header pad with `env(safe-area-inset-*)` |
| Motion | Transitions only on transform, opacity and background colour, under 300 ms, with `var(--ease-out)`. Every movement has a matching rule in both reduced-motion blocks: the OS query and `:root[data-motion="reduce"]`. |
| Sizes | rem everywhere, so the text size setting scales the whole interface |

## Adding a feature

A worked example: a "copy result" button on each finished photo.

1. **Copy.** Add `copyResult` and `notify.resultCopied` to `lib/i18n/messages/en.ts`, then to `de.ts` and `it.ts`. The type-check lists any language you missed.
2. **Component.** It reads the catalogue, so it is an organism: `components/organisms/results/copy-result.tsx`, taking `item: CheckItem` as a prop and using `Button` from `@/components/ui`.
3. **Style.** If it needs its own rules, add `app/styles/organisms/copy-result.css` inside `@layer organisms`, reading semantic or component tokens only, and import it from `app/globals.css` with the other organisms files, before `utilities.css`.
4. **Wire it.** Render it in the selected photo's details in `components/organisms/home/check-results.tsx`, next to `FeedbackControl`.
5. **Feedback.** Call `notify.success("resultCopied", {}, { id: "result-copied" })` after copying.
6. **Check.** `npx tsc --noEmit` and `npm run lint`.
