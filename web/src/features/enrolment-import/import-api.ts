import { isMessageKey } from '../../i18n/translator';
import type { MessageKey, MessageParameters } from '../../i18n/translator';

export type Action = 'create' | 'update' | 'unchanged' | 'skip' | 'conflict';
export type RepairOperation =
  | { mode: 'fix' | 'choose_role'; line: number }
  | { mode: 'edit'; line: number; field: string; value: string }
  | { mode: 'all' | 'undo' };
export type RepairEvent = { mode: RepairOperation['mode']; count: number; reason?: string; line?: number };

export type Row = {
  line?: number;
  action?: Action;
  reason?: string;
  email: string | null;
  course_code: string | null;
  field?: string | null;
  role?: 'student' | 'teacher' | 'assistant';
  role_choice?: number;
  conflict?: {
    status: 'active' | 'suspended';
    starts_at: string;
    ends_at: string;
    source_updated_at: string;
    can_choose: boolean | null;
  };
  changes?: Record<string, { before: string; after: string }>;
  edit?: Record<string, string>;
  can_fix?: boolean;
  repair_hint?: 'collision' | 'stale';
  repair?: Record<string, { before: string; after: string; kind: 'auto' | 'manual' }>;
  repaired?: boolean;
};

export type ReportGroup = 'review' | 'ready';
export type ReportPage = { page: number; pages: number; rows: Row[] };

export type Report = ReportPage & {
  id: string;
  file: string;
  applied: boolean;
  summary: {
    total: number;
    actions: Record<Action, number>;
    issues: Record<string, number>;
    token: string | null;
    snapshot: { course: string; count: number; blocked: boolean } | null;
    repair?: { eligible: number; fixed: number; can_undo: boolean };
  };
  groups?: Record<ReportGroup, ReportPage>;
  repair_event?: RepairEvent;
};

type ErrorKey = Extract<MessageKey, `error.${string}`>;
export type ImportError = { key: ErrorKey; args?: MessageParameters };

export class RequestError extends Error {
  constructor(readonly detail: ImportError, readonly status: number) {
    super(detail.key);
  }
}

function decode(status: number, text: string): Report {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new RequestError({ key: 'error.no_response' }, status);
  }
  if (status < 200 || status >= 300) {
    throw new RequestError(decodeError(body), status);
  }
  return body as Report;
}

function decodeError(body: unknown): ImportError {
  if (body && typeof body === 'object' && 'error_code' in body && typeof body.error_code === 'string') {
    const key = `error.${body.error_code}` as const;
    if (isMessageKey(key)) {
      if (key !== 'error.csv_record_large' && key !== 'error.csv_malformed'
        && key !== 'error.csv_incomplete' && key !== 'error.csv_extra_fields') {
        return { key };
      }
      const args = 'error_args' in body ? body.error_args : null;
      if (args && typeof args === 'object' && 'record' in args
        && typeof args.record === 'number' && Number.isSafeInteger(args.record) && args.record > 0) {
        return { key, args: { record: args.record } };
      }
    }
  }
  return { key: 'error.request_failed' };
}

export function uploadCsv(
  file: File,
  course: string,
  onProgress: (percent: number | null) => void,
  onSent: () => void,
): Promise<Report> {
  return new Promise((resolve, reject) => {
    const data = new FormData();
    data.set('file', file);
    if (course !== '') data.set('snapshot_course', course);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/imports?grouped=1');
    xhr.setRequestHeader('X-Import-Request', '1');
    xhr.upload.onprogress = (event) =>
      onProgress(event.lengthComputable ? Math.min(100, Math.floor(100 * event.loaded / event.total)) : null);
    xhr.upload.onload = onSent;
    xhr.onerror = () => reject(new RequestError({ key: 'error.upload_connection' }, 0));
    xhr.onload = () => {
      try {
        resolve(decode(xhr.status, xhr.responseText));
      } catch (error) {
        reject(error);
      }
    };
    xhr.send(data);
  });
}

export async function loadReport(
  id: string,
  page = 1,
  filter = '',
  groupPages?: Record<ReportGroup, number>,
): Promise<Report> {
  const query = new URLSearchParams({ page: String(page), grouped: '1' });
  if (groupPages) {
    query.set('review_page', String(groupPages.review));
    query.set('ready_page', String(groupPages.ready));
  }
  const [key, value] = filter.split(':', 2);
  if (value !== undefined) query.set(key, value);
  const response = await fetch(`/api/imports/${id}?${query}`);
  return decode(response.status, await response.text());
}

export async function applyReport(id: string, token: string): Promise<Report> {
  return updatePreview(id, 'apply', { token });
}

export async function repairReport(id: string, token: string, operation: RepairOperation): Promise<Report> {
  return updatePreview(id, 'repair', { token, ...operation });
}

async function updatePreview(id: string, action: 'apply' | 'repair', body: object): Promise<Report> {
  const response = await fetch(`/api/imports/${id}/${action}?grouped=1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Import-Request': '1' },
    body: JSON.stringify(body),
  });
  return decode(response.status, await response.text());
}

export function rejectsUrl(id: string): string {
  return `/api/imports/${id}/rejects`;
}

export async function downloadRejects(id: string): Promise<Blob> {
  const response = await fetch(rejectsUrl(id));
  if (!response.ok) decode(response.status, await response.text());
  if (!response.headers.get('content-type')?.startsWith('text/csv')) {
    throw new RequestError({ key: 'error.no_response' }, response.status);
  }
  return response.blob();
}
