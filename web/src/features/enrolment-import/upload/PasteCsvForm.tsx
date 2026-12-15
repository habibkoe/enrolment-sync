import { Button } from '../../../components/ui/Button';
import styles from './UploadCard.module.css';

type PasteCsvFormProps = {
  busy: boolean;
  paste: string;
  onPasteChange: (value: string) => void;
  onSelect: (file: File) => void;
};

export function PasteCsvForm({ busy, paste, onPasteChange, onSelect }: PasteCsvFormProps) {
  return (
    <form id="paste-panel" className={styles.optionPanel} onSubmit={(event) => {
      event.preventDefault();
      if (paste.trim()) onSelect(new File([paste], 'pasted-enrolments.csv', { type: 'text/csv' }));
    }}>
      <label htmlFor="clipboard-csv">CSV text, including the header</label>
      <textarea id="clipboard-csv" rows={5} value={paste} disabled={busy} onChange={(event) => onPasteChange(event.target.value)} />
      <Button variant="secondary" type="submit" disabled={busy || !paste.trim()}>Use pasted CSV</Button>
    </form>
  );
}
