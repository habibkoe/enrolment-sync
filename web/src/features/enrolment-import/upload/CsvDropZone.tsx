import { useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { CloudUploadIcon } from '@hugeicons/core-free-icons';
import { useLocale } from '../../../i18n/LocaleProvider';
import styles from './UploadCard.module.css';

type CsvDropZoneProps = {
  file: File | null;
  busy: boolean;
  onSelect: (files: FileList) => void;
};

export function CsvDropZone({ file, busy, onSelect }: CsvDropZoneProps) {
  const { t } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <>
      <input type="file" accept=".csv,text/csv" ref={input} hidden onChange={(event) => {
        if (event.currentTarget.files?.length) onSelect(event.currentTarget.files);
        event.currentTarget.value = '';
      }} />

      <button
        type="button"
        className={`${styles.dropZone} ${dragging ? styles.isDragging : ''} ${busy ? styles.isBusy : ''}`}
        aria-label={t('upload.choose')}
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
          if (!busy) onSelect(event.dataTransfer.files);
        }}
      >
        <span className={styles.uploadIcon}>
          <HugeiconsIcon icon={CloudUploadIcon} size={25} strokeWidth={1.6} aria-hidden="true" focusable="false" />
        </span>
        <span className={styles.dropCopy}>
          {dragging ? t('upload.drop') : file?.name ?? t('upload.pick')}
        </span>
        <span className={styles.fileFormat} id="upload-format">
          {t(file && !busy ? 'upload.replace' : 'upload.format')}
        </span>
      </button>
    </>
  );
}
