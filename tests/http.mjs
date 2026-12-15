import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createWriteStream, openAsBlob } from 'node:fs';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const base = new URL(process.argv.slice(2).find((argument) => argument !== '--large') ?? 'http://127.0.0.1:5173');
const headers = { Origin: base.origin, 'X-Import-Request': '1' };
const seed = randomBytes(5).toString('hex');
const course = `WEB_${seed}`;
const csvHeader = 'email,first_name,last_name,course_code,role,starts_at,ends_at,status,source_updated_at,notes';

function row(email, code = course, version = '2026-02-01T08:00:00', notes = '', role = 'student', lastName = 'Person') {
  return [email, 'Test', lastName, code, role, '2026-03-01T09:00:00', '2026-04-20T12:00:00', 'active', version, notes]
    .map((field) => `"${field.replaceAll('"', '""')}"`)
    .join(',');
}

async function request(path, options, expected = 200) {
  const response = await fetch(new URL(path, base), options);
  const body = await response.text();
  assert.equal(response.status, expected, body.slice(0, 300));
  return { response, body };
}

async function upload(rows, snapshotCourse = '', opts = {}) {
  const form = new FormData();
  form.append('file', new Blob([[opts.csvHeader ?? csvHeader, ...rows, ''].join('\n')], { type: 'text/csv' }), 'web-test.csv');
  if (snapshotCourse) form.set('snapshot_course', snapshotCourse);
  const path = opts.grouped ? '/api/imports?grouped=1' : '/api/imports';
  return JSON.parse((await request(path, { method: 'POST', body: form, headers: opts.headers ?? headers }, opts.status ?? 201)).body);
}

async function apply(report, status = 200) {
  const body = JSON.stringify({ token: report.summary.token });
  const options = { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body };
  return JSON.parse((await request(`/api/imports/${report.id}/apply`, options, status)).body);
}

async function readReport(report, query = '') {
  return JSON.parse((await request(`/api/imports/${report.id}${query}`)).body);
}

await request('/api/health');
const forbidden = await upload([], '', { headers: { ...headers, Origin: 'http://example.invalid' }, status: 403 });
assert.equal(forbidden.error, 'This action must come from the Enrolment Sync page.');
assert.equal(forbidden.error_code, 'invalid_origin');
const malformed = await upload(['"unfinished'], '', { status: 422 });
assert.equal(malformed.error, 'Incomplete CSV at record 2.');
assert.equal(malformed.error_code, 'csv_incomplete');
assert.deepEqual(malformed.error_args, { record: 2 });
const regular = await upload([
  ...Array.from({ length: 51 }, (_, index) => row(`${seed}-${index}@example.com`)),
  row('broken email', course, '2026-02-01T08:00:00', '=1+1'),
], '', { csvHeader: csvHeader.replace(/notes$/, '=1+2') });
assert.equal(regular.applied, false);
assert.deepEqual(regular.summary.actions, { create: 51, update: 0, unchanged: 0, skip: 1, conflict: 0 });
assert.equal(regular.pages, 2);
assert.equal(regular.groups, undefined);
const page2 = await readReport(regular, '?page=2');
assert.equal(page2.rows[0].line, 51);
const invalid = await readReport(regular, '?reason=invalid_email');
assert.equal(invalid.rows[0].field, 'email');
const unavailableRejects = JSON.parse((await request(`/api/imports/${regular.id}/rejects`, {}, 409)).body);
assert.equal(unavailableRejects.error_code, 'rejects_before_apply');
const result = await apply(regular);
assert.equal(result.applied, true);
assert.equal((await apply(regular)).summary.actions.create, 51);
const rejects = await request(`/api/imports/${regular.id}/rejects`);
assert.match(rejects.response.headers.get('content-type'), /^text\/csv/);
assert.match(rejects.body, /broken email/);
assert.match(rejects.body, /'=1\+2/);
assert.match(rejects.body, /'=1\+1/);
assert.match(rejects.body, /52,invalid_email/);

const existing = `${seed}-0@example.com`;
const conflict = `conflict-${seed}@example.com`;
const mixed = await upload([
  row(existing),
  row(`${seed}-1@example.com`, course, '2026-02-02T08:00:00'),
  ...Array.from({ length: 50 }, (_, index) => row(`group-${seed}-${index}@example.com`)),
  row(conflict),
  row(conflict, course, undefined, '', 'teacher'),
  row('broken email'),
  row('missing-last@example.com', course, undefined, '', 'student', ''),
  ...Array.from({ length: 47 }, () => row('broken email')),
], '', { grouped: true });
assert.deepEqual(mixed.summary.actions, { create: 50, update: 1, unchanged: 1, skip: 49, conflict: 2 });
assert.equal(mixed.summary.total, 103);
assert.deepEqual(mixed.groups.ready.rows.slice(0, 3).map(({ action }) => action), ['unchanged', 'update', 'create']);
assert.deepEqual(mixed.groups.review.rows.slice(0, 4).map(({ line, reason }) => [line, reason]), [
  [53, 'role_conflict_in_file'], [54, 'role_conflict_in_file'], [55, 'invalid_email'], [56, 'missing_field'],
]);
assert.equal(mixed.groups.review.rows.length, 50);
assert.equal(mixed.groups.review.pages, 2);
assert.equal(mixed.groups.ready.pages, 2);
const readyNext = await readReport(mixed, '?grouped=1&ready_page=2');
assert.deepEqual(readyNext.groups.ready.rows.map(({ line }) => line), [51, 52]);
assert.deepEqual(readyNext.groups.review, mixed.groups.review);
const bothNext = await readReport(mixed, '?grouped=1&ready_page=2&review_page=2');
assert.deepEqual(bothNext.groups.review.rows.map(({ line }) => line), [103]);
assert.deepEqual(bothNext.groups.ready, readyNext.groups.ready);

for (const [filter, count] of [
  ['action=conflict', 2], ['reason=role_conflict_in_file', 2], ['reason=invalid_email', 48],
  ['reason=missing_field', 1], ['action=update', 1], ['action=unchanged', 1],
]) {
  const filtered = await readReport(mixed, `?grouped=1&${filter}`);
  assert.equal(filtered.groups, undefined);
  assert.equal(filtered.rows.length, count, filter);
}
for (const rows of [[], [row(existing)], [row('broken email')]]) {
  const single = await upload(rows, '', { grouped: true });
  assert.equal(single.groups, undefined);
  assert.equal(single.rows.length, rows.length);
}

const race = `race-${seed}@example.com`;
const old = await upload([row(race)]);
const newer = await upload([row(race, course, '2026-02-02T08:00:00')]);
await apply(newer);
assert.equal((await apply(old, 409)).error_code, 'stored_data_changed');
const refreshed = await readReport(old);
assert.equal(refreshed.rows[0].reason, 'stale_source');
assert.equal((await apply(refreshed)).summary.actions.skip, 1);

const scope = `SNAP_${seed}`;
const present = row(`present-${seed}@example.com`, scope);
const absentEmail = `absent-${seed}@example.com`;
await apply(await upload([present, row(absentEmail, scope)]));
const snapshot = await upload([present], scope);
assert.deepEqual(snapshot.summary.snapshot, { count: 1, blocked: false, course: scope });
assert.equal((await readReport(snapshot, '?view=suspensions')).rows[0].email, absentEmail);
assert.equal((await apply(snapshot)).applied, true);
assert.equal((await upload([present], scope)).summary.snapshot.count, 0);

console.log('HTTP upload, localized error codes, filters, pagination, apply, stale preview, snapshot, and rejects verified.');

if (process.argv.includes('--large')) {
  const directory = await mkdtemp(join(tmpdir(), 'enrolment-http-'));
  const path = join(directory, 'volume.csv');
  try {
    const file = createWriteStream(path);
    file.write(csvHeader + '\n');
    for (let line = 1; line < 200000; line++) {
      if (!file.write(row(`volume-${seed}-${line}@example.com`) + '\n')) {
        await once(file, 'drain');
      }
    }
    file.end(row('broken email') + '\n');
    await once(file, 'finish');

    const form = new FormData();
    form.append('file', await openAsBlob(path), 'volume.csv');
    const preview = JSON.parse((await request('/api/imports?grouped=1', { method: 'POST', body: form, headers }, 201)).body);
    assert.equal(preview.summary.total, 200000);
    assert.equal(preview.summary.actions.create, 199999);
    assert.equal(preview.groups.review.rows[0].line, 200000);
    assert.equal(preview.groups.ready.rows.length, 50);
    const lastPage = await readReport(preview, '?grouped=1&ready_page=4000');
    assert.equal(lastPage.groups.ready.rows.at(-1).line, 199999);
    assert.deepEqual(lastPage.groups.review, preview.groups.review);
    assert.equal(preview.rows.length, 50);
    assert.equal(preview.pages, 4000);
    const applied = await apply(preview);
    assert.equal(applied.applied, true);
    assert.equal(applied.summary.actions.create, 199999);
    assert.equal(applied.summary.actions.skip, 1);
    console.log('HTTP preview and apply verified for 200,000 rows.');
  } finally {
    await unlink(path);
    await rmdir(directory);
  }
}
