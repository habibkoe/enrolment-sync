# Adaptive import preview

| Assignee | Plan date (WITA) | Branch | Status |
| --- | --- | --- | --- |
| Habib (review), Codex (implementation after approval) | 2026-12-16 | `feature/adaptive-import-preview` | Implemented and verified locally. Test-server QA pending. |

## Goal

Help operators see which CSV rows are ready and find each type of issue as soon as the import preview opens. Show accordion controls only when the preview contains both groups.

## Expected behaviour

| Preview contents | Presentation |
| --- | --- |
| Rows to review and rows that passed validation | Show **Needs review** first and open it by default. Show **Ready data** underneath and close it by default. Include a full-file row count and a chevron in each clickable header. |
| All rows pass validation | Show **Ready data** with the count and display the rows immediately. Omit the accordion control. |
| All rows need review | Show **Needs review** with the count and display the rows immediately. Omit the accordion control. |
| No CSV data rows | Use the existing empty-file message and omit the group headings. |

- Use **Ready data** for `create` (**To create**), `update` (**To update**), and `unchanged` (**Already up to date**). Use **Needs review** for all other CSV row outcomes. A row belongs to only one section.
- Keep statuses and issue reasons distinct. **To skip** and **Conflicts** filter by status. **Conflicting roles**, **Invalid email**, **Missing or invalid value**, and other issue reasons filter by their specific reason. A row can match a status filter and a reason filter while counting only once in **Needs review**.
- Group the filter options under **Ready data** and **Needs review**. Keep **All rows** available to restore the default view, and show the selected rows as a single flat list when a filter is active. Keep the existing issue reason shortcuts and row-level reason and repair details.
- Remove the generic **Row details** heading from the import preview. Keep the source row numbers, row cards, status badges, and update details. Keep the dedicated suspension view and the applied results layout.
- Preserve CSV line order within each group. Base each count and the decision to show accordions on the full report. Give each accordion its own pagination so an issue on a later CSV line is visible immediately and paging one group keeps the other group's page.
- Add English and Indonesian labels and row counts. Use keyboard-operable accordion headers and preserve the existing responsive row layout.

## Implementation scope

- `src/ImportApi.php` and `src/ImportReport.php` will expose opt-in grouped preview pages and reuse the 50-row limit. This keeps the existing report responses available to callers and keeps the preview bounded for large CSVs. Grouping only the current page in React would miss issues on later pages.
- `web/src/features/enrolment-import/import-api.ts` and `ImportWorkspace.tsx` will request the grouped preview and pass the pagination state through the existing loading flow.
- The review components and styles under `web/src/features/enrolment-import/review/` will render the dynamic sections and reuse the existing list and pagination. Update both translation catalogs in `web/src/i18n/`.
- Extend `tests/http.mjs` for full-report grouping and pagination. Record implementation and verification in this plan, `CHANGELOG.md`, and `AI_USAGE.md`.
- Import decisions, apply behaviour, and snapshot rules stay outside this change.

## Verification after approval

1. Run the frontend build and localization checks. Check the diff for whitespace errors.
2. Run the HTTP integration checks on a disposable stack. Use a mixed CSV with create, update, unchanged, conflicting roles, invalid email, and missing or invalid values. Include an issue beyond the first 50 lines and verify it appears in the first review page. Verify that each status and each reason filters independently and that rows matching both contribute only once to the review count. Verify independent pagination and the snapshot and apply paths.
3. Check the mixed, all-ready, all-review, and empty layouts on desktop and mobile. Verify that keyboard navigation can toggle each accordion, the counts remain accurate, and the single-group lists are visible immediately. Check both UI languages.

## Final project checks before opening the PR

Review the completed diff against the [project decisions](../../DECISIONS.md), the [PR standards](../PR_REVIEW.md), and the [documented checks](../../README.md#run-checks). Record the result, command or evidence, and any remaining gap for each applicable area in this plan.

| Area | Check and evidence |
| --- | --- |
| Product decisions | Verify that grouping uses the existing import decisions and preserves row numbers, action and reason codes, filter results, snapshot behaviour, and stale-preview confirmation. Compare the default API responses and the grouped preview using synthetic input. |
| UI and accessibility | Verify reuse of shared controls, theme tokens, and Hugeicons. Check keyboard toggles, focus, loading, failed-page retry, empty states, and horizontal overflow. Capture desktop and mobile screenshots and check the affected flow in both themes. |
| Localization | Run the catalog parity and hardcoded-copy checks through the frontend build. Check English and Indonesian labels, counts, accessible names, and status messages in the affected flow. |
| API, safety, and scale | Verify pagination and compatibility for existing report calls, bounded rows per response, parameterized queries, and same-origin behaviour. Use synthetic data and run the documented 200,000-row check on a disposable stack because grouped report queries change the large-file path. |
| PR readiness | Resolve blocking findings from the final diff review, record check results and evidence, then update the plan status and Unreleased changelog before opening the testing PR into `develop`. After QA passes on the test server and the change is ready, open a separate release PR from `feature/adaptive-import-preview` into `main` and link the testing PR and QA evidence. If a standard check cannot run, record equivalent evidence where available and flag any critical path that remains unverified. |

## Verification results

The candidate approved implementation after the brainstorming and planning review.

| Check | Result |
| --- | --- |
| `npm run build` in `web/` | Passed the production build, TypeScript, catalog parity, and hardcoded UI copy checks. |
| `php tests/preview.php` and PHP syntax checks | Passed CSV and sample checks. Both edited API and report classes passed lint. |
| `php tests/postgres-preview.php` on the isolated Compose stack | Passed the original CLI contract, read-only dry-run, stored versions, snapshot confirmation, repeat imports, concurrent writers, and rollback. |
| `node tests/http.mjs http://127.0.0.1:5191 --large` | Passed the existing HTTP flows and grouped reports. With 200,000 rows, the final CSV row appeared on the first review page. Ready pagination reached its last page, and apply created 199,999 enrolments and skipped one row. |
| Chromium browser checks on the isolated stack | Passed mixed, all-ready, all-review, and empty previews. Verified keyboard toggles and focus, independent pagination, filter failure and retry, localization, and horizontal overflow. Checked both themes and captured synthetic screenshots on [desktop](assets/adaptive-import-preview/desktop-en-dark.png) and [mobile](assets/adaptive-import-preview/mobile-id-light.png). |
| Final diff review | Verified that grouped requests are opt-in, row selection uses the existing actions, and API pagination inputs are validated. The existing action and reason filters, results, snapshot view, same-origin checks, and apply contract use their original paths. |

Test-server QA is pending. The release PR requires passing evidence from the testing PR.

## Preview toolbar follow-up

Staging feedback asks for the filter to sit at the right of **Apply import** on the same toolbar. Record the layout correction on `feature/adaptive-import-preview`. Keep the result and suspension headings, and let both controls fit on narrow screens. The row grouping, filter values, and apply behaviour are unchanged.

Verify the desktop and mobile toolbar, then upload mixed data, change the reason filter, return to all rows, and apply synthetic data on the local feature-branch stack. Also verify the empty preview and the suspension view so their navigation remains usable. Run the frontend build and the HTTP integration checks before any testing PR.

Local verification passed on the feature-branch worktree based on `367522e`. Chromium verified same-row alignment at 1,440 px and 390 px, including the longer snapshot action. It also verified all four preview layouts, group pagination, filter retry, ordinary apply, and snapshot suspension with synthetic enrolments. The frontend build and `node tests/http.mjs http://127.0.0.1:5191` passed. The desktop and mobile screenshots above show the revised toolbar. The toolbar follow-up is pending staging QA.

## Preview scrolling follow-up

On the local feature-branch stack, opening Ready data with the sample CSV increased the document scroll height from 900 px to 2,488 px while the panel stayed within the 900 px viewport. The same behaviour was reproduced on staging. Use a single scrollable list area for desktop. On narrow or short viewports, scroll the report panel so the header and results remain accessible. Keep the panel compact when the open sections fit, and verify that the document cannot scroll below it.

Test the sample CSV before and after expanding Ready data. Verify the outer document scroll height, access to the final row, keyboard scrolling, filtering, pagination, and ordinary and snapshot apply on the local feature-branch stack.

Local Chromium verification passed at 1,440 × 900, 1,920 × 1,080, 1,280 × 660, 390 × 844, and 320 × 568. Opening Ready data left the document at viewport height, with one internal scrolling area and access to the last row. The desktop panel ended immediately after the collapsed group, and keyboard scrolling reached the end of the expanded list. The [desktop evidence](assets/adaptive-import-preview/desktop-en-dark.png) shows the sample with both groups open. Browser checks for all layouts, filtering, retries, pagination, ordinary apply, and snapshot suspension passed. The frontend build, HTTP integration suite, and diff checks also passed. The scrolling follow-up has been verified locally and is pending staging QA.
