import { Button } from '../../../components/ui/Button';
import { useLocale } from '../../../i18n/LocaleProvider';
import styles from './ImportReport.module.css';

type ReportPaginationProps = {
  page: number;
  pages: number;
  busy: boolean;
  label?: string;
  onPage: (page: number) => void;
};

export function ReportPagination({ page, pages, busy, label, onPage }: ReportPaginationProps) {
  const { t } = useLocale();
  if (pages <= 1) return null;

  return (
    <nav className={styles.pager} aria-label={label ?? t('report.pages')}>
      <Button variant="secondary" disabled={busy || page <= 1}
        onClick={() => onPage(page - 1)}>{t('report.previous')}</Button>
      <span>{t('report.page', { page, pages })}</span>
      <Button variant="secondary" disabled={busy || page >= pages}
        onClick={() => onPage(page + 1)}>{t('report.next')}</Button>
    </nav>
  );
}
