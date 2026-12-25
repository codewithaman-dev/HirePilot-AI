# HirePilot AI — Design System Reference

> Production design system implemented across `frontend/src/app/globals.css`, `frontend/src/components/ui/` (24 primitives), `frontend/src/components/shared/` (9 reusable components), and `frontend/src/components/marketing/` (6 public components). Built on Tailwind CSS v4 + shadcn/ui (`new-york`) + `radix-ui` + `motion/react`.

## 1. Color Tokens (`frontend/src/app/globals.css`)

Consume semantic Tailwind utilities (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-hp-accent`, etc.) rather than hardcoded hex values.

| Role | CSS Variable | Light | Dark (ready) | Usage |
| --- | --- | --- | --- | --- |
| Canvas | `--hp-bg` / `--background` | `#F8FAFC` | `#0B1220` | App & marketing canvas |
| Card / Surface | `--hp-card` / `--card` | `#FFFFFF` | `#101828` | Cards, panels, modals, header |
| Muted Surface | `--muted` | `#F1F5F9` | `#1D2939` | Table headers, subtle hovers, skeletons |
| Border | `--hp-border` / `--border` | `#EAECF0` | `#1D2939` | Dividers, card & input borders |
| Primary Ink / Action | `--hp-primary` / `--foreground` | `#101828` | `#F8FAFC` | Headings, body, primary buttons, admin rail |
| Secondary Dark | `--hp-secondary` | `#1D2939` | `#1D2939` | Primary button hover, dark rail dividers |
| Muted Ink | `--hp-muted` / `--muted-foreground` | `#667085` | `#94A3B8` | Labels, timestamps, metadata |
| Brand Accent | `--hp-accent` / `--ring` | `#635BFF` | `#7A73FF` | Accent CTAs, active markers, focus ring |
| Accent Hover | `--hp-accent-hover` | `#5248E5` | `#635BFF` | Single canonical hover |
| Accent Soft / Text | `--hp-accent-soft` / `--hp-accent-text` | `#F1F0FF` / `#4338CA` | `#1E1B4B` / `#C7D2FE` | Tinted accent badges & inline links |
| Teal / Soft / Text | `--hp-teal` / `-soft` / `-text` | `#14B8A6` / `#F0FDFA` / `#0F766E` | `#14B8A6` / `#042F2E` / `#2DD4BF` | Icons/dots/bars + AA-safe teal text |
| Success | `--hp-success` / `-soft` / `-text` | `#12B76A` / `#ECFDF3` / `#027A48` | `#32D583` / `#052E16` / `#6EE7B7` | Passed / active / matched indicators |
| Warning | `--hp-warning` / `-soft` / `-text` | `#F79009` / `#FFFAEB` / `#B54708` | `#FDB022` / `#451A03` / `#FCD34D` | Draft / illustrative / pending indicators |
| Error / Destructive | `--hp-error` / `-soft` / `-text` | `#F04438` / `#FEF3F2` / `#B42318` | `#F97066` / `#450A0A` / `#FCA5A5` | Failures, validation errors, delete actions |
| Info | `--hp-info` / `-soft` / `-text` | `#2E90FA` / `#EFF6FF` / `#1D4ED8` | `#60A5FA` / `#172554` / `#93C5FD` | Informational notices & statuses |

> **Dark mode status:** `.dark` tokens are defined and wired in `globals.css` (and applied to the Super Admin dark rail), with no user-facing global toggle enabled in v1.

## 2. WCAG 2.2 AA Contrast Verification

| Pair | Ratio | Status |
| --- | --- | --- |
| `#101828` on `#FFFFFF` | **17.75:1** | AAA |
| `#101828` on `#F8FAFC` | **16.96:1** | AAA |
| `#667085` on `#FFFFFF` | **4.97:1** | AA |
| `#667085` on `#F8FAFC` | **4.75:1** | AA |
| `#FFFFFF` on `#635BFF` | **4.70:1** | AA |
| `#4338CA` on `#F1F0FF` (`badgeVariants.accent`) | **7.02:1** | AAA (fixed from `4.17:1`) |
| `#0F766E` on `#F0FDFA` (`badgeVariants.teal`) | **5.25:1** | AA (`5.47:1` on white) |
| `#027A48` on `#ECFDF3` (`badgeVariants.success`) | **5.13:1** | AA |
| `#B54708` on `#FFFAEB` (`badgeVariants.warning`) | **5.20:1** | AA |
| `#B42318` on `#FEF3F2` (`badgeVariants.destructive`) | **6.05:1** | AA |
| `#1D4ED8` on `#EFF6FF` (`badgeVariants.info`) | **6.16:1** | AA |
| `#14B8A6` on `#101828` (dark rail) | **7.13:1** | AAA |

> Bright hues (`#14B8A6`, `#12B76A`, `#F79009`, `#F04438`) are used for dots, icons, borders, and progress bars — never as body text on white.

## 3. Typography, Radius, Elevation & Motion

- **Fonts:** `Inter` (`--font-inter`) for UI and prose; `JetBrains Mono` (`--font-jetbrains-mono`) for IDs, digests, paths, and metrics (always paired with `tabular-nums`).
- **Minimum UI font size:** **`12px` (`text-xs`)** floor.
- **Fluid headings:** `--text-hero: clamp(2rem, 4vw, 3.25rem)`, `--text-page: clamp(1.25rem, 2vw, 1.5rem)`.
- **Radius:** `--radius: 0.625rem` (`10px`). Inputs/buttons `rounded-md`/`rounded-lg`; cards/tables/dialogs `rounded-xl`; pills/avatars `rounded-full`.
- **Elevation:** Flat-first `border border-border bg-card shadow-none`; subtle header/card lift `shadow-[0_1px_2px_rgba(16,24,40,0.04)]`; popovers `shadow-lg`; modals/sheets `shadow-xl`.
- **Motion:** `<MotionConfig reducedMotion="user">` in `providers.tsx` plus `@media (prefers-reduced-motion: reduce)` CSS safety rule in `globals.css`.

## 4. Component Catalog

- **`frontend/src/components/ui/` (24 primitives):** `accordion`, `alert-dialog`, `avatar`, `badge`, `breadcrumb`, `button`, `card`, `checkbox`, `dialog`, `dropdown-menu`, `input`, `label`, `popover`, `progress`, `scroll-area`, `select`, `separator`, `sheet`, `skeleton`, `switch`, `table`, `tabs`, `textarea`, `tooltip`.
- **`frontend/src/components/shared/` (9 components):** `confirm-dialog`, `data-table-shell`, `database-status-card`, `empty-state` (`headingAs="h1" | "h2"`), `error-state`, `loading-skeleton`, `mobile-card-list`, `page-header`, `status-badge`.
- **`frontend/src/components/marketing/` (6 components):** `marketing-header`, `marketing-footer`, `hero-preview`, `section-heading`, `json-ld` (XSS-escaped), `marketing-cta`.

## 5. Responsive Architecture & Breakpoints

Verified across the 10-viewport matrix (`320×568`, `375×812`, `430×932`, `600×960`, `768×1024`, `1024×1366`, `1280×800`, `1440×900`, `1920×1080`, `2560×1440`):

- **Navigation drawer (`Sheet`):** `w-[min(88vw,320px)]` left drawer (never overflows `320px`), `w-full sm:max-w-sm` right drawer; sidebar fixed `w-64` at `lg+` (`1024px+`).
- **Touch targets:** Mobile defaults `h-10 md:h-9` (buttons/inputs/selects/tabs), `size-10 md:size-9` (icon buttons), `min-h-11` on marketing mobile drawer links & primary CTAs.
- **Tables -> Cards:** `DataTableShell` + `MobileCardList` render desktop `<Table>` at `hidden md:block` and stacked cards at `md:hidden` across candidates, jobs, resumes, interviews, evaluations, settings audit logs, and admin tables.
- **Calendar:** `InterviewCalendarGrid` renders a chronological **agenda list** (`md:hidden`) and 7-column month grid (`hidden md:block`).
- **Multi-pane workspaces:**
  - **AI Assistant (`/assistant`):** 1-pane (`<lg`), 2-pane (`lg–xl`), 3-pane inline only at `2xl:` (`>=1536px`) with `Sheet` drawers below `2xl:`.
  - **Candidate Profile (`/candidates/[id]`):** Tabbed `<xl`, split view at `xl+` (`1280px+`).
  - **Comparison Dialog:** Responsive `grid-cols-1 md:grid-cols-2 lg:grid-cols-3` (replaces inline `gridTemplateColumns`).
- **Max width:** `max-w-7xl mx-auto` (`1280px`) on workspace and marketing grids; `max-w-3xl` on FAQ/legal/contact prose.
