# Saefr Photos — Semantic Tokens & shadcn-svelte Contract

## 1. Required Primitives (`web/src/lib/components/ui/`)
Standardize interactive UI on these `shadcn-svelte` components:
- `button`, `avatar`, `badge`, `card`, `checkbox`, `separator`
- `dialog`, `alert-dialog` (destructive Trash/permanent delete confirmations)
- `sheet` (Lightbox EXIF drawer & mobile navigation drawer)
- `popover`, `dropdown-menu`, `context-menu`, `tooltip`
- `toggle-group`, `tabs`, `sonner` (action toasts with Undo)

## 2. Achromatic Neutral + Single Cobalt Accent (`web/src/app.css`)
Use purely neutral chroma (`0` chroma on backgrounds/cards/borders) so photos never suffer color cast:

- `--background` / `--foreground`: Main canvas (`oklch(1 0 0)` light / `oklch(0.13 0 0)` dark)
- `--card` / `--card-foreground`: Sidebar & subtle elevated surfaces (`oklch(0.985 0 0)` light / `oklch(0.165 0 0)` dark)
- `--popover` / `--popover-foreground`: Menus, layout popover, scrubber pill (`oklch(1 0 0)` light / `oklch(0.18 0 0)` dark)
- `--muted` / `--muted-foreground`: Image loading skeletons & secondary labels (`oklch(0.96 0 0)` & `oklch(0.52 0 0)` light / `oklch(0.21 0 0)` & `oklch(0.65 0 0)` dark)
- `--accent` / `--accent-foreground`: Hover rows & active sidebar item (`oklch(0.955 0 0)` light / `oklch(0.22 0 0)` dark)
- `--primary` / `--primary-foreground`: Single cobalt accent (`oklch(0.546 0.245 262.881)` light / `oklch(0.623 0.214 259.815)` dark)
- `--destructive`: Trash & permanent delete actions (`oklch(0.577 0.245 27.325)` light / `oklch(0.637 0.237 25.331)` dark)
- `--border` / `--input` / `--ring`: Hairline `1px` dividers (`oklch(0.91 0 0)` light / `oklch(0.25 0 0)` dark)
