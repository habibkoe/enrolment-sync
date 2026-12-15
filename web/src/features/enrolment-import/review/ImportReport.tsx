import type { Ref } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Download01Icon, File01Icon } from '@hugeicons/core-free-icons';
import { Button, ButtonLink } from '../../../components/ui/Button';
import { Notice } from '../../../components/ui/Notice';
import type { Report } from '../import-api';
import { ReportPagination } from './ReportPagination';
import { ReportRows } from './ReportRows';
import { ReportSummary } from './ReportSummary';
import { actions, labels, number, reasons, requiresCorrection } from './report-labels';
import styles from './ImportReport.module.css';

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
            <h1 id="report-title" ref={heading} tabIndex={-1}>{applied ? 'Import results' : 'Import preview'}</h1>
            <p className={styles.reportFile}>{report.file}</p>
          </div>
        </div>
        <Button variant="secondary" type="button" disabled={busy} onClick={onReset}>
          {applied ? 'Import another CSV' : 'Change file'}
        </Button>
      </header>

      {error && <Notice tone="error">{error}</Notice>}

      <ReportSummary summary={summary} applied={applied} filter={filter} busy={busy} needsFix={needsFix} onPage={onPage} />

      <div className={styles.reviewActions}>
        {applied && needsFix > 0 && <ButtonLink variant="secondary" href={`/api/imports/${report.id}/rejects`}>
          <HugeiconsIcon icon={Download01Icon} size={17} strokeWidth={1.75} aria-hidden="true" focusable="false" />
          Download rejects.csv
        </ButtonLink>}
        {!applied && <Button type="button" variant="primary" disabled={busy || !summary.token || summary.total === 0}
          onClick={onApply}>
          {summary.snapshot && summary.snapshot.count > 0 ? `Apply and suspend ${number.format(summary.snapshot.count)}` : 'Apply import'}
        </Button>}
        {stage && <span className={styles.actionStatus} role="status">{stage === 'apply' ? 'Applying changes…' : 'Loading rows…'}</span>}
      </div>

      <div className={styles.listHeading}>
        <h2>{showSuspensions ? 'Enrolments affected by suspension' : 'Row details'}</h2>
        <label>Filter <select value={filter} disabled={busy} onChange={(event) => onPage(1, event.target.value)}>
          <option value="">All rows</option>
          {actions.map((action) => <option key={action} value={`action:${action}`}>{labels[action][labelIndex]}</option>)}
          {issues.map(([reason]) => <option key={reason} value={`reason:${reason}`}>{reasons[reason]?.[0] ?? reason}</option>)}
          {summary.snapshot && <option value="view:suspensions">Suspensions</option>}
        </select></label>
      </div>
      <ReportRows report={report} showSuspensions={showSuspensions} loading={stage === 'page'} />
      <ReportPagination page={report.page} pages={report.pages} busy={busy} onPage={(page) => onPage(page, filter)} />
    </section>
  );
}
