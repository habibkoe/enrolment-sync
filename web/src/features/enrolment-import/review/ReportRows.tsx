import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import { useLocale } from '../../../i18n/LocaleProvider';
import { isMessageKey } from '../../../i18n/translator';
import type { Row } from '../import-api';
import { actionKey, fieldKey, reasonKey } from './report-labels';
import styles from './ImportReport.module.css';

function RowDetail({ row }: { row: Row }) {
  const { t, plural } = useLocale();
  const issue = row.reason && row.reason !== 'ok' ? row.reason : null;
  const changes = Object.entries(row.changes ?? {});

  function displayValue(field: string, value: string) {
    const key = `${field}.${value}` as const;
    return (field === 'role' || field === 'status') && isMessageKey(key) ? t(key) : value;
  }

  return (
    <>
      {issue && <div className={styles.rowIssue}>
        <strong>{row.field ? t('report.issue_field', {
          issue: t(reasonKey(issue)),
          field: t(fieldKey(row.field)),
        }) : t(reasonKey(issue))}</strong>
        <p>{t(reasonKey(issue, true))}</p>
      </div>}
      {changes.length > 0 && <details className={styles.rowChanges}>
        <summary>
          {plural('report.changed', changes.length)}
          <HugeiconsIcon icon={ArrowDown01Icon} size={14} aria-hidden="true" focusable="false" />
        </summary>
        <dl>
          {changes.map(([field, value]) =>
            <div key={field}>
              <dt>{t(fieldKey(field))}</dt>
              <dd>{t('report.change_value', {
                before: displayValue(field, value.before),
                after: displayValue(field, value.after),
              })}</dd>
            </div>,
          )}
        </dl>
      </details>}
    </>
  );
}

type ReportRowsProps = {
  rows: Row[];
  applied?: boolean;
  showSuspensions?: boolean;
  loading: boolean;
  label?: string;
};

export function ReportRows({ rows, applied = false, showSuspensions, loading, label }: ReportRowsProps) {
  const { t } = useLocale();

  return (
    <div className={styles.listScroll} tabIndex={0} role="region" aria-label={label ?? t('report.rows')} aria-busy={loading}>
      {rows.length === 0 ? <p className={`${styles.muted} ${styles.empty}`}>{t('report.no_matches')}</p> : (
        <div role="list" aria-label={t(showSuspensions ? 'report.affected' : 'report.csv_rows')} className={styles.rowList}>
          {rows.map((row) => showSuspensions ? (
            <div role="listitem" className={`${styles.importRow} ${styles.suspensionRow}`} key={`${row.email}:${row.course_code}`}>
              <div className={styles.rowIdentity}><strong>{row.email}</strong><span>{row.course_code}</span></div>
              <span className={`${styles.badge} ${styles.skip}`}>{t(applied ? 'report.suspended' : 'report.to_suspend')}</span>
            </div>
          ) : (
            <div role="listitem" className={styles.importRow} key={row.line}>
              {row.line !== undefined && <span className={styles.rowNumber}>
                <span className={styles.screenReaderOnly}>{t('report.row', { line: row.line })}</span>
                <span aria-hidden="true">{t('report.row_number', { line: row.line })}</span>
              </span>}
              <div className={styles.rowIdentity}>
                <strong>{row.email ?? t('report.unavailable')}</strong>
                {row.course_code && <span>{row.course_code}</span>}
              </div>
              {row.action && <span className={`${styles.badge} ${styles[row.action] ?? ''}`}>{t(actionKey(row.action, applied))}</span>}
              <div className={styles.rowDetail}><RowDetail row={row} /></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
