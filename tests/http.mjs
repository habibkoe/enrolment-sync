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

async function repair(report, operation, status = 200) {
  const body = JSON.stringify({ token: report.summary.token, ...operation });
  const options = { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body };
  return JSON.parse((await request(`/api/imports/${report.id}/repair?grouped=1`, options, status)).body);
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

const repairEmail = (name) => `repair-${name}-${seed}@example.com`;
const repairRow = (name, role = 'Student') => row(repairEmail(name), course, '2026-02-01T08:00:00', '', role);
const repairPreview = await upload([
  repairRow('collision', 'Teacher'),
  repairRow('collision', 'student'),
  repairRow('conflict', 'student'),
  repairRow('conflict', 'teacher'),
  repairRow('case'),
  ...Array.from({ length: 50 }, (_, index) => row(`broken repair ${index}`)),
  repairRow('both').replace('"active"', '"ACTIVE"').replace('2026-03-01T09:00:00', '2026-03-01 09:00:00'),
  repairRow('bad-date').replace('2026-03-01T09:00:00', '2026-04-05 02:30:00'),
  repairRow('bad-date-gap')
    .replace('2026-03-01T09:00:00', '2026-09-27 02:30:00')
    .replace('2026-04-20T12:00:00', '2026-10-01T12:00:00'),
], '', { grouped: true });
assert.equal(repairPreview.summary.repair.eligible, 2);
assert.equal(repairPreview.groups.review.rows[0].repair_hint, 'collision');
assert.deepEqual((await readReport(repairPreview, '?related=3')).rows.map(({ line }) => line), [3, 4]);
assert.equal((await repair(repairPreview, { mode: 'fix', line: 1 }, 409)).error_code, 'repair_unavailable');
const oneFixed = await repair(repairPreview, { mode: 'fix', line: 5 });
assert.equal(oneFixed.repair_event.count, 1);
assert.equal(oneFixed.summary.repair.eligible, 1);
assert.equal(oneFixed.groups.ready.rows[1].repair.role.before, 'Student');
assert.equal(oneFixed.groups.ready.rows[1].repair.role.after, 'student');
assert.notEqual(oneFixed.summary.token, repairPreview.summary.token);
assert.equal((await apply(repairPreview, 409)).error_code, 'preview_changed');
const allFixed = await repair(oneFixed, { mode: 'all' });
assert.equal(allFixed.repair_event.count, 1);
assert.equal(allFixed.summary.repair.eligible, 0);
const fixedRows = (await readReport(allFixed, '?view=fixed')).rows;
assert.deepEqual(fixedRows.map(({ line }) => line), [5, 56]);
assert.deepEqual(Object.keys(fixedRows[1].repair).sort(), ['role', 'starts_at', 'status']);
const undone = await repair(allFixed, { mode: 'undo' });
assert.equal(undone.summary.repair.eligible, 1);
assert.equal((await repair(allFixed, { mode: 'undo' }, 409)).error_code, 'preview_changed');
const fixedAgain = await repair(undone, { mode: 'all' });
const edited = await repair(fixedAgain, { mode: 'edit', line: 6, field: 'email', value: repairEmail('inline') });
assert.equal(edited.summary.repair.fixed, 3);
assert.equal((await readReport(edited, '?view=fixed')).rows[1].repair.email.kind, 'manual');
assert.equal((await upload([repairRow('case', 'student')])).rows[0].action, 'create');
const repairedResult = await apply(edited);
assert.equal(repairedResult.applied, true);
assert.equal(repairedResult.rows.find(({ line }) => line === 5).repair.role.kind, 'auto');
assert.equal((await upload([repairRow('case', 'student')])).rows[0].action, 'unchanged');
assert.equal((await repair(edited, { mode: 'undo' }, 409)).error_code, 'repair_applied');

const simultaneous = await upload([repairRow('parallel')]);
const simultaneousOptions = {
  method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({ token: simultaneous.summary.token, mode: 'all' }),
};
const repairUrl = new URL(`/api/imports/${simultaneous.id}/repair`, base);
const responses = await Promise.all([
  fetch(repairUrl, simultaneousOptions),
  fetch(repairUrl, simultaneousOptions),
  fetch(new URL(`/api/imports/${simultaneous.id}/apply`, base), simultaneousOptions),
]);
const [first, second, third] = (await Promise.all(responses.map(async (response) => {
  const report = await response.json();
  return { status: response.status, report };
}))).sort((left, right) => left.status - right.status);
assert.equal(first.status, 200);
assert.equal(second.status, 409);
assert.equal(third.status, 409);
const simultaneousResult = await readReport(simultaneous);
if (simultaneousResult.applied) {
  assert.equal(simultaneousResult.summary.actions.skip, 1);
} else {
  assert.equal(simultaneousResult.summary.repair.fixed, 1);
}
const repairForbidden = await fetch(repairUrl, {
  ...simultaneousOptions, headers: { ...simultaneousOptions.headers, Origin: 'http://example.invalid' },
});
assert.equal(repairForbidden.status, 403);
await repairForbidden.json();

const partial = await upload([row('broken', course, 'invalid-version', '', 'invalid-role')]);
const rolePending = await repair(partial, { mode: 'edit', line: 1, field: 'email', value: repairEmail('partial') });
assert.equal(rolePending.repair_event.reason, 'missing_field');
const datePending = await repair(rolePending, { mode: 'edit', line: 1, field: 'role', value: 'teacher' });
assert.equal(datePending.repair_event.reason, 'bad_date');
await apply(datePending);
const effectiveRejects = (await request(`/api/imports/${datePending.id}/rejects`)).body;
assert.match(effectiveRejects, new RegExp(repairEmail('partial')));
assert.match(effectiveRejects, /,teacher,/);

const staleRepairSource = await upload([repairRow('stale')]);
assert.equal(staleRepairSource.summary.repair.eligible, 1);
await apply(await upload([row(repairEmail('stale'), course, '2026-02-02T08:00:00')]));
assert.equal((await repair(staleRepairSource, { mode: 'all' }, 409)).error_code, 'stored_data_changed');
const staleAfterRepair = await readReport(staleRepairSource);
assert.equal(staleAfterRepair.summary.repair.eligible, 0);
assert.equal(staleAfterRepair.rows[0].repair_hint, 'stale');
assert.equal(staleAfterRepair.rows[0].repair, undefined);

const repeatedDomain = (name) => `${repairEmail(name)}@example.com`;
await apply(await upload([row(repairEmail('email-stale'), course, '2026-02-02T08:00:00')]));
const emailPreview = await upload([
  row(` ${repairEmail('email-repeat')}@EXAMPLE.COM `, course, '2026-02-01T08:00:00', '', 'Student'),
  row(`${repairEmail('email-mismatch')}@other.example`),
  row(`${repeatedDomain('email-triple')}@example.com`),
  row('invalid@-bad.example@-bad.example'),
  row(repeatedDomain('email-collision')),
  row(repairEmail('email-collision')),
  row(repeatedDomain('email-repeat-collision')),
  row(repeatedDomain('email-repeat-collision')),
  row(repeatedDomain('email-stale')),
]);
assert.equal(emailPreview.summary.repair.eligible, 1);
assert.equal(emailPreview.rows[0].reason, 'invalid_email');
assert.equal(emailPreview.rows[0].can_fix, true);
assert.deepEqual(emailPreview.rows.map(({ repair_hint }) => repair_hint ?? null), [
  null, null, null, null, 'collision', null, 'collision', 'collision', 'stale',
]);
const correctedEmail = await repair(emailPreview, { mode: 'all' });
const correctedEmailRow = correctedEmail.rows[0];
assert.equal(correctedEmailRow.repair.email.after, repairEmail('email-repeat'));
assert.equal(correctedEmailRow.repair.role.after, 'student');
assert.equal(correctedEmailRow.action, 'create');
assert.equal(correctedEmail.summary.repair.eligible, 0);
assert.equal((await upload([row(repairEmail('email-repeat'))])).rows[0].action, 'create');
assert.equal((await apply(correctedEmail)).rows[0].email, repairEmail('email-repeat'));
assert.equal((await upload([row(repairEmail('email-repeat'))])).rows[0].action, 'unchanged');

const conflictEmail = repairEmail('role-choice');
const anotherConflict = repairEmail('role-choice-other');
const otherCourse = row(conflictEmail, `OTHER_${seed}`);
const chosenRow = row(conflictEmail, course, '2026-02-02T08:00:00', '', 'teacher')
  .replace('"active"', '"suspended"').replace('2026-04-20T12:00:00', '2026-05-20T12:00:00');
const roleChoices = await upload([
  row(conflictEmail, course, '2026-02-01T08:00:00', '', 'assistant'),
  chosenRow,
  row(anotherConflict, course, '2026-02-01T08:00:00', '', 'assistant'),
  row(anotherConflict, course, '2026-02-01T08:00:00', '', 'teacher'),
  otherCourse,
], '', { grouped: true });
const options = (await readReport(roleChoices, '?related=1')).rows;
assert.deepEqual(options.map(({ line, role, conflict }) => [line, role, conflict.status, conflict.can_choose]), [
  [1, 'assistant', 'active', true], [2, 'teacher', 'suspended', true],
]);
assert.notEqual(options[0].conflict.ends_at, options[1].conflict.ends_at);
assert.equal((await repair(roleChoices, { mode: 'choose_role', line: 5 }, 409)).error_code, 'repair_unavailable');
const roleChosen = await repair(roleChoices, { mode: 'choose_role', line: 2 });
assert.deepEqual(roleChosen.repair_event, { mode: 'choose_role', count: 1, line: 2 });
assert.equal(roleChosen.groups.ready.rows[0].role_choice, 2);
assert.equal(roleChosen.groups.ready.rows[0].repaired, true);
assert.equal(roleChosen.rows[0].reason, 'role_conflict_resolved');
assert.equal(roleChosen.rows[0].role_choice, 2);
assert.equal(roleChosen.rows[2].reason, 'role_conflict_in_file');
assert.equal((await repair(roleChoices, { mode: 'choose_role', line: 1 }, 409)).error_code, 'preview_changed');
const secondChoice = await repair(roleChosen, { mode: 'choose_role', line: 3 });
const secondUndone = await repair(secondChoice, { mode: 'undo' });
assert.equal(secondUndone.rows[0].reason, 'role_conflict_resolved');
assert.equal(secondUndone.rows[2].reason, 'role_conflict_in_file');
const bothResolved = await repair(secondUndone, { mode: 'choose_role', line: 4 });
assert.equal((await upload([chosenRow])).rows[0].action, 'create');
const appliedRoles = await apply(bothResolved);
assert.equal(appliedRoles.rows[1].role, 'teacher');
assert.equal(appliedRoles.rows[0].reason, 'role_conflict_resolved');
assert.equal(appliedRoles.rows[4].role_choice, undefined);
assert.deepEqual((await apply(bothResolved)).summary, appliedRoles.summary);
const repeatedEnrolments = await upload([chosenRow, otherCourse]);
assert.equal(repeatedEnrolments.summary.actions.unchanged, 2);
const roleRejects = (await request(`/api/imports/${bothResolved.id}/rejects`)).body;
assert.equal(roleRejects.trim().split('\n').length, 1);

const reopenedEmail = repairEmail('role-reopened');
const originalConflict = await upload([
  row(reopenedEmail, course, '2026-02-01T08:00:00', '', 'assistant'),
  row(reopenedEmail, course, '2026-02-01T08:00:00', '', 'teacher'),
  row('malformed email'),
]);
const firstRole = await repair(originalConflict, { mode: 'choose_role', line: 2 });
const reopened = await repair(firstRole, { mode: 'edit', line: 3, field: 'email', value: reopenedEmail });
assert.deepEqual((await readReport(reopened, '?related=2')).rows.map(({ line }) => line), [2, 3]);
const replacedChoice = await repair(reopened, { mode: 'choose_role', line: 3 });
assert.deepEqual(replacedChoice.rows.map(({ role_choice }) => role_choice), [3, 3, 3]);
assert.equal(replacedChoice.rows[2].action, 'create');

const largeConflictEmail = repairEmail('role-many');
const groupPages = await upload([
  ...Array.from({ length: 51 }, () => row(largeConflictEmail, course, '2026-02-01T08:00:00', '', 'assistant')),
  row(largeConflictEmail, course, '2026-02-01T08:00:00', '', 'teacher'),
]);
const lastConflictPage = await readReport(groupPages, '?related=1&page=2');
assert.deepEqual(lastConflictPage.rows.map(({ line }) => line), [51, 52]);
const lastChosen = await repair(groupPages, { mode: 'choose_role', line: 52 });
assert.equal(lastChosen.repair_event.count, 51);
assert.equal(lastChosen.groups.ready.rows[0].line, 52);
assert.equal((await repair(lastChosen, { mode: 'undo' })).summary.actions.conflict, 52);

const roleRaceEmail = repairEmail('role-race');
const roleRace = await upload([
  row(roleRaceEmail, course, '2026-02-01T08:00:00', '', 'assistant'),
  row(roleRaceEmail, course, '2026-02-04T08:00:00', '', 'teacher'),
]);
await apply(await upload([row(roleRaceEmail, course, '2026-02-02T08:00:00')]));
assert.equal((await repair(roleRace, { mode: 'choose_role', line: 1 }, 409)).error_code, 'stored_data_changed');
const currentRoles = await readReport(roleRace);
assert.equal(currentRoles.rows[0].conflict.can_choose, false);
assert.equal(currentRoles.rows[1].conflict.can_choose, true);
assert.equal((await repair(currentRoles, { mode: 'choose_role', line: 1 }, 409)).error_code, 'repair_unavailable');
assert.equal((await repair(currentRoles, { mode: 'choose_role', line: 2 })).summary.actions.update, 1);

const roleSnapshotScope = `SNAP_CHOICE_${seed}`;
const rolePresent = repairEmail('role-present');
const roleAbsent = repairEmail('role-absent');
await apply(await upload([row(rolePresent, roleSnapshotScope), row(roleAbsent, roleSnapshotScope)]));
const roleSnapshot = await upload([
  row(rolePresent, roleSnapshotScope, '2026-02-02T08:00:00', '', 'assistant'),
  row(rolePresent, roleSnapshotScope, '2026-02-02T08:00:00', '', 'teacher'),
], roleSnapshotScope);
assert.equal(roleSnapshot.summary.snapshot.blocked, true);
const resolvedSnapshot = await repair(roleSnapshot, { mode: 'choose_role', line: 2 });
assert.deepEqual(resolvedSnapshot.summary.snapshot, { blocked: false, count: 1, course: roleSnapshotScope });
assert.equal((await readReport(resolvedSnapshot, '?view=suspensions')).rows[0].email, roleAbsent);
assert.equal((await apply(roleSnapshot, 409)).error_code, 'preview_changed');
assert.equal((await apply(resolvedSnapshot)).applied, true);
assert.equal((await upload([row(rolePresent, roleSnapshotScope, '2026-02-02T08:00:00', '', 'teacher')])).rows[0].action, 'unchanged');
console.log('Role selection, related pagination, independent conflicts, undo, freshness, rejects, and snapshot apply verified.');

const repairScope = `SNAP_REPAIR_${seed}`;
await apply(await upload([row(repairEmail('absent'), repairScope)]));
const blocked = await upload([row(repairEmail('present'), repairScope, '2026-02-01T08:00:00', '', 'Student')], repairScope);
assert.equal(blocked.summary.snapshot.blocked, true);
const unblocked = await repair(blocked, { mode: 'all' });
assert.deepEqual(unblocked.summary.snapshot, { count: 1, blocked: false, course: repairScope });
assert.equal((await apply(blocked, 409)).error_code, 'preview_changed');
assert.equal((await apply(unblocked)).applied, true);
console.log('HTTP single and bulk repair, related conflicts, undo, inline edits, stale eligibility, effective rejects, and snapshot revalidation verified.');

console.log('HTTP upload, localized error codes, filters, pagination, apply, stale preview, snapshot, and rejects verified.');

if (process.argv.includes('--large')) {
  const directory = await mkdtemp(join(tmpdir(), 'enrolment-http-'));
  const path = join(directory, 'volume.csv');
  const emailRepair = `volume-email-${seed}@example.com`;
  const roleConflict = `volume-role-${seed}@example.com`;
  const roleChoice = row(roleConflict, course, '2026-02-02T08:00:00', '', 'teacher');
  const specialRows = new Map([
    [51, row(`${emailRepair}@example.com`)],
    [50001, row(roleConflict, course, '2026-02-01T08:00:00', '', 'assistant')],
    [199998, roleChoice],
    [199999, row(`volume-${seed}-199999@example.com`, course, '2026-02-01T08:00:00', '', 'Student')],
  ]);
  try {
    const file = createWriteStream(path);
    file.write(csvHeader + '\n');
    for (let line = 1; line < 200000; line++) {
      const record = specialRows.get(line) ?? row(`volume-${seed}-${line}@example.com`);
      if (!file.write(record + '\n')) {
        await once(file, 'drain');
      }
    }
    file.end(row('broken email') + '\n');
    await once(file, 'finish');

    const form = new FormData();
    form.append('file', await openAsBlob(path), 'volume.csv');
    const preview = JSON.parse((await request('/api/imports?grouped=1', { method: 'POST', body: form, headers }, 201)).body);
    assert.equal(preview.summary.total, 200000);
    assert.equal(preview.summary.actions.create, 199995);
    assert.equal(preview.summary.actions.conflict, 2);
    assert.equal(preview.summary.repair.eligible, 2);
    assert.equal(preview.groups.review.rows.at(-1).line, 200000);
    assert.equal(preview.groups.ready.rows.length, 50);
    const lastPage = await readReport(preview, '?grouped=1&ready_page=4000');
    assert.equal(lastPage.groups.ready.rows.at(-1).line, 199997);
    assert.deepEqual(lastPage.groups.review, preview.groups.review);
    assert.equal(preview.rows.length, 50);
    assert.equal(preview.pages, 4000);
    const corrected = await repair(preview, { mode: 'all' });
    assert.equal(corrected.repair_event.count, 2);
    assert.deepEqual((await readReport(corrected, '?view=fixed')).rows.map(({ line }) => line), [51, 199999]);
    assert.deepEqual((await readReport(corrected, '?related=50001')).rows.map(({ line }) => line), [50001, 199998]);
    const resolved = await repair(corrected, { mode: 'choose_role', line: 199998 });
    assert.deepEqual((await readReport(resolved, '?view=fixed')).rows.map(({ line }) => line), [51, 199998, 199999]);
    const applied = await apply(resolved);
    assert.equal(applied.applied, true);
    assert.equal(applied.summary.actions.create, 199998);
    assert.equal(applied.summary.actions.skip, 2);
    assert.deepEqual((await apply(resolved)).summary, applied.summary);
    const persisted = await upload([row(emailRepair), roleChoice, row(`volume-${seed}-199999@example.com`)]);
    assert.equal(persisted.summary.actions.unchanged, 3);
    const rejects = (await request(`/api/imports/${preview.id}/rejects`)).body.trim().split('\n');
    assert.equal(rejects.length, 2);
    assert.match(rejects[1], /,200000,invalid_email$/);
    console.log('HTTP preview, bulk repairs, role choice, apply retry, re-import, and rejects verified for 200,000 rows.');
  } finally {
    await unlink(path);
    await rmdir(directory);
  }
}
