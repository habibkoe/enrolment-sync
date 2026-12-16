# Keep the import toolbar on one line

| Assignee | Plan date (WITA) | Branch | Status |
| --- | --- | --- | --- |
| Habib | 2026-12-16 | `feature/compact-mobile-toolbar` | Implemented and verified locally. |

## Scope

Keep the Enrolment Sync wordmark, language selector, and theme control on one line in the import preview and results. Use the product name consistently in the toolbar. Show language codes EN and ID, with the language to the left of the theme control. Use a native theme select on narrow screens with the active theme as the visible value. Keep the existing theme buttons on desktop. Both controls continue to use the existing language and theme state.

Label automatic repair **Fix** and manual input **Edit manual here** in English. Add the corresponding Indonesian copy and keep the existing repair and edit actions. Update the README operator steps and the Unreleased changelog.

The changes are limited to the app toolbar, import workspace styles and wordmark, UI translations, and documentation.

## Acceptance and verification

1. On the sample preview and result, check that the wordmark is on one line and the language is directly to the left of the active theme select at 320 px and 390 px. Check both locales and look for page-level horizontal overflow. On desktop, verify the three theme buttons remain available.
2. Change language and theme from the native selects, verify the updated selection and UI, and reload to check persistence. Check that the controls are reachable by keyboard.
3. In the sample preview, verify that Fix automatically corrects the eligible row and Edit manual here opens the inline form and can save a value. Check the Indonesian labels as well.
4. Run the frontend production build, localization checks, and the existing HTTP import checks. Review results and evidence against the [product decisions](../../DECISIONS.md), [PR standards](../PR_REVIEW.md), and [documented checks](../../README.md#run-checks).

## Verification results

Verified on December 16, 2026 WITA from `feature/compact-mobile-toolbar`, based on `2bcd0da`, in the isolated `enrolment-mobile-toolbar-qa` Compose project.

- Chromium at 320 and 390 CSS pixels confirmed the wordmark and native selects share the same vertical center. The language select was to the left of the theme, and the page width matched the viewport. Keyboard Tab moved from language to theme. The selected values updated and persisted after reload.
- Chromium desktop showed the EN selector beside all three theme buttons. The Indonesian mobile preview showed **ID**, **Gelap**, **Perbaiki**, and **Edit manual di sini**. [Desktop preview](assets/compact-mobile-toolbar/desktop-en.jpg) · [Mobile preview](assets/compact-mobile-toolbar/mobile-id.jpg)
- On the English mobile preview, **Edit manual here** saved the missing last name and **Fix** corrected the malformed email. Apply created 34 of 36 enrolments, and the results header remained aligned at 320 CSS pixels.
- `npm run build` in `web/` passed localization, TypeScript, and the production build. `node tests/http.mjs http://127.0.0.1:5173` passed the import regression suite.
