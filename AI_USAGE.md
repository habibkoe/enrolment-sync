# AI usage

At the candidate's direction, Codex audited the web copy, drafted the product decision and PR review rule, and implemented the language selector, catalogs, translation checks, and browser error mapping. The browser checks exercised language switching, network retries, and stale previews with synthetic data.

Codex helped draft the Compose setup, PHP CSV parser, CLI dry-run and transactional apply, React upload workflow, HTTP API, and automated checks. The candidate chose to suspend enrolments absent from a confirmed snapshot. That decision is recorded in `DECISIONS.md`.

The first AI-written CLI rejected a CSV when PHP's `is_readable()` returned false. The PostgreSQL integration check rejected the provided sample on Windows even though the parser had read it successfully. A small reproduction showed that `is_readable()` returned false while opening the same file with `fopen()` succeeded. We removed the redundant readability check and left the parser's actual open operation responsible for reporting read failures.

The first API smoke test also caught a proxy configuration error. Vite's shorthand proxy rewrote the Host header, so PHP returned 403 for a valid same-origin upload. The explicit proxy configuration preserves the browser Host. The HTTP test checks that the upload succeeds from that origin and fails from a different one.

Codex implemented the shared UI refactor. The first TypeScript build caught a call to the old file-drop handler after the component was extracted. The drop zone now calls the supplied selection callback for both the file picker and drag-and-drop.

The candidate chose the adaptive preview layout and confirmed that create, update, and already up-to-date rows belong in Ready data. Codex implemented the grouped preview, added HTTP regression coverage, and verified the UI in Chromium. The desktop check showed unnecessary space between the sections, so Codex adjusted the layout and reran the browser checks.

The candidate selected the Moodle.org visual reference and approved the colour plan. Codex proposed the light and dark palettes, mapped them to the shared CSS and import controls, and verified the outcome in Chrome against an isolated Compose stack. The initial browser harness missed the grouped upload query when simulating a retry and used selectors that did not match the report controls. Codex corrected the harness and reran the checks.
