# Design System — 100-Day Daily Finance (`Finace.Client`)

## Stack
- Framework: Angular 19 (standalone components, signals, OnPush)
- UI Library: Angular Material (MD3 theme, **enterprise density `-2`**)
- Typography: Roboto (`tabular-nums` required for all currency, IDs, and counts)
- Grid: Strict **4px / 8px** baseline spacing scale

## B2B Fintech Type Scale (Major Second inspired)
| Role | Size / Line Height | Weight | Usage |
|---|---|---|---|
| Hero / KPI Stat | `24px–28px` / `1.1–1.2` | 600–700 | Portfolio total, today's collection |
| Page Title (`h1`) | `24px` / `1.3` | 600 | Screen heading |
| Section / Card Title | `15px–16px` / `1.4` | 600 | Tab/panel headers |
| Body / Table / Input | `13px–14px` / `1.45` | 400–500 | Table cells, inputs, dropdown values |
| Table Header / Caption | `12px` / `1.33` | 500–600 | Column headers, field hints, badges |
| Micro Metadata | `11px` / `1.3` | 400 | Secondary timestamps |

## Control & Table Density Tokens
| Control | Desktop Height | Mobile Touch | Padding / Gap |
|---|---|---|---|
| Dense Filter Input / Select / Button | `36px` | `44px` | `0 10px–12px`, `gap: 8px` |
| Standard Form Input / Select / Button | `40px` | `44px` | `0 12px`, `gap: 8px` |
| Dropdown Menu Option (`mat-option`) | `36px` | `44px` | `0 12px`, `font-size: 13px` |
| Table Header Row | `40px` | `44px` | `8px 12px`, `white-space: nowrap` |
| Table Body Row | `44px` | `52px` | `8px 12px`, vertical-align middle |

## Layout & Spacing Tokens
- `--space-1`: `4px` (micro gap, label offset)
- `--space-2`: `8px` (icon-to-text, tight button groups)
- `--space-3`: `12px` (inline horizontal padding, compact card gaps)
- `--space-4`: `16px` (form row/column gaps, toolbar gutters)
- `--space-5`: `24px` (card/tab inner padding, section separation)
- `--space-6`: `32px` (major page section breaks)
- Main shell: `.content-wrapper { flex: 1 0 auto; }` so `<app-footer>` never overlaps tall screens.

## Financial UI Rules
1. Right-align all currency/numeric columns with `font-variant-numeric: tabular-nums`.
2. Left-align text columns; center short codes/status chips.
3. Never abbreviate ledger/transaction money (only macro charts).
4. Pair status colors with explicit text labels (never color alone).
5. Enforce WCAG AA contrast (`>= 4.5:1`) for body text and captions.

## Decisions
- 2026-09-13 — init: Angular Material stack detected. Applied rules from `.agents/DESIGN_RULES.md`.
- 2026-12-29 — v2 fintech density: Adopted Angular Material `density: -2`, `36px`/`40px` controls, `36px` dropdown options, `40px`/`44px` table heights, and `4px`/`8px` spacing tokens in `src/custom-theme.scss` and `src/styles.css`.
