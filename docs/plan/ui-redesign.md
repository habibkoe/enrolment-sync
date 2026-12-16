# Upload and review redesign

- Assignee — Habib

The redesign was implemented and verified on 15 December 2026 (WITA) on `feature/reactive-upload-ui`. The goal was to make it easy for operators to submit a CSV, review the proposed changes, and confirm an import.

## Visual direction

- Use a compact upload card, restrained typography, soft surfaces, and an orange accent. Expand to a wider layout when the operator is ready to review the data.
- Use Instrument Sans for the title and interface, with a locally served font and a system fallback. Place a modest title inside the upload card. Use tabular numerals for result counts and row numbers.
- Use Hugeicons React with `@hugeicons/react` and `@hugeicons/core-free-icons`. Use one outline style for the upload icon, theme controls, and row actions. Give interactive controls accessible labels and let icons follow their control's colour in both themes.
- Centre the upload card in the viewport. Aim for a width around 440 px on desktop and keep comfortable margins on mobile. Use warm light surfaces or charcoal dark surfaces, a soft shadow, and rounded controls. Reserve the stronger orange for the upload icon, focus, and primary actions. Keep success, warning, and conflict labels readable in both themes.
- Offer a labelled **Light / Dark / System** control. Start in System mode, follow device changes while that mode is selected, and remember the operator's choice on the device.

## Upload and preview flow

1. Make the whole dashed drop area a single button. Below the upload icon, display **Click to upload your file or drag and drop** and **CSV file · Up to 64 MiB**. Operators can click anywhere inside the area or press Enter or Space when it has focus to open the file picker.
2. Animate a thin orange highlight along the dashed border. Highlight the surface and strengthen the border while a file is dragged over the area. Keep the highlight static when reduced motion is enabled and show a visible keyboard focus outline.
3. Start the upload as soon as the operator selects or drops a supported CSV. Show the file name and upload progress when measurable, then show **Preparing preview** while the server processes the file. Show unsupported file and connection errors inline, with an option to retry or select another file.
4. Place **Paste CSV** and **Import options** below the drop area. By default, selecting a file requests a preview. For a complete snapshot, require a course code. If the operator provides a file first, retain it and focus the course field. Request the preview after the operator confirms the course.
5. When the preview is ready, expand to a workspace up to 1,160 px wide on desktop and use a single-column layout on mobile. Move focus to the preview heading. Keep the file name, summary, filters, and **Apply import** near the top. If the server refreshes a stale preview, present the updated results for review.
6. Require explicit confirmation before applying the import. For a complete snapshot, list the enrolments that will be suspended and include the count in the confirmation button. After the import finishes, show the actual results and offer `rejects.csv` when available.

## Review layout

- Preserve the outcome counts, synchronisation percentage, issue filters, and pagination. Use a list with accessible list and item roles. Each entry displays its row number, email and course when available, outcome, and any relevant issue or change summary. Show the previous and proposed values when the operator expands an update.
- Use alignment, line breaks, and spacing to group related information. Let rows stack on small screens with no horizontal page scroll. Use the same list pattern for snapshot suspensions.

## Format scope

The import accepts CSV, including CSV files exported from Excel and LibreOffice. If an operator selects an Excel workbook or ODS file, direct them to export it as UTF-8 CSV. Supporting `.xlsx` or `.ods` directly would require a workbook parser, a rule for selecting a sheet, and testing with large files.

## Implementation order and acceptance

1. Build and review the static upload and preview layouts in light and dark themes on desktop and mobile.
2. Connect the full drop area, picker, paste, and import options to the existing upload function. Keep API requests, CLI output, and apply rules compatible.
3. Verify click on the icon and on the edge of the dashed area, keyboard activation, drag feedback, and immediate preview for a valid file. Test one-file enforcement, unsupported formats, retry after a failed upload, and preservation of the selected file when the snapshot course is missing.
4. Verify System follows device changes, explicit theme selections survive refresh, and reduced motion leaves a clear static state. Check focus, colour contrast, long file names, and list layout at a narrow mobile width.
5. Run the Docker smoke checks and frontend build. With the starter CSV, verify 32 creates, two skips, and two conflicts on an empty database. Complete apply, test `rejects.csv`, and verify a repeated import leaves those 32 enrolments unchanged. Verify that changing the preview on the server requires a fresh confirmation.
6. Record the results in this plan and add a dated WITA entry under `[Unreleased]` in `CHANGELOG.md`. Review the staged changes and commit the redesign with its changelog entry.

## Verification results

- TypeScript and Vite builds, PHP parser checks, and HTTP integration checks passed in an isolated Docker Compose project.
- Chrome checks covered clicking at the edge of the drop area, keyboard file selection, automatic preview, upload progress, drag feedback, CSV paste, rejection of unsupported formats and multiple files, and retry after a connection failure.
- The review list fit the viewport at 1,440 px, 390 px, and 320 px. System mode followed device theme changes, explicit theme choices persisted after refresh, and reduced motion disabled the border animation. The colour pairs measured had contrast ratios of at least 5.53:1.
- The starter CSV produced 32 creates, two skips, and two conflicts. Checks also covered filtering, applying the import, downloading `rejects.csv`, running the same import again, expanding update details, preview expiry, and confirming a complete snapshot for one course.
- The first Docker build passed. A Docker Hub metadata timeout interrupted a later clean build. The final frontend build and browser checks passed with the latest source mounted in the previously built image, using the same locked dependencies.
