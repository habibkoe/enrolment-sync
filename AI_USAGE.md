# AI usage

The candidate asked for a compact mobile toolbar and clearer manual repair copy. Codex implemented the responsive header and verified both languages, keyboard order, preference persistence, and automatic and manual repair with the bundled CSV in Chromium.

The candidate scoped the optional MCP work to five operator tools covering preview, report, repair, apply, and rejects export. Codex wired the TypeScript adapter to the existing HTTP API and wrote a stdio integration client. The first stale-preview test exposed that the API distinguishes `stored_data_changed` from `preview_changed`. Codex corrected the adapter to revoke the MCP token on either response, preserved the API error code, and added verification that the old token stays unusable until the refreshed report is read. The first TypeScript build also exposed incompatible DOM and Node stream types. Restricting the adapter's type libraries to the Node runtime let the export stream compile without a cast.

Codex extended operational verification with a clean, isolated PostgreSQL instance, multi-course data, and a 200,000-row input containing the supported repairs and a role conflict. Codex checked official Moodle documentation and recorded the scope of the project's one-role-per-enrolment model.

The candidate approved resolving a role conflict by selecting one source row. Codex added preview-only role choices, undo, and HTTP coverage for group pagination, source freshness, and snapshot apply. The first browser run used an older frontend image. After rebuilding the image, Codex narrowed the skipped-label assertion to its row and verified the workflow on desktop and mobile.

The candidate approved automatic repair of one repeated email domain and specified compact control placement and conditional visibility. Codex reproduced the missing email repair with a failing HTTP test, added the narrow rule, and verified the browser layout using the bundled sample on the rebuilt local stack.

The candidate proposed in-preview correction and approved the repair plan. Codex implemented the server rules, preview overrides, input controls, and HTTP regression coverage. The localization check caught a report separator in JSX, so Codex moved the full count message into both catalogs. An initial large-file check overlapped a test frontend rebuild and lost its HTTP connection. Codex separated those steps before retrying. The first browser script expected three remaining review rows after a single fix and omitted the remaining auto-eligible row. Codex corrected the test count and reran both browser layouts.

At the candidate's direction, Codex audited the web copy, drafted the product decision and PR review rule, and implemented the language selector, catalogs, translation checks, and browser error mapping. The browser checks exercised language switching, network retries, and stale previews with synthetic data.

Codex helped draft the Compose setup, PHP CSV parser, CLI dry-run and transactional apply, React upload workflow, HTTP API, and automated checks. The candidate chose to suspend enrolments absent from a confirmed snapshot. That decision is recorded in `DECISIONS.md`.

The first AI-written CLI rejected a CSV when PHP's `is_readable()` returned false. The PostgreSQL integration check rejected the provided sample on Windows even though the parser had read it successfully. A small reproduction showed that `is_readable()` returned false while opening the same file with `fopen()` succeeded. We removed the redundant readability check and left the parser's actual open operation responsible for reporting read failures.

The first API smoke test also caught a proxy configuration error. Vite's shorthand proxy rewrote the Host header, so PHP returned 403 for a valid same-origin upload. The explicit proxy configuration preserves the browser Host. The HTTP test checks that the upload succeeds from that origin and fails from a different one.

Codex implemented the shared UI refactor. The first TypeScript build caught a call to the old file-drop handler after the component was extracted. The drop zone now calls the supplied selection callback for both the file picker and drag-and-drop.

The candidate chose the adaptive preview layout and confirmed that create, update, and already up-to-date rows belong in Ready data. Codex implemented the grouped preview, added HTTP regression coverage, and verified the UI in Chromium. The desktop check showed unnecessary space between the sections, so Codex adjusted the layout and reran the browser checks.

The candidate selected the Moodle.org visual reference and approved the colour plan. Codex proposed the light and dark palettes, mapped them to the shared CSS and import controls, and verified the outcome in Chrome against an isolated Compose stack. The initial browser harness missed the grouped upload query when simulating a retry and used selectors that did not match the report controls. Codex corrected the harness and reran the checks.
