import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocale } from '../../i18n/LocaleProvider';
import { applyReport, downloadRejects, loadReport, repairReport, RequestError, uploadCsv } from './import-api';
import type { ImportError, RepairEvent, RepairOperation, Report, ReportGroup } from './import-api';
import { ImportReport } from './review/ImportReport';
import { UploadCard } from './upload/UploadCard';
import styles from './ImportWorkspace.module.css';

type Stage = 'upload' | 'preview' | 'apply' | 'repair' | 'page' | 'download';

export function ImportWorkspace({ toolbar }: { toolbar: ReactNode }) {
  const { t } = useLocale();
  const reportHeading = useRef<HTMLHeadingElement>(null);
  const requestPending = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [snapshot, setSnapshot] = useState(false);
  const [course, setCourse] = useState('');
  const [heldForCourse, setHeldForCourse] = useState(false);
  const [stage, setStage] = useState<Stage | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<ImportError | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [filter, setFilter] = useState('');
  const [repairEvent, setRepairEvent] = useState<RepairEvent | null>(null);
  const reportId = report?.id;
  const applied = report?.applied;
  const errorMessage = error ? t(error.key, error.args) : '';

  useLayoutEffect(() => {
    if (reportId) reportHeading.current?.focus();
  }, [reportId, applied]);

  function start(next: Stage) {
    if (requestPending.current) return false;
    requestPending.current = true;
    setStage(next);
    return true;
  }

  function finish() {
    requestPending.current = false;
    setStage(null);
  }

  async function preview(next: File) {
    const scope = snapshot ? course.trim() : '';
    if (snapshot && !scope) {
      setHeldForCourse(true);
      setError({ key: 'error.course_required' });
      return;
    }
    if (!start('upload')) return;

    setHeldForCourse(false);
    setError(null);
    setProgress(null);
    try {
      setReport(await uploadCsv(next, scope, setProgress, () => setStage('preview')));
      setFilter('');
      setRepairEvent(null);
    } catch (failure) {
      setError(failure instanceof RequestError ? failure.detail : { key: 'error.upload' });
    } finally {
      finish();
    }
  }

  function choose(files: FileList | File[]) {
    if (requestPending.current) return false;
    setFile(null);
    setHeldForCourse(false);
    if (files.length !== 1) {
      setError({ key: 'error.one_file' });
      return false;
    }
    const next = files[0];
    if (!next.name.toLowerCase().endsWith('.csv')) {
      setError({ key: /\.(xlsx?|ods)$/i.test(next.name) ? 'error.spreadsheet' : 'error.extension' });
      return false;
    }
    if (next.size > 64 * 1024 * 1024) {
      setError({ key: 'error.file_too_large' });
      return false;
    }
    setFile(next);
    void preview(next);
    return snapshot && !course.trim();
  }

  async function changePage(page: number, nextFilter: string, group?: ReportGroup) {
    if (!report || !start('page')) return;
    setError(null);
    try {
      const groupPages = group && report.groups ? {
        review: report.groups.review.page,
        ready: report.groups.ready.page,
        [group]: page,
      } : undefined;
      setReport(await loadReport(report.id, groupPages ? 1 : page, nextFilter, groupPages));
      setFilter(nextFilter);
    } catch (failure) {
      setError(failure instanceof RequestError ? failure.detail : { key: 'error.page' });
    } finally {
      finish();
    }
  }

  async function apply() {
    if (!report || !report.summary.token || !start('apply')) return;
    setError(null);
    try {
      setReport(await applyReport(report.id, report.summary.token));
      setFilter('');
      setRepairEvent(null);
    } catch (failure) {
      if (!(failure instanceof RequestError) || failure.status === 409 || failure.status === 0) {
        try {
          setReport(await loadReport(report.id));
          setFilter('');
        } catch {
          setError({ key: 'error.outcome' });
          return;
        }
      }
      setError(failure instanceof RequestError ? failure.detail : { key: 'error.apply' });
    } finally {
      finish();
    }
  }

  async function repair(operation: RepairOperation) {
    if (!report || !report.summary.token || !start('repair')) return;
    setError(null);
    setRepairEvent(null);
    try {
      const next = await repairReport(report.id, report.summary.token, operation);
      setReport(next);
      setFilter('');
      setRepairEvent(next.repair_event ?? null);
    } catch (failure) {
      if (!(failure instanceof RequestError) || failure.status === 409 || failure.status === 0) {
        try {
          setReport(await loadReport(report.id));
          setFilter('');
        } catch {
          setError({ key: 'error.repair_refresh' });
          return;
        }
      }
      setError(failure instanceof RequestError ? failure.detail : { key: 'error.repair_refresh' });
    } finally {
      finish();
    }
  }

  function reset() {
    setReport(null);
    setFile(null);
    setHeldForCourse(false);
    setFilter('');
    setRepairEvent(null);
    setError(null);
    setSnapshot(false);
    setCourse('');
  }

  async function download() {
    if (!report || !start('download')) return;
    setError(null);
    try {
      const url = URL.createObjectURL(await downloadRejects(report.id));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'rejects.csv';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      setError(failure instanceof RequestError ? failure.detail : { key: 'error.request_failed' });
    } finally {
      finish();
    }
  }

  return (
    <main className={`${styles.workspace} ${report ? styles.workspaceReview : styles.workspaceUpload}`}>
      <div className={styles.workspaceToolbar}>
        {report && <span className={styles.workspaceName}>{t('app.title')}</span>}
        {toolbar}
      </div>
      {report ? <ImportReport
        report={report} filter={filter} stage={stage === 'upload' || stage === 'preview' ? null : stage}
        error={errorMessage} heading={reportHeading} onReset={reset}
        onApply={() => void apply()} onPage={(page, nextFilter, group) => void changePage(page, nextFilter, group)}
        onDownload={() => void download()}
        repairEvent={repairEvent} onRepair={(operation) => void repair(operation)}
      /> : <UploadCard
        file={file} stage={stage === 'upload' || stage === 'preview' ? stage : null} percent={progress}
        error={errorMessage} snapshot={snapshot} course={course} heldForCourse={heldForCourse}
        onSelect={choose} onRetry={() => { if (file) void preview(file); }}
        onSnapshot={setSnapshot} onCourse={setCourse}
      />}
    </main>
  );
}
