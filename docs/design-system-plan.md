# HirePilot AI — Design System Plan

> Target specification to replace hardcoded hex drift in `frontend/src/` while keeping Tailwind CSS v4 + shadcn/ui (`new-york`) + `motion/react`.

## 1. Color Palette & Semantic Tokens

Target B2B SaaS palette mapped to CSS variables in [globals.css](file:///d:/project/HirePilot%20AI/frontend/src/app/globals.css):

| Token Role | CSS Variable | Light Value | Dark Value (proposed) | Usage Rules |
| --- | --- | --- | --- | --- |
| App Background | `--hp-bg` / `--background` | `#F8FAFC` | `#0B1220` | Page canvas behind cards & workspaces |
| Card / Surface | `--hp-card` / `--card` | `#FFFFFF` | `#101828` | Cards, panels, modals, popovers, header |
| Elevated Neutral / Hover | `--muted` | `#F1F5F9` | `#1D2939` | Table header tint, subtle row hover, skeleton base |
| Border / Divider | `--hp-border` / `--border` | `#EAECF0` | `#1D2939` | Replaces current `#E2E8F0` drift (325 hits) |
| Primary Text / Primary Button | `--hp-primary` / `--foreground` | `#101828` | `#F8FAFC` | Headings, body copy, primary actions |
| Secondary Dark / Admin Rail | `--hp-secondary` | `#1D2939` | `#1D2939` | Hover state for primary buttons, dark dividers |
| Muted Text | `--hp-muted` / `--muted-foreground` | `#667085` | `#94A3B8` | Labels, timestamps, table metadata, helper text |
| Brand Accent (Indigo) | `--hp-accent` / `--ring` | `#635BFF` | `#7A73FF` | Primary CTAs (`accent` variant), active indicator, focus ring |
| Accent Hover | `--hp-accent-hover` | `#5248E5` | `#635BFF` | Single hover value (replaces `#5249F5` / `#4F46E5` drift) |
| Secondary Accent (Teal) | `--hp-teal` | `#14B8A6` | `#14B8A6` | Positive progress bars, icons on dark rail, governance dots |
| Teal Text (AA-safe on white) | `--hp-teal-text` | `#0F766E` | `#2DD4BF` | Text/badges on white or soft teal tint |
| Success | `--hp-success` | `#12B76A` | `#32D583` | Icons, status dots, chart bars (use `#027A48` text on `#ECFDF3` tint) |
| Warning | `--hp-warning` | `#F79009` | `#FDB022` | Icons, status dots, chart bars (use `#B54708` text on `#FFFAEB` tint) |
| Error / Destructive | `--hp-error` / `--destructive` | `#F04438` | `#F97066` | Replaces current `#DC2626`; use `#B42318` text on `#FEF3F2` tint |

> **Rule:** Zero raw hex codes (`#[0-9A-Fa-f]{6}`) in feature/component files after migration; consume Tailwind semantic utilities (`bg-background`, `text-muted-foreground`, `border-border`, `bg-hp-accent`, etc.).

## 2. WCAG 2.2 AA Contrast Verification

Computed mathematically using sRGB relative luminance (`>= 4.5:1` required for normal text `<18px` / `<14px` bold; `>= 3.0:1` for large text & UI components):

| Pair | Foreground on Background | Ratio | AA Normal Text | Guidance |
| --- | --- | --- | --- | --- |
| Primary on white | `#101828` on `#FFFFFF` | **17.75:1** | PASS | Default headings & body |
| Primary on app bg | `#101828` on `#F8FAFC` | **16.96:1** | PASS | Default canvas text |
| Secondary on white | `#475467` on `#FFFFFF` | **7.69:1** | PASS | Body copy & table secondary |
| Muted on white | `#667085` on `#FFFFFF` | **4.97:1** | PASS | Metadata, captions, placeholders |
| Muted on app bg | `#667085` on `#F8FAFC` | **4.75:1** | PASS | Subtle canvas labels |
| White on accent | `#FFFFFF` on `#635BFF` | **4.70:1** | PASS | Primary accent buttons |
| Accent on white | `#635BFF` on `#FFFFFF` | **4.70:1** | PASS | Links & inline emphasis |
| **Accent on soft tint** | `#635BFF` on `#F1F0FF` | **4.17:1** | **FAIL** | Use `#4F46E5` or `#4338CA` for text inside `badgeVariants.accent` ([badge.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/ui/badge.tsx#L13)) |
| Dark teal on white | `#0F766E` on `#FFFFFF` | **5.47:1** | PASS | Teal badges & positive labels |
| Teal on white | `#14B8A6` on `#FFFFFF` | **2.49:1** | **FAIL** | Icons/bars/borders only — never body/badge text |
| Dark on teal | `#101828` on `#14B8A6` | **7.13:1** | PASS | Filled teal chips (if needed) |
| Teal on dark rail | `#14B8A6` on `#101828` | **7.13:1** | PASS | Admin sidebar brand & active indicator |
| Success on white | `#12B76A` on `#FFFFFF` | **2.62:1** | **FAIL** | Dots/bars/icons only; text uses `#027A48` on `#ECFDF3` (**5.13:1**) |
| Warning on white | `#F79009` on `#FFFFFF` | **2.35:1** | **FAIL** | Dots/bars/icons only; text uses `#B54708` on `#FFFAEB` (**5.20:1**) |
| Error on white | `#F04438` on `#FFFFFF` | **3.76:1** | **FAIL** (UI OK) | Borders/large/icons OK; text uses `#B42318` on `#FEF3F2` (**6.05:1**) |

## 3. Typography & Type Scale

- **UI Font:** `Inter` (`--font-inter`, `subsets: ["latin"]`, `display: "swap"`) — already configured via `next/font/google` in [layout.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/layout.tsx#L7-L11).
- **Mono Font:** `JetBrains Mono` (`--font-jetbrains-mono`) — IDs, error digests, latency, cost, and code snippets. Always pair metrics with `tabular-nums`.
- **Minimum readable font-size floor:** **`12px` (`text-xs`)**. Eliminate the 165 `text-[10px]` / `text-[11px]` instances found in the audit.

| Role | Size / Line-Height | Weight | Tracking | Example |
| --- | --- | --- | --- | --- |
| Marketing Hero `h1` | `clamp(2rem, 4vw, 3.25rem)` / `1.1` | `600` | `-0.03em` | Future public `/` hero |
| Page Title `h1` | `1.5rem` (`24px`) / `1.25` | `600` | `-0.02em` | Workspace module titles |
| Section `h2` | `1.125rem` (`18px`) / `1.35` | `600` | `-0.015em` | Panel & card section headings |
| Card Title `h3` | `0.9375rem` (`15px`) / `1.4` | `600` | `-0.01em` | Card headers, modal titles |
| Body Default | `0.875rem` (`14px`) / `1.55` | `400` | `0` | Prose, tables, chat messages |
| Body / Control Small | `0.8125rem` (`13px`) / `1.45` | `500` | `0` | Nav items, compact form labels |
| Caption / Badge / Meta | `0.75rem` (`12px`) / `1.35` | `500` | `0` | Badges, timestamps, table heads (floor) |
| KPI Display Value | `1.875rem` (`30px`) / `1.15` | `600` | `-0.025em` | Dashboard KPI numerals (`tabular-nums`) |

## 4. Spacing, Radius, Elevation & Motion Tokens

- **Spacing grid:** 4px base (`4, 8, 12, 16, 20, 24, 32, 40, 48, 64`). Page padding: `px-4 py-5` mobile, `sm:px-6 sm:py-6`, `lg:px-8`. Card padding: `p-5` (`p-4` compact). Grid gap: `gap-4` (cards/KPIs), `gap-6` (major sections).
- **Border radius:** `--radius: 0.625rem` (`10px`).
  - Inputs / buttons / small badges: `rounded-md` (`8px`) / `rounded-lg` (`8px–10px`).
  - Cards / tables / dialogs: `rounded-xl` (`12px–14px`).
  - Status pills / avatars: `rounded-full`.
- **Elevation / shadows (flat-first B2B aesthetic):**
  - Default cards: `border border-border bg-card shadow-none` (no heavy drop shadows).
  - Sticky header / interactive lift: `shadow-[0_1px_2px_rgba(16,24,40,0.04)]`.
  - Popovers / dropdowns / command search: `shadow-[0_8px_24px_rgba(16,24,40,0.08)]`.
  - Modals / sheets: `shadow-xl` + `bg-[#101828]/40` overlay.
- **Motion tokens (`motion/react`):**
  - Already wrapped globally with `<MotionConfig reducedMotion="user">` in [providers.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/providers.tsx#L27).
  - Ease curve: `[0.22, 1, 0.36, 1]` (crisp settle, zero bounce).
  - Durations: micro-interactions `120–150ms`, mount/tab/drawer transitions `180–240ms`, data bar fills `300–350ms`.
  - Animate `opacity` and `transform` only; never animate layout width/height on large tables.
  - Honor `prefers-reduced-motion: reduce` (also add CSS reset rule in `globals.css` for Tailwind transitions if needed).

## 5. Component Inventory: Existing vs New

| Component | Status | Mapping / Action |
| --- | --- | --- |
| `Button`, `Badge`, `Input`, `Label`, `Card`, `Table`, `Tabs`, `Select`, `Dialog`, `AlertDialog`, `Sheet`, `Popover`, `DropdownMenu`, `Tooltip`, `Avatar`, `ScrollArea`, `Separator`, `Skeleton` | **EXISTS** (`src/components/ui/`) | Refactor hardcoded hexes to CSS tokens; fix `badge.tsx` accent contrast; add `min-h-10 md:min-h-9` mobile touch-target defaults where needed. |
| `EmptyState`, `ErrorState`, `LoadingSkeleton`, `ConfirmDialog`, `DatabaseStatusCard` | **EXISTS** (`src/components/shared/`) | Add optional `headingAs="h1" \| "h2"` to `EmptyState` so `/` always has one `<h1>`. |
| `Textarea`, `Checkbox`, `Switch`, `RadioGroup`, `Progress`, `Slider`, `Breadcrumb`, `Accordion` | **NEW (shadcn/ui)** | Add via shadcn pattern as needed (replaces raw `<textarea>` and `<input type="range">` in [chat-composer.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/assistant/chat-composer.tsx#L131-L165), raw checkboxes/progress bars in `evaluations`/`admin`). |
| `DataTableShell` + `MobileCardList` | **NEW (`src/components/shared/`)** | Standardized responsive table wrapper: table at `md+`, stacked summary cards `<md`, unified pagination bar with `>=40px` mobile controls. |
| `PageHeader` | **NEW (`src/components/shared/`)** | Consistent `<h1>` + description + breadcrumb + right-aligned wrapping actions across all workspace and admin pages. |
| `StatusBadge` | **NEW (`src/components/shared/`)** | Unified WCAG-AA-compliant semantic badge (`success`, `warning`, `error`, `info`, `neutral`, `accent`, `teal`) consolidating duplicate badge maps. |
| `MarketingHeader`, `MarketingFooter`, `SectionShell`, `FeatureGrid`, `PricingCard`, `FaqAccordion` | **NEW (`src/components/marketing/`)** | Dedicated public SaaS UI shell (zero dashboard chrome) if public marketing pages are added. |

## 6. Mobile-First Responsive Architecture Rules

- **Sidebar & Navigation:**
  - `<1024px` (`<lg`): Sidebar collapses to `Sheet` drawer (`w-[min(85vw,288px)]`, never fixed `w-72` that traps `320px` viewports). Mobile menu trigger in sticky `h-14 sm:h-16` header (`size-10` touch target).
  - `>=1024px` (`lg+`): Fixed `w-64` (`256px`) rail (or collapsible `w-16` compact rail option for `1024–1280px` data-dense views like Assistant & Candidate Split View).
- **Multi-pane Workspaces:**
  - **AI Assistant ([assistant/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/assistant/page.tsx#L729)):** 1-pane (`<lg`, drawers for History & Citations) -> 2-pane (`lg–xl`, History + Chat; Citations in drawer) -> 3-pane (`2xl+`, `240px | 1fr | 320px` so center chat stays `>=600px`). Avoid `min-h-[460px]` crushing `568px` height phones; use flex-1 min-h-0 layout.
  - **Candidate Profile Split View ([candidates/[id]/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/candidates/[id]/page.tsx#L276)):** Tabs `<xl`; side-by-side split view `xl+` (`1280px+`) so the PDF preview gets `>=400px`.
- **Tables -> Cards:**
  - `md+` (`>=768px`): `<Table>` with `overflow-x-auto` safety net.
  - `<768px` (`320–600px`): Stacked card rows showing primary title, status badge, 2–3 key metadata fields, and full-width or icon action row (mirroring the pattern already started in [resume-library-table.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/resumes/resume-library-table.tsx#L325)).
- **Calendar ([interview-calendar-grid.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/interviews/interview-calendar-grid.tsx)):**
  - `<768px`: Chronological day-grouped agenda list (no horizontal `680px` table scroll).
  - `>=768px`: 7-column month grid.
- **Forms, Filters & Modals:**
  - Filters stack 1-column on mobile (`w-full`), wrap cleanly at `sm:`/`md:`. Ban fixed `min-w-[220px]`/`w-[230px]` without `w-full sm:w-*`.
  - Sheets default to `w-full sm:max-w-lg` on mobile (`<sm`).
  - Comparison modal ([candidate-comparison-dialog.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/matching/candidate-comparison-dialog.tsx#L251)) uses `grid-cols-1 md:grid-cols-2 lg:grid-cols-3` instead of inline `gridTemplateColumns`.
- **Touch Targets:** Minimum `40×40px` (`h-10`) on mobile (`<md`), scaling down to compact `h-8`/`h-9` only on pointer-fine desktop (`md:`).
- **Max Content Width:** `max-w-7xl mx-auto` (`1280px`) on workspace views; `max-w-[72ch]` on prose/legal/blog routes.
