# Components

The interface is built in layers. Each layer may use the layers below it, never above.

| Layer | Folder | Rules |
| --- | --- | --- |
| Atoms | `components/ui/atoms/` | Smallest pieces (Button, Switch, TextField, Heading...). No app knowledge, no data, no hard-coded copy: every user-visible string, including aria labels, arrives as a prop. Styled only through component tokens. |
| Molecules | `components/ui/molecules/` | Compose atoms into a small reusable unit (SettingsGroup, ErrorState, LikelihoodScale...). No data fetching, no stores, no `lib/` business logic. Copy still comes in as props. |
| Organisms | `components/organisms/<feature>/` | Feature sections wired to hooks, stores and copy (the checker, the verdict panel, display settings). These may import `lib/`. |
| Templates and pages | `app/` | Route layout and composition only. |

Import atoms and molecules from `@/components/ui` (or their own file). Organisms are imported from their own path.

## Tree

```
components/
  ui/
    class-names.ts                 joinClassNames helper
    index.ts                       barrel: atoms + molecules + joinClassNames
    atoms/                         button, icon-button, switch, segmented-control, field, text-field,
                                   text-area, select, progress-bar, spinner, panel, card, status-dot,
                                   icons, heading, text, visually-hidden, inline-script
    molecules/                     settings-group, stat, empty-state, error-state, confirm-inline,
                                   file-drop-target, likelihood-scale, page-header (Page, PageHeader),
                                   data-table, color-picker, calendar, date-picker
  organisms/
    checker/                       verdict-panel, check-list, check-announcer,
                                   check-event-toast (showEventToast)
    shell/                         app-shell (AppShell: sidebar, rail, top bar, drawer, <main>),
                                   nav-list, notifications-button (bell + popover panel), sidebar-store, shell-constants,
                                   current-user (useCurrentUser)
    settings/                      settings-page, settings-panel, history-settings (the /settings route: four cards in two columns)
    tour/                          tour (spotlight + card), tour-button, tour-store, tour-steps
    home/                          the / route: home-page, home-checker, upload-bar, staged-photos,
                                   check-results, pick-summary,
                                   daily-chart-card, verdict-split-chart-card, activity-card, export-dialog, batch-dialog
    gallery/                       the /gallery route: gallery-view (skeleton tiles while loading), gallery-tile
    reports/                       the /reports route: reports-view (with its loading skeleton table)
    branding/                      brand-mark, brand-logo, branding-settings
    toast/                         app-toaster, live-announcer, toast-host, toast-icons
    results/                       feedback-control, feedback-form, thumb-button, bar-series
app/styles/
  tokens/                          primitives.css, semantic.css, components.css   (@layer tokens)
  base.css                         reset, body, focus ring                         (@layer base)
  atoms/                           one file per atom                               (@layer atoms)
  molecules/                       one file per molecule                           (@layer molecules)
  organisms/                       app-shell, home, gallery, reports, settings, photo-picker,
                                   verdict-panel, check-list, branding-settings, results, dialog, export-dialog,
                                   batch-dialog, check-panel, split-chart, notifications, tour
                                                                                   (@layer organisms)
  utilities.css                    .visually-hidden, .fine-pointer-only            (@layer utilities)
  organisms/toast.css              UNLAYERED on purpose
```

Turbopack emits the `@layer tokens, base, atoms, molecules, organisms, utilities;` statement in
`app/globals.css` after the imported files' layer blocks (verified in the production build), so
layer priority is decided by the order in which each layer FIRST appears in the imports. Rules:

- Keep the imports grouped tokens, base, atoms, molecules, organisms, then `utilities.css`, then
  the unlayered `organisms/toast.css`. Add a new organisms file before the `utilities.css` import.
- Never put a block of a later layer in an earlier-imported file (for example `@layer utilities`
  inside `base.css`): that layer would then rank below everything imported after it.

`app/styles/organisms/toast.css` is the one unlayered component file: Sonner injects an unlayered
stylesheet that would beat any layered rule.

The logo upload in branding-settings is a `label.button` wrapping a visually hidden file input, the
one place that uses the `.button` class without the Button atom: a file picker must be opened by a
label (or a script), and the label keeps it keyboard and screen reader friendly.

## Naming

- Files are kebab-case (`segmented-control.tsx`); components and their `Props` interfaces are PascalCase named exports (`SegmentedControl`, `SegmentedControlProps`). No default exports.
- CSS classes follow BEM: `.block`, `.block__element`, `.block--modifier`. Atoms keep the existing class names (`.button`, `.button--primary`, `.segmented`, `.switch`, `.field__*`, `.progress`, `.scale`, `.visually-hidden`) so legacy markup and atoms look identical.
- Each component's CSS lives in `app/styles/<layer>/<component>.css`, wrapped in `@layer atoms`, `@layer molecules` or `@layer organisms`, and imported from `app/globals.css` in that order.

## Tokens

`app/styles/tokens/` holds three layers: primitives (raw scales), semantic (meaning per theme and setting) and components (per-component knobs such as `--button-height`). Component CSS reads semantic and component tokens only, never primitives, and uses rem, not px. See the comment at the top of `semantic.css` for how a deployer re-skins.

## Where does a new component go?

1. Is it a single control or text primitive with no idea what app it is in? Atom.
2. Does it combine atoms into a reusable pattern but still take all data and copy as props? Molecule.
3. Does it read a hook, a store, `lib/` or the copy catalog? Organism, in the folder of the feature it belongs to.

## Conventions

- JSDoc on every component and function, with an `@example` on atoms and molecules.
- try/catch in every function body except React components and hooks.
- React 19: `ref` is a normal prop; no `forwardRef`.
- Disabled buttons use `aria-disabled` (see `Button`), so they stay focusable and announced.

## App shell and pages

`app/layout.tsx` wraps every route in `<AppShell user>`; the shell owns the only `<main id="main">`,
the navigation, the notification bell, the tour button and the signed-in user. A page (app/<route>/page.tsx) renders an
organism whose root is:

The bell (`NotificationsButton`, used in the sidebar brand row and the mobile top bar) shows the toast history kept by `lib/notifications-store.ts`; `notify` records each toast, so components only call `notify`. Pass `placement="sidebar"` or `"topbar"` (`NOTIFICATIONS_PLACEMENT`).

```tsx
<Page>
  <PageHeader title={translate("reports.title")} actions={...} />
  ...cards (Card), tables (DataTable), states (StatusDot always with its label)...
</Page>
```

`ColorPicker` (`components/ui/molecules/color-picker.tsx`) replaces the native colour input. It is used for the accent colour in Settings, Branding (`branding-settings.tsx`), with `id` tied to the visible label and `presets` from `BRAND_ACCENT_PRESETS`. `onChange` fires on every drag step with lowercase six digit hex; the caller decides whether that is cheap (the brand store is). Its popover follows the date picker's: native `popover="auto"`, `position: fixed`, 160 ms scale and fade from the corner nearest the trigger.

`DatePicker` (`components/ui/molecules/date-picker.tsx`) replaces `<input type="date">`; the Gallery From and To filters use it. It takes and gives "YYYY-MM-DD" strings (`parseIsoDate` and `formatIsoDate` convert to and from local dates; never `new Date("YYYY-MM-DD")` or `toISOString()`, which shift the day) and spreads `Field` control props, so the visible label names and focuses the trigger. `Calendar` (`calendar.tsx`) wraps `react-day-picker` (v10) in single mode; the app locale maps to the library's `en-GB`, `de` and `it` locales (month and weekday names, first weekday, aria labels).

Why `react-day-picker` and not shadcn/ui's files: shadcn's Calendar is a Tailwind-styled wrapper around `react-day-picker`, and this project has no Tailwind and must not get it. We use the same library and the same pattern (calendar in a popover opened by a button), pass our own class names through `classNames` (the library's stylesheet is not imported) and style them with tokens in `app/styles/molecules/calendar.css` and `date-picker.css`. `react-day-picker` brings `date-fns` and `@date-fns/tz` as its own dependencies; there is no Radix, Base UI or lucide.

`DataTable` rows can open something: pass `onRowClick` and `getRowLabel`. The whole row is clickable and the first cell holds a real button named by `getRowLabel` (see the Activity card and `batch-dialog.tsx`). Home's two dialogs share the `.dialog` shell in `app/styles/organisms/dialog.css`.

`DataTable` can show placeholder rows while data loads: pass `loadingRows` (a count) and give columns a `skeletonWidth` (and `skeletonDot` for a leading circle). The header stays real, the rows are `aria-hidden`, and each cell holds a text line as tall as real text, so the table does not move when rows arrive (see the Home Activity card). Home's charts do the same with `Skeleton` in `verdict-split-chart-card.tsx` and `BarSeries` (`isLoading`): fixed-height placeholder columns from `HOME_CHART_SKELETON_HEIGHTS`, the real plot height and baseline. Home says "Loading" once in a visually hidden `role="status"` in `home-page.tsx` and sets `aria-busy` on the loading regions; the cards add no status of their own, and the real content replaces the skeletons with no entrance animation.

Pages never render `<main>`, a second h1, or header chrome. Nav links keep mock mode through
`withMockParam` from lib/dashboard-data.ts. The sidebar is dark in every theme: inside `.sidebar`,
`.app-topbar` and `.drawer` the control tokens are re-pointed at `--sidebar-*`, so atoms need no
dark variants. Collapse state lives on `<html data-sidebar="collapsed">`, applied before paint by
SIDEBAR_BOOT_SCRIPT.


`ui/molecules/photo-frame.tsx` (`PhotoFrame`): an image that fills a positioned parent, with a skeleton sweep until it loads and a short fade in; used by gallery tiles and the batch dialog.
