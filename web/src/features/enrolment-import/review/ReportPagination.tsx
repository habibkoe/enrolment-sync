import { Button } from '../../../components/ui/Button';
import { number } from './report-labels';
import styles from './ImportReport.module.css';

type ReportPaginationProps = {
  page: number;
  pages: number;
  busy: boolean;
  onPage: (page: number) => void;
};

export function ReportPagination({ page, pages, busy, onPage }: ReportPaginationProps) {
  if (pages <= 1) return null;

  return (
    <nav className={styles.pager} aria-label="Report pages">
      <Button variant="secondary" type="button" disabled={busy || page <= 1}
        onClick={() => onPage(page - 1)}>Previous</Button>
      <span>Page {number.format(page)} of {number.format(pages)}</span>
      <Button variant="secondary" type="button" disabled={busy || page >= pages}
        onClick={() => onPage(page + 1)}>Next</Button>
    </nav>
  );
}
