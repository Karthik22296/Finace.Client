# Native HTML Control Exceptions

Per project standards, **Angular Material components are used wherever an equivalent exists**. This document records the intentional native HTML elements kept in `Finace.Client` because Angular Material does not provide an equivalent control (or a native element is required by browser APIs).

## Kept Native HTML Controls (No Angular Material Equivalent)

| Element / Attribute | Where Used | Why Native Is Kept |
| :--- | :--- | :--- |
| `<input type="color">` | `src/app/pages/settings/branding-settings/branding-settings.component.html` (lines 94, 107, 120 — primary, accent, and gold brand color pickers) | Angular Material does not provide a color picker component. Paired with a typed hex `matInput` for manual entry. |
| `<input type="file">` | `src/app/pages/settings/branding-settings/branding-settings.component.html` (`#company-logo-file-input`, hidden) | Angular Material does not provide a file upload input. Triggered via an accessible `<label for="...">` styled as a Material button. |
| `<input type="text">` / `<input type="search">` / `<input type="number">` inside virtual table filter/inline-edit cells | `collection-route.component.html`, `collection-verify.component.html`, `customers-list.component.html`, `loans-list.component.html` | Compact single-row filter and inline numeric edit inputs inside dense `CdkVirtualScrollViewport` rows where `mat-form-field` chrome/subscript height would break fixed row-height virtualization. |
| Utility `<button type="button">` (sort headers, stepper tabs, inline quick-fill, header chips) | `header.component.html`, `customers-list.component.html`, `loans-list.component.html`, `customer-create.component.html`, `collection-route.component.html`, `collection-verify.component.html`, `audit-logs.component.html` | Compact structural/interactive buttons styled with design tokens where Material button padding/ripple heights would exceed table header or chip bounds. |

## Migrated to Angular Material

| Previous Native Element | Replaced With | Notes |
| :--- | :--- | :--- |
| `<input type="date">` | `mat-datepicker` (`MatDatepickerModule` + `MatNativeDateModule`) | Clicking anywhere inside the date field opens the Material calendar popup. `provideNativeDateAdapter()` is registered globally in `app.config.ts`. (`collection-verify` is migrated separately in PR #50.) |
| `<datalist>` | `mat-autocomplete` (`MatAutocompleteModule`) | Replaces native browser suggestion popups with consistent Material autocomplete panels across `audit-logs`, `collection-verify`, `customers-list`, and `loans-list`. |
| `<input type="checkbox">`, `<input type="radio">`, `<dialog>` | `mat-checkbox`, `mat-radio-group`, `MatDialog` | Zero native usages remain in `src/app`. *(One native `<select id="audit-module-filter">` remains in `audit-logs.component.html` for compact filter parity.)* |

## Optional Future Review

- Small non-virtualized summary/settings `<table>` elements (`dashboard`, `reports`, `eod-handover-calculator`, `branches-settings`, `holidays-settings`, `users-settings`) can be evaluated for `mat-table` migration if sorting/pagination is added later.
