# Repair CSV rows in the import preview

| Assignee | Plan date (WITA) | Proposed branch | Status |
| --- | --- | --- | --- |
| Habib | 2026-12-16 | `feature/import-preview-repair` | Approved, implemented, and verified locally. Test-server QA pending. |

## Goal

Let operators resolve common CSV problems in the preview and import the corrected data in the same session. Keep source line numbers and show what changed before the operator applies the import.

## Operator flow

1. In **Needs review**, show a compact **Fix** beside a row when the server has a deterministic correction. Place compact **Fix all (N)** inside the accordion header before the count and chevron, including when the section is collapsed. The toggle and bulk action are separate keyboard stops. Show the bulk action in the flat Needs review heading when applicable. Count eligible rows across the entire upload, including other pages. Hide both automatic repair actions when they have no eligible rows.
2. Run the same server-side rules for both actions. Show a progress state, then refresh counts, filters, and pagination. Move each repaired row that becomes create, update, or unchanged to **Ready data**. Add a **Fixed by system** badge beside its normal import outcome. Keep changes and reasons in the expandable row detail, for example `Student → student`. Preserve this detail in the applied report for the lifetime of the upload.
3. Make the result visible even when Ready data is collapsed. For example, show **12 fixed · 3 need input** with a **View fixed rows** action. If a row still needs input, show the remaining reason next to the relevant field. Keep the operator in context when a row leaves an active filter or the current page becomes empty.
4. Offer **Edit here** for missing or ambiguous field values, with the current value and allowed choices where available. Validate in the same preview and label successful edits **Edited in preview**. For role conflicts, let the operator open a group containing all rows for that enrolment and see each row's role. Keep file replacement and the existing post-apply rejects download as fallbacks.
5. Offer **Undo last repair** for the latest row or batch operation before apply. Revalidate after undo and refresh the report. The operator still explicitly chooses **Apply import** after reviewing the updated preview.

## Proposed repair rules

| Issue | Automatic action | When the operator needs to act |
| --- | --- | --- |
| `missing_field` for role or status | Lowercase an ASCII case variant that becomes an exact allowed value, such as `Student → student` or `ACTIVE → active`. | For blanks, unknown tokens, and other required fields, show inline input. Supply allowed roles and statuses in a selector. |
| `bad_date` | Replace a single space between an otherwise valid ISO date and local time with `T`. Run the existing strict Auckland parser on the result. | For ambiguous formats, impossible dates, daylight-saving gaps or overlaps, and offset-bearing input, show the affected field and required local format. |
| `invalid_email` | Remove one repeated domain from `name@domain@domain` when the domains match after existing email case normalization and the resulting address passes validation. Run the existing candidate identity and freshness checks. | Show inline editing for other malformed addresses, conflicting candidates, or failed validation. |
| `ends_before_start` | Present the start and end together. | Let the operator correct either value. The source does not establish which value is wrong. |
| `role_conflict_in_file` | Show the related rows with their roles, dates, and statuses. | The operator selects the source row to use. This keeps the selected row's values together and skips the other rows in the same conflict group. |
| `duplicate_in_file` or `stale_source` | Explain which rule caused the skip and keep the current import decision. | Usually no action is required. A legitimate newer version can come from an updated source. Keep these visible as skipped and outside the Fix all count. |
| Invalid header or malformed CSV | Use the upload-level diagnosis and point to the missing column or malformed record when available. | Replace the source file. These errors occur before a row-level preview exists. |

For an eligible row, evaluate all deterministic rules together. Save an automatic repair only when the resulting row passes both field validation and whole-file classification as ready. If accepting candidate repairs would introduce a new role conflict or change which previously ready row wins, leave those candidates for review with an explanation. Other independent candidates can succeed in the same batch. Retain all existing freshness and snapshot rules. A newly eligible snapshot must show its recalculated suspension targets before the operator confirms apply.

## Design choices

- **Format-only repair is the recommended first release.** It gives Fix all predictable results. Guessing emails, defaulting status or role, swapping dates, or promoting the latest duplicate could resolve more rows, with the risk of changing enrolment identity, access, or the source version chosen.
- **Offer inline edits and explicit role conflict resolution.** For a role conflict, selecting one full row preserves the source combinations of role, dates, and status. Choosing based on file order or latest date could assign unintended access.
- **Keep fixes in the upload preview.** Keep the original CSV and store proposed field changes server-side against the original data row number. Run the same import core over the effective values for preview, apply, and remaining rejects. This supports undo and keeps the original row numbers stable. An export of the corrected CSV can follow if operators need to bring corrections back to their source.

## Implementation scope

- `src/EnrolmentRow.php` defines the format corrections. `src/ImportPreview.php` applies overrides before validation and checks candidate identities against the file and database. `src/ImportRunner.php` passes the same effective inputs through preview and apply. The CLI still classifies the CSV it receives using the existing contract.
- `src/ImportApi.php` and `src/ImportReport.php` expose eligibility, preview changes, and repair history. `src/ImportRepairs.php` stores candidate changes and the previous override set in SQLite. The same upload lock serializes repair, undo, and apply. A repair and its new report commit together and the previous preview survives a failed rebuild. Apply checks both the preview revision and the database fingerprint.
- `web/src/features/enrolment-import/ImportWorkspace.tsx`, `import-api.ts`, the review components, and both catalogs under `web/src/i18n/` cover actions, progress, accessible feedback, and refreshed report state.
- Use the existing SQLite staging and paginated report. Compute the bulk count and candidates on the server, stream or batch through the existing import path, and run one preview rebuild per bulk operation.
- Record approved import semantics in `DECISIONS.md`, verification and evidence in this plan, and completed work in `CHANGELOG.md` and `AI_USAGE.md`.

## Acceptance and verification

1. On a mixed CSV, fix one eligible row and verify its original line number, before/after fields, badge, Ready data placement, and counts. Fix all across multiple review pages and confirm the count reflects the full upload. Undo and check restored values and counts.
2. Submit inline edits for a missing value and an invalid value. Verify corrected values reach the applied report and database only after explicit apply. Verify that ambiguous input, repeated requests, processing failures, and stale preview revisions leave a consistent result.
3. Test role conflicts, normalization that reveals a conflict or changes which duplicate wins, stale source including equal timestamps, invalid dates, Auckland daylight-saving gaps and overlaps, and a row with several issues. Compare preview, stored results, and remaining rejects. Verify original CLI dry-run reason codes and row numbering.
4. Validate snapshot suspension blocking before repair and the updated candidate list and confirmation after repair. Simulate a stored-data change before apply and concurrent repair, undo, and apply requests.
5. Run the documented CLI, PostgreSQL, HTTP, web build, and localization checks. Include a synthetic 200,000-row upload with eligible rows across pages. Verify the current PHP memory limit and an operable progress state if recomputing the preview takes time.
6. Check mixed, single-section, filtered, and collapsed views on desktop and mobile in both languages. Test keyboard focus when a row moves, the action beside a collapsed accordion, and announcements for repair results.

## Final review

Local verification used the feature branch based on `cc2c48c` and the isolated `enrolment-import-repair` Compose stack on port 5197. The checks cover the [product decisions](../../DECISIONS.md), [PR standards](../PR_REVIEW.md), and [documented checks](../../README.md#run-checks).

| Check | Result |
| --- | --- |
| `php tests/preview.php` and PHP syntax checks | Passed the sample CSV, strict Auckland timestamp rules, malformed inputs, and syntax checks. |
| `docker compose -p enrolment-import-repair exec -T api php tests/postgres-preview.php` | Passed the exact CLI output, read-only dry-run, stored versions, concurrent writers, rollback, and snapshot checks. |
| `node tests/http.mjs http://127.0.0.1:5197 --large` | Passed 200,000-row preview, Fix all, and apply with the configured 128 MB PHP limit. Also passed cross-page eligibility, related role conflicts, undo, inline edits, remaining rejects, concurrent operations, stale data and revisions, and recalculated snapshot confirmation. |
| `npm run build` in `web/` | Passed localization, TypeScript, and the production build. |
| Chromium against the isolated stack | Passed desktop at 1440 × 900 in English and light mode and mobile at 390 × 844 in Indonesian and dark mode. Desktop checks exercised keyboard activation of Fix all with the accordion collapsed, focus after a row moved, detail values, the corrected-row filter, undo, inline edit, related roles, and apply. Mobile checks exercised the all-review and all-ready layouts, Fix all, undo, and horizontal overflow. |

## Repeated email domain and repair controls

The candidate approved repairing the exact repeated-domain pattern in the web preview and requested restoring the conditional bulk action. Moving the action into the header and reducing repair control sizes keep the row count and accordion toggle easy to identify. Set the inline save action to the height of its associated field.

The repeated-domain HTTP regression failed on the prior build and passed after the change. `node tests/http.mjs http://127.0.0.1:5197` covered matching and mismatched domains, invalid retained domains, more than one added domain, collisions with valid rows and candidates, source freshness, and persistence after explicit apply. PHP preview and PostgreSQL tests passed and preserved the original CLI result.

Rebuilt the local stack on port 5197. The production frontend build and localization checks passed. Chromium verified the bundled CSV at 1440 px and 320 px. The sample started with four review rows and one eligible repair. Both Fix and Fix all moved the corrected email to Ready data. After the repair, the remaining three rows stayed in review and both actions disappeared. The bulk action was inside the header before the count, was reachable by keyboard with the accordion collapsed, and worked independently of the toggle. Save edit matched the input height in both layouts.

## Resolve role conflicts in preview

The candidate approved selecting one source row in the conflict group. Reuse the related-conflict view, show per-row role, status, and dates, and add a **Use this row** action. Store the selected row and skipped alternatives with the upload's preview state. Continue to show original row numbers and mark alternatives as skipped after resolution. Offer the same undo action as field corrections.

Save the selection only if the chosen row passes the usual rules, including source freshness. Only related rows from the current preview revision are affected. A resolved group still counts as present for its snapshot scope, and apply must use the same preview revision. Raw CSV and CLI dry-run semantics continue to follow the original role conflict rule.

The HTTP suite passed explicit selection, independent and reopened conflicts, undo, stale revisions, rejection of a selection outside a conflict group, preview and apply agreement, a 52-row conflict spanning pages, rejects, and snapshot revalidation. The PostgreSQL suite passed the original CLI contract. The frontend build, localization checks, and PHP preview checks passed.

Chromium verified the bundled sample on the rebuilt local stack at port 5197. The English desktop and Indonesian 320 px mobile views showed both roles with status and Auckland dates. The browser check exercised keyboard and touch selection, selected and skipped labels, undo, and the skipped-only heading.

## Operational verification

Use a fresh, separate Compose project for synthetic regression data. Recheck the same person in two courses, a retry of an applied upload, and a fresh import with the corrected enrolments. Exercise repeated-domain correction, bulk repair, a role conflict across distant CSV rows, and remaining rejects in one 200,000-row file under the configured PHP memory limit.

Review which parts carry over to live operation. In this project the source contract and database support one role per email and course. A Moodle integration must account for institutions that use multiple simultaneous roles and map role assignment through the Moodle enrolment interface. This check covers the project's PostgreSQL import path.

The December 16, 2026 check ran the feature based on `d890658` on a fresh PostgreSQL database in the isolated `enrolment-real-case-check` Compose project on port 5198. It used synthetic data and left the existing preview stack on port 5197 intact.

| Check | Result |
| --- | --- |
| `node tests/http.mjs http://127.0.0.1:5198 --large` | Passed the 200,000-row upload with the configured 128 MB PHP memory limit. The run corrected a repeated email domain and a role case variant, resolved a conflict with alternatives on lines 50,001 and 199,998, and applied 199,998 enrolments. Two rows were skipped and the unresolved email was the sole entry in the rejects CSV. Retrying apply returned the same summary, and a fresh preview of the three corrected or selected enrolments reported all three as unchanged. The standard scenarios also verified that resolving a role in one course leaves the same person's other course independent. |
| `docker compose -p enrolment-real-case-check exec -T api php tests/postgres-preview.php` | Passed the exact CLI dry-run shape, repeat imports, source freshness, competing writers, rollback, and snapshot behavior. |
| Moodle boundary | The [Moodle role documentation](https://docs.moodle.org/502/en/Assign_roles#Multiple_assignments) describes simultaneous roles for a user. The [Enrolment API](https://moodledev.io/docs/5.2/apis/subsystems/enrol) distinguishes enrolment from contextual role assignment. The project test verifies the PostgreSQL importer and leaves deployment against an institution's Moodle instance for staging with its role and identity rules. |

Institutional Moodle staging QA is pending.

## Reviewer setup verification

On December 16, 2026 WITA, repeat the documented setup on `feature/import-preview-repair` from a clean export of `c36a99c`. Stop existing demo containers and Docker Desktop before starting the engine again. Use the default web port and a new Compose project with an empty database. Preserve the volumes from earlier checks.

Verify Compose startup, the web page, database readiness, the sample CLI dry-run, and the documented PHP and HTTP checks, including the 200,000-row import. Record actual output and any setup issue a reviewer could encounter. Check the evidence against the [product decisions](../../DECISIONS.md), [PR standards](../PR_REVIEW.md), and [documented checks](../../README.md#run-checks).

The cold check used a `git archive` export, Docker Linux engine 29.10.1, and Compose project `enrolment-review-c36a99c`. No containers or project ports were active and the `docker-desktop` WSL distribution was stopped before startup. The Compose build reused available image layers and created a new PostgreSQL volume. First-time dependency downloads from an empty Docker cache were outside this run.

| Check | Result |
| --- | --- |
| `docker compose -p enrolment-review-c36a99c up -d --build --wait --wait-timeout 120` | Started API, web, and PostgreSQL 16.16. The web page and `GET /api/health` returned HTTP 200 on port 5173. |
| Sample CLI dry-run | Returned 32 creates, two skips, and two conflicts. The enrolments table still had zero rows. |
| PHP preview tests and web build | Both preview checks passed, including 200,000 JSON results with a 2.00 MiB PHP peak. The frontend build passed localization and TypeScript checks. |
| `php tests/postgres-preview.php` in the API container | Passed the CLI contract, stored version checks, repeat apply, snapshot handling, competing writers, and rollback. |
| `node tests/http.mjs http://127.0.0.1:5173 --large` | Passed standard HTTP cases and the 200,000-row preview, bulk repair, role selection, apply retry, re-import, and rejects tests. PHP 8.4.28 reported `memory_limit=128M`. |
| Browser sample | File selection opened the preview with 32 of 36 rows ready. Fix all corrected one email and apply created 33 enrolments. The browser downloaded `rejects.csv` for the remaining rows. Requests briefly queued during the large-file test, so the README advises running the manual demo after it finishes. |

After verification, the QA stack and Docker Desktop were stopped. No Docker container or project port remained active. All Compose volumes were preserved.

The testing PR includes the repair controls for the bundled sample in [desktop English](assets/import-preview-repair/desktop-en.jpg) and [mobile Indonesian](assets/import-preview-repair/mobile-id.jpg).
