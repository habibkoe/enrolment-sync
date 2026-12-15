import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { applyReport, loadReport, RequestError, uploadCsv } from './import-api';
import type { Action, Report, Row } from './import-api';
import './styles.css';

const actions: Action[] = ['create', 'update', 'unchanged', 'skip', 'conflict'];
const labels: Record<Action, [string, string]> = {
  create: ['To create', 'Created'],
  update: ['To update', 'Updated'],
  unchanged: ['Already up to date', 'Unchanged'],
  skip: ['To skip', 'Skipped'],
  conflict: ['Conflicts', 'Conflicts'],
};
const reasons: Record<string, [string, string]> = {
  invalid_email: ['Invalid email', 'Correct the email address in the source CSV.'],
  missing_field: ['Missing or invalid value', 'Enter a valid value for the indicated column.'],
  bad_date: ['Invalid local time', 'Use an unambiguous Auckland date and time without a UTC offset.'],
  ends_before_start: ['End precedes start', 'Enter an end date on or after the start date.'],
  role_conflict_in_file: ['Conflicting roles', 'Keep the intended role for this email and course in the source CSV.'],
  stale_source: ['Older or equal source version', 'Check the source timestamp if you expected this row to change.'],
  duplicate_in_file: ['Duplicate row', 'Review duplicate rows in the source. The first valid occurrence is used.'],
};
const number = new Intl.NumberFormat('en');

function detail(row: Row) {
  const issue = row.reason ? reasons[row.reason] : undefined;
  const changes = Object.entries(row.changes ?? {});
  return (
    <>
      {issue && (
        <>
          <strong>{issue[0]}{row.field ? ` · ${row.field}` : ''}</strong>
          <span className="muted detail-help">{issue[1]}</span>
        </>
      )}
      {changes.length > 0 && (
        <details>
          <summary>{changes.length} changed {changes.length === 1 ? 'field' : 'fields'}</summary>
          <dl className="changes">
            {changes.map(([field, value]) =>
              <div key={field}><dt>{field.replaceAll('_', ' ')}</dt><dd>{value.before} → {value.after}</dd></div>,
            )}
          </dl>
        </details>
      )}
      {!issue && changes.length === 0 && <span className="muted">—</span>}
    </>
  );
}

function App() {
  const input = useRef<HTMLInputElement>(null);
  const reportHeading = useRef<HTMLHeadingElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [paste, setPaste] = useState(false);
  const [csv, setCsv] = useState('');
  const [snapshot, setSnapshot] = useState(false);
  const [course, setCourse] = useState('');
  const [stage, setStage] = useState<'upload' | 'preview' | 'apply' | 'page' | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [report, setReport] = useState<Report | null>(null);
  const [filter, setFilter] = useState('');
  const busy = stage !== null;
  const reportId = report?.id;
  const applied = report?.applied;

  useEffect(() => {
    if (reportId) reportHeading.current?.focus();
  }, [reportId, applied]);

  function choose(files: FileList | File[]) {
    if (files.length !== 1) {
      setError('Choose one CSV file at a time.');
      return;
    }
    const next = files[0];
    if (!next.name.toLowerCase().endsWith('.csv')) {
      setError('Choose a file ending in .csv.');
      return;
    }
    if (next.size > 64 * 1024 * 1024) {
      setError('Choose a CSV up to 64 MiB.');
      return;
    }
    setFile(next);
    setPaste(false);
    setCsv('');
    setError('');
  }

  async function upload() {
    if (!file || busy || (snapshot && !course.trim())) return;
    setError('');
    setStage('upload');
    setProgress(null);
    try {
      setReport(await uploadCsv(file, snapshot ? course.trim() : '', setProgress, () => setStage('preview')));
      setFilter('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Upload failed. Try again.');
    } finally {
      setStage(null);
    }
  }

  async function changePage(page: number, nextFilter: string) {
    if (!report || busy) return;
    setStage('page');
    try {
      setReport(await loadReport(report.id, page, nextFilter));
      setFilter(nextFilter);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not open the report page.');
    } finally {
      setStage(null);
    }
  }

  async function apply() {
    if (!report || !report.summary.token || busy) return;
    setStage('apply');
    setError('');
    try {
      setReport(await applyReport(report.id, report.summary.token));
      setFilter('');
    } catch (failure) {
      if (!(failure instanceof RequestError) || failure.status === 409 || failure.status === 0) {
        try {
          setReport(await loadReport(report.id));
          setFilter('');
        } catch {
          setError('Could not confirm the outcome. Check the connection and reload the report before retrying.');
          return;
        }
      }
      setError(failure instanceof Error ? failure.message : 'Apply failed.');
    } finally {
      setStage(null);
    }
  }

  const summary = report?.summary;
  const synced = summary ? summary.actions.create + summary.actions.update + summary.actions.unchanged : 0;
  const syncedPercent = !summary?.total ? 0 : synced === summary.total ? 100
    : Math.min(99.9, Math.round(1000 * synced / summary.total) / 10);
  const needsFix = summary ? ['invalid_email', 'missing_field', 'bad_date', 'ends_before_start', 'role_conflict_in_file']
    .reduce((total, reason) => total + (summary.issues[reason] ?? 0), 0) : 0;
  const progressLabel = stage === 'upload' ? 'Uploading CSV' : stage === 'preview' ? 'Validating CSV and preparing preview'
    : stage === 'apply' ? 'Applying changes' : stage === 'page' ? 'Loading rows' : '';

  return (
    <main className="workspace">
      <header className="masthead">
        <h1>Enrolment Sync</h1>
        <p>Import enrolments from a CSV export into PostgreSQL.</p>
      </header>

      {error && <p className="notice error" role="alert">{error}</p>}
      {progressLabel && (
        <div className="notice progress-state">
          <div className="progress-label" role="status">{progressLabel}{stage === 'upload' && progress !== null ? ` · ${progress}%` : '…'}</div>
          <progress max={100} value={stage === 'upload' ? progress ?? undefined : undefined} aria-label={progressLabel} />
        </div>
      )}

      {!report && (
        <section className="panel" aria-labelledby="upload-heading">
          <h2 id="upload-heading">Upload enrolments</h2>
          <form onSubmit={(event) => { event.preventDefault(); void upload(); }}>
            <div
              className={`drop-zone${drag ? ' dragging' : ''}`}
              onDragOver={(event) => { event.preventDefault(); if (!busy) setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(event) => { event.preventDefault(); setDrag(false); if (!busy) choose(event.dataTransfer.files); }}
            >
              <input type="file" accept=".csv,text/csv" ref={input} hidden onChange={(event) => {
                if (event.currentTarget.files?.length) choose(event.currentTarget.files);
                event.currentTarget.value = '';
              }} />
              <button className="secondary" type="button" disabled={busy} onClick={() => input.current?.click()}>
                {file ? 'Change file' : 'Choose CSV file'}
              </button>
              <span className="file-name">{file ? file.name : 'or drag and drop a CSV here'}</span>
              {!file && <span className="muted">One file, up to 64 MiB.</span>}
            </div>
            <button className="link-button" type="button" disabled={busy} onClick={() => setPaste(!paste)}>
              {paste ? 'Close paste input' : 'Paste CSV text'}
            </button>
            {paste && <div className="paste-area">
              <label htmlFor="csv">CSV text, including the header</label>
              <textarea id="csv" value={csv} onChange={(event) => setCsv(event.target.value)} rows={5} />
              <button className="secondary" type="button" disabled={busy || !csv.trim()} onClick={() => choose([
                new File([csv], 'pasted-enrolments.csv', { type: 'text/csv' }),
              ])}>Use pasted CSV</button>
            </div>}
            <label className="snapshot-choice">
              <input type="checkbox" checked={snapshot} disabled={busy} onChange={(event) => setSnapshot(event.target.checked)} />
              This CSV is the complete list for one course
            </label>
            {snapshot ? <div className="course-entry">
              <label htmlFor="course">Course code</label>
              <input id="course" value={course} disabled={busy} maxLength={255} onChange={(event) => setCourse(event.target.value)} />
              <p className="muted">Review active enrolments missing from this course before suspending them.</p>
            </div> : <p className="muted">Existing enrolments absent from this CSV will be kept.</p>}
            <div className="toolbar">
              <button className="primary" type="submit" disabled={busy || !file || (snapshot && !course.trim())}>
                Preview import
              </button>
            </div>
          </form>
        </section>
      )}

      {report && summary && (
        <section className="panel" aria-labelledby="report-heading">
          <div className="section-heading">
            <div>
              <h2 id="report-heading" ref={reportHeading} tabIndex={-1}>{report.applied ? 'Import results' : 'Import preview'}</h2>
              <p className="file-name muted">{report.file}</p>
            </div>
            <button className="secondary" type="button" disabled={busy} onClick={() => {
              setReport(null); setFile(null); setFilter(''); setError(''); setSnapshot(false); setCourse('');
            }}>{report.applied ? 'Import another CSV' : 'Change file'}</button>
          </div>
          <p className="summary-line">
            {summary.total === 0 ? 'This CSV has no data rows.' : <>
              <strong>{number.format(synced)} of {number.format(summary.total)} rows</strong>
              {' '}{report.applied ? 'synchronised' : 'ready to synchronise'}
              {' '}({number.format(syncedPercent)}%)
            </>}
          </p>
          <div className="metrics">
            {actions.map((action) => <div key={action}>
              <strong>{number.format(summary.actions[action])}</strong>
              <span>{labels[action][report.applied ? 1 : 0]}</span>
            </div>)}
          </div>
          {Object.keys(summary.issues).length > 0 && <div className="issue-box">
            <strong>{needsFix > 0 ? `${number.format(needsFix)} rows need attention` : 'Rows to review'}</strong>
            <div className="issue-links">
              {Object.entries(summary.issues).map(([reason, count]) =>
                <button type="button" key={reason} className="link-button" disabled={busy}
                  onClick={() => void changePage(1, `reason:${reason}`)}>
                  {number.format(count)} · {reasons[reason]?.[0] ?? reason}
                </button>,
              )}
            </div>
          </div>}
          {summary.snapshot && <div className="notice warning">
            <strong>Complete list for {summary.snapshot.course}</strong>
            <p>{summary.snapshot.blocked
              ? 'Suspension is blocked. Provide a non-empty CSV with valid, non-conflicting rows for the selected course.'
              : `${number.format(summary.snapshot.count)} active enrolments missing from the CSV ${report.applied ? 'were' : 'will be'} suspended.`}</p>
            {summary.snapshot.count > 0 && <button className="link-button" type="button" disabled={busy}
              onClick={() => void changePage(1, 'view:suspensions')}>Review affected enrolments</button>}
          </div>}
          <div className="toolbar">
            {report.applied && needsFix > 0 && <a className="secondary" href={`/api/imports/${report.id}/rejects`}>Download rejects.csv</a>}
            {!report.applied && <button type="button" className="primary" disabled={busy || !summary.token || summary.total === 0}
              onClick={() => void apply()}>
              {summary.snapshot && summary.snapshot.count > 0 ? `Apply and suspend ${number.format(summary.snapshot.count)}` : 'Apply import'}
            </button>}
          </div>
          <div className="section-heading row-heading">
            <h3>{filter === 'view:suspensions' ? 'Enrolments affected by suspension' : 'Row details'}</h3>
            <label>Filter <select value={filter} disabled={busy} onChange={(event) => void changePage(1, event.target.value)}>
              <option value="">All rows</option>
              {actions.map((action) => <option key={action} value={`action:${action}`}>{labels[action][report.applied ? 1 : 0]}</option>)}
              {Object.keys(summary.issues).map((reason) => <option key={reason} value={`reason:${reason}`}>{reasons[reason]?.[0] ?? reason}</option>)}
              {summary.snapshot && <option value="view:suspensions">Suspensions</option>}
            </select></label>
          </div>
          {report.rows.length === 0 ? <p className="muted empty">No rows match this view.</p> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Import rows">
              {filter === 'view:suspensions' ? <table>
                <thead><tr><th>Email</th><th>Course</th><th>Result</th></tr></thead>
                <tbody>{report.rows.map((row) =>
                  <tr key={row.email}><td>{row.email}</td><td>{row.course_code}</td><td>{report.applied ? 'Suspended' : 'To suspend'}</td></tr>,
                )}</tbody>
              </table> : <table>
                <thead><tr><th>Row</th><th>Enrolment</th><th>Result</th><th>Details</th></tr></thead>
                <tbody>{report.rows.map((row) => <tr key={row.line}>
                  <td>{row.line}</td>
                  <td>{row.email ?? '—'}{row.course_code && <span className="muted detail-help">{row.course_code}</span>}</td>
                  <td><span className={`badge ${row.action}`}>{row.action ? labels[row.action][report.applied ? 1 : 0] : '—'}</span></td>
                  <td>{detail(row)}</td>
                </tr>)}</tbody>
              </table>}
            </div>
          )}
          {report.pages > 1 && <nav className="pager" aria-label="Report pages">
            <button className="secondary" disabled={busy || report.page <= 1} onClick={() => void changePage(report.page - 1, filter)}>Previous</button>
            <span>Page {number.format(report.page)} of {number.format(report.pages)}</span>
            <button className="secondary" disabled={busy || report.page >= report.pages} onClick={() => void changePage(report.page + 1, filter)}>Next</button>
          </nav>}
        </section>
      )}
    </main>
  );
}

const root = document.getElementById('root');
if (root === null) throw new Error('Missing application root.');
createRoot(root).render(<App />);
