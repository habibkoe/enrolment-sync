# Web UI localization

| Assignee | Plan date (WITA) | Branch | Status |
| --- | --- | --- | --- |
| Habib | 2026-12-15 | `feature/ui-localization` | Implemented and verified |

Every page and component must use the shared translator for user-facing copy. The product rule is recorded in [Decisions](../../DECISIONS.md) and enforced through the [PR review guide](../PR_REVIEW.md#localization) and [PR checklist](../../.github/pull_request_template.md).

## Product and implementation decisions

- Keep `en.json` and `id.json` together under `web/src/i18n/` with the same semantic keys and interpolation variables. English is the initial language for users without a saved choice, regardless of browser language, and the runtime fallback for missing Indonesian messages. Require a complete pair of catalogs before merge.
- Use one React locale provider and a typed translator with browser internationalization APIs for interpolation, plurals, percentages, and number formatting. Translate complete messages so each language can order words, variables, and counts naturally.
- Provide an English and Bahasa Indonesia selector in the app shell and persist the explicit choice locally. Treat missing or unsupported preferences as English. Update the interface, browser title, and document language on selection. Keep the current upload, filters, and report state when switching.
- Map application enums and API reason codes to translated labels at the rendering boundary. For web errors, return a stable error code and structured arguments where needed. Preserve the existing HTTP statuses and English `error` field for existing callers. Render known codes through the catalogs and use an actionable translated fallback for unknown or network errors. Keep diagnostic details in the technical reporting path.
- Render imported values and file names as data. Preserve exact timestamp values shown in row comparisons, including the source precision and time zone. Preserve API and CLI identifiers, CSV headers, and filenames used by the protocol. Translate display labels for known role and status values.

## Work and affected files

1. Add the catalogs, typed translator, and provider in `web/src/i18n/`. Wire the provider and selector through `web/src/main.tsx` and `web/src/app/`. Source the initial HTML title from the English catalog through `web/index.html` and the Vite HTML entry. Localize theme labels, document metadata, and any shared component defaults.
2. Migrate `web/src/features/enrolment-import/` end to end. Cover file selection, drag-and-drop, pasted CSV, snapshot options, validation, upload progress and retry, preview, filter and pagination controls, row changes, apply, results, and the rejects download label. Migrate the action, reason, status, and field labels in `review/report-labels.ts`. Audit the remainder of `web/src/`, including shared component props and CSS-generated text, for headings, buttons, links, placeholders, tooltips, accessibility names, live announcements, and loading, empty, error, and success states.
3. Add error codes and arguments where web flows need them in `public/index.php`, `src/ImportApi.php`, `src/ImportHttpError.php`, and the CSV validation errors exposed by HTTP. Decode them in `import-api.ts`. Carry translatable error descriptors to rendering so a displayed error changes language with the rest of the screen. Handle failed rejects downloads in the report through the same path.
4. Add an automated catalog check for valid JSON, matching keys and variables, and missing translations. Add a source check for hardcoded text in common JSX and user-facing attributes. Run both checks as part of frontend verification. Reviewers also check dynamic output, CSS content, and fallback paths for text the source check cannot detect.

## Acceptance and verification

- A clean browser session renders English even with Indonesian browser preferences. Selecting Bahasa Indonesia updates all visible and accessible copy, including the document title and language. Reload restores the selection. Switching back to English works on the same report and preserves filters and import state.
- Every app-owned string shown or announced by any page or component comes from the translator. Verify both languages for the normal import journey and for empty results, connection loss and retry, invalid CSV, snapshot blocking, stale preview, and unknown server errors. Inspect keyboard navigation, accessible names and announcements, and text wrapping on desktop and mobile.
- Verify catalog parity and fallback, including unsupported locale, missing Indonesian key, pluralized counts, and interpolation. Confirm that the source check fails on a sample hardcoded button label. Run `npm run build` from `web/`, the existing HTTP checks on a disposable instance, and the PHP preview checks if shared validation changes. Confirm that existing HTTP error consumers can still read the English error field and that response statuses and reason codes are stable.

## Verification results

- `npm run build` passed the catalog, JSX, TypeScript, and Vite checks. A temporary JSX button with a literal label and accessible name failed the localization check as expected. A Vite test with selected Indonesian messages omitted verified English fallback, singular and plural fallback, numeric interpolation, and Indonesian percentages. The source check covers direct JSX copy and common attributes. Review covers resolved data, CSS content, and error paths.
- `php tests/preview.php` passed sample, timestamp, and malformed CSV checks. `docker compose -p enrolment-localization exec -T api php tests/postgres-preview.php` passed CLI shape, preview, apply, concurrency, and rollback checks. `node tests/http.mjs http://127.0.0.1:15179` passed the existing HTTP flows and verified stable error statuses, the existing English error, and the new error codes and arguments.
- Headless Chrome verified English with Indonesian browser preferences, unsupported preferences, language persistence, keyboard focus, accessible names, live error translation, paste and drag-and-drop, snapshot validation, network retry, pagination, filter and report state on language changes, role and field labels, apply, rejects download and localized download failure, and stale-preview refresh. The [English desktop upload](assets/ui-localization/desktop-en.png) and [Indonesian mobile preview](assets/ui-localization/mobile-id.png) show the light and dark themes with synthetic data.

### PR review follow-up

The rejects download link uses the shared disabled appearance while busy. Empty translations fall back to English for both ordinary and plural messages. PHP files that reference `CsvInputError` load it explicitly, and the obsolete file-format style was removed.

`npm run build`, PHP syntax checks, `php tests/preview.php`, and the HTTP integration suite passed. A Vite test verified missing and empty messages with singular and plural fallback. Headless Chrome verified that the built CSS gives the busy link the native disabled button's opacity and cursor and suppresses its hover fill.
