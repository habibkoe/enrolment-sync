# Expose the enrolment import workflow over MCP

| Assignee | Plan date (WITA) | Branch | Status |
| --- | --- | --- | --- |
| Habib | 2026-12-16 | `feature/mcp-server` | Approved, implemented, and verified locally. |

## Goal

Let an operator use an MCP client to preview, review, repair, and apply an enrolment CSV against the running Enrolment Sync application. The browser, CLI, and MCP adapter share the existing import rules.

## Tools

| Tool | Inputs | Result |
| --- | --- | --- |
| `preview_import` | Local CSV path and an optional `snapshot_course` for a confirmed complete list for one course. | An import ID, preview token, action and reason counts, the first page of rows, and the snapshot suspension summary when applicable. The preview is read-only. |
| `get_import_report` | Import ID, with optional page, action, reason, related row, or view. | The current preview or applied report, including available field changes, pagination, related role conflicts, fixed rows, and snapshot suspension candidates. Retrieve a new preview here after a stale-token response. |
| `repair_import` | Import ID, current preview token, and `fix`, `all`, `edit`, `choose_role`, or `undo`. Supply the row number, field, and value where the selected action requires them. | Recomputed preview and a new token. Fix eligibility, role selection, and undo follow the existing API rules. |
| `apply_import` | Import ID and current preview token. | The applied result. Missing, unrelated, or stale tokens fail before a write. A retry with the accepted token returns the previous result. |
| `export_rejects` | ID of an applied import. | The absolute local path of the downloaded `rejects.csv`. Export uses the existing report and writes a unique file in a configured local output directory. |

Set up Docker Compose using the existing README before connecting an MCP client. The MCP process uses stdio and connects to the application's loopback HTTP API.

## Design

- Use the MCP TypeScript SDK with the existing Node runtime and a separate entry point for the five tools. Keep transport and input validation in the adapter. The existing HTTP API owns CSV validation, preview classification, repair rules, snapshot safeguards, and transactional apply.
- Stream the local CSV as a multipart upload. Apply references the upload ID and token and reuses the API's stored copy of the previewed CSV. Tool responses contain summaries and bounded report pages so a large import has the same review workflow as a small one.
- Scope issued tokens to the import ID and current preview. Keep the accepted token for a successful retry. If the database or report changes, show the refreshed preview and require a later explicit apply call. Keep the API's authority over the final fingerprint and transaction. Verify the token association in the adapter before asking the API for an applied result.
- Put protocol messages on stdout and diagnostics on stderr. Use stable errors for invalid input, an unavailable application, expired reports, stale tokens, and a failed export. Include enough information to recover without returning raw CSV contents in diagnostics.
- Prefer an adapter over a direct PHP entry point because the API already stores the uploaded CSV, manages report pages, and coordinates repairs and apply. The adapter depends on the running local HTTP service and can reuse its proven operational behavior.

## Acceptance and verification

1. Connect over stdio from an MCP client, discover exactly the five tools, and use the documented launch command against a fresh Compose stack.
2. With synthetic CSV data, preview a normal import and verify the database remains unchanged. Review filtered and paginated rows, run all five repair modes, and verify the remaining rejected rows. Apply and export the rejects. Repeat apply and verify the same result and unchanged row counts.
3. Reject a missing token, a token issued for another upload, and a token superseded by a correction. Change a relevant database row between preview and apply and verify the operator must review the refreshed preview before applying.
4. Preview and apply a complete single-course snapshot and verify that only eligible absences in that course are suspended. Verify a mixed-course or invalid snapshot cannot cause suspension.
5. Exercise a synthetic 200,000-row CSV with the existing PHP limit of 128 MB. Confirm the adapter uses bounded responses and supports review beyond the first page. Verify failure messages for an unavailable API, expired report, and export before apply.
6. Record the tested commit, the MCP client and commands, and actual results. Add setup and an operator example to `README.md`. Update `CHANGELOG.md`, record the MCP decisions in `DECISIONS.md`, and document AI contributions in `AI_USAGE.md`. Review the result against the [product decisions](../../DECISIONS.md), [PR standards](../PR_REVIEW.md), and [documented checks](../../README.md#run-checks).

## Verification results

Local verification on December 16, 2026 WITA used `feature/mcp-server` based on `58c92e6` and a fresh `enrolment-mcp-qa` Compose database. The MCP SDK client 2.5.0 launched the built server as a child process over stdio. The API ran PHP 8.4.28 with `memory_limit=128M`.

| Check | Result |
| --- | --- |
| MCP build and tool discovery | A clean install from the lockfile and the TypeScript build passed. The client discovered exactly the five tools in the plan. |
| Stdio operator flow | Regular preview left the database untouched. All five repair modes, filtering and related rows, applied counts, token binding and retry, and local rejects export passed. Replacing the local CSV after preview left the applied result unchanged. |
| Stale data and snapshots | A different import changed the database and invalidated the first preview. Reading the refreshed report issued a new token. A mixed-course snapshot could not apply. A valid snapshot suspended only the absent enrolment in the selected course. |
| `npm --prefix mcp test -- --large` | Preview returned 50 rows out of 200,000. The client retrieved page 4,000, corrected an eligible row, applied 199,999 enrolments, and exported the one invalid row. The expiry and unavailable-service cases also passed. |
| Existing application checks | PHP preview checks, PostgreSQL integration, and the production web build passed. The MCP dependency audit reported zero known advisories. |
