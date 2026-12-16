# Changelog — Enrolment Sync

Notable changes to Enrolment Sync are documented here. Timestamps use WITA (UTC+08:00). The newest entries appear first.

## [Unreleased]

### 2026-12-16 12:59 WITA — Compact toolbar and repair labels

#### Changed

- Kept the Enrolment Sync wordmark, EN/ID language selector, and theme control on one line. Narrow screens show the active theme in a native dropdown.
- Clarified the inline repair action with the label **Edit manual here** in English and **Edit manual di sini** in Indonesian.

### 2026-12-16 12:23 WITA — Optional MCP import server

#### Added

- Exposed preview, paginated review, repairs, confirmed apply, and local rejects export as five stdio MCP tools on the existing import API.
- Documented MCP client setup and added stdio integration checks for tokens, snapshots, retries, and large files.

### 2026-12-16 11:29 WITA — Reviewer startup prerequisites

#### Changed

- Documented Docker engine readiness, first-build image access, the default web port, and request queuing during the large HTTP check.

### 2026-12-16 10:01 WITA — Operational import checks

#### Changed

- Extended HTTP regression coverage for one person in multiple courses, retry and re-import, and a large file with automatic repairs and a role conflict.
- Documented preview corrections and the PostgreSQL importer's operational scope for a future Moodle integration.

### 2026-12-16 09:53 WITA — Role conflict resolution in preview

#### Added

- Added a role conflict view with source values and an action to use one row for the entire enrolment. The preview identifies the selected row and the skipped alternatives, and the operator can undo the choice before apply.

### 2026-12-16 09:40 WITA — Repeated email domains and repair controls

#### Added

- Added automatic repair for one exact duplicate email domain when the corrected row passes validation and the existing identity and freshness checks.

#### Changed

- Placed compact Fix all inside the review accordion header before the count and chevron. Fix and Fix all appear only when eligible.
- Reduced the size of the row-level Fix action and aligned Save edit with its input.

### 2026-12-16 09:05 WITA — CSV corrections in the import preview

#### Added

- Added Fix and Fix all for eligible CSV formatting issues, inline field edits, and an action to undo the last correction.
- Moved corrected rows that pass validation to Ready data with correction details. Grouped related role conflicts and retained corrections in the applied report and remaining rejected rows.

### 2026-12-16 08:35 WITA — Import preview accordion spacing

#### Fixed

- Added space between expanded accordion headings and the first preview row in both colour themes.

### 2026-12-16 08:25 WITA — Moodle-inspired colour themes

#### Changed

- Updated the import workspace with cool light surfaces, navy dark surfaces, blue controls, and the Moodle orange primary action. Refined focus, selection, and report status colours in both themes.

### 2026-12-16 07:26 WITA — Import preview toolbar

#### Changed

- Aligned the preview filter to the right of the apply action in a single toolbar.
- Kept scrolling within the preview content, prevented extra page scroll when Ready data opens, and sized the panel to its content when the groups fit.

### 2026-12-16 07:18 WITA — Local testing before a testing PR

#### Changed

- Require end-to-end local verification of the changed feature on the task branch before opening a PR into `develop`. Record the tested commit, steps, and results in the plan.

### 2026-12-16 06:27 WITA — Adaptive import preview

#### Changed

- Prioritised skipped and conflicting rows in preview. Mixed reports show independently paginated Needs review and Ready data groups, and single-group reports show their rows directly. Status and reason filters remain available.

### 2026-12-16 06:18 WITA — Testing and release pull requests

#### Changed

- Reserve `develop` for test-server QA and require a separate release PR directly from the task branch into `main` after QA passes.

### 2026-12-16 06:11 WITA — Final project checks for task plans

#### Changed

- Require every task plan to end with checks against applicable product decisions, PR standards, and documented verification steps. Record the evidence before opening a PR. Require explicit approval of the current plan and authorization before implementation starts.

### 2026-12-15 22:31 WITA — Web UI localization

#### Added

- Added a persistent English and Indonesian language selector and translated the full web import flow, including status announcements, row reports, and errors. English is the default and fallback.
- Added build checks for catalog parity and hardcoded JSX copy. PR review blocks hardcoded UI copy and incomplete translations.

#### Changed

- Added stable codes and arguments to HTTP error responses for translation in the web app. Existing English error messages and HTTP statuses remain available to clients.

#### Fixed

- Matched the busy rejects link to other disabled controls and extended English fallback to empty translations.

### 2026-12-15 22:07 WITA — Pull request review workflow

#### Added

- Added the PR review guide and GitHub checklist covering shared UI, backend and frontend design, security, and verification.

#### Changed

- Require every completed task to update the Unreleased changelog. Update the plan in the same PR when review feedback changes scope, decisions, acceptance criteria, or verification.

### 2026-12-15 21:32 WITA — Shared upload and review UI

#### Changed

- Reused shared buttons, notices, and panel styles across upload and review. Moved import state into the workspace and split file input, import options, and report sections into focused components while retaining the existing import flow.
- Refined the shared controls after review. Text links underline on hover, shared buttons and notices accept React refs, and the upload zone ignores drops while busy.

### 2026-12-15 20:08 WITA — Reactive upload and preview redesign

#### Added

- Added persistent Light, Dark, and System theme controls, with Instrument Sans and Hugeicons across the interface.

#### Changed

- Centred a compact upload card with a clickable dashed area, orange drag feedback, and a moving border that respects reduced motion.
- Opened the preview automatically after selecting, dropping, or pasting CSV. Kept snapshot options and explicit apply confirmation available.
- Expanded the preview into a wider workspace with a responsive list, filters, pagination, and expandable field changes.

### 2026-12-15 15:41 WITA — Initial challenge implementation

The first four commits record the implementation that existed when Git was initialized.

#### Added

- Added a shared CSV import core for PHP CLI, the HTTP API, and the React application.
- Added dry-run previews, row validation, downloadable rejects, and transactional apply. Operators can confirm a complete course snapshot to suspend enrolments absent from that snapshot.
- Added a web workflow with file selection, drag-and-drop, pasted CSV, upload progress, result counts, and filters.
- Added Docker Compose configuration, setup documentation, and automated checks for retries, concurrent imports, rollback, and 200,000-row files under PHP's 128 MB memory limit.

#### Fixed

- Preserved the browser's Host when proxying API requests so valid same-origin uploads succeed.
- Increased PHP's HTTP execution limit to 120 seconds after a 200,000-row apply exceeded the default 30 seconds in local testing.

#### Security

- Bound the web service to localhost and kept PostgreSQL on the Compose network. The HTTP API limits uploads to 64 MiB and prefixes formula-like values in reject CSVs for spreadsheet review.
