# GAS // Horizon — Developer Agent Prompt

> Скопируй и вставь весь этот документ целиком в чат **Copilot agent / Claude Cowork / Claude Code**. Промпт самодостаточный: внутри есть продуктовый контекст, дизайн‑токены, спецификации компонентов, правила анимаций, доступность, перформанс, файловая структура, метод работы и критерии приёмки.

---

## ROLE & MISSION

You are a **senior front‑end engineer** joining the **GAS (Global Accounting System)** team. Your mission is to implement the **"GAS // Horizon"** design system and refactor the existing UI to it.

You must do this **without** breaking:
- the offline‑first behaviour (Dexie + service worker + sync queue),
- the 17 functional modules,
- the existing routes, hotkey bindings, i18n keys, AccountingContext or AuthContext,
- the Tauri desktop build.

If a refactor would require changing any of those, **stop and ask** before proceeding.

---

## PRODUCT CONTEXT (read first)

- **GAS** = Global Accounting System — offline‑first ERP / accounting suite.
- **Stack (fixed):** React 19 + TypeScript (strict) · Vite 6 · Tauri 2 · Tailwind CSS 3.4 · Dexie 4 + dexie‑react‑hooks · Recharts 3 · `@google/genai` (Gemini) · react‑router‑dom 7 · ExcelJS · jsPDF.
- **Modules (17):** Dashboard, Accounting, Reports, Settings, Payroll, Inventory, Manufacturing, Assets, Planning, Invoices, Purchases, Contacts, Projects, Treasury, Compliance, POS, Auth.
- **Users:** accountants, CFOs, POS operators, auditors — people who spend 6–10h/day in dense tables. **Speed, legibility, trust** beat eye‑candy.
- **Current state:** Tailwind config mixes Material‑blue/green/orange with a parallel "cyber‑neon" theme. Inconsistent. Retire the neon branch entirely.

---

## DESIGN DIRECTION — "Horizon"

**Spatial financial OS** — layered, calm, dense.

Three guiding principles:

1. **Calm density.** Data is the hero. Chrome (borders, shadows, icons) retreats into hair‑thin typography and near‑invisible dividers. Glassmorphism is reserved for **floating layers only** (Command Palette, sheets, AI surfaces) — never on data tables.
2. **Living surfaces.** Surfaces are not flat: subtle inner lighting, ~1% film grain on canvas backgrounds, 2–4 px parallax on hover. Tactile premium feel without ornament.
3. **AI as a conductor, not a chatbot.** Gemini lives in the **Command Surface (⌘K)**, as inline cell suggestions, and as a **Co‑pilot Rail** with **structured suggestion cards** (each reply has at least one explicit action). No free‑form chat bubbles.

Tone: **Bloomberg × visionOS × Linear**. Serious, precise, fast, micro‑dosed magic.

---

## ADD‑DEPENDENCIES

Add these on top of the existing stack:

- `framer-motion` ^11 — page/sheet/card transitions
- `@radix-ui/react-*` — accessible primitives (Dialog, Popover, Tooltip, Tabs, Toast, DropdownMenu, Switch, Checkbox, RadioGroup, Select, Toolbar, VisuallyHidden)
- `cmdk` ^1 — Command Palette engine
- `@tanstack/react-virtual` — table & list virtualisation
- `@use-gesture/react` — swipe actions for mobile cards
- `lucide-react` — icon set (tree‑shaken)
- `@fontsource-variable/jetbrains-mono` — local mono font
- General Sans — via `@fontsource/general-sans` or Fontshare CSS link

**Do not** add: a new state manager, a new router, a new chart lib, a new CSS framework.

---

## DESIGN TOKENS — implement verbatim

Land in `theme/tokens.ts` (TS export) **and** as CSS variables in a global stylesheet that toggles on `:root` and `.dark`.

```css
/* ─── spacing & geometry ─── */
--space-1: 4px;  --space-2: 8px;  --space-3: 12px; --space-4: 16px;
--space-6: 24px; --space-8: 32px; --space-12: 48px; --space-16: 64px;

--radius-sm: 6px; --radius-md: 10px; --radius-lg: 14px; --radius-xl: 20px;
--radius-pill: 9999px;

/* ─── shadows ─── */
--shadow-sm:    0 1px 0 rgba(15,15,20,.04);
--shadow-md:    0 1px 0 rgba(15,15,20,.04), 0 8px 16px -8px rgba(15,15,20,.08);
--shadow-lg:    0 1px 0 rgba(15,15,20,.04), 0 16px 32px -12px rgba(15,15,20,.12);
--shadow-xl:    0 1px 0 rgba(15,15,20,.05), 0 32px 64px -16px rgba(15,15,20,.18);
--shadow-glass: 0 1px 0 rgba(255,255,255,.6) inset, 0 24px 64px -16px rgba(15,15,20,.18);

/* ─── light theme ─── */
--bg-canvas:   #F7F7F4;
--bg-surface:  #FDFDFB;
--bg-sunken:   #EFEEEA;
--bg-elev:     rgba(255,255,255,.88);    /* glass base */
--border-hair:   #E4E2DC;
--border-strong: #C8C5BC;
--text-1: #16161A;
--text-2: #5B5B62;
--text-3: #9A9A9F;

/* ─── dark theme (.dark) ─── */
--bg-canvas:   #0B0B0F;
--bg-surface:  #15151B;
--bg-sunken:   #0F0F14;
--bg-elev:     rgba(27,27,35,.72);
--border-hair:   #22222B;
--border-strong: #34343F;
--text-1: #F2F1EE;
--text-2: #A8A8AE;
--text-3: #6A6A72;

/* ─── accents (shared across themes) ─── */
--iris:  #5B6BFF;  --iris-soft:  rgba(91,107,255,.14);   /* primary, focus */
--mint:  #1FB58A;  --mint-soft:  rgba(31,181,138,.14);   /* success, income */
--amber: #E29A2C;  --amber-soft: rgba(226,154,44,.16);   /* warning, partial */
--coral: #E5564B;  --coral-soft: rgba(229,86,75,.14);    /* error, expense */
--plum:  #9A6BD9;  --plum-soft:  rgba(154,107,217,.14);  /* AI surfaces ONLY */

/* ─── type (px / line‑height) ─── */
--font-sans: "General Sans Variable", "General Sans", ui-sans-serif, system-ui, sans-serif;
--font-mono: "JetBrains Mono Variable", "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;

/* type scale tokens (use as utility classes or in styled components):
   display-l  56 / 60 / 600
   display-m  40 / 44 / 600
   h1         28 / 34 / 600
   h2         22 / 28 / 600
   h3         18 / 24 / 600
   body-l     16 / 24 / 400
   body       14 / 20 / 400
   body-s     13 / 18 / 400
   caption    12 / 16 / 500
   micro      11 / 14 / 600 uppercase, letter-spacing .08em
*/

/* ─── motion ─── */
--ease-standard:  cubic-bezier(0.32, 0.72, 0, 1);
--ease-emphatic:  cubic-bezier(0.22, 1, 0.36, 1);
--ease-snappy:    cubic-bezier(0.4, 0, 0.2, 1);
--dur-fast:    120ms;
--dur-base:    200ms;
--dur-slow:    320ms;
--dur-shimmer: 1200ms;
```

**Tailwind config:** extend `theme.colors`, `theme.boxShadow`, `theme.fontFamily`, `theme.borderRadius` so tokens are CSS‑var‑backed (`bg-canvas → var(--bg-canvas)`). Keep `darkMode: 'class'`. **Do not** rip out the existing config — extend it.

**Rules for colour:**
- Colour **never** encodes meaning alone — always pair with icon/sign/text.
- Money: `+` / `−` glyph + colour. **Never** colour an entire row by sign.
- All AI‑driven UI uses `--plum` and only `--plum`. Users must instantly tell deterministic features from generative ones.
- Tabular numerals everywhere money appears: `font-feature-settings: "tnum","lnum","zero"`.

---

## COMPONENT BEHAVIOUR — the contract

Every component must implement the full state matrix:
**default · hover · focus‑visible · active/pressed · loading · disabled · error · success · empty**

### Button
```ts
type ButtonProps = {
  variant: 'primary' | 'secondary' | 'ghost' | 'destructive' | 'ai';
  size?: 'xs' | 'sm' | 'md' | 'lg';   // 28 / 32 / 36 / 44
  loading?: boolean;
  icon?: ReactNode;
  iconPosition?: 'left' | 'right';
  fullWidth?: boolean;
  kbd?: string;                       // renders <KbdHint> inline
  asChild?: boolean;                  // Radix‑style polymorph
};
```
- Active press = `scale(0.98)` for 80ms.
- Loading: spinner **inside**, label persists (no width change), `aria-busy="true"`.
- Disabled: 40% opacity, `pointer-events: none`, `aria-disabled="true"`.
- Focus‑visible: 2 px outline `--iris` + 4 px halo at 20% alpha.
- `variant="ai"` uses `--plum` background and is **only** valid for AI actions.

### Input / Field
- **Underline** style by default: 1 px bottom border, label floats on focus.
- Focus: bottom border grows to 2 px in `--iris` + 4 px halo at 12% alpha.
- Error: bottom border `--coral` + caption below with icon + `aria-invalid` + `aria-describedby`.
- No box around the field. (Exception: numeric/search inputs in toolbars use a chip‑shape on `--bg-sunken`.)

### Card / Surface
Three elevation levels:
- `surface-0` — canvas (no fill, transparent).
- `surface-1` — `--bg-surface`, 1 px `--border-hair`, `--shadow-md`.
- `surface-2 (glass)` — `--bg-elev`, `backdrop-filter: blur(24px) saturate(140%)`, `--shadow-glass`. Modals, ⌘K, popovers only.

### Sheet (instead of Modal)
- Most "modals" become **side sheets** sliding from the right.
- Widths: `sm 480 · md 640 · lg 880`.
- Trap focus, restore on close, `aria-modal`, esc to close, click‑outside to close.
- Animate: `translateX(8px)→0` + opacity, `--dur-slow`, `--ease-emphatic`.
- One persistent rule: **never** stack two sheets. Replace the open one or push it.

### Toast
- Stack bottom‑right, max 4 visible, FIFO.
- Pill shape, glass surface, progress line at the bottom for auto‑dismiss (5s default).
- Hover pauses the timer and reveals an `Undo` button when applicable.
- `aria-live="polite"` for info/success; `assertive` for errors.

### Tabs
- Underline indicator with **layout animation** (Framer Motion `layoutId`), not `translateX`.
- Arrow‑key cycling per WAI‑ARIA.

### DataTable
```ts
type DataTableProps<T> = {
  columns: ColumnDef<T>[];
  data: T[];
  density?: 'compact' | 'regular' | 'comfortable';
  onEdit?: (rowId: string, columnId: string, value: unknown) => void;
  virtualize?: boolean;
  stickyHeader?: boolean;
  frozenCols?: number;
  totalsRow?: Row<T>;
  selection?: 'single' | 'multi';
  onRowExpand?: (row: Row<T>) => ReactNode; // inline expander, no route push
};
```
- Sticky multi‑level header + frozen first column + frozen totals row.
- Inline cell edit: Tab navigates, Enter commits, Esc reverts, Shift+Tab back.
- Edited cell: 1.5 s yellow glow decay (`--amber-soft` → transparent).
- Row hover: `--bg-sunken`.
- Row click optional: lift 2 px + reveal inline expander (no navigation).
- Virtualise with `@tanstack/react-virtual` when `data.length > 200`.
- `content-visibility: auto` on rows outside viewport.

### CommandPalette (⌘K)
- Built on `cmdk`. Centred glass dialog, **640 × auto**, top offset `15vh`.
- Three sections in order: **AI Suggestions** (plum bullet), **Recent**, **Pages**.
- AI section calls existing `services/ai.ts → askFinancialAssistant`, debounced 120 ms, abortable.
- Keyboard: ↑/↓ navigate · Enter open · Cmd+Enter open in side sheet · Shift+Enter open in new tab · Esc close.
- Voice input button (Web Speech API), gracefully hidden if unsupported.

### CoPilotRail
- 360 px wide, right edge of viewport.
- Toggle via ⌘J; state persisted in `localStorage` under `gas.copilot.open`.
- Renders a list of **suggestion cards**:
  ```ts
  type Suggestion = {
    id: string;
    title: string;
    body: string;
    confidence?: number;        // 0–1, rendered as % chip
    severity?: 'low'|'med'|'high';
    evidence?: ChartOrTablePayload;
    actions: { label: string; intent: 'primary'|'secondary'|'dismiss'; onSelect(): void }[];
  };
  ```
- **No free‑form chat.** Every card must expose ≥ 1 action. The "ask box" at the top generates more cards, not a thread.

### Sync orb
- 14 × 14 circle in HeaderRail.
- States: `online` (mint, 2 s breathing pulse), `syncing` (iris, 600 ms fast pulse), `offline` (amber, static), `error` (coral, static + tooltip with retry button).
- Hover popover lists queued mutations from `services/syncQueue.ts` with timestamps.

### KpiCard
- Variants: `compact` (96 h, 1 line + sparkline) · `default` (168 h, label + value + delta + sparkline) · `expanded` (240 h, + secondary stat strip).
- Number animates with **count‑up** (600 ms, `--ease-standard`) when value changes by ≥ 1%.
- Delta chip: mint for positive, coral for negative, **and** up/down arrow icon.

### Sparkline / ChartFrame
- Single shared Recharts theme: 1.5 px strokes, dotted 1 px grid at 8% alpha, 4 px point markers with 1 px accent ring, glass‑pill tooltip.
- Sparklines auto‑pick area gradient from the line colour with 0.22 → 0 alpha.
- Stroke draws in on mount via `stroke-dasharray` over 600 ms once per session.

---

## SCREEN COMPOSITION

### A. Cockpit (Dashboard refactor)
Asymmetric 12‑col bento. Sections, in order:

1. **HeaderRail (60 h)** — page title + multi‑company chip · `<flex/>` · ⌘K search bar · sync orb · Co‑pilot toggle · primary "Create" button.
2. **KPI row** — 4 `<KpiCard variant="default">`: Cash position · AR/DSO · AP/DPO · Runway.
3. **Bento (12 cols)**
   - `CashflowForecastCard` (col‑span 8): big sparkline area chart, two annotation pills, dotted grid.
   - `RiskRadarCard` (col‑span 4): radar over 6 dimensions, attention chip in header.
   - `AIInsightsCard` (col‑span 8): 3 inline plum‑gradient suggestion cards.
   - `JournalTickerCard` (col‑span 4): live journal entries with pulsing mint dot.
4. **TasksDock** (sticky bottom) — 4 task chips + "Все N задач" link.

### B. Module Workspace (universal pattern)
```
[ NavRail 72 ] [ EntityList 320–360 ] [ DetailCanvas flex ] [ Inspector 320 (toggle) ]
```
- Apply to Accounting, Invoices, Inventory, Purchases, Contacts, Payroll, Treasury, Projects, Manufacturing, Assets, Planning, Compliance, Reports.
- NavRail collapses to icon‑only on `md`; opens labels on hover via a floating pill.
- EntityList has: title + count chip + create button · search field · chip filters · density toggle · virtualised list.
- DetailCanvas: breadcrumb + action toolbar · document hero · tabular content · timeline.
- Inspector: metadata · attachments · audit trail · Co‑pilot card (optional).

### C. POS (`/pos`)
Full‑screen, **dark by default** (forced theme), no NavRail on mobile/tablet.
- Left: topbar + category chips + product wall (4‑col grid, `min-height: 144`).
- Right: cart drawer (440 w on desktop, full‑width sheet on `<md`), totals, payment method tabs, **big Pay button** (56 h, `F2` hotkey rendered as `<KbdHint>`).
- Number pad: ≥ 48 × 48 hit targets, JetBrains Mono.

### D. CommandPalette (⌘K) — see component contract.

### E. CoPilotRail — see component contract.

### F. Empty / Loading / Error states (must implement everywhere)
- **Empty:** card with headline (1 line), subhead (1 sentence), 1–3 CTA buttons, **and an inline skeleton preview** of the future content (e.g. 2 ghost rows).
- **Loading:** contentful skeletons with mask‑gradient shimmer at 1200 ms, ease‑in‑out. Replace with content via 180 ms cross‑fade.
- **Error:** inline card stating (a) what happened, (b) what the app already did automatically (retry, queued for sync), (c) what the user can do. **Never** block the shell.

---

## MOTION SPECIFICATION

| Trigger | Property | Duration | Easing |
|---|---|---|---|
| Page transition | opacity + translateY 6 → 0 | 220 ms | `--ease-standard` |
| Modal / Sheet open | translateX 8 → 0 + opacity + scale 0.98 → 1 | 320 ms | `--ease-emphatic` |
| Toast in | translateY 12 + scale 0.95 → 1 + opacity | 200 ms | `ease-out` |
| Button press | scale 1 → 0.98 | 80 ms | linear |
| Card hover | translateY 0 → −2 + shadow lift | 160 ms | ease‑out |
| Row hover | bg cross‑fade | 100 ms | linear |
| Number change | count‑up flip | 600 ms | `--ease-standard` |
| Sparkline draw | stroke‑dashoffset | 600 ms | `--ease-emphatic` |
| AI suggestion in | blur(8px) → 0 + opacity | 400 ms | `--ease-snappy` |
| Skeleton shimmer | mask‑position | 1200 ms | ease‑in‑out |
| Skeleton → content | cross‑fade | 180 ms | ease |

**Reduced motion:** under `prefers-reduced-motion: reduce`, drop all `transform` transitions; keep opacity ones only. Sparkline draw‑in is disabled.

---

## RESPONSIVE RULES

Tailwind breakpoints:

| name | range | layout |
|---|---|---|
| `xs` | `<480` | single column · bottom‑nav (5 icons) · POS full‑screen · Co‑pilot = bottom sheet |
| `sm` | `480–767` | single column + drawer nav |
| `md` | `768–1023` | NavRail collapsed, no Inspector by default |
| `lg` | `1024–1439` | NavRail + EntityList + DetailCanvas |
| `xl` | `1440–1919` | + Inspector visible |
| `2xl` | `≥1920` | + CoPilotRail visible by default |

Tables on `xs`/`sm` → transform into **stacked cards** with swipe actions (`@use-gesture/react`). Each card surfaces primary amount + state badge + counterparty + due; the rest is in an expandable inline drawer.

Mobile‑first does **not** mean phone‑centric: desktop remains the primary surface for ERP, but every screen must be fully functional at 375 × 812.

---

## ACCESSIBILITY (WCAG 2.2 AA — non‑negotiable)

- Body text contrast ≥ 4.5:1; large text & UI ≥ 3:1. Verify with `axe-core` in CI.
- All interactive targets ≥ 24 × 24 px (SC 2.5.8). POS numpad ≥ 48 × 48.
- Full keyboard reachability, logical tab order, visible focus everywhere (`focus-visible` only — no rings on mouse focus).
- `aria-live="polite"` for toasts, sync state, AI replies; `assertive` for errors and sync failures.
- Honour `prefers-reduced-motion` (see above) and `prefers-color-scheme` (default user theme, overridable in Settings).
- Forms: every input has a label or `aria-label`, errors use `aria-invalid` + `aria-describedby`.
- Tables: proper `<th scope>`; sortable headers expose `aria-sort`.
- All icons are decorative (`aria-hidden`) unless they carry meaning alone — then they ship with `<VisuallyHidden>` text.
- Disable the splash zoom on iOS for form fields (16 px minimum, `font-size` rule).

---

## PERFORMANCE BUDGETS

- Initial JS ≤ 200 KB gzip on the shell.
- Lazy‑load every module via `React.lazy` (already in place — **preserve**).
- Lazy‑load Recharts and `@google/genai` (dynamic import on first use).
- Lazy‑load `exceljs` and `jspdf` (already imported on demand — verify, don't regress).
- Tables ≥ 200 rows must virtualise. Maintain 60 fps scroll on 10 000 rows.
- Animate only `transform` and `opacity`. No layout‑thrash transitions.
- Bundle icons via the `lucide-react` named imports (tree‑shaken) — no barrel imports.
- LCP ≤ 1.8 s on a mid‑tier laptop (Lighthouse desktop).

---

## FILE STRUCTURE

```
/theme
  tokens.ts
  motion.ts
  fonts.css
  tailwind-tokens.ts
/components
  /primitives
    Button.tsx · IconButton.tsx · KbdHint.tsx
    Input.tsx · Field.tsx · Select.tsx · Combobox.tsx
    Checkbox.tsx · Radio.tsx · Switch.tsx · NumberInput.tsx · DatePicker.tsx
    Tabs.tsx · Tooltip.tsx · Popover.tsx · DropdownMenu.tsx
    Toast.tsx · Sheet.tsx · Dialog.tsx
    Card.tsx · Badge.tsx · Status.tsx · Chip.tsx
    Avatar.tsx · Skeleton.tsx · Spinner.tsx
    NumberFlow.tsx · Sparkline.tsx
  /layout
    AppShell.tsx · HeaderRail.tsx · NavRail.tsx
    EntityList.tsx · DetailCanvas.tsx · InspectorPanel.tsx
    CoPilotRail.tsx · TasksDock.tsx · BottomNav.tsx
  /data
    DataTable/
      index.tsx · Cell.tsx
      useVirtualRows.ts · useInlineEdit.ts · useColumnResize.ts
    ChartFrame.tsx · KpiCard.tsx · BentoGrid.tsx · Timeline.tsx
  CommandPalette.tsx
  SyncOrb.tsx
/modules
  /dashboard/Cockpit.tsx        ← refactor of Dashboard
  /<module>/<Module>.tsx        ← refactor to Workspace pattern
/hooks
  useTheme.ts (existing — extend with system preference + persistence)
  useCommandPalette.ts
  useSwipeActions.ts
/services
  ai.ts (existing — keep contract, expose typed Suggestion[])
```

Storybook (add if missing): one story per primitive **covering all 9 states** (`default · hover · focus · active · loading · disabled · error · success · empty`). Block release if any state is missing.

---

## REFACTOR PATTERN — apply to every module

1. Wrap the module page in `<AppShell><NavRail/><HeaderRail/>…</AppShell>`.
2. Replace bespoke list components with `<EntityList>` + a per‑module renderer.
3. Wrap the detail view in `<DetailCanvas>` + `<InspectorPanel>` (Inspector optional but recommended on `xl+`).
4. Swap any custom modal for `<Sheet>` unless the modal is truly transient (single confirm — then `<Dialog>`).
5. Replace `AIAssistant` chat usage with `<CoPilotRail>` cards driven by `services/ai.ts`.
6. Replace every "loading" branch with `<Skeleton>` matching the final content shape.
7. Replace every "empty" branch with `<EmptyState>` (a thin wrapper around `<Card>` with title/sub/CTAs/inline skeleton).

---

## DO‑NOT LIST

- **Do not** introduce a new state manager. Keep React context + Dexie hooks.
- **Do not** rename Dexie schemas, services, contexts, routes, hotkey bindings, i18n keys, or feature flags.
- **Do not** add hand‑drawn decorative SVGs or stock illustrations.
- **Do not** use emoji in product UI (status, buttons, table cells, labels). Lucide icons only.
- **Do not** ship neon/cyberpunk surfaces. Retire that branch.
- **Do not** add a router or replace react‑router‑dom v7.
- **Do not** colour entire rows by sign. Sign + colour on the number only.
- **Do not** use glassmorphism on data tables or on the canvas. Glass = floating layers only.

---

## ACCEPTANCE CRITERIA

- All 17 modules render with the new shell; 12+ use the full Workspace pattern.
- Cockpit, POS, Command Palette, Co‑pilot Rail fully redesigned and shipped.
- Light + Dark themes both pass `axe-core` (0 critical, 0 serious).
- Lighthouse desktop: Performance ≥ 90 · Accessibility ≥ 100 · Best Practices ≥ 95.
- Storybook covers every primitive with all 9 states.
- No regressions in existing Cypress/Playwright tests (run the full suite before opening each PR).
- Tauri desktop build succeeds (`npm run tauri:build:minimal` and `:classic`).
- PWA shell still works offline; sync queue still flushes after reconnect.

---

## WORKING METHOD

1. Open a feature branch `feat/horizon-design-system`.
2. **PR #1** — Land `theme/tokens.ts`, the Tailwind extension, `theme/fonts.css`. Show the diff for review **before** continuing.
3. **PR #2** — Land all `components/primitives/*` and Storybook stories (all 9 states each).
4. **PR #3** — Land `AppShell` + `HeaderRail` + `NavRail` + `TasksDock` + refactor of `Dashboard → Cockpit`.
5. **PR #4–N** — Refactor modules one PR at a time, in this order: **Accounting → Invoices → Inventory → Purchases → Contacts → Payroll → Treasury → Projects → Manufacturing → Assets → Planning → Compliance → Reports → POS → Settings**.
6. **Final PR** — `CommandPalette` + `CoPilotRail` rewrite + `SyncOrb` polish.

Each PR must include:
- Before / after screenshots (light + dark).
- `axe-core` report.
- Bundle‑size delta vs. main.
- A short summary of what changed and any deviations from this spec (and why).

---

## START HERE

Begin with **PR #1**.

Show me the diffs for these three files only, then **wait for review** before proceeding:
1. `theme/tokens.ts`
2. `tailwind.config.js` (extension only — do not rewrite the file)
3. `theme/fonts.css`

If anything in this spec is ambiguous against the existing codebase, list the ambiguities in your reply and propose a default — do not silently guess.

Good luck.
