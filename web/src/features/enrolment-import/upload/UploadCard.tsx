import { useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import { Button } from '../../../components/ui/Button';
import { Notice } from '../../../components/ui/Notice';
import { CsvDropZone } from './CsvDropZone';
import { PasteCsvForm } from './PasteCsvForm';
import { SnapshotOptionsForm } from './SnapshotOptionsForm';
import styles from './UploadCard.module.css';

type UploadProps = {
  file: File | null;
  stage: 'upload' | 'preview' | null;
  percent: number | null;
  error: string;
  snapshot: boolean;
  course: string;
  heldForCourse: boolean;
  onSelect: (files: FileList | File[]) => boolean;
  onRetry: () => void;
  onSnapshot: (value: boolean) => void;
  onCourse: (value: string) => void;
};

export function UploadCard({
  file, stage, percent, error, snapshot, course, heldForCourse, onSelect, onRetry, onSnapshot, onCourse,
}: UploadProps) {
  const courseInput = useRef<HTMLInputElement>(null);
  const [showPaste, setShowPaste] = useState(false);
  const [showOptions, setShowOptions] = useState(snapshot);
  const [paste, setPaste] = useState('');
  const busy = stage !== null;
  const status = stage === 'preview' ? 'Preparing preview…' : 'Uploading CSV…';

  function select(files: FileList | File[]) {
    if (busy) return;
    setShowPaste(false);
    if (onSelect(files)) {
      setShowOptions(true);
      requestAnimationFrame(() => courseInput.current?.focus());
    }
  }

  return (
    <section className={styles.uploadCard} aria-labelledby="upload-title">
      <header className={styles.uploadHeading}>
        <h1 id="upload-title">Enrolment Sync</h1>
        <p>Upload enrolments and review what will change.</p>
      </header>

      <CsvDropZone file={file} busy={busy} onSelect={select} />

      {busy && <div className={styles.uploadProgress}>
        <div className={styles.progressLabel} role="status">{status}{stage === 'upload' && percent !== null && <b>{percent}%</b>}</div>
        <progress className={styles.progress} max={100} value={stage === 'upload' ? percent ?? undefined : undefined} aria-label={status} />
      </div>}

      {error && <div className={styles.uploadError}>
        <Notice tone="error" className={styles.errorNotice}>{error}</Notice>
        {file && !busy && !heldForCourse &&
          <Button variant="secondary" onClick={onRetry}>Retry upload</Button>}
      </div>}

      <div className={styles.uploadOptions}>
        <Button variant="text" aria-expanded={showPaste} aria-controls="paste-panel"
          disabled={busy} onClick={() => setShowPaste(!showPaste)}>Paste CSV</Button>
        <Button variant="text" aria-expanded={showOptions} aria-controls="options-panel"
          disabled={busy} onClick={() => setShowOptions(!showOptions)}>
          Import options
          <HugeiconsIcon icon={ArrowDown01Icon} size={14} strokeWidth={1.7} aria-hidden="true" focusable="false"
            className={showOptions ? styles.expandedChevron : undefined} />
        </Button>
      </div>

      {showPaste && <PasteCsvForm busy={busy} paste={paste} onPasteChange={setPaste} onSelect={(next) => select([next])} />}
      {showOptions && <SnapshotOptionsForm
        busy={busy} snapshot={snapshot} course={course} courseInput={courseInput}
        heldForCourse={heldForCourse} hasFile={file !== null}
        onRetry={onRetry} onSnapshot={onSnapshot} onCourse={onCourse}
      />}
    </section>
  );
}
