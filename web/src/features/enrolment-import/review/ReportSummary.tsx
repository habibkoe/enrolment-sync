import type { Report } from '../import-api';
import { Button } from '../../../components/ui/Button';
import { Notice } from '../../../components/ui/Notice';
import { actions, labels, number, reasons } from './report-labels';
import styles from './ImportReport.module.css';

type ReportSummaryProps = {
  summary: Report['summary'];
  applied: boolean;
  filter: string;
  busy: boolean;
  needsFix: number;
  onPage: (page: number, filter: string) => void;
};

export function ReportSummary({ summary, applied, filter, busy, needsFix, onPage }: ReportSummaryProps) {
  const labelIndex = applied ? 1 : 0;
  const synced = summary.actions.create + summary.actions.update + summary.actions.unchanged;
  const percent = summary.total === 0 ? 0 : synced === summary.total ? 100
    : Math.min(99.9, Math.round(1000 * synced / summary.total) / 10);
  const issues = Object.entries(summary.issues);

  return (
    <div className={styles.reviewSummary}>
      <p className={styles.summaryLine}>
        {summary.total === 0 ? 'This CSV has no data rows.' : <>
          <strong>{number.format(synced)} of {number.format(summary.total)} rows</strong>
          {' '}{applied ? 'synchronised' : 'ready to synchronise'}
          <span className={styles.percentage}>{number.format(percent)}%</span>
        </>}
      </p>
      <div className={styles.metrics}>
        {actions.map((action) => <div key={action} className={`${styles.metric} ${styles[action] ?? ''}`}>
          <strong>{number.format(summary.actions[action])}</strong>
          <span>{labels[action][labelIndex]}</span>
        </div>)}
      </div>
      {issues.length > 0 && <div className={styles.issueBox}>
        <strong>{needsFix > 0 ? `${number.format(needsFix)} rows need attention` : 'Rows to review'}</strong>
        <div className={styles.issueLinks}>
          {issues.map(([reason, count]) =>
            <button type="button" key={reason} className={styles.issueFilter} disabled={busy}
              aria-pressed={filter === `reason:${reason}`} onClick={() => onPage(1, `reason:${reason}`)}>
              {number.format(count)} {reasons[reason]?.[0] ?? reason}
            </button>,
          )}
        </div>
      </div>}
      {summary.snapshot && <Notice tone="warning">
        <strong>Complete list for {summary.snapshot.course}</strong>
        <p>{summary.snapshot.blocked
          ? 'Suspension is blocked. Provide a non-empty CSV with valid, non-conflicting rows for the selected course.'
          : `${number.format(summary.snapshot.count)} active enrolments missing from the CSV ${applied ? 'were' : 'will be'} suspended.`}</p>
        {summary.snapshot.count > 0 && <Button variant="text" type="button" disabled={busy}
          onClick={() => onPage(1, 'view:suspensions')}>Review affected enrolments</Button>}
      </Notice>}
    </div>
  );
}
