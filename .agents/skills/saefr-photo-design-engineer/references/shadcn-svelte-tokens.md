# Saefr Photos — Semantic Tokens & shadcn-svelte Contract

## 1. Required Primitives (`web/src/lib/components/ui/`)
Standardize interactive UI on these `shadcn-svelte` components:
- `sidebar` (`Sidebar.Provider`, `Sidebar.Root variant="inset"`, `Sidebar.Inset`, `Sidebar.Trigger`)
- `button`, `avatar`, `badge`, `card`, `checkbox`, `input`, `separator`, `skeleton`
- `dialog`, `alert-dialog` (destructive Trash/permanent delete confirmations)
- `sheet` (Lightbox EXIF drawer & mobile `<1024px` navigation drawer)
- `popover`, `dropdown-menu`, `context-menu`, `tooltip`
- `toggle-group`, `sonner` (action toasts)

## 2. Recessed Shell + Elevated Inset Canvas Tokens (`web/src/routes/layout.css`)
Use strictly achromatic (`0` chroma) Neutral tokens on backgrounds, rails, cards, and borders so photos never suffer color cast:

- `--sidebar` / `--sidebar-foreground`: Outer frame & navigation rail (`oklch(0.946 0.002 68)` / `#eeedec` light / `oklch(0.248 0 0)` / `#212121` dark)
- `--background` / `--foreground`: Elevated inset content canvas (`oklch(1 0 0)` light / `oklch(0.2 0 0)` / `#161616` dark)
- `--card` / `--card-foreground`: Elevated controls & option cards (`oklch(1 0 0)` light / `oklch(0.248 0 0)` / `#212121` dark)
- `--popover` / `--popover-foreground`: Popovers, menus, scrubber pill (`oklch(1 0 0)` light / `oklch(0.248 0 0)` / `#212121` dark)
- `--muted` / `--muted-foreground`: Segmented pill wells, image skeletons, secondary labels (`oklch(0.946 0.002 68)` & `oklch(0.49 0 0)` light / `oklch(0.285 0 0)` & `oklch(0.68 0 0)` dark)
- `--accent` / `--accent-foreground`: Hover states (`oklch(0.934 0.002 68)` light / `oklch(0.29 0 0)` dark)
- `--sidebar-accent` / `--sidebar-border`: Rail hover & active card outline (`oklch(0.985 0 0)` / `#fafafa` & `oklch(0.865 0.002 68)` light / `oklch(0.295 0 0)` & `oklch(0.32 0 0)` dark)
- `--primary` / `--primary-foreground`: Subtle slate-blue accent (`#3B5F95` light / `#4D76AD` dark, both with `#ffffff` ink)
- `--upload-bg` / `--upload-fg` / `--upload-hover-bg`: Dedicated Upload CTA pill (`#729BD2` background + `#FFFFFF` ink + `#638BC2` hover in light mode / `#174F68` background + `#C2E7FF` ink + `#205D78` hover in dark mode)
- `--destructive`: Trash & permanent delete actions (`oklch(0.577 0.245 27.325)` light / `oklch(0.637 0.237 25.331)` dark)
- `--border` / `--input` / `--ring` / `--hairline`: Hairline `1px` dividers (`oklch(0.892 0.002 68)` light / `oklch(0.32 0 0)` dark)
- Status semantics (from Panelo UI theme): `--success`, `--warning`, `--info`, and dark-locked viewer tokens (`--bg-viewer: #09090b`, `--viewer-text: #fafafa`).
