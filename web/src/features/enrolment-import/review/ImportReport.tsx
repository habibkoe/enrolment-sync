import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowRight01Icon, Download01Icon, File01Icon } from '@hugeicons/core-free-icons';
import { Button, ButtonLink } from '../../../components/ui/Button';
import { Notice } from '../../../components/ui/Notice';
import { useLocale } from '../../../i18n/LocaleProvider';
import { rejectsUrl } from '../import-api';
import type { RepairEvent, RepairOperation, Report, ReportGroup, ReportPage } from '../import-api';
import { ReportPagination } from './ReportPagination';
import { ReportRows } from './ReportRows';
import { ReportSummary } from './ReportSummary';
import { actionKey, actions, reasonKey, requiresCorrection } from './report-labels';
import styles from './ImportReport.module.css';

const statusKeys = {
  apply: 'report.applying', repair: 'report.repairing', page: 'report.loading', download: 'report.downloading',
} as const;

type ReportProps = {
  report: Report;
  filter: string;
  stage: keyof typeof statusKeys | null;
  error: string;
  heading: Ref<HTMLHeadingElement>;
  onReset: () => void;
  onApply: () => void;
  onPage: (page: number, filter: string, group?: ReportGroup) => void;
  onDownload: () => void;
  repairEvent: RepairEvent | null;
  onRepair: (operation: RepairOperation) => void;
};

const readyActions = ['create', 'update', 'unchanged'] as const;
const reviewActions = ['skip', 'conflict'] as const;

function PreviewGroup({ group, count, data, busy, onPage, fixAll, onRepair, resolvedOnly }: {
  group: ReportGroup;
  count: number;
  data: ReportPage;
  busy: boolean;
  onPage: (page: number, filter?: string) => void;
  fixAll?: ReactNode;
  onRepair: ReportProps['onRepair'];
  resolvedOnly?: boolean;
}) {
  const { t, plural } = useLocale();
  const [open, setOpen] = useState(group === 'review');
  const contentId = useId();
  const countId = useId();
  const title = t(group === 'ready' ? 'report.group_ready'
    : resolvedOnly ? 'report.skipped_rows' : 'report.group_review');

  return (
    <section className={styles.previewGroup}>
      <div className={styles.groupHeader} data-open={open}>
        <h2>
          <button type="button" className={styles.groupToggle} aria-expanded={open}
            aria-controls={contentId} aria-describedby={countId} onClick={() => setOpen(!open)}>
            {title}
          </button>
        </h2>
        {fixAll}
        <span id={countId} className={styles.groupCount}>{plural('report.group_count', count)}</span>
        <HugeiconsIcon icon={ArrowRight01Icon} className={styles.groupArrow} size={17}
          aria-hidden="true" focusable="false" />
      </div>
      <div id={contentId} className={styles.groupBody} hidden={!open}>
        <ReportRows key={data.page} rows={data.rows} loading={busy} label={title} onRepair={onRepair}
          onRelated={(line) => onPage(1, `related:${line}`)} />
        <ReportPagination page={data.page} pages={data.pages} busy={busy}
          label={t('report.group_pages', { group: title })} onPage={onPage} />
      </div>
    </section>
  );
}

export function ImportReport({
  report, filter, stage, error, heading, onReset, onApply, onPage, onDownload, repairEvent, onRepair,
}: ReportProps) {
  const { t, plural } = useLocale();
  const { summary, applied, groups } = report;
  const busy = stage !== null;
  const repairStatus = useRef<HTMLParagraphElement>(null);
  const conflictHeading = useRef<HTMLHeadingElement>(null);
  const showingRelated = filter.startsWith('related:');
  const resolvingConflict = showingRelated && !applied;
  useLayoutEffect(() => {
    if (repairEvent) repairStatus.current?.focus();
  }, [repairEvent]);
  useLayoutEffect(() => {
    if (showingRelated) conflictHeading.current?.focus();
  }, [filter, showingRelated]);
  const issues = Object.entries(summary.issues);
  const needsFix = issues
    .filter(([reason]) => requiresCorrection.has(reason))
    .reduce((total, [, count]) => total + count, 0);
  const showSuspensions = filter === 'view:suspensions';
  const readyCount = summary.actions.create + summary.actions.update + summary.actions.unchanged;
  const reviewCount = summary.total - readyCount;
  const resolvedOnly = reviewCount > 0 && reviewCount === summary.issues.role_conflict_resolved;
  const eligible = summary.repair?.eligible ?? 0;
  const repaired = summary.repair?.fixed ?? 0;
  const fixAll = !applied && eligible > 0 && <Button variant="secondary" className={styles.compactFix} disabled={busy}
    onClick={() => onRepair({ mode: 'all' })}>{t('report.fix_all', { count: eligible })}</Button>;
  const emptyPreview = !applied && !filter && summary.total === 0;
  const showingReview = showingRelated || filter.startsWith('reason:') || filter === 'action:skip' || filter === 'action:conflict'
    || (!filter && reviewCount > 0);
  const singleTitle = t(showingReview ? resolvedOnly ? 'report.skipped_rows' : 'report.group_review' : 'report.group_ready');
  const actionOptions = (options: typeof actions | typeof readyActions | typeof reviewActions) =>
    options.map((action) => <option key={action} value={`action:${action}`}>{t(actionKey(action, applied))}</option>);
  const reasonOptions = issues.map(([reason]) =>
    <option key={reason} value={`reason:${reason}`}>{t(reasonKey(reason))}</option>,
  );
  const filterControl = (
    <label className={styles.reportFilter}>
      {t('report.filter')}
      <select value={filter} disabled={busy} onChange={(event) => onPage(1, event.target.value)}>
        <option value="">{t('report.all')}</option>
        {applied ? <>{actionOptions(actions)}{reasonOptions}</> : <>
          <optgroup label={t('report.group_ready')}>{actionOptions(readyActions)}</optgroup>
          <optgroup label={t(resolvedOnly ? 'report.skipped_rows' : 'report.group_review')}>
            {actionOptions(reviewActions)}{reasonOptions}
          </optgroup>
        </>}
        {summary.snapshot && <option value="view:suspensions">{t('report.suspensions')}</option>}
        {repaired > 0 && <option value="view:fixed">{t('report.view_fixed')}</option>}
        {showingRelated && <option value={filter}>
          {t(resolvingConflict ? 'report.resolve_role_conflict' : 'report.related_conflicts')}
        </option>}
      </select>
    </label>
  );

  return (
    <section className={styles.reviewPanel} aria-labelledby="report-title">
      <header className={styles.reviewHeader}>
        <div className={styles.reviewTitle}>
          <span className={styles.reportIcon}>
            <HugeiconsIcon icon={File01Icon} size={23} strokeWidth={1.65} aria-hidden="true" focusable="false" />
          </span>
          <div>
            <h1 id="report-title" ref={heading} tabIndex={-1}>{t(applied ? 'report.results' : 'report.preview')}</h1>
            <p className={styles.reportFile}>{report.file}</p>
          </div>
        </div>
        <Button variant="secondary" disabled={busy} onClick={onReset}>
          {t(applied ? 'report.another' : 'report.change')}
        </Button>
      </header>

      {error && <Notice tone="error">{error}</Notice>}

      <ReportSummary summary={summary} applied={applied} filter={filter} busy={busy} needsFix={needsFix} onPage={onPage} />

      {!applied && (repairEvent || summary.repair?.can_undo || repaired > 0) && <div className={styles.repairNotice}>
        <p ref={repairStatus} tabIndex={-1} role="status">
          {repairEvent?.mode === 'undo' && t('report.repair_undone')}
          {repairEvent?.mode === 'edit' && (repairEvent.reason
            ? t('report.edit_still_review', { reason: t(reasonKey(repairEvent.reason)) }) : t('report.edit_saved'))}
          {repairEvent?.mode === 'choose_role' && repairEvent.line !== undefined
            && t('report.role_choice_saved', { line: repairEvent.line })}
          {repairEvent && (repairEvent.mode === 'all' || repairEvent.mode === 'fix') && <>
            {needsFix > 0 ? t('report.repair_progress', {
              fixed: plural('report.fixed_count', repairEvent.count),
              remaining: plural('report.remaining_count', needsFix),
            }) : plural('report.fixed_count', repairEvent.count)}
          </>}
          {!repairEvent && repaired > 0 && plural('report.fixed_count', repaired)}
        </p>
        {repaired > 0 && <Button variant="secondary" disabled={busy} onClick={() => onPage(1, 'view:fixed')}>
          {t('report.view_fixed')}
        </Button>}
        {summary.repair?.can_undo && <Button variant="secondary" disabled={busy}
          onClick={() => onRepair({ mode: 'undo' })}>{t('report.repair_undo')}</Button>}
      </div>}

      <div className={applied ? styles.reviewActions : styles.previewActions}>
        {applied && needsFix > 0 && <ButtonLink variant="secondary" href={rejectsUrl(report.id)}
          download aria-disabled={busy} onClick={(event) => {
            event.preventDefault();
            if (!busy) onDownload();
          }}>
          <HugeiconsIcon icon={Download01Icon} size={17} strokeWidth={1.75} aria-hidden="true" focusable="false" />
          {t('report.download')}
        </ButtonLink>}
        {!applied && <Button variant="primary" disabled={busy || !summary.token || summary.total === 0}
          onClick={onApply}>
          {summary.snapshot && summary.snapshot.count > 0
            ? t('report.apply_suspend', { count: summary.snapshot.count }) : t('report.apply')}
        </Button>}
        {!applied && !emptyPreview && filterControl}
        {stage && <span className={styles.actionStatus} role="status">
          {t(statusKeys[stage])}
        </span>}
      </div>

      {!emptyPreview && <>
        {(applied || showSuspensions || !groups) && <div className={styles.listHeading}>
          {applied || showSuspensions ? <h2>{t(showSuspensions ? 'report.suspension_details' : 'report.details')}</h2>
            : <h2 className={styles.flatGroupHeading} ref={resolvingConflict ? conflictHeading : undefined}
              tabIndex={resolvingConflict ? -1 : undefined}>
              {filter === 'view:fixed' ? t('report.view_fixed')
                : resolvingConflict ? t('report.resolve_role_conflict') : singleTitle}
              {!filter && <span className={styles.groupCount}>{plural('report.group_count', summary.total)}</span>}
            </h2>}
          {applied && filterControl}
          {!applied && showingReview && !resolvingConflict && fixAll}
        </div>}
        {resolvingConflict && report.rows.length > 0 && <p className={styles.muted}>
          {t('report.role_conflict_choice_help')}
        </p>}
        {groups && !filter ? (
          <div className={styles.previewGroups} key={report.id} tabIndex={0} role="region" aria-label={t('report.rows')}>
            <PreviewGroup group="review" count={reviewCount} data={groups.review}
              busy={busy} onPage={(page, nextFilter) => onPage(page, nextFilter ?? '', nextFilter ? undefined : 'review')}
              fixAll={fixAll} onRepair={onRepair} resolvedOnly={resolvedOnly} />
            <PreviewGroup group="ready" count={readyCount} data={groups.ready}
              busy={busy} onPage={(page) => onPage(page, '', 'ready')} onRepair={onRepair} />
          </div>
        ) : <>
          <ReportRows key={`${filter}:${report.page}`} rows={report.rows} applied={applied}
            showSuspensions={showSuspensions} loading={busy} onRepair={onRepair} resolvingConflict={resolvingConflict}
            onRelated={showingRelated ? undefined : (line) => onPage(1, `related:${line}`)} />
          <ReportPagination page={report.page} pages={report.pages} busy={busy} onPage={(page) => onPage(page, filter)} />
        </>}
      </>}
    </section>
  );
}
