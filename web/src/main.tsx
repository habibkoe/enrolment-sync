import { useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { applyReport, loadReport, RequestError, uploadCsv } from './import-api';
import type { Report } from './import-api';
import { ImportReport } from './import-report';
import { ThemeControl } from './theme-control';
import { UploadCard } from './upload-card';
import '@fontsource-variable/instrument-sans';
import './styles.css';

type Stage = 'upload' | 'preview' | 'apply' | 'page';

function App() {
  const reportHeading = useRef<HTMLHeadingElement>(null);
  const requestPending = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [snapshot, setSnapshot] = useState(false);
  const [course, setCourse] = useState('');
  const [heldForCourse, setHeldForCourse] = useState(false);
  const [stage, setStage] = useState<Stage | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [report, setReport] = useState<Report | null>(null);
  const [filter, setFilter] = useState('');
  const reportId = report?.id;
  const applied = report?.applied;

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
      setError('Enter the course code to preview this CSV as a complete list.');
      return;
    }
    if (!start('upload')) return;

    setHeldForCourse(false);
    setError('');
    setProgress(null);
    try {
      setReport(await uploadCsv(next, scope, setProgress, () => setStage('preview')));
      setFilter('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Upload failed. Try again.');
    } finally {
      finish();
    }
  }

  function choose(files: FileList | File[]) {
    if (requestPending.current) return false;
    setFile(null);
    setHeldForCourse(false);
    if (files.length !== 1) {
      setError('Choose one CSV file at a time.');
      return false;
    }
    const next = files[0];
    if (!next.name.toLowerCase().endsWith('.csv')) {
      setError(/\.(xlsx?|ods)$/i.test(next.name)
        ? 'Export this spreadsheet as UTF-8 CSV, then upload the CSV.'
        : 'Choose a file ending in .csv.');
      return false;
    }
    if (next.size > 64 * 1024 * 1024) {
      setError('Choose a CSV up to 64 MiB.');
      return false;
    }
    setFile(next);
    void preview(next);
    return snapshot && !course.trim();
  }

  async function changePage(page: number, nextFilter: string) {
    if (!report || !start('page')) return;
    try {
      setReport(await loadReport(report.id, page, nextFilter));
      setFilter(nextFilter);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not open the report page.');
    } finally {
      finish();
    }
  }

  async function apply() {
    if (!report || !report.summary.token || !start('apply')) return;
    setError('');
    try {
      setReport(await applyReport(report.id, report.summary.token));
      setFilter('');
    } catch (failure) {
      if (!(failure instanceof RequestError) || failure.status === 409 || failure.status === 0) {
        try {
          setReport(await loadReport(report.id));
          setFilter('');
        } catch {
          setError('Could not confirm the outcome. Check the connection and reload the report before retrying.');
          return;
        }
      }
      setError(failure instanceof Error ? failure.message : 'Apply failed.');
    } finally {
      finish();
    }
  }

  function reset() {
    setReport(null);
    setFile(null);
    setHeldForCourse(false);
    setFilter('');
    setError('');
    setSnapshot(false);
    setCourse('');
  }

  return (
    <main className={report ? 'workspace workspace-review' : 'workspace workspace-upload'}>
      <div className="workspace-toolbar">
        {report && <span className="workspace-name">Enrolment Sync</span>}
        <ThemeControl />
      </div>
      {report ? <ImportReport
        report={report} filter={filter} stage={stage === 'apply' || stage === 'page' ? stage : null}
        error={error} heading={reportHeading} onReset={reset}
        onApply={() => void apply()} onPage={(page, nextFilter) => void changePage(page, nextFilter)}
      /> : <UploadCard
        file={file} stage={stage === 'upload' || stage === 'preview' ? stage : null} percent={progress}
        error={error} snapshot={snapshot} course={course} heldForCourse={heldForCourse}
        onSelect={choose} onRetry={() => { if (file) void preview(file); }}
        onSnapshot={setSnapshot} onCourse={setCourse}
      />}
    </main>
  );
}

const root = document.getElementById('root');
if (root === null) throw new Error('Missing application root.');
createRoot(root).render(<App />);
