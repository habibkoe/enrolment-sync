import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { open, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const fixtureDirectory = await mkdtemp(join(tmpdir(), 'enrolment-mcp-test-'));
const server = fileURLToPath(new URL('../dist/server.js', import.meta.url));
const run = randomUUID().slice(0, 8);
const course = `MCP_${run}`;
const csvHeader = 'email,first_name,last_name,course_code,role,starts_at,ends_at,status,source_updated_at\n';

function email(name) {
  return `${run}-${name}@example.test`;
}

function row(address, { scope = course, role = 'student' } = {}) {
  return `${address},Test,Person,${scope},${role},2026-03-01T09:00:00,2026-04-20T12:00:00,active,2026-02-01T08:00:00\n`;
}

async function fixture(name, rows) {
  const path = join(fixtureDirectory, `${name}.csv`);
  await writeFile(path, csvHeader + rows.join(''));
  return path;
}

async function connect(port = process.env.WEB_PORT || '5173') {
  const client = new Client({ name: 'enrolment-sync-test', version: '0.1.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [server],
    env: { WEB_PORT: String(port), ENROLMENT_SYNC_REJECTS_DIR: fixtureDirectory },
  });
  await client.connect(transport);
  return client;
}

async function tool(client, name, args) {
  return client.callTool({ name, arguments: args }, { timeout: 200_000 });
}

async function success(client, name, args) {
  const result = await tool(client, name, args);
  assert.notEqual(result.isError, true, JSON.stringify(result.content));
  assert.ok(result.structuredContent, `${name} returned no structured content`);
  return result.structuredContent;
}

async function failure(client, name, args, code) {
  const result = await tool(client, name, args);
  assert.equal(result.isError, true, JSON.stringify(result.content));
  if (code) {
    assert.equal(result.structuredContent?.error_code, code, JSON.stringify(result.content));
  }
}

function confirmation(report) {
  return { import_id: report.import_id, preview_token: report.preview_token };
}

async function checkRegular(client) {
  const path = await fixture('regular', [
    row(email('fix'), { role: 'Student' }),
    row(email('bulk'), { role: 'TEACHER' }),
    row('edit-required'),
    row(email('conflict')),
    row(email('conflict'), { role: 'assistant' }),
    row('still-invalid'),
  ]);
  const initial = await success(client, 'preview_import', { path });
  const probePath = await fixture('before-apply', [row(email('fix'))]);
  const probe = await success(client, 'preview_import', { path: probePath });
  assert.equal(probe.summary.actions.create, 1);
  assert.equal(initial.summary.total, 6);
  assert.equal(initial.summary.repair.eligible, 2);
  await failure(client, 'apply_import', { import_id: initial.import_id });
  await failure(client, 'apply_import', { ...confirmation(initial), preview_token: probe.preview_token }, 'preview_changed');
  await failure(client, 'export_rejects', { import_id: initial.import_id }, 'rejects_before_apply');

  const one = await success(client, 'repair_import', { ...confirmation(initial), mode: 'fix', line: 1 });
  assert.equal(one.summary.actions.create, 1);
  assert.notEqual(one.preview_token, initial.preview_token);
  await failure(client, 'apply_import', confirmation(initial), 'preview_changed');
  const undone = await success(client, 'repair_import', { ...confirmation(one), mode: 'undo' });
  assert.equal(undone.summary.actions.create, 0);
  const bulk = await success(client, 'repair_import', { ...confirmation(undone), mode: 'all' });
  assert.equal(bulk.summary.actions.create, 2);
  const fixedRows = await success(client, 'get_import_report', { import_id: initial.import_id, view: 'fixed' });
  assert.deepEqual(fixedRows.rows.map(({ line }) => line), [1, 2]);

  const edited = await success(client, 'repair_import', {
    ...confirmation(bulk), mode: 'edit', line: 3, field: 'email', value: email('edited'),
  });
  const related = await success(client, 'get_import_report', { import_id: initial.import_id, related: 4 });
  assert.deepEqual(related.rows.map(({ line }) => line), [4, 5]);
  const chosen = await success(client, 'repair_import', { ...confirmation(edited), mode: 'choose_role', line: 5 });
  assert.equal(chosen.summary.actions.conflict, 0);
  const invalid = await success(client, 'get_import_report', { import_id: initial.import_id, reason: 'invalid_email' });
  assert.deepEqual(invalid.rows.map(({ line }) => line), [6]);
  const beforeApply = await success(client, 'preview_import', { path: probePath });
  assert.equal(beforeApply.summary.actions.create, 1, 'Preview and repair must leave PostgreSQL untouched');

  await writeFile(path, csvHeader + row(email('replacement')));
  const applied = await success(client, 'apply_import', confirmation(chosen));
  assert.equal(applied.applied, true);
  assert.equal(applied.summary.actions.create, 4, 'Apply must use the uploaded copy even if the local CSV changes');
  const retry = await success(client, 'apply_import', confirmation(chosen));
  assert.deepEqual(retry.summary, applied.summary);
  await failure(client, 'apply_import', confirmation(edited), 'preview_changed');

  const rejected = await success(client, 'export_rejects', { import_id: initial.import_id });
  const rejects = await readFile(rejected.path, 'utf8');
  assert.equal(rejects.trim().split('\n').length, 2);
  assert.match(rejects, /still-invalid.*6,invalid_email/);
  const reimport = await success(client, 'preview_import', { path: probePath });
  assert.equal(reimport.summary.actions.unchanged, 1);
  console.log('All five MCP tools, five repair modes, token binding, read-only preview, retry, and rejects passed.');
}

async function checkStale(client) {
  const path = await fixture('stale', [row(email('stale'))]);
  const first = await success(client, 'preview_import', { path });
  const second = await success(client, 'preview_import', { path });
  await success(client, 'apply_import', confirmation(second));
  await failure(client, 'apply_import', confirmation(first), 'stored_data_changed');
  await failure(client, 'apply_import', confirmation(first), 'preview_changed');
  const refreshed = await success(client, 'get_import_report', { import_id: first.import_id });
  assert.notEqual(refreshed.preview_token, first.preview_token);
  assert.equal(refreshed.summary.actions.unchanged, 1);
  const applied = await success(client, 'apply_import', confirmation(refreshed));
  assert.equal(applied.summary.actions.unchanged, 1);
}

async function checkSnapshot(client) {
  const scope = `${course}_SNAP`;
  const present = row(email('present'), { scope });
  const absent = row(email('absent'), { scope });
  const otherCourse = row(email('absent'), { scope: course });
  const seed = await fixture('snapshot-seed', [present, absent, otherCourse]);
  await success(client, 'apply_import', confirmation(await success(client, 'preview_import', { path: seed })));

  const blockedPath = await fixture('mixed-snapshot', [present, otherCourse]);
  const blocked = await success(client, 'preview_import', { path: blockedPath, snapshot_course: scope });
  assert.equal(blocked.summary.snapshot.blocked, true);
  await failure(client, 'apply_import', confirmation(blocked), 'snapshot_blocked');

  const path = await fixture('snapshot', [present]);
  const snapshot = await success(client, 'preview_import', { path, snapshot_course: scope });
  assert.deepEqual(snapshot.summary.snapshot, { count: 1, blocked: false, course: scope });
  const candidates = await success(client, 'get_import_report', { import_id: snapshot.import_id, view: 'suspensions' });
  assert.deepEqual(candidates.rows, [{ email: email('absent'), course_code: scope }]);
  const applied = await success(client, 'apply_import', confirmation(snapshot));
  assert.equal(applied.summary.snapshot.count, 1);
  const other = await fixture('other-course', [otherCourse]);
  const untouched = await success(client, 'preview_import', { path: other });
  assert.equal(untouched.summary.actions.unchanged, 1);
  console.log('Database staleness, refreshed preview, blocked mixed-course snapshot, and scoped suspension passed.');
}

async function checkUnavailableAndExpired() {
  const fake = createServer((request, response) => {
    request.resume();
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/api/imports') {
      response.end(JSON.stringify({ id: 'a'.repeat(32), applied: false, summary: { token: 'b'.repeat(64), snapshot: null } }));
      return;
    }
    response.writeHead(404).end(JSON.stringify({ error_code: 'upload_expired', error: 'This upload has expired.' }));
  });
  await new Promise((resolve, reject) => fake.listen(0, '127.0.0.1', resolve).once('error', reject));
  const client = await connect(fake.address().port);
  try {
    const path = await fixture('unavailable', [row(email('unavailable'))]);
    const report = await success(client, 'preview_import', { path });
    await failure(client, 'get_import_report', { import_id: report.import_id }, 'upload_expired');
    await new Promise((resolve) => fake.close(resolve));
    await failure(client, 'preview_import', { path }, 'api_unavailable');
  } finally {
    fake.close();
    await client.close();
  }
  console.log('Expired upload and unavailable API returned actionable errors.');
}

async function checkLarge(client) {
  const path = join(fixtureDirectory, 'large.csv');
  const file = await open(path, 'wx');
  try {
    await file.writeFile(csvHeader + row(email('large-1'), { role: 'STUDENT' }));
    for (let start = 2; start < 200_000; start += 1000) {
      let chunk = '';
      for (let line = start; line < Math.min(start + 1000, 200_000); line++) {
        chunk += row(email(`large-${line}`));
      }
      await file.writeFile(chunk);
    }
    await file.writeFile(row('large-invalid'));
  } finally {
    await file.close();
  }

  const preview = await success(client, 'preview_import', { path });
  assert.equal(preview.summary.total, 200_000);
  assert.equal(preview.rows.length, 50);
  const last = await success(client, 'get_import_report', { import_id: preview.import_id, page: 4000 });
  assert.equal(last.rows.at(-1).line, 200_000);
  const repaired = await success(client, 'repair_import', { ...confirmation(preview), mode: 'all' });
  assert.equal(repaired.summary.actions.create, 199_999);
  const applied = await success(client, 'apply_import', confirmation(repaired));
  assert.equal(applied.summary.actions.create, 199_999);
  const rejected = await success(client, 'export_rejects', { import_id: preview.import_id });
  assert.match(await readFile(rejected.path, 'utf8'), /large-invalid.*200000,invalid_email/);
  console.log('MCP streamed 200,000 CSV rows, paginated to the last row, repaired, applied, and exported the reject.');
}

try {
  const client = await connect();
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(({ name }) => name).sort(), [
      'apply_import', 'export_rejects', 'get_import_report', 'preview_import', 'repair_import',
    ]);
    await checkRegular(client);
    await checkStale(client);
    await checkSnapshot(client);
    if (process.argv.includes('--large')) {
      await checkLarge(client);
    }
  } finally {
    await client.close();
  }
  await checkUnavailableAndExpired();
} finally {
  await rm(fixtureDirectory, { recursive: true, force: true });
}
