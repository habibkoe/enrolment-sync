import { randomUUID } from 'node:crypto';
import { createWriteStream, openAsBlob } from 'node:fs';
import { mkdir, mkdtemp, rm, rmdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';

const uploadLifetime = 24 * 60 * 60 * 1000;
const reportSchema = z.looseObject({
  id: z.string().regex(/^[a-f0-9]{32}$/),
  applied: z.boolean(),
  summary: z.looseObject({
    token: z.string().regex(/^[a-f0-9]{64}$/),
    snapshot: z.looseObject({ blocked: z.boolean() }).nullable(),
  }),
});
const apiErrorSchema = z.object({ error_code: z.string(), error: z.string() });

type Report = z.infer<typeof reportSchema>;
type Job = {
  apiId: string;
  expiresAt: number;
  busy: boolean;
  preview?: { token: string; apiToken: string; snapshotBlocked: boolean };
};

export class ImportError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
  }
}

export class ImportSession {
  private readonly jobs = new Map<string, Job>();

  constructor(
    private readonly origin: string,
    private readonly exportDirectory = resolve(process.env.ENROLMENT_SYNC_REJECTS_DIR || join(tmpdir(), 'enrolment-sync-rejects')),
  ) {}

  async preview(path: string, snapshotCourse?: string) {
    const file = resolve(path);
    const form = new FormData();
    try {
      if (extname(file).toLowerCase() !== '.csv' || !(await stat(file)).isFile()) {
        throw new Error('Expected a CSV file');
      }
      form.append('file', await openAsBlob(file, { type: 'text/csv' }), basename(file));
    } catch {
      throw new ImportError('upload_unreadable', 'Choose a readable local .csv file.');
    }
    if (snapshotCourse !== undefined) {
      form.append('snapshot_course', snapshotCourse);
    }

    const report = await this.report('/api/imports', { method: 'POST', body: form });
    const now = Date.now();
    for (const [id, job] of this.jobs) {
      if (!job.busy && job.expiresAt <= now) {
        this.jobs.delete(id);
      }
    }
    const id = randomUUID();
    const job = { apiId: report.id, expiresAt: now + uploadLifetime, busy: false };
    this.jobs.set(id, job);
    return this.present(id, job, report);
  }

  async get(id: string, filters: Record<string, string | number | undefined>) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined) {
        query.set(key, String(value));
      }
    }
    return this.withJob(id, async (job) => {
      const report = await this.report(`/api/imports/${job.apiId}?${query}`);
      return this.present(id, job, report);
    });
  }

  async repair(id: string, token: string, correction: Record<string, unknown>) {
    return this.submit(id, token, 'repair', correction);
  }

  async apply(id: string, token: string) {
    return this.submit(id, token, 'apply');
  }

  async exportRejects(id: string) {
    return this.withJob(id, async (job) => {
      const response = await this.request(`/api/imports/${job.apiId}/rejects`);
      if (!response.body || !response.headers.get('content-type')?.startsWith('text/csv')) {
        await response.body?.cancel();
        throw new ImportError('invalid_api_response', 'The import API did not return a CSV report.');
      }
      const csv = Readable.fromWeb(response.body);
      let directory: string | undefined;
      try {
        await mkdir(this.exportDirectory, { mode: 0o700, recursive: true });
        directory = await mkdtemp(join(this.exportDirectory, 'enrolment-'));
        const path = join(directory, 'rejects.csv');
        await pipeline(csv, createWriteStream(path, { flags: 'wx', mode: 0o600 }));
        return { import_id: id, path };
      } catch {
        csv.destroy();
        if (directory) {
          await rm(join(directory, 'rejects.csv'), { force: true }).catch(() => undefined);
          await rmdir(directory).catch(() => undefined);
        }
        throw new ImportError('export_failed', 'Could not save rejects.csv. Check the configured exports directory and available disk space.');
      }
    });
  }

  private async submit(id: string, token: string, action: 'repair' | 'apply', correction = {}) {
    return this.withJob(id, async (job) => {
      if (!job.preview || job.preview.token !== token) {
        throw new ImportError('preview_changed', 'Use get_import_report to review this import and obtain its current token.');
      }
      if (action === 'apply' && job.preview.snapshotBlocked) {
        throw new ImportError('snapshot_blocked', 'Resolve invalid or conflicting rows before applying this course snapshot.');
      }
      try {
        const report = await this.report(`/api/imports/${job.apiId}/${action}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...correction, token: job.preview.apiToken }),
        });
        return this.present(id, job, report);
      } catch (error) {
        if (error instanceof ImportError && (error.code === 'preview_changed' || error.code === 'stored_data_changed')) {
          job.preview = undefined;
          throw new ImportError(error.code, 'The preview changed. Call get_import_report and review it again before applying.');
        }
        throw error;
      }
    });
  }

  private present(id: string, job: Job, report: Report) {
    const { summary: { token, ...summary }, id: _internalId, ...data } = report;
    if (report.applied) {
      return { ...data, import_id: id, summary };
    }
    if (job.preview?.apiToken !== token) {
      job.preview = { apiToken: token, token: randomUUID(), snapshotBlocked: summary.snapshot?.blocked === true };
    }
    return { ...data, import_id: id, summary, preview_token: job.preview.token };
  }

  private async withJob<T>(id: string, run: (job: Job) => Promise<T>): Promise<T> {
    const job = this.jobs.get(id);
    if (!job || job.expiresAt <= Date.now()) {
      this.jobs.delete(id);
      throw new ImportError('upload_expired', 'This import is unavailable in this session. Preview the CSV again.');
    }
    if (job.busy) {
      throw new ImportError('apply_running', 'This import has an operation in progress. Wait for it to finish and try again.');
    }
    job.busy = true;
    try {
      return await run(job);
    } catch (error) {
      if (error instanceof ImportError && error.code === 'upload_expired') {
        this.jobs.delete(id);
      }
      throw error;
    } finally {
      job.busy = false;
    }
  }

  private async report(path: string, options?: RequestInit) {
    const response = await this.request(path, options);
    const report = reportSchema.safeParse(await response.json().catch(() => null));
    if (!report.success) {
      throw new ImportError('invalid_api_response', 'The import API did not return a valid report.');
    }
    return report.data;
  }

  private async request(path: string, options: RequestInit = {}) {
    const headers = new Headers(options.headers);
    if (options.method === 'POST') {
      headers.set('X-Import-Request', '1');
    }
    let response: Response;
    try {
      response = await fetch(new URL(path, this.origin), {
        ...options,
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(180_000),
      });
    } catch {
      throw new ImportError('api_unavailable', 'Could not complete the request. Check that Enrolment Sync is running on the configured port.');
    }
    if (!response.ok) {
      const error = apiErrorSchema.safeParse(await response.json().catch(() => null));
      if (error.success) {
        throw new ImportError(error.data.error_code, error.data.error);
      }
      throw new ImportError('api_unavailable', `The local import API returned HTTP ${response.status}.`);
    }
    return response;
  }
}
