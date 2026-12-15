import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import type { Report, Row } from '../import-api';
import { labels, reasons } from './report-labels';
import styles from './ImportReport.module.css';

function RowDetail({ row }: { row: Row }) {
  const issue = row.reason && reasons[row.reason];
  const changes = Object.entries(row.changes ?? {});
  return (
    <>
      {issue && <div className={styles.rowIssue}>
        <strong>{issue[0]}{row.field ? ` · ${row.field.replaceAll('_', ' ')}` : ''}</strong>
        <p>{issue[1]}</p>
      </div>}
      {changes.length > 0 && <details className={styles.rowChanges}>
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

type ReportRowsProps = {
  report: Report;
  showSuspensions: boolean;
  loading: boolean;
};

export function ReportRows({ report, showSuspensions, loading }: ReportRowsProps) {
  const { applied } = report;
  const labelIndex = applied ? 1 : 0;

  return (
    <div className={styles.listScroll} tabIndex={0} role="region" aria-label="Import rows" aria-busy={loading}>
      {report.rows.length === 0 ? <p className={`${styles.muted} ${styles.empty}`}>No rows match this view.</p> : (
        <div role="list" aria-label={showSuspensions ? 'Affected enrolments' : 'CSV rows'} className={styles.rowList}>
          {report.rows.map((row) => showSuspensions ? (
            <div role="listitem" className={`${styles.importRow} ${styles.suspensionRow}`} key={`${row.email}:${row.course_code}`}>
              <div className={styles.rowIdentity}><strong>{row.email}</strong><span>{row.course_code}</span></div>
              <span className={`${styles.badge} ${styles.skip}`}>{applied ? 'Suspended' : 'To suspend'}</span>
            </div>
          ) : (
            <div role="listitem" className={styles.importRow} key={row.line}>
              <span className={styles.rowNumber} aria-label={`Row ${row.line}`}>#{row.line}</span>
              <div className={styles.rowIdentity}>
                <strong>{row.email ?? 'Enrolment unavailable'}</strong>
                {row.course_code && <span>{row.course_code}</span>}
              </div>
              {row.action && <span className={`${styles.badge} ${styles[row.action] ?? ''}`}>{labels[row.action][labelIndex]}</span>}
              <div className={styles.rowDetail}><RowDetail row={row} /></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
