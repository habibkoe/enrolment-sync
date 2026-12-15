# Shared component refactor

| Assignee | Plan date (WITA) | Branch | Status |
| --- | --- | --- | --- |
| Habib | 2026-12-15 | `feature/shared-ui-components` | Merged into develop ([PR #2](https://github.com/habibkoe/enrolment-sync/pull/2)) |

Before this refactor, `main.tsx` mounted React and coordinated the import, `upload-card.tsx` combined file selection with two forms, and `import-report.tsx` owned the report summary, rows, filters, and pagination. Upload and review duplicated button and alert markup. The single stylesheet mixed theme tokens with feature layout rules.

```text
web/src/
  main.tsx
  app/
    App.tsx
    ThemeControl.tsx
    ThemeControl.module.css
  components/
    ui/
      Button.tsx
      Button.module.css
      Notice.tsx
      Notice.module.css
      Panel.module.css
  features/
    enrolment-import/
      ImportWorkspace.tsx
      ImportWorkspace.module.css
      import-api.ts
      upload/
        UploadCard.tsx
        UploadCard.module.css
        CsvDropZone.tsx
        PasteCsvForm.tsx
        SnapshotOptionsForm.tsx
      review/
        ImportReport.tsx
        ImportReport.module.css
        ReportSummary.tsx
        ReportRows.tsx
        ReportPagination.tsx
        report-labels.ts
  styles/
    global.css
```

- **Shared UI.** Extract `Button` and `Notice` first and use them in upload and review. Share button variants between native buttons and the styled download link while preserving link semantics. Allow native accessibility attributes and keep the existing alert behaviour for errors. Shared components accept generic props and content. They have no dependency on the import feature. Keep report badges and upload progress with their current feature until another screen needs the same components.
- **Feature ownership.** `ImportWorkspace` owns the upload, preview, apply, retry, and pagination state and coordinates the API client. Upload components own picker, drop, and form interactions. Review components own enrolment labels, report rendering, and filter controls. Cursor position and focus management stay with the interaction that needs them. Extract a workflow hook only when there is a separate consumer or a concrete testing need.
- **Styling.** Keep theme tokens, base element styles, and global focus treatment in `styles/global.css`. Use CSS Modules next to components for visual rules. Upload and review modules can be shared within their own folders where styles are closely related. Retain the current appearance, responsive layout, and light, dark, and system themes.
- **Implementation order.** Use `feature/shared-ui-components`, created from the latest `main`. After plan review, migrate shared buttons and notices first, move app and feature ownership second, and split the monolithic views and styles last. Record the verification results in this plan. Once the implementation is complete and the acceptance checks pass, open one PR into `develop` with the plan and implementation.
- **Acceptance and verification.** Both upload and review use the shared components. `main.tsx` only mounts React and loads global styles. Run `npm run build` from `web/` and run the existing HTTP integration checks on a disposable Compose instance. Check both upload and review in light and dark themes on desktop and mobile. Exercise keyboard file selection, drag and drop, paste, retry, snapshot course focus, report filters and pagination, apply confirmation, and the reject download. Preserve the existing CLI and HTTP contracts.

## Verification results

- `npm run build` from `web/` passed the TypeScript check and Vite production build. Both upload and review use `Button`, `Notice`, and shared panel styles. `ButtonLink` keeps the reject download a native link. `main.tsx` mounts `App` and loads global styles. Workspace layout styles live with `ImportWorkspace`, which renders the upload or review layout.
- `php tests/preview.php` passed. `php -d memory_limit=128M tests/preview.php --large` verified 200,000 dry-run rows at 2.00 MiB peak PHP memory.
- On an isolated Compose instance, `docker compose -p enrolment-shared-ui exec -T api php tests/postgres-preview.php` passed the CLI contract, read-only dry-run, apply, retry, snapshot, concurrency, and rollback checks. `node tests/http.mjs http://127.0.0.1:15173` passed upload, same-origin requests, filters, pagination, apply, stale preview, snapshot, and rejects. The frontend API client matched the original source after its move.
- Headless Chrome passed desktop (1280 × 850) and mobile (360 × 800) layout checks in Light and Dark, plus the System theme setting. It verified keyboard activation of the file picker, file selection, drag-and-drop, pasted CSV, network failure and retry, snapshot course focus, filters, pagination, explicit apply, and the reject CSV link and response. The test used synthetic data on the same isolated stack.
- Screenshots captured for PR review show the [desktop upload in Light](assets/shared-ui/desktop-upload.png) and [mobile preview in Dark](assets/shared-ui/mobile-preview.png). The preview uses synthetic data.

### PR review follow-up

- `npm run build` and the same isolated Compose HTTP checks passed after the review fixes. Headless Chrome verified that text links underline on hover, the shared controls expose native refs, default buttons use `type="button"`, and only the import-options chevron rotates when expanded. It also verified that a busy drop zone ignores files, normal drops still open the preview, and the review panel radius remains 25 px on desktop and 18 px on mobile.
