# Shared component refactor

| Assignee | Plan date (WITA) | Branch | Status |
| --- | --- | --- | --- |
| Codex | 2026-12-15 | `feature/shared-ui-components` | Proposed |

Today `main.tsx` mounts React and coordinates the import, `upload-card.tsx` combines file selection with two forms, and `import-report.tsx` owns the report summary, rows, filters, and pagination. Upload and review duplicate button and alert markup. The single stylesheet mixes theme tokens with feature layout rules.

```text
web/src/
  main.tsx
  app/
    App.tsx
    App.module.css
    ThemeControl.tsx
    ThemeControl.module.css
  components/
    ui/
      Button.tsx
      Button.module.css
      Notice.tsx
      Notice.module.css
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
- **Implementation order.** Use `feature/shared-ui-components`, created from the latest `main`, and keep the plan and implementation in the same PR into `develop`. After plan review, migrate shared buttons and notices first, move app and feature ownership second, and split the monolithic views and styles last. Record the checks in this plan before marking the PR ready for review.
- **Acceptance and verification.** Both upload and review use the shared components. `main.tsx` only mounts React and loads global styles. Run `npm run build` from `web/` and run the existing HTTP integration checks on a disposable Compose instance. Check both upload and review in light and dark themes on desktop and mobile. Exercise keyboard file selection, drag and drop, paste, retry, snapshot course focus, report filters and pagination, apply confirmation, and the reject download. Preserve the existing CLI and HTTP contracts.
