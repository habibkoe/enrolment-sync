import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { ImportError, ImportSession } from './imports.js';

const port = z.coerce.number().int().min(1).max(65535).parse(process.env.WEB_PORT || '5173');
const imports = new ImportSession(`http://127.0.0.1:${port}`);
const importId = z.uuid().describe('The import_id returned by preview_import.');
const previewToken = z.uuid().describe('The preview_token from the most recently reviewed version of this import.');

async function toolResult(run: () => Promise<Record<string, unknown>>) {
  try {
    const result = await run();
    return { content: [{ type: 'text' as const, text: JSON.stringify(result) }], structuredContent: result };
  } catch (error) {
    const result = error instanceof ImportError
      ? { error_code: error.code, message: error.message }
      : { error_code: 'import_error', message: 'The import operation failed. Check the application and try again.' };
    return { content: [{ type: 'text' as const, text: JSON.stringify(result) }], structuredContent: result, isError: true };
  }
}

await serveStdio(() => {
  const server = new McpServer({ name: 'enrolment-sync', version: '0.1.0' });

  server.registerTool('preview_import', {
    description: 'Preview a local enrolment CSV without changing PostgreSQL. Supply a course only for a confirmed complete list.',
    inputSchema: z.object({
      path: z.string().min(1).describe('Path of a readable local .csv file, relative to the server working directory or absolute.'),
      snapshot_course: z.string().trim().min(1).max(255).optional().describe('Course code for a complete single-course snapshot.'),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  }, ({ path, snapshot_course }) => toolResult(() => imports.preview(path, snapshot_course)));

  server.registerTool('get_import_report', {
    description: 'Read one page of a preview or applied report. Use one filter at a time. Review a refreshed preview here after a stale-token error.',
    inputSchema: z.object({
      import_id: importId,
      page: z.number().int().min(1).max(1_000_000).optional(),
      action: z.enum(['create', 'update', 'unchanged', 'skip', 'conflict']).optional(),
      reason: z.string().min(1).max(80).optional(),
      related: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional().describe('Data row number for a group of related conflicts.'),
      view: z.enum(['fixed', 'suspensions']).optional(),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, ({ import_id, ...filters }) => toolResult(() => {
    if ([filters.action, filters.reason, filters.related, filters.view].filter((value) => value !== undefined).length > 1) {
      throw new ImportError('invalid_filter', 'Choose one of action, reason, related, or view for this report page.');
    }
    return imports.get(import_id, filters);
  }));

  server.registerTool('repair_import', {
    description: 'Correct preview rows and return a new preview token. Only apply_import writes to PostgreSQL.',
    inputSchema: z.object({
      import_id: importId,
      preview_token: previewToken,
      mode: z.enum(['fix', 'all', 'edit', 'choose_role', 'undo']),
      line: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional().describe('Required for fix, edit, and choose_role.'),
      field: z.enum(['email', 'first_name', 'last_name', 'course_code', 'role', 'starts_at', 'ends_at', 'status', 'source_updated_at']).optional().describe('Required for edit.'),
      value: z.string().max(16_384).optional().describe('Required for edit.'),
    }),
    annotations: { destructiveHint: false, openWorldHint: false },
  }, ({ import_id, preview_token, ...correction }) => toolResult(() => imports.repair(import_id, preview_token, correction)));

  server.registerTool('apply_import', {
    description: 'Write to PostgreSQL. Call only after the operator explicitly confirms the current preview and any snapshot suspensions. A retry with the same accepted token returns the existing result.',
    inputSchema: z.object({ import_id: importId, preview_token: previewToken }),
    annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
  }, ({ import_id, preview_token }) => toolResult(() => imports.apply(import_id, preview_token)));

  server.registerTool('export_rejects', {
    description: 'Save rejects.csv from an applied import into the configured local output directory and return its absolute path.',
    inputSchema: z.object({ import_id: importId }),
    annotations: { destructiveHint: false, openWorldHint: false },
  }, ({ import_id }) => toolResult(() => imports.exportRejects(import_id)));

  return server;
});
