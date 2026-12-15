import type { Ref } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Download01Icon, File01Icon } from '@hugeicons/core-free-icons';
import { Button, ButtonLink } from '../../../components/ui/Button';
import { Notice } from '../../../components/ui/Notice';
import { useLocale } from '../../../i18n/LocaleProvider';
import { rejectsUrl } from '../import-api';
import type { Report } from '../import-api';
import { ReportPagination } from './ReportPagination';
import { ReportRows } from './ReportRows';
import { ReportSummary } from './ReportSummary';
import { actionKey, actions, reasonKey, requiresCorrection } from './report-labels';
import styles from './ImportReport.module.css';

const statusKeys = { apply: 'report.applying', page: 'report.loading', download: 'report.downloading' } as const;

type ReportProps = {
  report: Report;
  filter: string;
  stage: keyof typeof statusKeys | null;
  error: string;
  heading: Ref<HTMLHeadingElement>;
  onReset: () => void;
  onApply: () => void;
  onPage: (page: number, filter: string) => void;
  onDownload: () => void;
};

export function ImportReport({ report, filter, stage, error, heading, onReset, onApply, onPage, onDownload }: ReportProps) {
  const { t } = useLocale();
  const { summary, applied } = report;
  const busy = stage !== null;
  const issues = Object.entries(summary.issues);
  const needsFix = issues
    .filter(([reason]) => requiresCorrection.has(reason))
    .reduce((total, [, count]) => total + count, 0);
  const showSuspensions = filter === 'view:suspensions';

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

      <div className={styles.reviewActions}>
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
        {stage && <span className={styles.actionStatus} role="status">
          {t(statusKeys[stage])}
        </span>}
      </div>

      <div className={styles.listHeading}>
        <h2>{t(showSuspensions ? 'report.suspension_details' : 'report.details')}</h2>
        <label>{t('report.filter')} <select value={filter} disabled={busy} onChange={(event) => onPage(1, event.target.value)}>
          <option value="">{t('report.all')}</option>
          {actions.map((action) => <option key={action} value={`action:${action}`}>{t(actionKey(action, applied))}</option>)}
          {issues.map(([reason]) => <option key={reason} value={`reason:${reason}`}>{t(reasonKey(reason))}</option>)}
          {summary.snapshot && <option value="view:suspensions">{t('report.suspensions')}</option>}
        </select></label>
      </div>
      <ReportRows report={report} showSuspensions={showSuspensions} loading={stage === 'page'} />
      <ReportPagination page={report.page} pages={report.pages} busy={busy} onPage={(page) => onPage(page, filter)} />
    </section>
  );
}
