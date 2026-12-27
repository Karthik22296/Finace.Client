# Finance.Client — UI/UX and Flow Audit

**Audit date:** 2026-12-27  
**Reviewed branch:** `agent/client-quality-ui-hardening-20261227-2045`  
**Scope:** Angular routes, page components, templates, forms, API client contracts, shared layout, navigation, and responsive styles.

## Summary

The application has a clear module structure and a consistent monochrome design direction. The largest issues were not purely visual: several controls implied functionality that did not exist, some screens displayed fabricated sample values, the customer detail and loan detail journeys were incomplete, and date/branch/collection flows needed more accurate handling.

This pass applies frontend fixes where the current OpenAPI contract supports them. Backend-dependent gaps are listed separately rather than simulated in the UI.

## Changes applied

### Authentication and shared layout
- Removed the inactive Remember me control and replaced the dead Forgot password link with a clear administrator-contact instruction.
- Removed the fake Settings action and fabricated account status/profile values.
- Masked the identity number in global search results.
- Corrected role fallback text and hid manager-only navigation from collectors.
- Removed sidebar destinations that incorrectly navigated to the dashboard.

### Dashboard
- Added distinct loading, empty, and error states for trend, portfolio, and recent activity sections, including retry actions.
- KPI values now avoid showing misleading zeroes when dashboard data fails to load.
- Changed the portfolio KPI destination to the loan list.
- Hid collection verification and reports shortcuts from collector users.
- Changed chart-axis labels to percentages to match the percentage-height chart rendering.

### Customers
- Removed sample PAN/Voter ID files, sample profile imagery, and fabricated customer notes from the review step.
- Masked the ID proof number on customer detail.
- Added API-backed loan history and ledger PDF download to customer detail.
- Added a responsive document grid and customer-loan layout.
- Removed the misleading Edit Customer action because the current customer detail route is view-only.
- Removed Import/Export actions that were not implemented; retained a working refresh action.
- Corrected duplicate customer status filter options and clarified KPI descriptions.
- Removed row-selection checkboxes that had no bulk actions and replaced the custom paginator that did not slice the table with Angular Material pagination and sorting.
- Corrected customer date filtering to use the local calendar date.
- Updated name validation to accept Unicode letters and combining marks, including non-Latin names.

### Loans
- Added a real loan detail route and screen using the existing loan-by-ID endpoint.
- Connected loan list and global search navigation to the loan detail route.
- Made customer loan-history navigation apply the customer ID filter through the loan API.
- Removed nonfunctional Columns, Clear Filters, and Export toolbar controls.
- Corrected the default loan start date to use the local calendar date.

### Collections
- The daily route now loads today's collection records as well as open loans and excludes loans that already have a non-rejected collection recorded for the current date.
- Added an explicit retry/error state so a failed route request is not presented as an empty route.
- Excluded loans that already have a non-rejected collection recorded for the current date, using the collection date, branch, and collector filters exposed by the API.
- Removed nonfunctional table toolbar controls from the verification screen.
- Added a required rejection-reason dialog and sends the reason through the existing reject endpoint.

### Reports
- Replaced manually typed branch IDs with API-backed branch selectors.
- Added customer-ledger date-range validation.
- Corrected report date serialization to avoid UTC conversion shifting the selected calendar day.
- Added mobile stacking for report date fields and shared dialog split rows.

## Screen-by-screen status

| Screen / flow | Review status | Notes |
|---|---|---|
| Login | Reviewed and adjusted | No password reset endpoint is exposed in the current client flow. |
| Main layout / sidebar | Reviewed and adjusted | Role-based visibility is presentation only; server authorization remains mandatory. |
| Header / profile / search / notifications | Reviewed and adjusted | Profile settings are not implemented; collection search results remain informational. |
| Dashboard | Reviewed and adjusted | API data states and role-specific actions improved. |
| Customer list | Reviewed and adjusted | Search/filter/pagination are present; customer editing and import/export are not available. |
| Customer creation | Reviewed and adjusted | KYC/photo/additional document upload and review states checked. |
| Customer detail | Improved | Loan list, ledger download, and KYC document download use existing APIs. |
| Loan list | Reviewed and adjusted | Customer history filter and detail navigation added. |
| Loan creation | Reviewed | Fixed 100-day calculation remains frontend-derived; see API gap below. |
| Loan detail | Added | Uses the existing loan-by-ID endpoint. |
| Daily collection route | Reviewed and adjusted | Filters today's already-recorded collections; backend assignment filtering still needs confirmation. |
| Record collection | Reviewed | Client validates positive amount and known outstanding balance; server must enforce the same rules. |
| Collection verification | Reviewed and adjusted | Duplicate-action guard retained; rejection now captures a reason. |
| Reports | Reviewed and adjusted | Branch selectors and local date handling added. |

## Remaining gaps and backend coordination

1. **Customer profile fields:** the generated `CreateCustomerRequest` does not contain email, marital status, or notes. Those inputs were removed rather than presenting values that would silently be discarded. Add them to the server DTO and OpenAPI contract before restoring them.
2. **Loan ROI and tenure:** the generated `CreateLoanRequest` contains principal, daily due, start date, customer ID, and loan number, but no explicit ROI or tenure field. The current UI derives daily due using the 100-day flat-rate calculation. The backend must validate and persist the authoritative terms.
3. **Branch and collector authorization:** client-side branch/collector query parameters are not a security boundary. The server must scope customers, loans, collections, and reports to the authenticated user's permissions.
4. **Daily route assignment:** the loans endpoint exposes an open-loans query but no explicit assigned-collector parameter. The server must ensure the open-loan response is already scoped to the authenticated collector/branch.
5. **Customer document recovery:** customer creation and document upload are separate requests. If the customer is created but one or more uploads fail, the UI reports the partial failure, but does not yet provide an in-place retry/recovery workflow.
6. **Customer editing:** there is no customer edit screen in the current route set. The existing customer detail screen is read-only.
7. **Import/export and settings:** these features are not implemented in the current frontend flow. Their misleading controls were removed rather than left as no-op actions.
8. **Password recovery:** no reset-password endpoint or flow is wired into this client. Users are directed to their administrator.
9. **Authentication storage:** access and refresh tokens are stored in `localStorage`. Moving to HttpOnly, Secure, SameSite cookies requires coordinated server and CSRF changes; a client-only change would not solve this safely.
10. **Rejection audit policy:** the frontend now requires a reason. The server should enforce a non-empty reason and retain it in the audit trail.
11. **Overdue classification:** the customer list does not infer delinquency from loan status. Accurate overdue counts require authoritative due-date/arrears data from the API.

## Verification limitations

- Source and OpenAPI contracts were inspected through the current branch.
- Static review was performed after the edits, but a local Angular build, unit-test run, and browser-based desktop/tablet/mobile visual QA could not be executed in this environment.
- The latest observed GitHub Actions run ended in `startup_failure` before any jobs were scheduled; it produced no build or test result. The repository workflow inherits `GEMINI_API_KEY` into a central reusable workflow that declares it required, so check that this repository has that Actions secret configured.
- Vercel reported the latest preview deployment as failed. Its status suggests inspecting deployment logs with `npx vercel inspect dpl_8SYoiNhb1ehNCzd8kVd51abeQLxR --logs` from a machine with Vercel CLI access.
- SonarCloud's latest check reported a passed quality gate but 50 new issues and 0.0% coverage on new code; review the issue list and add tests before merge. The repository workflow inherits `GEMINI_API_KEY` into a central reusable workflow that declares it required, so check that this repository has that Actions secret configured.
- A local clone/build attempt was blocked because the environment could not resolve GitHub; dependencies and browser tooling therefore could not be installed.
- Do not merge until CI runs successfully and the application is visually checked at desktop, tablet, and mobile widths.
