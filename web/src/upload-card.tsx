import { useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon, CloudUploadIcon } from '@hugeicons/core-free-icons';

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
  const input = useRef<HTMLInputElement>(null);
  const courseInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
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
    <section className="upload-card" aria-labelledby="upload-title">
      <header className="upload-heading">
        <h1 id="upload-title">Enrolment Sync</h1>
        <p>Upload enrolments and review what will change.</p>
      </header>

      <input type="file" accept=".csv,text/csv" ref={input} hidden onChange={(event) => {
        if (event.currentTarget.files?.length) select(event.currentTarget.files);
        event.currentTarget.value = '';
      }} />

      <button
        type="button"
        className={`drop-zone${dragging ? ' is-dragging' : ''}${busy ? ' is-busy' : ''}`}
        aria-label="Upload a CSV file"
        aria-describedby="upload-format"
        aria-disabled={busy}
        onClick={() => { if (!busy) input.current?.click(); }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          select(event.dataTransfer.files);
        }}
      >
        <span className="upload-icon">
          <HugeiconsIcon icon={CloudUploadIcon} size={25} strokeWidth={1.6} aria-hidden="true" focusable="false" />
        </span>
        <span className="drop-copy">
          {dragging ? 'Drop your CSV here' : file ? file.name : (
            <><strong>Click to upload</strong> or drag and drop</>
          )}
        </span>
        <span className="file-format" id="upload-format">
          {file && !busy ? 'Click or drop to replace' : <>CSV file <span aria-hidden="true">·</span> Up to 64 MiB</>}
        </span>
      </button>

      {busy && <div className="upload-progress">
        <div className="progress-label" role="status">{status}{stage === 'upload' && percent !== null && <b>{percent}%</b>}</div>
        <progress max={100} value={stage === 'upload' ? percent ?? undefined : undefined} aria-label={status} />
      </div>}

      {error && <div className="upload-error">
        <p className="notice error" role="alert">{error}</p>
        {file && !busy && !heldForCourse &&
          <button type="button" className="secondary" onClick={onRetry}>Retry upload</button>}
      </div>}

      <div className="upload-options">
        <button type="button" className="text-button" aria-expanded={showPaste} aria-controls="paste-panel"
          disabled={busy} onClick={() => setShowPaste(!showPaste)}>Paste CSV</button>
        <button type="button" className="text-button" aria-expanded={showOptions} aria-controls="options-panel"
          disabled={busy} onClick={() => setShowOptions(!showOptions)}>
          Import options
          <HugeiconsIcon icon={ArrowDown01Icon} size={14} strokeWidth={1.7} aria-hidden="true" focusable="false" />
        </button>
      </div>

      {showPaste && <form id="paste-panel" className="option-panel" onSubmit={(event) => {
        event.preventDefault();
        if (paste.trim()) select([new File([paste], 'pasted-enrolments.csv', { type: 'text/csv' })]);
      }}>
        <label htmlFor="clipboard-csv">CSV text, including the header</label>
        <textarea id="clipboard-csv" rows={5} value={paste} disabled={busy} onChange={(event) => setPaste(event.target.value)} />
        <button className="secondary" type="submit" disabled={busy || !paste.trim()}>Use pasted CSV</button>
      </form>}

      {showOptions && <form id="options-panel" className="option-panel" onSubmit={(event) => {
        event.preventDefault();
        if (heldForCourse) onRetry();
      }}>
        <label className="snapshot-choice">
          <input type="checkbox" checked={snapshot} disabled={busy} onChange={(event) => onSnapshot(event.target.checked)} />
          Complete list for one course
        </label>
        {snapshot ? <>
          <label htmlFor="snapshot-course">Course code</label>
          <input id="snapshot-course" ref={courseInput} value={course} disabled={busy} maxLength={255}
            onChange={(event) => onCourse(event.target.value)} />
          <p className="muted">Review which missing enrolments will be suspended before applying.</p>
        </> : <p className="muted">Enrolments absent from the CSV will be kept.</p>}
        {heldForCourse && file &&
          <button className="primary" type="submit" disabled={busy || (snapshot && !course.trim())}>
            Continue to preview
          </button>}
      </form>}
    </section>
  );
}
