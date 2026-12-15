import type { Ref } from 'react';
import { Button } from '../../../components/ui/Button';
import styles from './UploadCard.module.css';

type SnapshotOptionsFormProps = {
  busy: boolean;
  snapshot: boolean;
  course: string;
  courseInput: Ref<HTMLInputElement>;
  heldForCourse: boolean;
  hasFile: boolean;
  onRetry: () => void;
  onSnapshot: (value: boolean) => void;
  onCourse: (value: string) => void;
};

export function SnapshotOptionsForm({
  busy, snapshot, course, courseInput, heldForCourse, hasFile, onRetry, onSnapshot, onCourse,
}: SnapshotOptionsFormProps) {
  return (
    <form id="options-panel" className={styles.optionPanel} onSubmit={(event) => {
      event.preventDefault();
      if (heldForCourse) onRetry();
    }}>
      <label className={styles.snapshotChoice}>
        <input type="checkbox" checked={snapshot} disabled={busy} onChange={(event) => onSnapshot(event.target.checked)} />
        Complete list for one course
      </label>
      {snapshot ? <>
        <label htmlFor="snapshot-course">Course code</label>
        <input id="snapshot-course" ref={courseInput} value={course} disabled={busy} maxLength={255}
          onChange={(event) => onCourse(event.target.value)} />
        <p className={styles.muted}>Review which missing enrolments will be suspended before applying.</p>
      </> : <p className={styles.muted}>Enrolments absent from the CSV will be kept.</p>}
      {heldForCourse && hasFile &&
        <Button variant="primary" type="submit" disabled={busy || (snapshot && !course.trim())}>
          Continue to preview
        </Button>}
    </form>
  );
}
