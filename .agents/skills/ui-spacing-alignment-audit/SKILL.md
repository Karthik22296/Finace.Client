---
name: ui-spacing-alignment-audit
description: Audits Angular Material pages for spacing, alignment, clipping, horizontal overflow, double padding, header collisions, and inconsistent page shells, then applies minimal CSS fixes aligned with src/styles/page-layout.css.
---

# UI Spacing & Alignment Audit

Use this skill whenever reviewing or fixing layout, spacing, alignment, clipping, or responsive issues in `Finace.Client`.

## Checklist (check every page at 1280×800 and 1024×768)

1. **Page shell consistency:**
   - Every authenticated route root uses `class="app-page"` (from `src/styles/page-layout.css`) and `app-page-toolbar` / `app-page-actions` — never ad-hoc classes like `.page-shell` or duplicate outer padding inside `.main-content`.
   - Consistent vertical rhythm via `--app-page-gap` (12px–16px). No stacked margins + gaps doubling vertical spacing.

2. **Header & navigation:**
   - Search input placeholder never collides with shortcut badges (`Ctrl + K`), icons, or right-side controls.
   - Brand block, search bar, notifications, and profile trigger align on a single vertical center line with zero wrapping/clipping.

3. **KPI cards:**
   - Balanced single row on desktop (4-across when 4 KPIs) with `repeat(4, minmax(0, 1fr))` on wide viewports and `repeat(2, minmax(0, 1fr))` on compact/tablet — avoid awkward orphan wrapping with huge empty card space.
   - Uniform card padding, icon size, value baseline, and subtitle alignment.

4. **Filter toolbars:**
   - Avoid orphan single inputs on a second row at common desktop widths (1024px–1440px).
   - Use flex/grid wrapping with sensible `min-width` + `gap: 8px`, keeping `Reset` / `Apply` aligned together and `height: 36px` (or `40px` touch) across every control.
   - Inputs and placeholders must not truncate aggressively.

5. **Data tables:**
   - Check `table.scrollWidth <= container.clientWidth` at `1280px` (avoid clipping final numeric/currency columns like `Outstanding (₹)`).
   - Header cells: `height: 40px–44px`, compact padding (`8px 10px`), `white-space: nowrap`.
   - Numeric/currency columns right-aligned with `font-variant-numeric: tabular-nums`.
   - Status badges & action icon buttons vertically centered and consistent height.

6. **Forms & Tabs (`Setup`, `Customer Create`, `Loan Create`):**
   - Form fields in equal-height grids (`align-items: start`), consistent column gap, clear section spacing, right-aligned action buttons, and clean horizontal padding inside `mat-tab-group`.
   - Remove redundant/conflicting CSS override blocks appended to the bottom of component stylesheets and avoid `!important` chains.

7. **Verification:**
   - Inspect live screenshots via the browser tool at desktop width after edits.
   - Confirm 0 clipped headers/columns, 0 overlapping badges/text, 0 horizontal body scroll.
   - Run `npm run build` and `npm run test -- --watch=false --browsers=ChromeHeadless`.
