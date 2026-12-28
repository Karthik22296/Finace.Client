# Finance.Client — Full-System Test Strategy

**Status:** Planning baseline; automation is not yet implemented.  
**Applies to:** Finance.Client (Angular), Finance.ServerApi (.NET), Finance.GoldenDb (SQL Server).  
**Primary rule:** All state-changing tests and generated data must run against a dedicated, isolated test database—not production and not an environment that may contain real customer or financial records.

## 1. Objective

Build a repeatable test system that validates the application from login through customer onboarding, loan origination, daily collections, verification, ledger reconciliation, dashboards and reports. The suite must cover normal, boundary, negative, authorization, data-integrity and performance scenarios.

AI-assisted browser exploration is useful for discovering defects, but it is not a substitute for deterministic automated tests. Reproducible scenarios must become version-controlled tests with explicit assertions.

## 2. Current state (baseline)

The repository currently has Jasmine/Karma unit testing and an AI/Playwright MCP exploration scaffold. The scaffold documents workflows and safety rules. It does **not** yet provide:
- Playwright Test dependency, configuration, fixtures or executable browser specs.
- A deterministic synthetic-data seeder or cleanup mechanism.
- API/integration tests for backend business rules.
- A verified isolated test database and test-only accounts.
- A dedicated E2E CI workflow, test reports or performance baseline.

Do not describe the system as fully E2E tested until these items are implemented and the in-scope suite has run successfully.

## 3. Environment and safety gate

Before any seed, mutation, load test or CI E2E run:

1. Provision a dedicated test database with the same schema/migrations as the intended application version.
2. Configure a dedicated test API deployment or local API connection to that database.
3. Verify the API connection target without printing credentials or connection strings.
4. Use test-only accounts for each role.
5. Ensure outbound SMS, email, payment, document and other third-party side effects are disabled or redirected to test doubles.
6. Add a test-environment marker and fail closed if the marker or database identity is missing.
7. Ensure seed and cleanup operations are scoped to a unique test-run ID and never issue broad deletes.
8. Back up nothing from production into test unless explicitly approved and irreversibly anonymized.

**Hard stop:** The current frontend production environment points to an Azure API. A local frontend or Vercel Preview does not prove that the API uses a separate database. No bulk records should be inserted until the backend/database owner confirms isolation.

## 4. Test layers

| Layer | Purpose | Required checks |
|---|---|---|
| Static/unit | Fast feedback on isolated logic | Angular components/services/guards; .NET domain/services/validators |
| API integration | Validate contracts and persistence | Authentication, authorization, validation, transactions, status transitions |
| Database integrity | Verify stored financial state | FK constraints, uniqueness, ledger/audit consistency, rollback |
| Browser E2E | Validate real user workflows | Navigation, forms, role access, visible totals, error states |
| Regression | Prevent previously fixed defects | Stable tests for every confirmed bug |
| Performance | Validate realistic data volumes | List/search/filter/pagination, report queries, concurrent collection entry |
| Exploratory | Discover unknown UX defects | AI/browser exploration with evidence and human review |

Keep most business-rule coverage in fast unit/API tests. Use browser E2E for a smaller number of critical end-to-end journeys; do not make every data permutation a browser test.

## 5. Module and scenario coverage

Treat routes below as discovery hints; confirm the actual API contract and role policy before encoding assertions.

### Authentication and session
- Valid and invalid credentials; required-field validation.
- Logout, expired/invalid token, session timeout and protected-route redirect.
- Direct URL access while unauthenticated.
- Role-specific navigation and server-side authorization (not merely hidden UI links).

### Users, roles and branches
- Admin/Owner/Manager/Agent permissions as actually implemented.
- Allowed and forbidden user creation, role changes, branch assignment and deactivation.
- Manager-created agents inherit the manager's permitted branch; clients cannot spoof branch scope.
- Cross-branch data access must be denied.
- Disabled users cannot authenticate or perform operations.

### Customers and KYC
- Valid create/edit/detail/list flows.
- Required, malformed, overlong and boundary field values.
- Duplicate identity/contact handling according to business rules.
- Photo/document type and size validation; upload failure and retry.
- Search, filters, sorting, pagination, empty and error states.
- Customer with no loan, one loan and multiple historical loans.

### Loans (100-day product)
- Valid loan creation and all permitted status transitions.
- Exactly 100-day tenure where this product rule applies.
- Interest/ROI, installment amount, rounding, schedule and maturity-date calculations.
- Minimum/maximum/zero/negative/precision boundary values.
- Duplicate or conflicting active loans, rejection, cancellation, early closure and overdue cases as supported.
- Verify persisted values and schedule from the API/database, not only the UI.

### Daily collections
- Agent sees only assigned branch/route/customer records.
- Full, partial, zero, missed, late and duplicate submission cases.
- Invalid negative, excessive and precision values.
- Daily totals, customer outstanding balances and collection batch totals.
- Retry/network timeout must not create duplicate financial transactions.
- Concurrent submissions for the same customer/loan must preserve consistency.

### Verification and adjustments
- Only authorized roles can view and process verification.
- Draft → Verified → Approved transitions and all invalid transitions.
- Adjust amount inline; blur/save behaviour; failed-save recovery.
- Exactly one visible Amount column in the verification grid.
- Preserve original submitted amount and record adjusted amount, actor, timestamp and reason in audit history.
- Approved records cannot be silently edited; audit history is immutable to ordinary users.
- Reconciliation totals reflect the correct submitted/adjusted/approved values.

### Ledger, dashboard and reports
- Debit/credit entries balance according to ledger rules.
- No duplicate ledger posting on retries or repeated approval.
- Reversal/correction behaviour is explicit and auditable.
- Outstanding, collected, overdue and portfolio totals reconcile across customer detail, dashboard and reports.
- Date range, branch and status filters; timezone/date-boundary cases.
- Empty results, large results, export/print and permission checks.

## 6. Synthetic dataset plan

Generate deterministic, reproducible data with a fixed seed. Use obviously synthetic names and reserved test contact values; never use real identities, phone numbers, addresses, bank details, documents or production exports.

### Volume tiers

| Tier | Customers | Loans | Collection rows | Purpose |
|---|---:|---:|---:|---|
| Smoke | 25 | 25–50 | 500 | Every PR / quick local check |
| Standard regression | 500 | 500–1,000 | 25,000 | Nightly or pre-release |
| Scale | 2,000 | 2,000–4,000 | 100,000+ | Scheduled performance and pagination tests |
| Stress (separate run) | Configurable | Configurable | Configurable | Controlled capacity test, never a PR default |

Supporting entities should be internally consistent: branches, users, assignments, customers, loans, schedules, collection batches, payments, verification actions, ledger entries and audit events. Example initial topology: 10 branches, 20 managers and 100 agents, subject to actual business constraints and DB limits.

### Data distribution

Include balanced and skewed datasets:
- Active, inactive, new, repeat and blocked customers.
- Loans across pending/active/overdue/closed/rejected states where supported.
- Collections spread across dates, branches, agents and statuses.
- Full, partial, missed, adjusted and approved payment cases.
- Customers with no loans, one loan and multiple loans.
- Boundary dates around month/year changes and timezone cutoffs.
- A small, explicitly tagged set of invalid payloads for negative API tests (do not persist invalid financial records).

### Seeder contract

The future seeder should:
- Create a unique `TEST_RUN_ID` and deterministic seed.
- Be idempotent for that run (rerun does not duplicate rows).
- Use supported test-only API endpoints or a dedicated test seeding utility; never bypass business rules in ways that invalidate the scenario.
- Record created IDs and counts in a run manifest.
- Validate relationships and expected aggregate totals after seeding.
- Support tiers and entity counts through explicit parameters.
- Refuse to run unless the environment marker and database identity match the approved test target.

### Cleanup contract

- Cleanup only rows carrying the exact run ID or linked run manifest.
- Use dependency-aware deletion or a dedicated database reset/ephemeral database.
- Never use unscoped `DELETE`, `TRUNCATE`, or production cleanup scripts.
- Preserve test evidence and sanitized run summaries before cleanup.
- Prefer disposable database snapshots/containers for repeatable runs.

## 7. Financial correctness oracles

Every financial test must assert independently calculated expected values. Do not use the application calculation under test as its own oracle.

For each scenario, capture:
- Principal, configured ROI/rate, tenure and applicable rounding rule.
- Expected installment schedule and total payable.
- Expected collected, adjusted, approved and outstanding totals.
- Expected ledger entries and audit events.
- Expected dashboard/report aggregates for the same filter scope.

Use decimal/fixed-precision arithmetic consistent with the backend/database contract. Explicitly test rounding boundaries. Confirm the product's interest method (flat/reducing/other), fee treatment, day-count convention and rounding policy from authoritative domain/API code before fixing expected numbers in tests.

## 8. Performance and scale checks

Run performance tests only against the isolated test environment. Start with baseline measurements and increase load gradually.

Measure:
- Customer/loan/collection list initial load and paginated navigation.
- Search, sort and combined filters at 500, 2,000 and 10,000+ records.
- Report generation for daily, monthly and branch-wide ranges.
- API p50/p95/p99 latency, error rate, throughput and database query duration.
- Browser memory/long tasks and API payload sizes.
- Concurrent agents submitting collections and managers verifying batches.

Do not set arbitrary pass/fail latency thresholds before measuring the current baseline and agreeing service objectives. Keep stress tests separate from normal CI and stop automatically on error-rate, resource or data-integrity guardrails.

## 9. Recommended automation layout

Proposed frontend additions (after dependency approval):
- `playwright.config.ts`
- `e2e/fixtures/auth.fixture.ts`
- `e2e/fixtures/test-data.fixture.ts`
- `e2e/auth/`
- `e2e/customers/`
- `e2e/loans/`
- `e2e/collections/`
- `e2e/reports/`
- `e2e/helpers/api-client.ts`
- `e2e/helpers/run-context.ts`

Proposed cross-repository responsibilities:
- Finance.Client: browser journeys and UI assertions.
- Finance.ServerApi: unit/API integration tests, authorization and financial workflow tests.
- Finance.GoldenDb: migration/schema constraints and database integration verification.
- Test infrastructure: isolated database, test API configuration, seed/reset and artifact retention.

Do not add test hooks or public seed endpoints to production. Any test-only endpoint must be disabled outside the test environment and separately authorized.

## 10. CI rollout

### Gate A — existing PR checks
Keep current build, lint/static analysis and unit tests fast. Do not make the first rollout depend on a large seeded database.

### Gate B — E2E smoke
After test secrets and isolated environment are verified:
- Provision/reset isolated test DB.
- Seed Smoke tier.
- Run critical journeys: login → customer → loan → collection → verification → ledger/report.
- Publish Playwright HTML report, screenshots and traces on failure.
- Always clean up or destroy the ephemeral test database.

### Gate C — nightly regression
- Seed Standard tier.
- Run broader role, negative, edge and financial reconciliation tests.
- Retain sanitized results and failure artifacts.

### Gate D — scheduled scale test
- Seed Scale tier.
- Run measured load and report queries.
- Compare against agreed baselines and alert on regressions.
- Never run stress tests on production.

CI secrets must be environment-scoped and least-privilege. Never print secrets or full authorization headers. Require human approval before adding workflow files, changing package manifests/lockfiles, or configuring deployment/database resources.

## 11. Definition of done

The test system is considered ready only when all applicable criteria are evidenced:

- [ ] Dedicated test DB/API confirmed and fail-closed environment guard implemented.
- [ ] Synthetic accounts exist for every supported role.
- [ ] Deterministic seeder supports Smoke, Standard and Scale tiers.
- [ ] Run IDs, manifests, safe cleanup and rerun behaviour are verified.
- [ ] Unit and API integration coverage validates business rules and role boundaries.
- [ ] Critical browser journeys pass in a clean environment.
- [ ] Financial totals reconcile independently across API, ledger, dashboard and reports.
- [ ] Negative, boundary, retry and duplicate-submission cases pass.
- [ ] Performance baseline is recorded at each agreed volume tier.
- [ ] CI publishes reports/traces and never targets production.
- [ ] Test results distinguish passed, failed, blocked, skipped and not-run scenarios.

A skipped or blocked scenario is not a pass. Report coverage by module and scenario, not just a single overall percentage.

## 12. Implementation sequence

1. **Environment verification:** Confirm dedicated test DB/API, test account roles and disabled external side effects. This is the prerequisite for all mutation.
2. **Contract discovery:** Confirm current backend endpoints, DTOs, role policies, status transitions, interest formula and rounding rules across the three repositories.
3. **Backend tests:** Add unit/API integration coverage for authorization, loan calculations, collection idempotency, verification transitions, audit and ledger integrity.
4. **Seed/reset utility:** Implement run-scoped deterministic synthetic data generation and safe teardown.
5. **Frontend E2E foundation:** Add Playwright Test, configuration, fixtures, auth helpers and smoke tests after approval for package/lockfile changes.
6. **Module suites:** Expand customer, loan, collection, verification, report and dashboard scenarios.
7. **CI smoke/nightly:** Add environment-scoped workflow and artifacts after approval for CI changes.
8. **Scale/performance:** Run volume tiers and concurrency tests against isolated infrastructure; record and agree SLOs.

## 13. Required run report

Every execution should publish:
- Commit SHA, application/API build versions and test-run ID.
- Environment identity (safe label only; never credentials or connection strings).
- Dataset tier, seed, created entity counts and cleanup status.
- Scenario counts: passed, failed, blocked, skipped and not run, grouped by module.
- Financial reconciliation summary and mismatches.
- Performance metrics and comparison baseline where applicable.
- Sanitized console/API/database errors and artifact links.
- Defect references with reproduction steps and severity.

## 14. Related guide

See [AI_E2E_TESTING.md](./AI_E2E_TESTING.md) for Playwright MCP setup, exploratory QA workflow and the Finance QA agent operating charter.
