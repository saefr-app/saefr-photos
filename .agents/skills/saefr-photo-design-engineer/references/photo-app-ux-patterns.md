# Saefr Photos — Screen & Component UX Specifications

## 1. Inset App Shell (`Sidebar.Provider` + `Sidebar.Root variant="inset"` + `Sidebar.Inset`)
- **Architecture:** Outer recessed frame & navigation rail (`bg-sidebar`, `--sidebar`) wraps the elevated content canvas (`<Sidebar.Inset>`, `bg-background rounded-xl border border-border shadow-2xs`) across all authenticated app routes (`Photos`, `Trash`, `Pending deletions`, `Settings`). Collapses cleanly into a mobile `<Sheet>` drawer below `1024px`.
- **Sidebar Header (Brand Mark):** Non-interactive transparent `<div class="brand">` row (`flex h-10 items-center gap-2.5 px-2.5 bg-transparent`) containing the `Saefr` logo mark (`26×20`) and `<strong class="font-bold">Saefr</strong> Photos`.
- **Navigation Sections:** Grouped under compact uppercase labels (`text-[11px] font-medium tracking-wider text-muted-foreground uppercase px-2.5`), e.g. `Library` (`Photos`, `Trash`) and `System` (`Settings`). Active route lifts onto the white card plane (`bg-card border border-border shadow-2xs font-medium text-foreground`) rather than a competing blue fill.
- **Sidebar Footer:** Full-width primary `Upload` `<Button>` (`bg-primary text-primary-foreground`) above the elevated user account trigger card (`bg-card border border-border shadow-2xs rounded-xl min-h-[52px]`) with `<Avatar class="size-8">`, username, role, and `IconSelector`. Clicking opens a compact `<Popover.Content class="w-56 gap-0 p-1.5">` with `Account settings`, `Administration` (when admin), `<Separator class="my-1" />`, and `Sign out`.

## 2. Grid Top Strip (`h-11`) & Page Headers
- **Opaque Grid Top Strip (`h-11`, `44px`):** Sticky inside `<Sidebar.Inset>` (`bg-background` matching the canvas below — strictly opaque, no `backdrop-blur`, no bottom border divider). Holds the dynamic pinned section date on the left (plus `<Sidebar.Trigger class="lg:hidden">` on viewports `<1024px`) and the three-vertical-dots `ViewOptionsMenu` trigger on the right. As the user scrolls through photos, the pinned section date updates dynamically in the top bar.
- **Photo Grid Canvas:** Photos render directly below the top strip without extra heading/segmented-control toolbars taking vertical space above the grid. Secondary pages (`Trash`, `Pending deletions`) may use clean page titles + outline actions / segmented controls when needed.

## 3. Layout Popover (Top-Right Menu)
- **Container:** `<Popover.Content class="w-72 gap-0 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-lg">` with `preventScroll` focus management and a compact `<Button class="size-7" size="icon" variant="ghost">` close trigger.
- **Grid vs. Mosaic Cards:** Two equal `1px`-bordered selectable tiles (`rounded-lg p-2.5 border text-center transition-colors`):
  - Default: `border-border bg-background hover:bg-accent/50`
  - Active: `border-primary bg-primary/5 text-foreground ring-1 ring-primary`
- **Density Stepper & Grouping:** Separated by `<Separator class="my-2.5" />`. Use `outline` `icon` buttons (`size-7`) for `-` / `+` stepper and `<ToggleGroup>` for `Day | Week | Month | Year`.

## 4. Photo Grid & Justified Mosaic
- **Spacing & Radii:** `gap-1` (`4px`) between tiles; `rounded-sm` (`4px`) on media containers; `overflow-hidden bg-muted`. Zero card borders or drop shadows on photo tiles.
- **Hover & Selection Affordance:** Subtle top-gradient scrim on hover. Selected tiles scale media slightly inside a `ring-2 ring-primary` frame.
- **Section Headers:** Clean typographic date/timeline headers (`text-sm font-semibold text-foreground`), zero background boxes.

## 5. Timeline Scrubber (Right Edge)
- **Track:** Subtle vertical rail (`w-6`) pinned to the right edge of the inset scroll viewport (`z-15`).
- **Active Pill:** High-contrast opaque pill (`bg-popover text-popover-foreground border border-border shadow-md rounded-full px-3 py-1 text-xs font-medium`) tracking pointer Y-position during hover/drag.

## 6. Lightbox & EXIF Metadata Drawer
- **Canvas:** Fixed `inset-0 z-42 bg-[#09090b] text-[#fafafa]` (always dark-locked).
- **Top & Nav Controls:** Clean white vector icons (`color: #ffffff; background: transparent; border: 0`) with subtle drop shadow for legibility and zero circular chrome/tooltips.
- **Metadata Drawer (`I` shortcut):** `<Sheet.Root>` with `<Sheet.Content class="dark w-80 bg-[#09090b] p-5 text-[#fafafa] sm:w-96" side="right">` displaying capture date/time, filename, dimensions/megapixels, file size, camera make/model, lens, exposure pills, and location coordinates in clean key-value rows.

## 7. Settings (`Appearance` & Sub-Pages)
- **Layout:** Clean two-column split (`180px` left sub-nav + `max-w-2xl` content column) directly inside `<Sidebar.Inset>` (`bg-background`)—no outer full-page rounded box. Active sub-nav item uses the elevated `bg-muted border border-border shadow-2xs` style.
- **Option Cards (`Auto`, `Light`, `Dark` & `Grid`, `Mosaic`):** `1px` `border-border rounded-lg p-2.5 bg-card`, transitioning to `border-primary ring-1 ring-primary bg-primary/5` when selected.
- **Row Controls (`Photos per row`, `Group photos by`):** Clean horizontal setting rows (`flex items-center justify-between py-3.5`) separated by `<Separator/>`—never wrapped in nested gray pill boxes.
