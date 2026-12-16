import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import { useLocale } from '../../../i18n/LocaleProvider';
import { isMessageKey } from '../../../i18n/translator';
import { Button } from '../../../components/ui/Button';
import type { RepairOperation, Row } from '../import-api';
import { actionKey, fieldKey, reasonKey } from './report-labels';
import styles from './ImportReport.module.css';

function RowDetail({ row }: { row: Row }) {
  const { t, plural } = useLocale();
  const issue = row.reason && row.reason !== 'ok' ? row.reason : null;
  const changes = Object.entries(row.changes ?? {});
  const repairs = Object.entries(row.repair ?? {});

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
        {row.role && <p>{t('report.conflict_role', { role: t(`role.${row.role}`) })}</p>}
        {row.repair_hint && <p>{t(row.repair_hint === 'collision' ? 'report.fix_collision' : 'report.fix_stale')}</p>}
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
      {repairs.length > 0 && <details className={styles.rowChanges}>
        <summary>{t('report.repair_details')}
          <HugeiconsIcon icon={ArrowDown01Icon} size={14} aria-hidden="true" focusable="false" />
        </summary>
        <dl>
          {repairs.map(([field, value]) => <div key={field}>
            <dt>{t(fieldKey(field))}</dt>
            <dd>{t('report.change_value', {
              before: value.before || t('report.empty_value'),
              after: value.after || t('report.empty_value'),
            })}</dd>
          </div>)}
        </dl>
      </details>}
    </>
  );
}

const choiceKeys = {
  role: ['role.student', 'role.teacher', 'role.assistant'],
  status: ['status.active', 'status.suspended'],
} as const;

function EditField({ line, field, current, busy, onRepair }: {
  line: number;
  field: string;
  current: string;
  busy: boolean;
  onRepair: (operation: RepairOperation) => void;
}) {
  const { t } = useLocale();
  const [value, setValue] = useState(current);
  const choices = field === 'role' || field === 'status' ? choiceKeys[field] : null;
  const listedValue = choices?.some((key) => key.endsWith(`.${value}`));
  return (
    <form className={styles.editField} onSubmit={(event) => {
      event.preventDefault();
      if (!busy && current !== value) onRepair({ mode: 'edit', line, field, value });
    }}>
      <label>
        <span>{t(fieldKey(field))}</span>
        {choices ? <select value={listedValue ? value : ''} disabled={busy} required
          onChange={(event) => setValue(event.target.value)}>
          <option value="" disabled>{current || t('report.select_value')}</option>
          {choices.map((key) => <option key={key} value={key.split('.')[1]}>{t(key)}</option>)}
        </select> : <input value={value} disabled={busy} maxLength={16384}
          onChange={(event) => setValue(event.target.value)} />}
      </label>
      <Button type="submit" variant="secondary" className={styles.saveEdit}
        disabled={busy || current === value}>{t('report.save_edit')}</Button>
    </form>
  );
}

type ReportRowsProps = {
  rows: Row[];
  applied?: boolean;
  showSuspensions?: boolean;
  loading: boolean;
  label?: string;
  onRepair: (operation: RepairOperation) => void;
  onRelated?: (line: number) => void;
};

export function ReportRows({ rows, applied = false, showSuspensions, loading, label, onRepair, onRelated }: ReportRowsProps) {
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
              <div className={styles.rowBadges}>
                {row.action && <span className={`${styles.badge} ${styles[row.action] ?? ''}`}>{t(actionKey(row.action, applied))}</span>}
                {row.repaired && row.repair && [...new Set(Object.values(row.repair).map(({ kind }) => kind))]
                  .map((kind) => <span key={kind} className={`${styles.badge} ${styles.repairBadge}`}>
                    {t(kind === 'manual' ? 'report.repair_manual' : 'report.repair_auto')}
                  </span>)}
              </div>
              <div className={styles.rowDetail}>
                <RowDetail row={row} />
                {row.reason === 'role_conflict_in_file' && row.line !== undefined && onRelated && <Button
                  variant="text" disabled={loading} onClick={() => {
                    if (row.line !== undefined) onRelated(row.line);
                  }}>{t('report.related_conflicts')}</Button>}
                {!applied && row.line !== undefined && (row.can_fix || row.edit) && <div className={styles.rowRepair}>
                  {row.can_fix && <Button variant="secondary" className={styles.compactFix} disabled={loading} onClick={() => {
                    if (row.line !== undefined) onRepair({ mode: 'fix', line: row.line });
                  }}>{t('report.fix')}</Button>}
                  {row.edit && <details className={styles.rowChanges}>
                    <summary>{t('report.edit_here')}
                      <HugeiconsIcon icon={ArrowDown01Icon} size={14} aria-hidden="true" focusable="false" />
                    </summary>
                    {Object.entries(row.edit).map(([field, value]) => <EditField key={`${field}:${value}`}
                      line={row.line!} field={field} current={value} busy={loading} onRepair={onRepair} />)}
                  </details>}
                </div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
