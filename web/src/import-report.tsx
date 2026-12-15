import type { Ref } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon, Download01Icon, File01Icon } from '@hugeicons/core-free-icons';
import type { Action, Report, Row } from './import-api';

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
const requiresCorrection = new Set([
  'invalid_email', 'missing_field', 'bad_date', 'ends_before_start', 'role_conflict_in_file',
]);
const number = new Intl.NumberFormat('en');

function RowDetail({ row }: { row: Row }) {
  const issue = row.reason && reasons[row.reason];
  const changes = Object.entries(row.changes ?? {});
  return (
    <>
      {issue && <div className="row-issue">
        <strong>{issue[0]}{row.field ? ` · ${row.field.replaceAll('_', ' ')}` : ''}</strong>
        <p>{issue[1]}</p>
      </div>}
      {changes.length > 0 && <details className="row-changes">
        <summary>
          {changes.length} changed {changes.length === 1 ? 'field' : 'fields'}
          <HugeiconsIcon icon={ArrowDown01Icon} size={14} aria-hidden="true" focusable="false" />
        </summary>
        <dl>
          {changes.map(([field, value]) =>
            <div key={field}><dt>{field.replaceAll('_', ' ')}</dt><dd>{value.before} → {value.after}</dd></div>,
          )}
        </dl>
      </details>}
    </>
  );
}

type ReportProps = {
  report: Report;
  filter: string;
  stage: 'apply' | 'page' | null;
  error: string;
  heading: Ref<HTMLHeadingElement>;
  onReset: () => void;
  onApply: () => void;
  onPage: (page: number, filter: string) => void;
};

export function ImportReport({ report, filter, stage, error, heading, onReset, onApply, onPage }: ReportProps) {
  const { summary, applied } = report;
  const labelIndex = applied ? 1 : 0;
  const busy = stage !== null;
  const synced = summary.actions.create + summary.actions.update + summary.actions.unchanged;
  const percent = summary.total === 0 ? 0 : synced === summary.total ? 100
    : Math.min(99.9, Math.round(1000 * synced / summary.total) / 10);
  const issues = Object.entries(summary.issues);
  const needsFix = issues
    .filter(([reason]) => requiresCorrection.has(reason))
    .reduce((total, [, count]) => total + count, 0);
  const showSuspensions = filter === 'view:suspensions';

  return (
    <section className="review-panel" aria-labelledby="report-title">
      <header className="review-header">
        <div className="review-title">
          <span className="report-icon">
            <HugeiconsIcon icon={File01Icon} size={23} strokeWidth={1.65} aria-hidden="true" focusable="false" />
          </span>
          <div>
            <h1 id="report-title" ref={heading} tabIndex={-1}>{applied ? 'Import results' : 'Import preview'}</h1>
            <p className="report-file">{report.file}</p>
          </div>
        </div>
        <button className="secondary" type="button" disabled={busy} onClick={onReset}>
          {applied ? 'Import another CSV' : 'Change file'}
        </button>
      </header>

      {error && <p className="notice error" role="alert">{error}</p>}

      <div className="review-summary">
        <p className="summary-line">
          {summary.total === 0 ? 'This CSV has no data rows.' : <>
            <strong>{number.format(synced)} of {number.format(summary.total)} rows</strong>
            {' '}{applied ? 'synchronised' : 'ready to synchronise'}
            <span className="percentage">{number.format(percent)}%</span>
          </>}
        </p>
        <div className="metrics">
          {actions.map((action) => <div key={action} className={`metric metric-${action}`}>
            <strong>{number.format(summary.actions[action])}</strong>
            <span>{labels[action][labelIndex]}</span>
          </div>)}
        </div>
        {issues.length > 0 && <div className="issue-box">
          <strong>{needsFix > 0 ? `${number.format(needsFix)} rows need attention` : 'Rows to review'}</strong>
          <div className="issue-links">
            {issues.map(([reason, count]) =>
              <button type="button" key={reason} className="issue-filter" disabled={busy}
                aria-pressed={filter === `reason:${reason}`} onClick={() => onPage(1, `reason:${reason}`)}>
                {number.format(count)} {reasons[reason]?.[0] ?? reason}
              </button>,
            )}
          </div>
        </div>}
        {summary.snapshot && <div className="notice warning">
          <strong>Complete list for {summary.snapshot.course}</strong>
          <p>{summary.snapshot.blocked
            ? 'Suspension is blocked. Provide a non-empty CSV with valid, non-conflicting rows for the selected course.'
            : `${number.format(summary.snapshot.count)} active enrolments missing from the CSV ${applied ? 'were' : 'will be'} suspended.`}</p>
          {summary.snapshot.count > 0 && <button className="text-button" type="button" disabled={busy}
            onClick={() => onPage(1, 'view:suspensions')}>Review affected enrolments</button>}
        </div>}
      </div>

      <div className="review-actions">
        {applied && needsFix > 0 && <a className="secondary" href={`/api/imports/${report.id}/rejects`}>
          <HugeiconsIcon icon={Download01Icon} size={17} strokeWidth={1.75} aria-hidden="true" focusable="false" />
          Download rejects.csv
        </a>}
        {!applied && <button type="button" className="primary" disabled={busy || !summary.token || summary.total === 0}
          onClick={onApply}>
          {summary.snapshot && summary.snapshot.count > 0 ? `Apply and suspend ${number.format(summary.snapshot.count)}` : 'Apply import'}
        </button>}
        {stage && <span className="action-status" role="status">{stage === 'apply' ? 'Applying changes…' : 'Loading rows…'}</span>}
      </div>

      <div className="list-heading">
        <h2>{showSuspensions ? 'Enrolments affected by suspension' : 'Row details'}</h2>
        <label>Filter <select value={filter} disabled={busy} onChange={(event) => onPage(1, event.target.value)}>
          <option value="">All rows</option>
          {actions.map((action) => <option key={action} value={`action:${action}`}>{labels[action][labelIndex]}</option>)}
          {issues.map(([reason]) => <option key={reason} value={`reason:${reason}`}>{reasons[reason]?.[0] ?? reason}</option>)}
          {summary.snapshot && <option value="view:suspensions">Suspensions</option>}
        </select></label>
      </div>
      <div className="list-scroll" tabIndex={0} role="region" aria-label="Import rows" aria-busy={stage === 'page'}>
        {report.rows.length === 0 ? <p className="muted empty">No rows match this view.</p> : (
          <div role="list" aria-label={showSuspensions ? 'Affected enrolments' : 'CSV rows'} className="row-list">
            {report.rows.map((row) => showSuspensions ? (
              <div role="listitem" className="import-row suspension-row" key={`${row.email}:${row.course_code}`}>
                <div className="row-identity"><strong>{row.email}</strong><span>{row.course_code}</span></div>
                <span className="badge skip">{applied ? 'Suspended' : 'To suspend'}</span>
              </div>
            ) : (
              <div role="listitem" className="import-row" key={row.line}>
                <span className="row-number" aria-label={`Row ${row.line}`}>#{row.line}</span>
                <div className="row-identity">
                  <strong>{row.email ?? 'Enrolment unavailable'}</strong>
                  {row.course_code && <span>{row.course_code}</span>}
                </div>
                {row.action && <span className={`badge ${row.action}`}>{labels[row.action][labelIndex]}</span>}
                <div className="row-detail"><RowDetail row={row} /></div>
              </div>
            ))}
          </div>
        )}
      </div>
      {report.pages > 1 && <nav className="pager" aria-label="Report pages">
        <button className="secondary" type="button" disabled={busy || report.page <= 1}
          onClick={() => onPage(report.page - 1, filter)}>Previous</button>
        <span>Page {number.format(report.page)} of {number.format(report.pages)}</span>
        <button className="secondary" type="button" disabled={busy || report.page >= report.pages}
          onClick={() => onPage(report.page + 1, filter)}>Next</button>
      </nav>}
    </section>
  );
}
