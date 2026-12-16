# Moodle-inspired colour theme

- Date (WITA) — 16 December 2026
- Assignee — Habib
- Branch — `feature/moodle-colour-theme`
- Status — Implementation approved by Habib on 16 December 2026 (WITA). Implemented and verified locally. Test-server QA pending.

## Goal and options

Bring the CSV import workspace closer to the visual identity of the Moodle.org Demo page. In the supplied screenshot, light surfaces dominate, deep blue gives headings and outlined buttons their structure, and orange draws attention to selected details. The official brand colours are Moodle Blue `#194866` and Moodle Orange `#F98012`. Adapt those roles to the import workflow and use navy surfaces for a companion dark theme. [Moodle.org Demo](https://moodle.org/demo/) · [Moodle Global Brand Guidelines, p. 20](https://moodle.com/wp-content/uploads/2025/07/Moodle-Global-Brand-Guidelines.pdf#page=20)

| Option | Treatment | Trade-off |
| --- | --- | --- |
| Blue-led with one orange primary action per stage (recommended) | Use blue for headings and routine controls, orange for the upload affordance and the primary apply action at their respective stages. | Keeps the Moodle palette recognizable and gives upload and apply a clear hierarchy. |
| Blue-led with blue primary actions | Use blue for primary and secondary controls and reserve orange for small brand details. | Closer to the outlined buttons on the Demo page, with less distinction between apply and adjacent actions. |
| Orange-led | Carry orange through buttons, links, and selection states. | Makes the brand accent more visible but competes with apply and with amber warnings in dense reports. |

## Palette

| Role | Light | Dark |
| --- | --- | --- |
| Page background | `#F3F5F7` | `#101E2B` |
| Cards and form fields | `#FFFFFF` | `#172B3B` |
| Selected surfaces | `#E9F2F7` | `#223D50` |
| Body text | `#282828` | `#F2F6FA` |
| Secondary text | `#526574` | `#B4C6D3` |
| Headings, links, outlined actions, and focus | `#194866` | `#90C7E7` for interactive elements and `#F2F6FA` for headings |
| Functional control borders | `#6C8293` | `#8299AB` for contrast on both neutral and selected surfaces |
| Primary action fill and label | `#F98012` with `#282828` text | `#F98012` with `#282828` text |

- Upload uses orange for the icon and drag feedback, with blue for progress, Paste CSV, and Import options. The darker orange outline defines the primary button and drag target against light backgrounds.
- Preview uses a single orange Apply import button, with blue for filters, pagination, row details, and changing the file. Use the same primary token for the explicit confirmation action when shown. Use blue for downloading `rejects.csv`.
- The theme switch, active filters, and selected options use the blue tint with their existing selected-state cues. Use green for success, amber for warnings, and red for conflicts or errors, each paired with its text label.
- Replace the current warm background gradient with the proposed canvas colour. This scope covers colour and colour-related states in the existing responsive layout and Light / Dark / System control.

## Implementation

1. Update the shared colour tokens and clean up the background treatment in `web/src/styles/global.css`. Define separate roles for blue interaction, orange primary action, and report statuses.
2. Map primary, secondary, and text actions in `web/src/components/ui/Button.module.css`. Update `web/src/features/enrolment-import/upload/UploadCard.module.css` to use shared colours for the upload icon, border animation, and drop state. Review `web/src/features/enrolment-import/review/ImportReport.module.css` and `web/src/app/ThemeControl.module.css` for selected and hover states. Adjust shared panel and notice styles only where verification reveals a colour issue.
3. Record verification results here and add the dated entry in `CHANGELOG.md` when the implementation is complete.

## Acceptance and verification

- Inspect upload, preview, apply confirmation, and results at 1440 px, 390 px, and 320 px in Light and Dark. Check that the primary action, filters, inputs, and report status labels remain easy to distinguish.
- Exercise keyboard focus, hover, drag-over, selected, busy, disabled, and reduced-motion states. Verify Light and Dark persist on refresh and System follows the device preference.
- Check applied colour pairs for at least 4.5:1 for normal text and 3:1 for required control boundaries and focus indicators against adjacent colours. Proposal checks give 5.70:1 for dark text on orange, 9.72:1 for Moodle Blue on white, and 7.96:1 for light blue on the dark card. White on orange measures 2.58:1. Check each implemented state in the browser.
- Run `npm run build` in `web` with dependencies installed. Use the starter CSV to smoke-test upload, preview, filtering, apply, and `rejects.csv` from the existing web entry point.
- Before review, check the finished work against [product decisions](../../DECISIONS.md), [PR standards](../PR_REVIEW.md), and [documented checks](../../README.md#run-checks).

## Local verification

- Tested feature commits `c3928bc` and `ec6a33e` on top of main at `4df8c44`. Used an isolated Docker Compose instance on port 5187 with the worktree source mounted into the web container. The container lockfile matched the worktree lockfile.
- Chrome passed upload, preview, reason filtering, apply, and rejects.csv download in Light and Dark at 1440 px, 390 px, and 320 px. The sample reported 32 of 36 rows ready to synchronise. Repeated apply kept those rows synchronised. Verified keyboard file selection, focus, hover, drag-over, an unsupported file, recovery from an interrupted upload, and disabled actions during apply. Captured the sample preview after the spacing fix in Light ([desktop](assets/moodle-colour-theme/desktop-light.png), [mobile](assets/moodle-colour-theme/mobile-light.png)) and Dark ([desktop](assets/moodle-colour-theme/desktop-dark.png), [mobile](assets/moodle-colour-theme/mobile-dark.png)).
- Chrome passed explicit Light and Dark persistence after reload, System following the device preference, reduced motion and standard motion, and the Indonesian preview. The orange snapshot confirmation passed in both modes. PostgreSQL stored one active and one suspended enrolment in each synthetic snapshot course.
- The smallest measured text contrast was 5.67:1. The orange action label and upload icon measured 5.70:1. The smallest measured functional border contrast was 3.52:1 on the selected filter. Keyboard focus measured at least 7.96:1.
- npm run build passed localization, TypeScript, and Vite checks. php tests/preview.php, php tests/postgres-preview.php, and node tests/http.mjs http://127.0.0.1:5187 also passed.
- Follow-up spacing fix adds an 8 px gap between each open accordion header and its first row. Chrome verified both groups open and collapse cleanly in Light and Dark at 1440 px and 390 px after restarting Vite. The frontend build passed.
- Checked the result against the product decisions, PR review standards, and README checks linked above. Test-server QA is pending.
