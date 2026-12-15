export type Action = 'create' | 'update' | 'unchanged' | 'skip' | 'conflict';

export type Row = {
  line?: number;
  action?: Action;
  reason?: string;
  email: string | null;
  course_code: string | null;
  field?: string | null;
  changes?: Record<string, { before: string; after: string }>;
};

export type Report = {
  id: string;
  file: string;
  applied: boolean;
  summary: {
    total: number;
    actions: Record<Action, number>;
    issues: Record<string, number>;
    token: string | null;
    snapshot: { course: string; count: number; blocked: boolean } | null;
  };
  page: number;
  pages: number;
  rows: Row[];
};

export class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function decode(status: number, text: string): Report {
  let body: Report & { error?: string };
  try {
    body = JSON.parse(text);
  } catch {
    throw new RequestError('The import service did not respond. Try again.', status);
  }
  if (status < 200 || status >= 300) {
    throw new RequestError(body.error ?? 'The import request failed.', status);
  }
  return body;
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
    xhr.open('POST', '/api/imports');
    xhr.setRequestHeader('X-Import-Request', '1');
    xhr.upload.onprogress = (event) =>
      onProgress(event.lengthComputable ? Math.min(100, Math.floor(100 * event.loaded / event.total)) : null);
    xhr.upload.onload = onSent;
    xhr.onerror = () => reject(new RequestError('Connection lost during upload. Try again.', 0));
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

export async function loadReport(id: string, page = 1, filter = ''): Promise<Report> {
  const query = new URLSearchParams({ page: String(page) });
  const [key, value] = filter.split(':', 2);
  if (value !== undefined) query.set(key, value);
  const response = await fetch(`/api/imports/${id}?${query}`);
  return decode(response.status, await response.text());
}

export async function applyReport(id: string, token: string): Promise<Report> {
  const response = await fetch(`/api/imports/${id}/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Import-Request': '1' },
    body: JSON.stringify({ token }),
  });
  return decode(response.status, await response.text());
}
