# Saefr Photos — Screen & Component UX Specifications

## 1. Navigation Rail (Desktop `240px`) & Mobile Drawer
- **Surface:** `bg-card` (or `bg-background`) with a single `border-r border-border` divider—no floating rounded outer card wrapper.
- **Nav Links (`Photos`, `Trash`, `Settings`):** Full-width `<Button class="w-full justify-start gap-3 h-9 px-3" variant="ghost">` with `18px` Lucide icons. Active route uses `bg-accent text-accent-foreground font-medium` (never bright blue fill).
- **Primary CTA (`Upload`):** Anchored cleanly above the account footer using `<Button class="w-full justify-center gap-2">` (`bg-primary text-primary-foreground`).
- **Account Footer & Popover:** Compact trigger row with `<Avatar class="h-8 w-8">`, username (`text-sm font-medium`), role (`text-xs text-muted-foreground`), and `ChevronsUpDown` icon. Clicking opens a `w-60 p-1.5` `<Popover.Content>` containing compact `<Button class="w-full justify-start gap-2" size="sm" variant="ghost">` rows (`Account settings`, `Administration`), a `<Separator class="my-1"/>`, and `Sign out`.

## 2. Gallery Header & Floating Bulk Selection Bar
- **Sticky Top Bar (`h-14`):** `bg-background/85 backdrop-blur-md border-b border-border`. Holds view title/date context on the left and compact icon controls (Search trigger, Layout popover trigger, Theme toggle) on the right.
- **Bulk Selection Pill:** When `selectedIds.size > 0`, show a floating pill bar (`bg-popover/95 backdrop-blur-md border border-border shadow-lg rounded-full px-4 h-11`) with count (`3 selected`), `Select all`, `Restore` (in Trash), `Move to Trash` / `Delete permanently`, and `Clear (Esc)`.

## 3. Layout Popover (Top-Right Menu)
- **Container:** `<Popover.Content class="w-80 p-4 rounded-xl border border-border bg-popover text-popover-foreground shadow-lg">` with a compact `<Button class="h-7 w-7" size="icon" variant="ghost">` close trigger.
- **Grid vs. Mosaic Cards:** Two equal `1px`-bordered selectable tiles (`rounded-lg p-3 border text-center transition-colors`):
  - Default: `border-border bg-background hover:bg-accent/50`
  - Active: `border-primary bg-primary/5 text-foreground ring-1 ring-primary`
- **Density Stepper & Grouping:** Separated by `<Separator class="my-3"/>`. Use `outline` `icon` buttons (`h-7 w-7`) for `-` / `+` stepper and `<ToggleGroup>` or compact segmented triggers for `Day | Week | Month | Year`.

## 4. Photo Grid & Justified Mosaic
- **Spacing & Radii:** `gap-1` (`4px`) between tiles; `rounded-sm` (`4px`) on media containers; `overflow-hidden bg-muted`.
- **Hover & Selection Affordance:** Subtle top-gradient scrim on hover revealing a top-left `<Checkbox>` (`rounded-full` or `rounded-sm` with high-contrast white/primary ring). Selected tiles scale media slightly (`scale-[0.96] transition-transform duration-150`) inside a `ring-2 ring-primary` frame (Apple Photos / Immich selection cue).
- **Section Headers:** Sticky or clean typographic headers (`text-sm font-semibold text-foreground` for date/month + `text-xs text-muted-foreground` for location/count), zero background boxes.

## 5. Timeline Scrubber (Right Edge)
- **Track:** Subtle vertical rail (`w-6`) pinned to the right edge of the scroll viewport (`z-20`).
- **Active Pill:** High-contrast floating tooltip (`bg-popover text-popover-foreground border border-border shadow-md rounded-full px-3 py-1 text-xs font-medium`) tracking pointer Y-position during hover/drag.

## 6. Lightbox & EXIF Metadata Drawer
- **Canvas:** Fixed `inset-0 z-50 bg-[#09090b] text-zinc-50` (always dark-locked).
- **Top & Bottom Chrome:** Auto-hiding translucent controls (`bg-black/45 hover:bg-black/70 backdrop-blur-md border border-white/10 text-white`).
- **Metadata Drawer (`I` shortcut):** `<Sheet.Root>` with `<Sheet.Content class="w-80 sm:w-96" side="right">` displaying capture date/time, filename, dimensions/megapixels, file size, camera make/model, lens, focal length, aperture, shutter speed, and ISO in clean key-value rows.

## 7. Settings (`Appearance` & Sub-Pages)
- **Layout:** Clean two-column split (`180px` left sub-nav + `max-w-2xl` content column) directly on `bg-background`—no outer full-page rounded card box.
- **Option Cards (`Auto`, `Light`, `Dark` & `Grid`, `Mosaic`):** `1px` `border-border rounded-lg p-3 bg-card`, transitioning to `border-primary ring-1 ring-primary bg-primary/5` when selected.
- **Row Controls (`Photos per row`, `Group photos by`):** Clean horizontal setting rows (`flex items-center justify-between py-3.5`) separated by `<Separator/>`—never wrapped in gray pill boxes.
