# Pull request review workflow

## From completed work to merge

1. Finish the agreed scope and run the applicable checks locally on the task branch before opening the testing PR, including a draft. For behaviour changes, exercise the feature end to end through its normal entry points and check the expected outcomes across affected components. Use the browser for UI, make actual requests for API changes, and invoke the CLI for command-line changes. Verify integrations, resulting data, and applicable failure or retry scenarios. Confirm the tested services are running the task branch version and rebuild or restart stale services before retesting. Record the tested commit, verification steps, passing results, and evidence in the plan. Update the plan status and the Unreleased changelog entry before opening the PR.
2. Open a testing PR from the task's `feature/*` or `bugfix/*` branch into `develop` for QA on the test server. The `develop` branch is reserved for testing. Link the plan in `docs/plan/`, describe the behavior change and affected flows, and include verification results and test scenarios. For UI changes, include desktop and mobile screenshots. For API, schema, or import behavior changes, describe compatibility and the impact on existing data.
3. Review the diff against the plan and check the applicable rules below. Leave actionable comments with the affected file or flow, the expected behavior, and the impact of the finding. Use **Request changes** for a rule violation or an unverified critical path. Mark optional improvements as suggestions.
4. When review feedback changes scope, decisions, acceptance criteria, or verification, update the plan in the same PR as the fix. Record the latest check results and revise the changelog entry if the final change differs from its description. Re-review the fixes and both documents. Merge after at least one reviewer approves, all blocking findings are resolved, and applicable checks pass. Record an equivalent verification when a standard check cannot run. An unverified critical path or any confirmed open vulnerability blocks merge, regardless of severity.

## Release to main

After QA passes on the test server and the change is ready for release, open a new PR directly from the same `feature/*` or `bugfix/*` branch into `main`. Link the testing PR and include the passing QA evidence for the changes being released. Check the source and target branches during review. An incorrect branch route or missing passing test-server evidence blocks release. The `develop` branch must never be used as the source of a release PR.

## Shared components first

- Look for existing shared components, variants, and styles before adding UI. Reuse shared primitives such as buttons and notices where they fit. Extend an existing component when the variant serves a shared need. Keep feature-specific state and domain logic in the feature.
- Keep shared components generic and independent of the enrolment import feature. When changing a shared component, check its existing consumers, including native button or link semantics and disabled, focus, and loading states where applicable.

## Frontend design and consistency

- Use shared theme values and UI variants for colors, typography, button hierarchy, height, padding, alignment, and gaps. Use the spacing scale for margins and section layout. At narrow breakpoints, reduce outer margins, card padding, and gaps between related elements so content has more room. Preserve readable text, comfortable touch targets, and visible focus. Check that actions wrap or stack cleanly and that there is no unintended page-level horizontal scroll.
- Use **Hugeicons** for every UI icon. Render icons with `@hugeicons/react` and the project's `@hugeicons/core-free-icons` set. Emoji, emoticons, Unicode symbols used as icons, custom SVG icons, and other icon libraries are prohibited. Give icon-only controls accessible names and hide decorative icons from assistive technology.
- Keep feature state and API calls with the feature that owns them. Use strict TypeScript and semantic controls. Review applicable loading, empty, error, retry, and success states. Prevent duplicate submissions in the UI and preserve the user's context on recoverable failures.
- Check changed UI flows on desktop and a narrow mobile viewport, in light and dark themes, and with a keyboard. Check labels, focus order, and status messages. Use text alongside color for meaningful states.

## Localization

- Require every page and component to use the shared translator for application-authored copy. Check visible text, button and field labels, placeholders, tooltips, accessible names, status announcements, and error or fallback messages, including copy derived from API results.
- Check that changed messages have matching keys and interpolation variables in `en.json` and `id.json`. Verify the affected flow in both languages. English must be the default and fallback.
- Use **Request changes** when a PR introduces hardcoded UI copy, leaves it in an affected flow, or ships incomplete translations. Resolve the finding before approval or merge.

## Backend design and data integrity

- Keep HTTP and CLI entry points responsible for transport and input handling. Reuse the import rules for CSV parsing, validation, diff, preview, and apply. Follow PSR-12 and use `strict_types` in PHP.
- Preserve documented API and CLI contracts, including status codes, response shape, and reason codes. Document intentional breaking changes and the upgrade path. Review schema changes against existing data and explain how to recover if the change fails.
- Check transaction boundaries, concurrency, retries, and rollback when writes change. Verify that dry-run leaves the database untouched, stale previews require fresh confirmation, and repeated imports preserve the expected state. Review query volume and memory usage when changing the import or report path.

## Security first

- Validate untrusted input on the server, including upload size and CSV structure. Use parameterized queries, safe rendering, and the existing spreadsheet formula protections when exporting CSV. Review request and access controls when endpoints or exposure change. Keep the localhost demo's boundary intact unless the PR explicitly changes its deployment model and verifies the required controls.
- Keep credentials, personal data, and real enrolment CSVs out of the diff, fixtures, screenshots, and logs. Review dependency and lockfile changes for vulnerabilities. Use synthetic data for verification.
- Treat every confirmed vulnerability relevant to the PR or affected flow as a blocker. Verify the fix before approval. Record enough detail for the team to act without exposing credentials or personal data in the PR.

## Verification and scope

- Keep the diff focused. For behavior changes, verify the normal flow and relevant failure paths. Add a regression test when existing coverage would miss the bug. Include an [Unreleased changelog entry](../CHANGELOG.md#unreleased) for every completed task, including documentation and workflow changes.
- Run the relevant checks from [Run checks](../README.md#run-checks). For frontend code, run `npm run build` in `web/`. For shared import behavior, run the PHP preview checks and the applicable PostgreSQL and HTTP checks. Run data-writing checks against a disposable test instance. For changes that can affect import scale, exercise the documented 200,000-row check.
