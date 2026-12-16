import type { Report } from '../import-api';
import { Button } from '../../../components/ui/Button';
import { Notice } from '../../../components/ui/Notice';
import { useLocale } from '../../../i18n/LocaleProvider';
import { actionKey, actions, reasonKey } from './report-labels';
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
  const { t, plural, number, percentage } = useLocale();
  const synced = summary.actions.create + summary.actions.update + summary.actions.unchanged;
  const percent = summary.total === 0 ? 0 : synced === summary.total ? 100
    : Math.min(99.9, Math.round(1000 * synced / summary.total) / 10);
  const issues = Object.entries(summary.issues);
  const resolvedOnly = issues.length === 1 && issues[0][0] === 'role_conflict_resolved';

  return (
    <div className={styles.reviewSummary}>
      <p className={styles.summaryLine}>
        {summary.total === 0 ? t('report.empty') : <>
          <strong>{t(applied ? 'report.synced' : 'report.ready', { synced, total: summary.total })}</strong>
          <span className={styles.percentage}>{percentage.format(percent / 100)}</span>
        </>}
      </p>
      <div className={styles.metrics}>
        {actions.map((action) => <div key={action} className={`${styles.metric} ${styles[action] ?? ''}`}>
          <strong>{number.format(summary.actions[action])}</strong>
          <span>{t(actionKey(action, applied))}</span>
        </div>)}
      </div>
      {issues.length > 0 && <div className={styles.issueBox}>
        <strong>{needsFix > 0 ? plural('report.attention', needsFix)
          : t(resolvedOnly ? 'report.skipped_rows' : 'report.review')}</strong>
        <div className={styles.issueLinks}>
          {issues.map(([reason, count]) =>
            <button type="button" key={reason} className={styles.issueFilter} disabled={busy}
              aria-pressed={filter === `reason:${reason}`} onClick={() => onPage(1, `reason:${reason}`)}>
              {t('report.issue_count', { count, issue: t(reasonKey(reason)) })}
            </button>,
          )}
        </div>
      </div>}
      {summary.snapshot && <Notice tone="warning">
        <strong>{t('snapshot.title', { course: summary.snapshot.course })}</strong>
        <p>{summary.snapshot.blocked
          ? t('snapshot.blocked')
          : plural(applied ? 'snapshot.applied' : 'snapshot.preview', summary.snapshot.count)}</p>
        {summary.snapshot.count > 0 && <Button variant="text" disabled={busy}
          onClick={() => onPage(1, 'view:suspensions')}>{t('snapshot.affected')}</Button>}
      </Notice>}
    </div>
  );
}
